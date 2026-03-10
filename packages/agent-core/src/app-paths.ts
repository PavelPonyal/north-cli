import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { APP_NAME } from "./constants.js";

export interface AppPaths {
  rootDir: string;
  configFile: string;
  managedRuntimeFile: string;
  cacheDir: string;
  trustFile: string;
  installFile: string;
  sessionDir: string;
  auditDir: string;
  undoDir: string;
}

export async function getAppPaths(): Promise<AppPaths> {
  const rootDir = resolveRootDir();
  const configDir = join(rootDir, "config");
  const stateDir = join(rootDir, "state");
  const cacheDir = join(rootDir, "cache");
  const sessionDir = join(stateDir, "sessions");
  const auditDir = join(stateDir, "audits");
  const undoDir = join(stateDir, "undo");

  await Promise.all([
    mkdir(configDir, { recursive: true }),
    mkdir(stateDir, { recursive: true }),
    mkdir(cacheDir, { recursive: true }),
    mkdir(sessionDir, { recursive: true }),
    mkdir(auditDir, { recursive: true }),
    mkdir(undoDir, { recursive: true }),
  ]);

  const configFile = join(configDir, "config.json");
  const managedRuntimeFile = join(configDir, "managed-runtime-settings.json");
  const trustFile = join(stateDir, "trust.json");
  const installFile = join(stateDir, "install.json");

  await ensureJsonFile(configFile);
  await ensureJsonFile(trustFile, "{}");
  await ensureJsonFile(installFile, "{}");

  return {
    rootDir,
    configFile,
    managedRuntimeFile,
    cacheDir,
    trustFile,
    installFile,
    sessionDir,
    auditDir,
    undoDir,
  };
}

export function hashWorkspaceRoot(workspaceRoot: string): string {
  return createHash("sha256").update(workspaceRoot).digest("hex");
}

function resolveRootDir(): string {
  if (process.env.NORTH_HOME) {
    return process.env.NORTH_HOME;
  }

  if (process.env.AGENTCTL_HOME) {
    return process.env.AGENTCTL_HOME;
  }

  if (process.platform === "win32") {
    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), APP_NAME);
  }

  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", APP_NAME);
  }

  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), APP_NAME);
}

async function ensureJsonFile(path: string, contents = "{}"): Promise<void> {
  try {
    await writeFile(path, contents, { flag: "wx" });
  } catch {
    // Already exists.
  }
}
