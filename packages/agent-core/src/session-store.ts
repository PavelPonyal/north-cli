import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { getAppPaths } from "./app-paths.js";
import type { StoredSession } from "./types.js";

export class SessionStore {
  public async save(session: StoredSession): Promise<void> {
    const paths = await getAppPaths();
    const target = join(paths.sessionDir, `${session.id}.json`);
    const payload = {
      ...session,
      updatedAt: new Date().toISOString(),
    };
    await writeFile(target, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  }

  public async load(sessionId: string): Promise<StoredSession | null> {
    const paths = await getAppPaths();
    const target = join(paths.sessionDir, `${sessionId}.json`);
    try {
      const raw = await readFile(target, "utf8");
      return JSON.parse(raw) as StoredSession;
    } catch {
      return null;
    }
  }

  public async list(): Promise<StoredSession[]> {
    const paths = await getAppPaths();
    const files = await readdir(paths.sessionDir);
    const sessions = await Promise.all(
      files
        .filter((file) => file.endsWith(".json"))
        .map(async (file) => JSON.parse(await readFile(join(paths.sessionDir, file), "utf8")) as StoredSession),
    );

    return sessions.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }
}

