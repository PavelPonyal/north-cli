import { relative, resolve } from "node:path";

export interface PolicyDecision {
  allowed: boolean;
  requiresConfirmation: boolean;
  reason?: string;
}

export function evaluateWorkspaceMutation(workspaceRoot: string, targetPath: string): PolicyDecision {
  const relativePath = relative(resolve(workspaceRoot), resolve(targetPath));
  if (relativePath.startsWith("..") || relativePath.includes(":")) {
    return {
      allowed: false,
      requiresConfirmation: true,
      reason: "Target path escapes the trusted workspace root.",
    };
  }

  return {
    allowed: true,
    requiresConfirmation: false,
  };
}

export function evaluateShellCommand(command: string): PolicyDecision {
  const normalized = command.trim().toLowerCase();
  const highRiskPatterns = [
    "git reset --hard",
    "git clean",
    "force push",
    "npm install -g",
    "pnpm add -g",
    "yarn global",
    "rm -rf /",
    "sudo ",
    "doas ",
    "powershell start-process",
  ];

  for (const pattern of highRiskPatterns) {
    if (normalized.includes(pattern)) {
      return {
        allowed: false,
        requiresConfirmation: true,
        reason: `Shell command matched high-risk pattern: ${pattern}`,
      };
    }
  }

  return {
    allowed: true,
    requiresConfirmation: false,
  };
}

export function evaluateHttpRequest(method: string): PolicyDecision {
  const normalized = method.toUpperCase();
  if (["POST", "PUT", "PATCH", "DELETE"].includes(normalized)) {
    return {
      allowed: false,
      requiresConfirmation: true,
      reason: `HTTP ${normalized} requests require confirmation.`,
    };
  }

  return {
    allowed: true,
    requiresConfirmation: false,
  };
}
