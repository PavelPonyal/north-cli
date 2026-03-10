export type ProviderKind = "managed" | "openai-compatible" | "claude-compatible";

export type MessageRole = "system" | "user" | "assistant" | "tool";

export interface ChatMessage {
  id?: string;
  role: MessageRole;
  content: string;
  name?: string;
  toolCallId?: string;
  metadata?: Record<string, unknown>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ProviderToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ConversationRequest {
  model: string;
  systemPrompt?: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  metadata?: Record<string, unknown>;
}

export interface ConversationContext extends ConversationRequest {
  provider: ProviderConfig;
}

export type StreamEvent =
  | {
      type: "text-delta";
      text: string;
    }
  | {
      type: "tool-call";
      toolCall: ProviderToolCall;
    }
  | {
      type: "message-stop";
      stopReason?: string;
    }
  | {
      type: "metadata";
      payload: Record<string, unknown>;
    };

export interface ProviderValidationResult {
  ok: boolean;
  errors: string[];
}

export interface ProviderConfig {
  id: string;
  type: ProviderKind;
  label: string;
  baseUrl: string;
  apiKeyRef?: string;
  model?: string;
  headers?: Record<string, string>;
  managedAuth?: boolean;
}

export interface ProviderAdapter {
  readonly kind: ProviderKind;
  listModels(config: ProviderConfig): Promise<string[]>;
  validateConfig(config: ProviderConfig): Promise<ProviderValidationResult>;
  createConversation(request: ConversationRequest, config: ProviderConfig): ConversationContext;
  streamResponse(
    context: ConversationContext,
    apiKey?: string,
  ): AsyncGenerator<StreamEvent, void, void>;
  normalizeToolCalls(payload: unknown): ProviderToolCall[];
  supportsManagedAuth(): boolean;
}

