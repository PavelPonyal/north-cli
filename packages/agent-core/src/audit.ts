import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { getAppPaths } from "./app-paths.js";
import type { AuditEntry } from "./types.js";

export async function persistAudit(entry: AuditEntry): Promise<void> {
  const paths = await getAppPaths();
  const target = join(paths.auditDir, `${entry.sessionId}-${entry.id}.json`);
  await writeFile(target, `${JSON.stringify(entry, null, 2)}\n`, "utf8");
}

export function createAuditEntry(
  sessionId: string,
  tool: string,
  summary: string,
  ok: boolean,
  startedAt: string,
  metadata?: Record<string, unknown>,
): AuditEntry {
  return {
    id: randomUUID(),
    sessionId,
    tool,
    startedAt,
    endedAt: new Date().toISOString(),
    ok,
    summary,
    ...(metadata ? { metadata } : {}),
  };
}
