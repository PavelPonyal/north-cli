import { exec as execCallback } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import type { VerificationCommand, VerificationSummary } from "./types.js";

const exec = promisify(execCallback);

export async function runTargetedVerification(
  workspaceRoot: string,
  changedFiles: string[],
): Promise<VerificationSummary> {
  const commands = await inferVerificationCommands(workspaceRoot, changedFiles);
  const summary: VerificationSummary = {
    attempted: commands,
    succeeded: [],
    failed: [],
  };

  for (const command of commands) {
    try {
      await exec(command.command, {
        cwd: workspaceRoot,
        timeout: 120_000,
        windowsHide: true,
        maxBuffer: 1024 * 1024 * 4,
      });
      summary.succeeded.push(command);
    } catch (error) {
      summary.failed.push({
        ...command,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return summary;
}

export async function inferVerificationCommands(
  workspaceRoot: string,
  changedFiles: string[],
): Promise<VerificationCommand[]> {
  const packageJsonPath = await findNearestPackageJson(workspaceRoot, changedFiles[0] ?? ".");
  if (!packageJsonPath) {
    return [];
  }

  const raw = await readFile(packageJsonPath, "utf8");
  const packageJson = JSON.parse(raw) as {
    scripts?: Record<string, string>;
  };
  const scripts = packageJson.scripts ?? {};
  const commands: VerificationCommand[] = [];

  if (scripts.typecheck) {
    commands.push({
      command: "npm run typecheck",
      source: relativeSource(workspaceRoot, packageJsonPath),
    });
  }

  if (scripts.lint) {
    commands.push({
      command: "npm run lint",
      source: relativeSource(workspaceRoot, packageJsonPath),
    });
  }

  if (scripts.test) {
    commands.push({
      command: "npm test",
      source: relativeSource(workspaceRoot, packageJsonPath),
    });
  }

  return commands.slice(0, 3);
}

async function findNearestPackageJson(workspaceRoot: string, filePath: string): Promise<string | null> {
  let currentDir = resolve(workspaceRoot, dirname(filePath));

  while (currentDir.startsWith(resolve(workspaceRoot))) {
    const candidate = join(currentDir, "package.json");
    try {
      await readFile(candidate, "utf8");
      return candidate;
    } catch {
      const parent = dirname(currentDir);
      if (parent === currentDir) {
        break;
      }
      currentDir = parent;
    }
  }

  return null;
}

function relativeSource(workspaceRoot: string, packageJsonPath: string): string {
  return packageJsonPath.replace(resolve(workspaceRoot), "").replace(/^[/\\]+/, "") || "package.json";
}
