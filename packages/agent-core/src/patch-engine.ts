import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import { createPatch } from "diff";

import { getAppPaths } from "./app-paths.js";
import { evaluateWorkspaceMutation } from "./policy.js";

export interface FileMutation {
  filePath: string;
  updatedContent: string;
}

export interface PatchApplyResult {
  operationId: string;
  diffs: Array<{
    filePath: string;
    diff: string;
  }>;
}

interface UndoManifestEntry {
  filePath: string;
  originalContent: string | null;
}

export class PatchEngine {
  public async apply(workspaceRoot: string, mutations: FileMutation[]): Promise<PatchApplyResult> {
    const operationId = randomUUID();
    const paths = await getAppPaths();
    const undoDir = join(paths.undoDir, operationId);
    await mkdir(undoDir, { recursive: true });

    const manifest: UndoManifestEntry[] = [];
    const diffs: PatchApplyResult["diffs"] = [];

    for (const mutation of mutations) {
      const absolutePath = resolve(workspaceRoot, mutation.filePath);
      const decision = evaluateWorkspaceMutation(workspaceRoot, absolutePath);
      if (!decision.allowed) {
        throw new Error(decision.reason);
      }

      let originalContent: string | null = null;
      try {
        originalContent = await readFile(absolutePath, "utf8");
      } catch {
        originalContent = null;
      }

      await mkdir(dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, mutation.updatedContent, "utf8");

      manifest.push({
        filePath: mutation.filePath,
        originalContent,
      });

      diffs.push({
        filePath: mutation.filePath,
        diff: createPatch(
          mutation.filePath,
          originalContent ?? "",
          mutation.updatedContent,
          "before",
          "after",
        ),
      });
    }

    await writeFile(join(undoDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    return {
      operationId,
      diffs,
    };
  }

  public async undo(workspaceRoot: string, operationId: string): Promise<void> {
    const paths = await getAppPaths();
    const manifestRaw = await readFile(join(paths.undoDir, operationId, "manifest.json"), "utf8");
    const manifest = JSON.parse(manifestRaw) as UndoManifestEntry[];

    for (const entry of manifest) {
      const absolutePath = resolve(workspaceRoot, entry.filePath);
      await mkdir(dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, entry.originalContent ?? "", "utf8");
    }
  }
}

