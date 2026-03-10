import { readFile, writeFile } from "node:fs/promises";

import type { AppConfig } from "./types.js";
import {
  DEFAULT_BACKEND_URL,
  DEFAULT_LOCAL_BACKEND_URL,
  DEFAULT_MANAGED_MODEL,
  DEFAULT_MANAGED_PROVIDER_LABEL,
  DEFAULT_MANAGED_PROVIDER_ID,
} from "./constants.js";
import { getAppPaths } from "./app-paths.js";
import { isManagedModel, syncManagedRuntimeSettings } from "./managed-runtime.js";

export async function loadConfig(): Promise<AppConfig> {
  const paths = await getAppPaths();
  const raw = await readFile(paths.configFile, "utf8");
  const config = !raw.trim()
    ? buildDefaultConfig()
    : (() => {
        try {
          const parsed = JSON.parse(raw) as Partial<AppConfig>;
          return normalizeConfig(parsed);
        } catch {
          return buildDefaultConfig();
        }
      })();
  await writeFile(paths.configFile, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  await syncManagedRuntimeSettings(config);
  return config;
}

export async function saveConfig(config: AppConfig): Promise<void> {
  const paths = await getAppPaths();
  await writeFile(paths.configFile, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  await syncManagedRuntimeSettings(config);
}

export function buildDefaultConfig(): AppConfig {
  return {
    defaultProvider: DEFAULT_MANAGED_PROVIDER_ID,
    defaultModel: DEFAULT_MANAGED_MODEL,
    approvalMode: "trusted-autopilot",
    telemetry: {
      enabled: true,
      diagnosticsOptIn: false,
      backendUrl: DEFAULT_BACKEND_URL,
    },
    sync: {
      enabled: true,
      backendUrl: DEFAULT_BACKEND_URL,
    },
    skills: {
      enabled: ["patchsmith", "reviewer"],
    },
    ui: {
      theme: {
        id: "north-frost",
        accent: "ice",
        panelStyle: "frost",
      },
      compactMode: false,
      showTips: true,
      defaultPanel: "chat",
    },
    providers: [
      {
        id: DEFAULT_MANAGED_PROVIDER_ID,
        label: DEFAULT_MANAGED_PROVIDER_LABEL,
        type: "managed",
        baseUrl: DEFAULT_BACKEND_URL,
        managedAuth: true,
      },
    ],
    mcpServers: [],
    channel: "npm",
  };
}

export function normalizeConfig(input: Partial<AppConfig>): AppConfig {
  const defaults = buildDefaultConfig();
  const { account: _inputAccount, ...inputWithoutAccount } = input;
  const legacyConfig = looksLikeLegacyManagedConfig(input);
  const providers = (input.providers ?? defaults.providers).map((provider) => {
    if (provider.id !== DEFAULT_MANAGED_PROVIDER_ID || provider.type !== "managed") {
      return provider;
    }

    return {
      ...provider,
      label: DEFAULT_MANAGED_PROVIDER_LABEL,
      baseUrl: normalizeBackendUrl(provider.baseUrl, legacyConfig),
      managedAuth: true,
    };
  });

  const defaultModel = normalizeModelId(input.defaultModel);
  const account = normalizeAccount(input.account, legacyConfig);

  const normalized: AppConfig = {
    ...defaults,
    ...inputWithoutAccount,
    defaultModel,
    telemetry: {
      ...defaults.telemetry,
      ...input.telemetry,
      backendUrl: normalizeBackendUrl(input.telemetry?.backendUrl, legacyConfig),
    },
    sync: {
      ...defaults.sync,
      ...input.sync,
      backendUrl: normalizeBackendUrl(input.sync?.backendUrl, legacyConfig),
    },
    skills: {
      ...defaults.skills,
      ...input.skills,
      enabled: input.skills?.enabled ?? defaults.skills.enabled,
    },
    ui: {
      ...defaults.ui,
      ...input.ui,
      theme: {
        ...defaults.ui.theme,
        ...input.ui?.theme,
      },
    },
    providers,
    mcpServers: input.mcpServers ?? defaults.mcpServers,
  };

  return account ? { ...normalized, account } : normalized;
}

const LEGACY_MODEL_ALIASES: Record<string, string> = {
  "atlas-coder-v1": "claude-sonnet-4.5",
  "atlas-coder-fast-v1": "claude-haiku-4.5",
  "atlas-research-v1": "claude-sonnet-4.5-thinking",
  "claude-sonnet-4-5": "claude-sonnet-4.5",
  "claude-opus-4-6-thinking": "claude-opus-4.6",
};

function normalizeModelId(modelId: string | undefined): string {
  if (!modelId) {
    return DEFAULT_MANAGED_MODEL;
  }

  const migrated = LEGACY_MODEL_ALIASES[modelId] ?? modelId;
  return isManagedModel(migrated) ? migrated : DEFAULT_MANAGED_MODEL;
}

function normalizeBackendUrl(url: string | undefined, allowLegacyMigration: boolean): string {
  if (!url) {
    return DEFAULT_BACKEND_URL;
  }

  if (allowLegacyMigration && isLegacyLocalBackend(url)) {
    return DEFAULT_BACKEND_URL;
  }

  return url;
}

function normalizeAccount(account: AppConfig["account"], allowLegacyMigration: boolean): AppConfig["account"] {
  if (!account) {
    return undefined;
  }

  if (account.userId === "user_demo" || account.email === "demo@north.dev") {
    return undefined;
  }

  return {
    ...account,
    backendUrl: normalizeBackendUrl(account.backendUrl, allowLegacyMigration),
  };
}

function looksLikeLegacyManagedConfig(input: Partial<AppConfig>): boolean {
  if (input.defaultModel && input.defaultModel in LEGACY_MODEL_ALIASES) {
    return true;
  }

  if (input.account?.userId === "user_demo" || input.account?.email === "demo@north.dev") {
    return true;
  }

  return (input.providers ?? []).some(
    (provider) =>
      provider.id === DEFAULT_MANAGED_PROVIDER_ID &&
      provider.type === "managed" &&
      (provider.label === "Atlas Managed" || isLegacyLocalBackend(provider.baseUrl)),
  );
}

function isLegacyLocalBackend(url: string): boolean {
  return url === DEFAULT_LOCAL_BACKEND_URL || /^http:\/\/(127\.0\.0\.1|localhost):8787\/?$/u.test(url);
}
