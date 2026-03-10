import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { Buffer } from "node:buffer";

import type { McpServerConfig } from "./types.js";

interface JsonRpcMessage {
  jsonrpc: "2.0";
  id?: string | number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: {
    code: number;
    message: string;
  };
}

export class McpClient {
  public async listTools(server: McpServerConfig): Promise<Array<{ name: string; description?: string }>> {
    const result = await this.request(server, "tools/list", {});
    const tools = (result as { tools?: Array<{ name: string; description?: string }> }).tools ?? [];
    return tools;
  }

  public async callTool(
    server: McpServerConfig,
    name: string,
    arguments_: Record<string, unknown>,
  ): Promise<unknown> {
    return this.request(server, "tools/call", {
      name,
      arguments: arguments_,
    });
  }

  private async request(server: McpServerConfig, method: string, params: Record<string, unknown>): Promise<unknown> {
    return new Promise((resolvePromise, rejectPromise) => {
      const child = spawn(server.command, server.args, {
        cwd: server.cwd,
        env: {
          ...process.env,
          ...server.env,
        },
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });

      let stdoutBuffer: Buffer = Buffer.alloc(0);
      let settled = false;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.kill();
          rejectPromise(new Error(`Timed out waiting for MCP server ${server.name}`));
        }
      }, 15_000);

      child.stdout.on("data", (chunk) => {
        stdoutBuffer = Buffer.concat([stdoutBuffer, Buffer.from(chunk)]);
        const messages = extractMessages(stdoutBuffer);
        stdoutBuffer = messages.remaining;

        for (const message of messages.messages) {
          if (message.id === 2 && (message.result || message.error)) {
            clearTimeout(timeout);
            if (!settled) {
              settled = true;
              child.kill();
              if (message.error) {
                rejectPromise(new Error(message.error.message));
              } else {
                resolvePromise(message.result);
              }
            }
          }
        }
      });

      child.stderr.on("data", () => {
        // MCP servers often write logs to stderr.
      });

      child.on("error", (error) => {
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          rejectPromise(error);
        }
      });

      child.stdin.write(serializeMessage({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: {
            name: "north",
            version: "0.1.0",
          },
        },
      }));
      child.stdin.write(
        serializeMessage({
          jsonrpc: "2.0",
          method: "notifications/initialized",
          params: {},
        }),
      );
      child.stdin.write(
        serializeMessage({
          jsonrpc: "2.0",
          id: 2,
          method,
          params,
        }),
      );
    });
  }
}

function serializeMessage(message: JsonRpcMessage): string {
  const payload = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(payload, "utf8")}\r\n\r\n${payload}`;
}

function extractMessages(buffer: Buffer): {
  messages: JsonRpcMessage[];
  remaining: Buffer;
} {
  const messages: JsonRpcMessage[] = [];
  let remaining = buffer;

  while (true) {
    const separatorIndex = remaining.indexOf("\r\n\r\n");
    if (separatorIndex < 0) {
      break;
    }

    const header = remaining.slice(0, separatorIndex).toString("utf8");
    const contentLengthMatch = header.match(/Content-Length:\s*(\d+)/i);
    if (!contentLengthMatch) {
      break;
    }

    const contentLength = Number(contentLengthMatch[1]);
    const messageStart = separatorIndex + 4;
    const messageEnd = messageStart + contentLength;
    if (remaining.length < messageEnd) {
      break;
    }

    const payload = remaining.slice(messageStart, messageEnd).toString("utf8");
    messages.push(JSON.parse(payload) as JsonRpcMessage);
    remaining = remaining.slice(messageEnd);
  }

  return {
    messages,
    remaining,
  };
}

export function createMcpServerId(name: string): string {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUUID().slice(0, 8)}`;
}
