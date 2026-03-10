import { readFile, writeFile } from "node:fs/promises";

import { getAppPaths } from "./app-paths.js";
import type { InstallManifest } from "./types.js";

export async function loadInstallManifest(): Promise<InstallManifest | null> {
  const paths = await getAppPaths();
  try {
    const raw = await readFile(paths.installFile, "utf8");
    if (!raw.trim() || raw.trim() === "{}") {
      return null;
    }
    return JSON.parse(raw) as InstallManifest;
  } catch {
    return null;
  }
}

export async function saveInstallManifest(manifest: InstallManifest): Promise<void> {
  const paths = await getAppPaths();
  await writeFile(paths.installFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

