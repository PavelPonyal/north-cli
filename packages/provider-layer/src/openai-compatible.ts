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

interface OpenAiChoiceDelta {
  content?: string | Array<{ type?: string; text?: string }>;
  tool_calls?: Array<{
    index?: number;
    id?: string;
    function?: {
      name?: string;
      arguments?: string;
    };
  }>;
}

interface OpenAiChunk {
  choices?: Array<{
    delta?: OpenAiChoiceDelta;
    finish_reason?: string | null;
  }>;
}

export class OpenAiCompatibleAdapter implements ProviderAdapter {
  public readonly kind = "openai-compatible" as const;

  public async listModels(config: ProviderConfig): Promise<string[]> {
    const response = await fetch(buildUrl(config.baseUrl, "models"), {
      headers: this.buildHeaders(config),
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as { data?: Array<{ id?: string }> };
    return (payload.data ?? []).flatMap((entry) => (entry.id ? [entry.id] : []));
  }

  public async validateConfig(config: ProviderConfig): Promise<ProviderValidationResult> {
    const errors: string[] = [];
    if (!config.baseUrl) {
      errors.push("OpenAI-compatible provider requires baseUrl.");
    }

    if (!config.apiKeyRef) {
      errors.push("OpenAI-compatible provider requires apiKeyRef.");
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
    const response = await fetch(buildUrl(context.provider.baseUrl, "chat/completions"), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...this.buildHeaders(context.provider, apiKey),
      },
      body: JSON.stringify({
        model: context.model,
        messages: toOpenAiMessages(context.messages, context.systemPrompt),
        tools: toOpenAiTools(context.tools),
        stream: true,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`OpenAI-compatible error ${response.status}: ${text}`);
    }

    const toolParts = new Map<number, ProviderToolCall>();

    for await (const event of parseSseStream(response)) {
      if (event.data === "[DONE]") {
        for (const toolCall of toolParts.values()) {
          yield { type: "tool-call", toolCall };
        }
        yield { type: "message-stop", stopReason: "done" };
        continue;
      }

      const payload = JSON.parse(event.data) as OpenAiChunk;
      const choice = payload.choices?.[0];
      const delta = choice?.delta;

      const text = normalizeContent(delta?.content);
      if (text) {
        yield { type: "text-delta", text };
      }

      for (const toolCall of delta?.tool_calls ?? []) {
        const index = toolCall.index ?? 0;
        const previous = toolParts.get(index) ?? {
          id: toolCall.id ?? `tool-${index}`,
          name: toolCall.function?.name ?? "unknown",
          input: {},
        };

        if (toolCall.function?.name) {
          previous.name = toolCall.function.name;
        }

        if (toolCall.function?.arguments) {
          const mergedArguments = appendJsonChunk(previous.input, toolCall.function.arguments);
          previous.input = mergedArguments;
        }

        if (toolCall.id) {
          previous.id = toolCall.id;
        }

        toolParts.set(index, previous);
      }

      if (choice?.finish_reason) {
        for (const toolCall of toolParts.values()) {
          yield { type: "tool-call", toolCall };
        }
        yield { type: "message-stop", stopReason: choice.finish_reason };
      }
    }
  }

  public normalizeToolCalls(payload: unknown): ProviderToolCall[] {
    if (!Array.isArray(payload)) {
      return [];
    }

    return payload
      .map((entry) => entry as ProviderToolCall)
      .filter((entry) => typeof entry?.name === "string" && typeof entry?.id === "string");
  }

  public supportsManagedAuth(): boolean {
    return false;
  }

  private buildHeaders(config: ProviderConfig, apiKey?: string): Record<string, string> {
    const headers: Record<string, string> = {
      ...config.headers,
    };

    if (apiKey) {
      headers.authorization = `Bearer ${apiKey}`;
    }

    return headers;
  }
}

function normalizeContent(content?: OpenAiChoiceDelta["content"]): string {
  if (typeof content === "string") {
    return content;
  }

  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .map((entry) => entry.text ?? "")
    .join("");
}

function toOpenAiMessages(messages: ChatMessage[], systemPrompt?: string) {
  const payload = messages.map((message) => ({
    role: message.role,
    content: message.content,
    name: message.name,
    tool_call_id: message.toolCallId,
  }));

  if (systemPrompt) {
    payload.unshift({
      role: "system",
      content: systemPrompt,
      name: undefined,
      tool_call_id: undefined,
    });
  }

  return payload;
}

function toOpenAiTools(tools?: ToolDefinition[]) {
  return (tools ?? []).map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  }));
}

function appendJsonChunk(previous: Record<string, unknown>, nextChunk: string): Record<string, unknown> {
  const serialized = `${JSON.stringify(previous) === "{}" ? "" : JSON.stringify(previous).slice(0, -1)}${nextChunk}`.trim();
  try {
    return JSON.parse(serialized) as Record<string, unknown>;
  } catch {
    return previous;
  }
}

