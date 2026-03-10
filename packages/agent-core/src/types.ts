import type { ProviderConfig, ToolDefinition } from "@north/provider-layer";

export type ApprovalMode = "trusted-autopilot";

export interface AccountConfig {
  userId: string;
  email: string;
  nickname?: string;
  plan: string;
  trialTokensTotal?: number;
  trialTokensRemaining?: number;
  trialGranted?: boolean;
  backendUrl: string;
  tokenRef?: string;
}

export interface TelemetryConfig {
  enabled: boolean;
  diagnosticsOptIn: boolean;
  backendUrl?: string;
}

export interface SyncConfig {
  enabled: boolean;
  backendUrl: string;
}

export interface SkillDefinition {
  id: string;
  label: string;
  description: string;
  promptAddition: string;
}

export interface SkillsConfig {
  enabled: string[];
}

export interface ThemeConfig {
  id: string;
  accent: string;
  panelStyle: "frost" | "clean";
}

export interface UiConfig {
  theme: ThemeConfig;
  compactMode: boolean;
  showTips: boolean;
  defaultPanel: "chat" | "providers" | "models" | "skills" | "sessions" | "help";
}

export interface InstallManifest {
  channel: "linked-workspace" | "npm" | "standalone";
  installedAt: string;
  binaryName: string;
  packageName?: string;
  packageVersion?: string;
  packageSpecifier?: string;
  sourcePath?: string;
  executablePath?: string;
  updateCommand?: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  enabled: boolean;
}

export interface AppConfig {
  account?: AccountConfig;
  defaultProvider: string;
  defaultModel: string;
  approvalMode: ApprovalMode;
  telemetry: TelemetryConfig;
  sync: SyncConfig;
  skills: SkillsConfig;
  ui: UiConfig;
  providers: ProviderConfig[];
  mcpServers: McpServerConfig[];
  channel: "npm" | "standalone";
}

export interface AuditEntry {
  id: string;
  sessionId: string;
  tool: string;
  action?: string;
  startedAt: string;
  endedAt: string;
  ok: boolean;
  summary: string;
  metadata?: Record<string, unknown>;
}

export interface ToolExecutionContext {
  sessionId: string;
  workspaceRoot: string;
  config: AppConfig;
}

export interface ToolExecutionResult {
  ok: boolean;
  content: string;
  data?: unknown;
  audit: AuditEntry;
}

export interface ToolContract {
  name: string;
  description: string;
  inputSchema: ToolDefinition["inputSchema"];
  execute(input: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolExecutionResult>;
}

export interface SessionMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  toolCallId?: string;
}

export interface StoredSession {
  id: string;
  createdAt: string;
  updatedAt: string;
  workspaceRoot: string;
  providerId: string;
  model: string;
  title: string;
  messages: SessionMessage[];
}

export interface AgentRunOptions {
  sessionId?: string;
  providerId?: string;
  model?: string;
  streamText?: (chunk: string) => void;
  onToolCall?: (name: string, input: Record<string, unknown>) => void;
  onToolResult?: (name: string, result: ToolExecutionResult) => void;
}

export interface AgentRunResult {
  session: StoredSession;
  output: string;
  audits: AuditEntry[];
  verification: VerificationSummary;
}

export interface VerificationCommand {
  command: string;
  source: string;
}

export interface VerificationSummary {
  attempted: VerificationCommand[];
  succeeded: VerificationCommand[];
  failed: Array<VerificationCommand & { error: string }>;
}
