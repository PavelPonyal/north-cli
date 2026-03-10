export const APP_NAME = "north";
export const APP_VERSION = "0.1.0";
const DEFAULT_BASE_DOMAIN = process.env.NORTH_BASE_DOMAIN ?? "northai.ru";
const DEFAULT_URL_SCHEME = process.env.NORTH_URL_SCHEME ?? "https";

export interface ManagedModelDefinition {
  id: string;
  label: string;
  credits: number;
  summary: string;
}

export const DEFAULT_SITE_URL = process.env.NORTH_SITE_URL ?? `${DEFAULT_URL_SCHEME}://${DEFAULT_BASE_DOMAIN}`;
export const DEFAULT_APP_URL = process.env.NORTH_APP_URL ?? `${DEFAULT_URL_SCHEME}://app.${DEFAULT_BASE_DOMAIN}`;
export const DEFAULT_BACKEND_URL =
  process.env.NORTH_API_URL ?? process.env.NORTH_BACKEND_URL ?? `${DEFAULT_URL_SCHEME}://app.${DEFAULT_BASE_DOMAIN}`;
export const DEFAULT_LOCAL_BACKEND_URL = "http://127.0.0.1:8787";
export const DEFAULT_MANAGED_PROVIDER_ID = "managed";
export const DEFAULT_MANAGED_PROVIDER_LABEL = "North Cloud";
export const DEFAULT_MANAGED_ANTHROPIC_BASE_URL =
  process.env.NORTH_MANAGED_ANTHROPIC_BASE_URL ?? "https://api.kiro.cheap";
export const MANAGED_MODEL_CATALOG: readonly ManagedModelDefinition[] = [
  {
    id: "claude-opus-4.6",
    label: "Claude Opus 4.6",
    credits: 4,
    summary: "Highest-depth managed coding model.",
  },
  {
    id: "claude-haiku-4.5",
    label: "Claude Haiku 4.5",
    credits: 1,
    summary: "Fastest low-cost managed coding model.",
  },
  {
    id: "claude-sonnet-4.5",
    label: "Claude Sonnet 4.5",
    credits: 2,
    summary: "Balanced managed default for daily coding work.",
  },
  {
    id: "claude-sonnet-4.5-thinking",
    label: "Claude Sonnet 4.5 Thinking",
    credits: 3,
    summary: "Higher-effort reasoning mode for harder tasks.",
  },
] as const;
export const DEFAULT_MANAGED_MODEL = "claude-sonnet-4.5";
export const MANAGED_MODEL_COSTS: Record<string, number> = Object.fromEntries(
  MANAGED_MODEL_CATALOG.map((model) => [model.id, model.credits]),
);
export const MAX_AGENT_TURNS = 3;
export const DEFAULT_SHELL_TIMEOUT_MS = 60_000;
export const DEFAULT_HTTP_TIMEOUT_MS = 20_000;
export const AGENT_NAME = "Atlas";
export const CLI_NAME = "north";
export const CLI_PACKAGE_NAME = "north";
