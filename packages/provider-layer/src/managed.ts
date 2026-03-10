import type {
  ConversationContext,
  ConversationRequest,
  ProviderAdapter,
  ProviderConfig,
  ProviderToolCall,
  ProviderValidationResult,
  StreamEvent,
} from "./types.js";
import { buildUrl, parseSseStream } from "./sse.js";

export class ManagedGatewayAdapter implements ProviderAdapter {
  public readonly kind = "managed" as const;

  public async listModels(config: ProviderConfig): Promise<string[]> {
    const response = await fetch(buildUrl(config.baseUrl, "models"), {
      headers: this.buildHeaders(config),
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as { models?: string[] };
    return payload.models ?? [];
  }

  public async validateConfig(config: ProviderConfig): Promise<ProviderValidationResult> {
    const errors: string[] = [];
    if (!config.baseUrl) {
      errors.push("Managed gateway requires baseUrl.");
    }

    if (!config.managedAuth && !config.apiKeyRef) {
      errors.push("Managed gateway requires managed auth or an apiKeyRef.");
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
    const response = await fetch(buildUrl(context.provider.baseUrl, "gateway/chat"), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...this.buildHeaders(context.provider, apiKey),
      },
      body: JSON.stringify({
        model: context.model,
        systemPrompt: context.systemPrompt,
        messages: context.messages,
        tools: context.tools ?? [],
        metadata: context.metadata ?? {},
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Managed gateway error ${response.status}: ${text}`);
    }

    for await (const event of parseSseStream(response)) {
      if (event.data === "[DONE]") {
        yield { type: "message-stop", stopReason: "done" };
        continue;
      }

      const payload = JSON.parse(event.data) as
        | { type: "text-delta"; text: string }
        | { type: "tool-call"; toolCall: ProviderToolCall }
        | { type: "metadata"; payload: Record<string, unknown> }
        | { type: "message-stop"; stopReason?: string };

      if (payload.type === "tool-call") {
        yield {
          type: "tool-call",
          toolCall: payload.toolCall,
        };
        continue;
      }

      yield payload;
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
    return true;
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

