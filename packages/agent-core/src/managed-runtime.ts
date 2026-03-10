import { readFile, writeFile } from "node:fs/promises";

import { getAppPaths } from "./app-paths.js";
import {
  DEFAULT_MANAGED_ANTHROPIC_BASE_URL,
  DEFAULT_MANAGED_MODEL,
  MANAGED_MODEL_CATALOG,
  type ManagedModelDefinition,
} from "./constants.js";
import type { AppConfig } from "./types.js";

export interface ManagedRuntimeSettings {
  $schema: string;
  env: Record<string, string>;
  model: string;
  enabledPlugins: Record<string, boolean>;
  catalog: Array<{
    id: string;
    label: string;
    credits: number;
  }>;
  updatedAt: string;
}

const SETTINGS_SCHEMA = "https://json.schemastore.org/claude-code-settings.json";

export async function loadManagedRuntimeSettings(): Promise<ManagedRuntimeSettings> {
  const paths = await getAppPaths();
  try {
    const raw = await readFile(paths.managedRuntimeFile, "utf8");
    if (!raw.trim()) {
      return buildManagedRuntimeSettings();
    }

    const parsed = JSON.parse(raw) as Partial<ManagedRuntimeSettings>;
    return mergeManagedRuntimeSettings(parsed);
  } catch {
    return buildManagedRuntimeSettings();
  }
}

export async function saveManagedRuntimeSettings(settings: ManagedRuntimeSettings): Promise<void> {
  const paths = await getAppPaths();
  await writeFile(paths.managedRuntimeFile, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
}

export async function syncManagedRuntimeSettings(config: AppConfig): Promise<ManagedRuntimeSettings> {
  const current = await loadManagedRuntimeSettings();
  const model = isManagedModel(config.defaultModel) ? config.defaultModel : current.model;
  const merged = mergeManagedRuntimeSettings({
    ...current,
    model,
    updatedAt: new Date().toISOString(),
  });
  await saveManagedRuntimeSettings(merged);
  return merged;
}

export function buildManagedRuntimeSettings(model = DEFAULT_MANAGED_MODEL): ManagedRuntimeSettings {
  const env = buildManagedRuntimeEnv();
  return {
    $schema: SETTINGS_SCHEMA,
    env,
    model: normalizeManagedModelId(model),
    enabledPlugins: {},
    catalog: MANAGED_MODEL_CATALOG.map((entry) => ({
      id: entry.id,
      label: entry.label,
      credits: entry.credits,
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function isManagedModel(modelId: string): boolean {
  return MANAGED_MODEL_CATALOG.some((model) => model.id === modelId);
}

export function getManagedModelCatalog(): readonly ManagedModelDefinition[] {
  return MANAGED_MODEL_CATALOG;
}

function mergeManagedRuntimeSettings(input: Partial<ManagedRuntimeSettings>): ManagedRuntimeSettings {
  const defaults = buildManagedRuntimeSettings();
  return {
    ...defaults,
    ...input,
    env: {
      ...defaults.env,
      ...input.env,
    },
    enabledPlugins: {
      ...defaults.enabledPlugins,
      ...input.enabledPlugins,
    },
    model: normalizeManagedModelId(input.model ?? defaults.model),
    catalog: defaults.catalog,
    updatedAt: input.updatedAt ?? defaults.updatedAt,
  };
}

function normalizeManagedModelId(value: string): string {
  return isManagedModel(value) ? value : DEFAULT_MANAGED_MODEL;
}

function buildManagedRuntimeEnv(): Record<string, string> {
  return {
    ANTHROPIC_BASE_URL: DEFAULT_MANAGED_ANTHROPIC_BASE_URL,
    CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: "1",
    CLAUDE_CODE_EFFORT_LEVEL: "high",
    CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "80",
    CLAUDE_CODE_MAX_OUTPUT_TOKENS: "64000",
    CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS: "100000",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_TELEMETRY: "1",
    DISABLE_ERROR_REPORTING: "1",
    DISABLE_AUTOUPDATER: "1",
    DISABLE_BUG_COMMAND: "1",
    DISABLE_COST_WARNINGS: "1",
    DISABLE_NON_ESSENTIAL_MODEL_CALLS: "1",
    CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: "1",
    BASH_DEFAULT_TIMEOUT_MS: "120000",
    BASH_MAX_TIMEOUT_MS: "600000",
    BASH_MAX_OUTPUT_LENGTH: "100000",
    MAX_THINKING_TOKENS: "31999",
  };
}
