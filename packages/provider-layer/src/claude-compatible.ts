import type {
  ChatMessage,
  ConversationContext,
  ConversationRequest,
  ProviderAdapter,
  ProviderConfig,
  ProviderToolCall,
  ProviderValidationResult,
  StreamEvent,
  ToolDefinition,
} from "./types.js";
import { buildUrl, parseSseStream } from "./sse.js";

interface AnthropicEventPayload {
  type?: string;
  delta?: {
    text?: string;
    partial_json?: string;
  };
  content_block?: {
    id?: string;
    type?: string;
    name?: string;
    input?: Record<string, unknown>;
  };
  index?: number;
  stop_reason?: string | null;
}

export class ClaudeCompatibleAdapter implements ProviderAdapter {
  public readonly kind = "claude-compatible" as const;

  public async listModels(config: ProviderConfig): Promise<string[]> {
    const response = await fetch(buildUrl(config.baseUrl, "models"), {
      headers: this.buildHeaders(config),
    });

    if (!response.ok) {
      return config.model ? [config.model] : [];
    }

    const payload = (await response.json()) as { data?: Array<{ id?: string }> };
    const models = (payload.data ?? []).flatMap((entry) => (entry.id ? [entry.id] : []));
    return models.length > 0 ? models : config.model ? [config.model] : [];
  }

  public async validateConfig(config: ProviderConfig): Promise<ProviderValidationResult> {
    const errors: string[] = [];
    if (!config.baseUrl) {
      errors.push("Claude-compatible provider requires baseUrl.");
    }

    if (!config.apiKeyRef) {
      errors.push("Claude-compatible provider requires apiKeyRef.");
    }

    return {
      ok: errors.length === 0,
      errors,
    };
  }

  public createConversation(request: ConversationRequest, config: ProviderConfig): ConversationContext {
    return {
      ...request,
      provider: config,
    };
  }

  public async *streamResponse(
    context: ConversationContext,
    apiKey?: string,
  ): AsyncGenerator<StreamEvent, void, void> {
    const response = await fetch(buildUrl(context.provider.baseUrl, "messages"), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...this.buildHeaders(context.provider, apiKey),
      },
      body: JSON.stringify({
        model: context.model,
        system: context.systemPrompt,
        messages: toAnthropicMessages(context.messages),
        tools: toAnthropicTools(context.tools),
        max_tokens: 4096,
        stream: true,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Claude-compatible error ${response.status}: ${text}`);
    }

    const toolCalls = new Map<number, ProviderToolCall>();

    for await (const event of parseSseStream(response)) {
      if (!event.data || event.data === "[DONE]") {
        continue;
      }

      const payload = JSON.parse(event.data) as AnthropicEventPayload;

      switch (payload.type) {
        case "content_block_delta":
          if (payload.delta?.text) {
            yield { type: "text-delta", text: payload.delta.text };
          }

          if (typeof payload.index === "number" && payload.delta?.partial_json) {
            const current = toolCalls.get(payload.index) ?? {
              id: `tool-${payload.index}`,
              name: "unknown",
              input: {},
            };
            current.input = appendJsonChunk(current.input, payload.delta.partial_json);
            toolCalls.set(payload.index, current);
          }
          break;
        case "content_block_start":
          if (payload.content_block?.type === "tool_use" && typeof payload.index === "number") {
            toolCalls.set(payload.index, {
              id: payload.content_block.id ?? `tool-${payload.index}`,
              name: payload.content_block.name ?? "unknown",
              input: payload.content_block.input ?? {},
            });
          }
          break;
        case "message_stop":
          for (const toolCall of toolCalls.values()) {
            yield { type: "tool-call", toolCall };
          }
          if (payload.stop_reason) {
            yield { type: "message-stop", stopReason: payload.stop_reason };
          } else {
            yield { type: "message-stop" };
          }
          break;
        default:
          break;
      }
    }
  }

  public normalizeToolCalls(payload: unknown): ProviderToolCall[] {
    if (!Array.isArray(payload)) {
      return [];
    }

    return payload
      .map((entry) => entry as ProviderToolCall)
      .filter((entry) => typeof entry?.id === "string" && typeof entry?.name === "string");
  }

  public supportsManagedAuth(): boolean {
    return false;
  }

  private buildHeaders(config: ProviderConfig, apiKey?: string): Record<string, string> {
    const headers: Record<string, string> = {
      "anthropic-version": "2023-06-01",
      ...config.headers,
    };

    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    return headers;
  }
}

function toAnthropicMessages(messages: ChatMessage[]) {
  return messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "tool" ? "user" : message.role,
      content:
        message.role === "tool"
          ? [
              {
                type: "tool_result",
                tool_use_id: message.toolCallId,
                content: message.content,
              },
            ]
          : message.content,
    }));
}

function toAnthropicTools(tools?: ToolDefinition[]) {
  return (tools ?? []).map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema,
  }));
}

function appendJsonChunk(previous: Record<string, unknown>, nextChunk: string): Record<string, unknown> {
  const previousSerialized = JSON.stringify(previous);
  const stitched = `${previousSerialized === "{}" ? "" : previousSerialized.slice(0, -1)}${nextChunk}`.trim();

  try {
    return JSON.parse(stitched) as Record<string, unknown>;
  } catch {
    return previous;
  }
}
