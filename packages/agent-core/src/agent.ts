import { randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";

import type {
  ChatMessage,
  ConversationRequest,
  ProviderAdapter,
  ProviderConfig,
  ProviderToolCall,
} from "@north/provider-layer";
import { ProviderRegistry } from "@north/provider-layer";

import { createAuditEntry, persistAudit } from "./audit.js";
import { loadConfig } from "./config.js";
import { AGENT_NAME, CLI_NAME, MAX_AGENT_TURNS } from "./constants.js";
import { KeychainSecretStore, type SecretStore } from "./secret-store.js";
import { SessionStore } from "./session-store.js";
import { ToolRegistry } from "./tools.js";
import { TrustStore } from "./trust-store.js";
import { inferSessionTitle, WorkspaceScanner } from "./workspace.js";
import { runTargetedVerification } from "./verification.js";
import { resolveEnabledSkills } from "./skills.js";
import type {
  AgentRunOptions,
  AgentRunResult,
  AuditEntry,
  AppConfig,
  SessionMessage,
  StoredSession,
} from "./types.js";

export class AgentRuntime {
  private readonly providerRegistry: ProviderRegistry;
  private readonly sessionStore: SessionStore;
  private readonly toolRegistry: ToolRegistry;
  private readonly scanner: WorkspaceScanner;
  private readonly trustStore: TrustStore;
  private readonly secretStore: SecretStore;

  public constructor(options?: {
    providerRegistry?: ProviderRegistry;
    sessionStore?: SessionStore;
    toolRegistry?: ToolRegistry;
    scanner?: WorkspaceScanner;
    trustStore?: TrustStore;
    secretStore?: SecretStore;
  }) {
    this.providerRegistry = options?.providerRegistry ?? new ProviderRegistry();
    this.sessionStore = options?.sessionStore ?? new SessionStore();
    this.toolRegistry = options?.toolRegistry ?? new ToolRegistry();
    this.scanner = options?.scanner ?? new WorkspaceScanner();
    this.trustStore = options?.trustStore ?? new TrustStore();
    this.secretStore = options?.secretStore ?? new KeychainSecretStore();
  }

  public async runTask(task: string, workspaceRoot: string, options: AgentRunOptions = {}): Promise<AgentRunResult> {
    const config = await loadConfig();
    const normalizedWorkspaceRoot = resolve(workspaceRoot);
    const trusted = await this.trustStore.isTrusted(normalizedWorkspaceRoot);
    if (!trusted) {
      throw new Error(
        `Workspace ${normalizedWorkspaceRoot} is not trusted yet. Trust the workspace through the CLI prompt before running autonomous tasks.`,
      );
    }

    await this.scanner.scan(normalizedWorkspaceRoot);

    const { provider, adapter, apiKey, model } = await this.resolveProvider(config, options.providerId, options.model);
    const session = await this.ensureSession(task, normalizedWorkspaceRoot, provider.id, model, options.sessionId);

    const audits = await this.executeConversationLoop(
      {
        session,
        provider,
        adapter,
        apiKey,
        model,
        task,
        config,
        workspaceRoot: normalizedWorkspaceRoot,
      },
      options,
    );

    const output = latestAssistantOutput(session.messages);
    const changedFiles = audits
      .filter((entry) => entry.tool === "fs" && entry.metadata?.path)
      .map((entry) => String(entry.metadata?.path));
    const verification = await runTargetedVerification(normalizedWorkspaceRoot, changedFiles);
    await this.sessionStore.save(session);
    await this.syncSessionIfEnabled(config, session);
    await this.emitTelemetryIfEnabled(config, {
      commandType: options.sessionId ? "resume" : "run",
      provider: provider.id,
      model,
      workspaceRoot: normalizedWorkspaceRoot,
      toolCount: audits.filter((entry) => entry.tool !== "agent").length,
      verificationAttempted: verification.attempted.length,
      verificationFailed: verification.failed.length,
      result: "success",
    });

    return {
      session,
      output,
      audits,
      verification,
    };
  }

  public async trustWorkspace(workspaceRoot: string): Promise<void> {
    await this.trustStore.trust(resolve(workspaceRoot));
  }

  public async resumeSession(sessionId: string): Promise<StoredSession | null> {
    const local = await this.sessionStore.load(sessionId);
    if (local) {
      return local;
    }

    const config = await loadConfig();
    const remote = await this.loadRemoteSession(config, sessionId);
    if (remote) {
      await this.sessionStore.save(remote);
    }
    return remote;
  }

  public async listSessions(): Promise<StoredSession[]> {
    const local = await this.sessionStore.list();
    const config = await loadConfig();
    const remote = await this.listRemoteSessions(config);
    const merged = new Map<string, StoredSession>();
    for (const session of [...remote, ...local]) {
      merged.set(session.id, session);
    }
    return [...merged.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  private async executeConversationLoop(
    params: {
      session: StoredSession;
      provider: ProviderConfig;
      adapter: ProviderAdapter;
      apiKey: string | undefined;
      model: string;
      task: string;
      config: AppConfig;
      workspaceRoot: string;
    },
    options: AgentRunOptions,
  ) {
    const audits: AuditEntry[] = [];

    if (params.session.messages.length === 0) {
      params.session.messages.push({
        role: "user",
        content: params.task,
      });
    } else if (params.task.trim()) {
      params.session.messages.push({
        role: "user",
        content: params.task,
      });
    }

    for (let turn = 0; turn < MAX_AGENT_TURNS; turn += 1) {
      const context = params.adapter.createConversation(
        this.buildConversationRequest(params.session.messages, params.model, params.config),
        params.provider,
      );

      const pendingToolCalls: ProviderToolCall[] = [];
      let assistantBuffer = "";

      for await (const event of params.adapter.streamResponse(context, params.apiKey)) {
        if (event.type === "text-delta") {
          assistantBuffer += event.text;
          options.streamText?.(event.text);
        }

        if (event.type === "tool-call") {
          pendingToolCalls.push(event.toolCall);
          options.onToolCall?.(event.toolCall.name, event.toolCall.input);
        }
      }

      if (assistantBuffer.trim()) {
        params.session.messages.push({
          role: "assistant",
          content: assistantBuffer,
        });
      }

      if (pendingToolCalls.length === 0) {
        break;
      }

      for (const toolCall of pendingToolCalls) {
        const toolResult = await this.toolRegistry.execute(toolCall.name, toolCall.input, {
          sessionId: params.session.id,
          workspaceRoot: params.workspaceRoot,
          config: params.config,
        });
        audits.push(toolResult.audit);
        options.onToolResult?.(toolCall.name, toolResult);
        params.session.messages.push({
          role: "tool",
          content: toolResult.content,
          name: toolCall.name,
          toolCallId: toolCall.id,
        });
      }
    }

    const sessionAudit = createAuditEntry(
      params.session.id,
      "agent",
      `Completed task in ${basename(params.workspaceRoot)}`,
      true,
      new Date().toISOString(),
      {
        provider: params.provider.id,
        model: params.model,
      },
    );
    audits.push(sessionAudit);
    await persistAudit(sessionAudit);

    params.session.updatedAt = new Date().toISOString();
    return audits;
  }

  private buildConversationRequest(
    messages: SessionMessage[],
    model: string,
    config: AppConfig,
  ): ConversationRequest {
    const mappedMessages: ChatMessage[] = messages.map((message) => ({
      role: message.role,
      content: message.content,
      ...(message.name ? { name: message.name } : {}),
      ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
    }));

    const enabledSkills = resolveEnabledSkills(config.skills.enabled);
    const skillPrompt =
      enabledSkills.length > 0
        ? ` Enabled skills: ${enabledSkills.map((skill) => `${skill.label}: ${skill.promptAddition}`).join(" ")}`
        : "";

    return {
      model,
      systemPrompt: `${buildSystemPrompt()}${skillPrompt}`,
      messages: mappedMessages,
      tools: this.toolRegistry.definitions(config),
      metadata: {
        approvalMode: config.approvalMode,
      },
    };
  }

  private async resolveProvider(
    config: AppConfig,
    providerId?: string,
    requestedModel?: string,
  ): Promise<{
    provider: ProviderConfig;
    adapter: ProviderAdapter;
    apiKey: string | undefined;
    model: string;
  }> {
    const provider = config.providers.find((candidate) => candidate.id === (providerId ?? config.defaultProvider));
    if (!provider) {
      throw new Error(`Unknown provider: ${providerId ?? config.defaultProvider}`);
    }

    const adapter = this.providerRegistry.getAdapter(provider.type);
    const apiKey =
      provider.apiKeyRef && !provider.managedAuth
        ? await this.secretStore.getSecret("providers", provider.apiKeyRef)
        : config.account?.tokenRef
          ? await this.secretStore.getSecret("account", config.account.tokenRef)
          : undefined;

    return {
      provider,
      adapter,
      apiKey: apiKey ?? undefined,
      model: requestedModel ?? provider.model ?? config.defaultModel,
    };
  }

  private async ensureSession(
    task: string,
    workspaceRoot: string,
    providerId: string,
    model: string,
    sessionId?: string,
  ): Promise<StoredSession> {
    if (sessionId) {
      const existing = await this.sessionStore.load(sessionId);
      if (existing) {
        return existing;
      }
    }

    const session: StoredSession = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      workspaceRoot,
      providerId,
      model,
      title: inferSessionTitle(task, workspaceRoot),
      messages: [],
    };
    await this.sessionStore.save(session);
    return session;
  }

  private async syncSessionIfEnabled(config: AppConfig, session: StoredSession): Promise<void> {
    if (!config.sync.enabled || !config.account?.backendUrl || !config.account.tokenRef) {
      return;
    }

    const token = await this.secretStore.getSecret("account", config.account.tokenRef);
    if (!token) {
      return;
    }

    await fetch(`${config.account.backendUrl.replace(/\/+$/, "")}/sessions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(session),
    }).catch(() => undefined);
  }

  private async emitTelemetryIfEnabled(
    config: AppConfig,
    payload: {
      commandType: string;
      provider: string;
      model: string;
      workspaceRoot: string;
      toolCount: number;
      verificationAttempted: number;
      verificationFailed: number;
      result: string;
    },
  ): Promise<void> {
    if (!config.telemetry.enabled) {
      return;
    }

    const backendUrl = config.telemetry.backendUrl ?? config.sync.backendUrl;
    if (!backendUrl) {
      return;
    }

    await fetch(`${backendUrl.replace(/\/+$/, "")}/telemetry`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sentAt: new Date().toISOString(),
        diagnosticsOptIn: config.telemetry.diagnosticsOptIn,
        payload,
      }),
    }).catch(() => undefined);
  }

  private async loadRemoteSession(config: AppConfig, sessionId: string): Promise<StoredSession | null> {
    if (!config.sync.enabled || !config.account?.backendUrl || !config.account.tokenRef) {
      return null;
    }

    const token = await this.secretStore.getSecret("account", config.account.tokenRef);
    if (!token) {
      return null;
    }

    try {
      const response = await fetch(`${config.account.backendUrl.replace(/\/+$/, "")}/sessions/${sessionId}`, {
        headers: {
          authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as StoredSession | { ok: false };
      if ("ok" in payload) {
        return null;
      }

      return payload;
    } catch {
      return null;
    }
  }

  private async listRemoteSessions(config: AppConfig): Promise<StoredSession[]> {
    if (!config.sync.enabled || !config.account?.backendUrl || !config.account.tokenRef) {
      return [];
    }

    const token = await this.secretStore.getSecret("account", config.account.tokenRef);
    if (!token) {
      return [];
    }

    try {
      const response = await fetch(`${config.account.backendUrl.replace(/\/+$/, "")}/sessions`, {
        headers: {
          authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        return [];
      }

      const payload = (await response.json()) as { sessions?: StoredSession[] };
      return payload.sessions ?? [];
    } catch {
      return [];
    }
  }
}

function buildSystemPrompt(): string {
  return [
    `You are ${AGENT_NAME}, the coding agent inside ${CLI_NAME}.`,
    `${CLI_NAME} is optimized for trusted autopilot inside a repository.`,
    "Prefer patch-backed file edits, use targeted verification after changes, and avoid destructive actions.",
    "Use built-in tools when you need repository context, shell execution, git state, web access, HTTP requests, or MCP calls.",
  ].join(" ");
}

function latestAssistantOutput(messages: SessionMessage[]): string {
  return [...messages]
    .reverse()
    .find((message) => message.role === "assistant")
    ?.content ?? "";
}
