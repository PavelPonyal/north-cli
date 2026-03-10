import { execFile as execFileCallback } from "node:child_process";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { basename, join, relative, resolve } from "node:path";

import ignore from "ignore";

import { getAppPaths, hashWorkspaceRoot } from "./app-paths.js";

const execFile = promisify(execFileCallback);

export interface WorkspaceEntry {
  path: string;
  type: "file" | "directory";
}

export interface WorkspaceScanResult {
  workspaceRoot: string;
  entries: WorkspaceEntry[];
  topLevelSummary: string[];
  cachedAt: string;
}

export class WorkspaceScanner {
  public async scan(workspaceRoot: string): Promise<WorkspaceScanResult> {
    const normalizedRoot = resolve(workspaceRoot);
    const entries = await this.scanEntries(normalizedRoot);
    const result: WorkspaceScanResult = {
      workspaceRoot: normalizedRoot,
      entries,
      topLevelSummary: entries
        .filter((entry) => !entry.path.includes("/") && entry.type === "file")
        .slice(0, 12)
        .map((entry) => entry.path),
      cachedAt: new Date().toISOString(),
    };

    const paths = await getAppPaths();
    await writeFile(
      join(paths.cacheDir, `${hashWorkspaceRoot(normalizedRoot)}.json`),
      `${JSON.stringify(result, null, 2)}\n`,
      "utf8",
    );

    return result;
  }

  public async loadCached(workspaceRoot: string): Promise<WorkspaceScanResult | null> {
    const paths = await getAppPaths();
    try {
      const raw = await readFile(join(paths.cacheDir, `${hashWorkspaceRoot(resolve(workspaceRoot))}.json`), "utf8");
      return JSON.parse(raw) as WorkspaceScanResult;
    } catch {
      return null;
    }
  }

  private async scanEntries(workspaceRoot: string): Promise<WorkspaceEntry[]> {
    const ignoreMatcher = await loadIgnoreMatcher(workspaceRoot);
    const ripgrepEntries = await tryRipgrep(workspaceRoot);
    if (ripgrepEntries) {
      return ripgrepEntries
        .filter((entry) => !ignoreMatcher.ignores(entry))
        .map((entry) => ({
          path: entry,
          type: "file" as const,
        }));
    }

    const entries: WorkspaceEntry[] = [];
    await walkDirectory(workspaceRoot, workspaceRoot, ignoreMatcher, entries);
    return entries.sort((left, right) => left.path.localeCompare(right.path));
  }
}

async function loadIgnoreMatcher(workspaceRoot: string) {
  const matcher = ignore();
  matcher.add(".git");
  matcher.add("node_modules");
  matcher.add("dist");

  for (const fileName of [".gitignore", ".ignore"]) {
    try {
      matcher.add(await readFile(join(workspaceRoot, fileName), "utf8"));
    } catch {
      // Optional ignore file.
    }
  }

  return matcher;
}

async function tryRipgrep(workspaceRoot: string): Promise<string[] | null> {
  try {
    const { stdout } = await execFile("rg", ["--files", workspaceRoot], {
      cwd: workspaceRoot,
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    });
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((entry) => relative(workspaceRoot, resolve(workspaceRoot, entry)).replace(/\\/g, "/"));
  } catch {
    return null;
  }
}

async function walkDirectory(
  workspaceRoot: string,
  currentDir: string,
  matcher: ReturnType<typeof ignore>,
  entries: WorkspaceEntry[],
): Promise<void> {
  const children = await readdir(currentDir);

  for (const child of children) {
    const absolutePath = join(currentDir, child);
    const relativePath = relative(workspaceRoot, absolutePath).replace(/\\/g, "/");
    if (!relativePath || matcher.ignores(relativePath)) {
      continue;
    }

    const childStat = await stat(absolutePath);
    if (childStat.isDirectory()) {
      entries.push({
        path: relativePath,
        type: "directory",
      });
      await walkDirectory(workspaceRoot, absolutePath, matcher, entries);
      continue;
    }

    entries.push({
      path: relativePath,
      type: "file",
    });
  }
}

export function inferSessionTitle(task: string, workspaceRoot: string): string {
  return `${basename(workspaceRoot)}: ${task.slice(0, 72)}`;
}

