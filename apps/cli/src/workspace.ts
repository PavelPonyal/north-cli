import { stat } from "node:fs/promises";
import { cwd as processCwd } from "node:process";
import { resolve } from "node:path";

import { AGENT_NAME, CLI_NAME, TrustStore } from "@north/agent-core";

interface TrustRuntime {
  trustWorkspace(workspaceRoot: string): Promise<void>;
}

export interface TrustWorkspaceOptions {
  confirmTrust?: (message: string) => Promise<boolean>;
  autoTrust?: boolean;
}

export async function resolveWorkspaceRoot(input?: string, baseDir = processCwd()) {
  const workspaceRoot = resolve(baseDir, input ?? ".");
  const info = await stat(workspaceRoot).catch(() => null);
  if (!info) {
    throw new Error(`Workspace not found: ${workspaceRoot}`);
  }

  if (!info.isDirectory()) {
    throw new Error(`Workspace is not a directory: ${workspaceRoot}`);
  }

  return workspaceRoot;
}

export async function ensureWorkspaceTrusted(
  runtime: TrustRuntime,
  workspaceRoot: string,
  options: TrustWorkspaceOptions = {},
) {
  const trustStore = new TrustStore();
  if (await trustStore.isTrusted(workspaceRoot)) {
    return;
  }

  const prompt = `Trust workspace ${workspaceRoot}? ${CLI_NAME} will allow ${AGENT_NAME} to edit files, run bounded shell commands, and use web/http tools here.`;
  const accepted = options.autoTrust ? true : options.confirmTrust ? await options.confirmTrust(prompt) : false;
  if (!accepted) {
    throw new Error(
      `Workspace ${workspaceRoot} is not trusted. Use "/workspace ${workspaceRoot} --trust" in the shell or launch with "${CLI_NAME} open \\"${workspaceRoot}\\"" to trust it.`,
    );
  }

  await runtime.trustWorkspace(workspaceRoot);
}
