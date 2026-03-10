import { readFile, writeFile } from "node:fs/promises";

import { getAppPaths, hashWorkspaceRoot } from "./app-paths.js";

interface TrustRecord {
  [workspaceHash: string]: {
    workspaceRoot: string;
    trustedAt: string;
  };
}

export class TrustStore {
  public async isTrusted(workspaceRoot: string): Promise<boolean> {
    const record = await this.readRecord();
    return Boolean(record[hashWorkspaceRoot(workspaceRoot)]);
  }

  public async trust(workspaceRoot: string): Promise<void> {
    const record = await this.readRecord();
    record[hashWorkspaceRoot(workspaceRoot)] = {
      workspaceRoot,
      trustedAt: new Date().toISOString(),
    };
    const paths = await getAppPaths();
    await writeFile(paths.trustFile, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  }

  private async readRecord(): Promise<TrustRecord> {
    const paths = await getAppPaths();
    const raw = await readFile(paths.trustFile, "utf8");
    return raw.trim() ? (JSON.parse(raw) as TrustRecord) : {};
  }
}

