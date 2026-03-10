import { exec as execCallback } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

import type { ToolDefinition } from "@north/provider-layer";

import { DEFAULT_HTTP_TIMEOUT_MS, DEFAULT_SHELL_TIMEOUT_MS } from "./constants.js";
import { createAuditEntry, persistAudit } from "./audit.js";
import { McpClient } from "./mcp.js";
import { PatchEngine } from "./patch-engine.js";
import { evaluateHttpRequest, evaluateShellCommand, evaluateWorkspaceMutation } from "./policy.js";
import { WorkspaceScanner } from "./workspace.js";
import type { AppConfig, ToolContract, ToolExecutionContext, ToolExecutionResult } from "./types.js";

const exec = promisify(execCallback);

export class ToolRegistry {
  private readonly scanner = new WorkspaceScanner();
  private readonly patchEngine = new PatchEngine();
  private readonly mcpClient = new McpClient();

  public definitions(config: AppConfig): ToolDefinition[] {
    return [
      this.fsTool(),
      this.shellTool(),
      this.gitTool(),
      this.webSearchTool(config),
      this.webFetchTool(),
      this.httpRequestTool(),
      this.mcpCallTool(),
    ].map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    }));
  }

  public async execute(
    name: string,
    input: Record<string, unknown>,
    context: ToolExecutionContext,
  ): Promise<ToolExecutionResult> {
    const tool = this.resolveTool(name, context.config);
    const result = await tool.execute(input, context);
    await persistAudit(result.audit);
    return result;
  }

  private resolveTool(name: string, config: AppConfig): ToolContract {
    const tools = [
      this.fsTool(),
      this.shellTool(),
      this.gitTool(),
      this.webSearchTool(config),
      this.webFetchTool(),
      this.httpRequestTool(),
      this.mcpCallTool(),
    ];

    const tool = tools.find((candidate) => candidate.name === name);
    if (!tool) {
      throw new Error(`Unknown tool: ${name}`);
    }

    return tool;
  }

  private fsTool(): ToolContract {
    return {
      name: "fs",
      description: "Read files, list directories, scan the workspace, and apply patch-backed writes.",
      inputSchema: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["read_file", "list_workspace", "write_file", "undo_write"],
          },
          path: { type: "string" },
          content: { type: "string" },
          operationId: { type: "string" },
        },
        required: ["action"],
      },
      execute: async (input, context) => {
        const startedAt = new Date().toISOString();
        const action = String(input.action ?? "");

        if (action === "read_file") {
          const relativePath = String(input.path ?? "");
          const absolutePath = resolve(context.workspaceRoot, relativePath);
          const decision = evaluateWorkspaceMutation(context.workspaceRoot, absolutePath);
          if (!decision.allowed) {
            throw new Error(decision.reason);
          }

          const content = await readFile(absolutePath, "utf8");
          return buildToolResult(context.sessionId, "fs", action, true, `Read ${relativePath}`, content, startedAt, {
            path: relativePath,
          });
        }

        if (action === "list_workspace") {
          const scan = await this.scanner.scan(context.workspaceRoot);
          return buildToolResult(
            context.sessionId,
            "fs",
            action,
            true,
            `Scanned ${scan.entries.length} workspace entries`,
            JSON.stringify(scan, null, 2),
            startedAt,
            {
              entries: scan.entries.length,
            },
          );
        }

        if (action === "write_file") {
          const relativePath = String(input.path ?? "");
          const content = String(input.content ?? "");
          const applyResult = await this.patchEngine.apply(context.workspaceRoot, [
            {
              filePath: relativePath,
              updatedContent: content,
            },
          ]);

          return buildToolResult(
            context.sessionId,
            "fs",
            action,
            true,
            `Patched ${relativePath}`,
            applyResult.diffs.map((entry) => entry.diff).join("\n"),
            startedAt,
            {
              operationId: applyResult.operationId,
              path: relativePath,
            },
          );
        }

        if (action === "undo_write") {
          const operationId = String(input.operationId ?? "");
          await this.patchEngine.undo(context.workspaceRoot, operationId);
          return buildToolResult(
            context.sessionId,
            "fs",
            action,
            true,
            `Undid patch ${operationId}`,
            operationId,
            startedAt,
            {
              operationId,
            },
          );
        }

        throw new Error(`Unsupported fs action: ${action}`);
      },
    };
  }

  private shellTool(): ToolContract {
    return {
      name: "shell",
      description: "Run bounded shell commands inside the workspace.",
      inputSchema: {
        type: "object",
        properties: {
          command: { type: "string" },
          timeoutMs: { type: "number" },
        },
        required: ["command"],
      },
      execute: async (input, context) => {
        const startedAt = new Date().toISOString();
        const command = String(input.command ?? "");
        const policy = evaluateShellCommand(command);
        if (!policy.allowed) {
          throw new Error(policy.reason);
        }

        const { stdout, stderr } = await exec(command, {
          cwd: context.workspaceRoot,
          windowsHide: true,
          timeout: Number(input.timeoutMs ?? DEFAULT_SHELL_TIMEOUT_MS),
          maxBuffer: 1024 * 1024,
        });

        const content = [stdout, stderr].filter(Boolean).join("\n").trim();
        return buildToolResult(
          context.sessionId,
          "shell",
          "run",
          true,
          `Executed shell command: ${command}`,
          content || "(no output)",
          startedAt,
          { command },
        );
      },
    };
  }

  private gitTool(): ToolContract {
    return {
      name: "git",
      description: "Inspect git status, diffs, and create commits.",
      inputSchema: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["status", "diff", "commit"],
          },
          message: { type: "string" },
        },
        required: ["action"],
      },
      execute: async (input, context) => {
        const startedAt = new Date().toISOString();
        const action = String(input.action ?? "");
        let command = "";

        if (action === "status") {
          command = "git status --short --branch";
        } else if (action === "diff") {
          command = "git diff --";
        } else if (action === "commit") {
          const message = String(input.message ?? "").trim();
          command = `git add -A && git commit -m "${message.replace(/"/g, '\\"')}"`;
        } else {
          throw new Error(`Unsupported git action: ${action}`);
        }

        const policy = evaluateShellCommand(command);
        if (!policy.allowed) {
          throw new Error(policy.reason);
        }

        const { stdout, stderr } = await exec(command, {
          cwd: context.workspaceRoot,
          windowsHide: true,
          timeout: DEFAULT_SHELL_TIMEOUT_MS,
        });

        return buildToolResult(
          context.sessionId,
          "git",
          action,
          true,
          `Executed git ${action}`,
          [stdout, stderr].filter(Boolean).join("\n").trim() || "(no output)",
          startedAt,
          { action },
        );
      },
    };
  }

  private webSearchTool(config: AppConfig): ToolContract {
    return {
      name: "web_search",
      description: "Search the web via the hosted backend when available, with a public fallback.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
        required: ["query"],
      },
      execute: async (input, context) => {
        const startedAt = new Date().toISOString();
        const query = String(input.query ?? "");
        const backendUrl = config.sync.backendUrl;
        const url = backendUrl
          ? `${backendUrl.replace(/\/+$/, "")}/gateway/search?q=${encodeURIComponent(query)}`
          : `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;

        const response = await fetchWithTimeout(url, {
          headers: {
            accept: "application/json,text/html",
          },
        });
        const contentType = response.headers.get("content-type") ?? "";
        const body = await response.text();
        const content =
          contentType.includes("application/json") ? body : extractSearchSummary(body).slice(0, 2500) || body.slice(0, 2500);

        return buildToolResult(
          context.sessionId,
          "web_search",
          "search",
          true,
          `Searched the web for "${query}"`,
          content,
          startedAt,
          { query },
        );
      },
    };
  }

  private webFetchTool(): ToolContract {
    return {
      name: "web_fetch",
      description: "Fetch a web page with GET and return a trimmed body preview.",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string" },
        },
        required: ["url"],
      },
      execute: async (input, context) => {
        const startedAt = new Date().toISOString();
        const url = String(input.url ?? "");
        const response = await fetchWithTimeout(url);
        const body = await response.text();
        return buildToolResult(
          context.sessionId,
          "web_fetch",
          "fetch",
          response.ok,
          `Fetched ${url}`,
          body.slice(0, 4000),
          startedAt,
          { status: response.status, url },
        );
      },
    };
  }

  private httpRequestTool(): ToolContract {
    return {
      name: "http_request",
      description: "Perform a structured HTTP request with safety checks for mutating verbs.",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string" },
          method: { type: "string" },
          body: {},
        },
        required: ["url"],
      },
      execute: async (input, context) => {
        const startedAt = new Date().toISOString();
        const url = String(input.url ?? "");
        const method = String(input.method ?? "GET");
        const policy = evaluateHttpRequest(method);
        if (!policy.allowed) {
          throw new Error(policy.reason);
        }

        const response = await fetchWithTimeout(url, {
          method,
          headers: {
            "content-type": "application/json",
          },
          ...(input.body ? { body: JSON.stringify(input.body) } : {}),
        });
        const body = await response.text();

        return buildToolResult(
          context.sessionId,
          "http_request",
          method,
          response.ok,
          `${method} ${url}`,
          body.slice(0, 4000),
          startedAt,
          { method, status: response.status, url },
        );
      },
    };
  }

  private mcpCallTool(): ToolContract {
    return {
      name: "mcp_call",
      description: "List tools from or call a configured MCP server over stdio.",
      inputSchema: {
        type: "object",
        properties: {
          serverId: { type: "string" },
          action: {
            type: "string",
            enum: ["list_tools", "call_tool"],
          },
          toolName: { type: "string" },
          arguments: { type: "object" },
        },
        required: ["serverId", "action"],
      },
      execute: async (input, context) => {
        const startedAt = new Date().toISOString();
        const serverId = String(input.serverId ?? "");
        const action = String(input.action ?? "");
        const server = context.config.mcpServers.find((candidate) => candidate.id === serverId && candidate.enabled);
        if (!server) {
          throw new Error(`Unknown MCP server: ${serverId}`);
        }

        if (action === "list_tools") {
          const tools = await this.mcpClient.listTools(server);
          return buildToolResult(
            context.sessionId,
            "mcp_call",
            action,
            true,
            `Listed tools from ${server.name}`,
            JSON.stringify(tools, null, 2),
            startedAt,
            { serverId },
          );
        }

        if (action === "call_tool") {
          const toolName = String(input.toolName ?? "");
          const result = await this.mcpClient.callTool(
            server,
            toolName,
            (input.arguments as Record<string, unknown> | undefined) ?? {},
          );
          return buildToolResult(
            context.sessionId,
            "mcp_call",
            action,
            true,
            `Called ${toolName} on ${server.name}`,
            JSON.stringify(result, null, 2),
            startedAt,
            { serverId, toolName },
          );
        }

        throw new Error(`Unsupported mcp_call action: ${action}`);
      },
    };
  }
}

function buildToolResult(
  sessionId: string,
  tool: string,
  action: string,
  ok: boolean,
  summary: string,
  content: string,
  startedAt: string,
  metadata?: Record<string, unknown>,
): ToolExecutionResult {
  return {
    ok,
    content,
    audit: createAuditEntry(sessionId, tool, summary, ok, startedAt, {
      action,
      ...metadata,
    }),
  };
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_HTTP_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function extractSearchSummary(body: string): string {
  const matches = [...body.matchAll(/<a[^>]+class="[^"]*result__a[^"]*"[^>]*>(.*?)<\/a>/g)];
  return matches
    .slice(0, 5)
    .map((match, index) => `${index + 1}. ${stripTags(match[1] ?? "")}`)
    .join("\n");
}

function stripTags(value: string): string {
  return value.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
}
