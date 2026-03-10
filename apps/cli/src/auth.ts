import { createServer } from "node:http";

import {
  AGENT_NAME,
  DEFAULT_BACKEND_URL,
  KeychainSecretStore,
  loadConfig,
  saveConfig,
  type AppConfig,
} from "@north/agent-core";
import open from "open";

import { getMachineFingerprintHash } from "./machine.js";

const secretStore = new KeychainSecretStore();

export interface ManagedAuthHooks {
  onStatus?: (message: string) => void;
}

export type ManagedAuthMode = "register" | "login";

export interface ManagedAccountUser {
  id: string;
  email: string;
  nickname?: string;
  plan: string;
  trialTokensTotal?: number;
  trialTokensRemaining?: number;
  trialGranted?: boolean;
}

export interface ManagedBillingStatus {
  active: boolean;
  plan: string;
  nickname?: string;
  usage: {
    remainingTrialTokens: number;
    totalTrialTokens: number;
    trialGranted: boolean;
    modelCosts: Record<string, number>;
  };
}

export async function handleManagedLogin(
  backendOverride?: string,
  forceDevice = false,
  hooks: ManagedAuthHooks = {},
  mode: ManagedAuthMode = "register",
): Promise<ManagedAccountUser> {
  const emit = hooks.onStatus ?? (() => undefined);
  const config = await loadConfig();
  const backendUrl = backendOverride ?? config.sync.backendUrl ?? DEFAULT_BACKEND_URL;
  const authBaseUrls = buildManagedAuthBaseUrls(backendUrl);
  const machineFingerprintHash = await getMachineFingerprintHash();

  emit(`Starting North login against ${backendUrl}.`);
  emit("A machine fingerprint hash will be used to validate trial eligibility.");

  if (!forceDevice) {
    try {
      const browserFlow = await tryBrowserLogin(authBaseUrls, emit, machineFingerprintHash, mode);
      await storeManagedAccount(config, backendUrl, browserFlow.accessToken, browserFlow.user);
      emit(`Logged in to North as ${browserFlow.user.email}.`);
      return browserFlow.user;
    } catch (error) {
      emit(`Browser login failed, falling back to device flow: ${formatNetworkError(error)}`);
    }
  } else {
    emit("Skipping browser login and using device flow.");
  }

  const { payload, authBaseUrl } = await fetchManagedAuthJson<{
    deviceCode: string;
    userCode: string;
    verificationUrl: string;
    interval: number;
  }>(
    authBaseUrls,
    "/auth/device/start",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        machineFingerprintHash,
      }),
    },
    emit,
  );

  emit(`Open ${payload.verificationUrl} and approve code ${payload.userCode}.`);
  await open(payload.verificationUrl).catch(() => undefined);
  emit("Waiting for device approval in the browser.");

  while (true) {
    await sleep(payload.interval * 1000);
    const { payload: status } = await fetchManagedAuthJson<
      | { status: "pending" }
      | { status: "not_found" }
      | { status: "approved"; accessToken: string; user: ManagedAccountUser }
    >(
      [authBaseUrl],
      `/auth/device/status?device_code=${encodeURIComponent(payload.deviceCode)}`,
      undefined,
      emit,
    );

    if (status.status === "pending") {
      continue;
    }

    if (status.status === "not_found") {
      throw new Error("device login expired or was not found");
    }

    await storeManagedAccount(config, backendUrl, status.accessToken, status.user);
    emit(`Logged in to North as ${status.user.email}.`);
    return status.user;
  }
}

export async function handleManagedLogout(hooks: ManagedAuthHooks = {}): Promise<boolean> {
  const emit = hooks.onStatus ?? (() => undefined);
  const config = await loadConfig();
  if (!config.account?.tokenRef) {
    emit("No managed account is configured.");
    return false;
  }

  const token = await secretStore.getSecret("account", config.account.tokenRef);
  await fetch(`${config.account.backendUrl.replace(/\/+$/, "")}/auth/logout`, {
    method: "POST",
    headers: token
      ? {
          authorization: `Bearer ${token}`,
        }
      : {},
  }).catch(() => undefined);

  await secretStore.deleteSecret("account", config.account.tokenRef);
  const { account: _account, ...rest } = config;
  const updated: AppConfig = { ...rest };
  await saveConfig(updated);
  emit("Logged out.");
  return true;
}

export async function fetchManagedBillingStatus(backendOverride?: string): Promise<ManagedBillingStatus | null> {
  const config = await loadConfig();
  return fetchManagedBillingStatusFromConfig(config, backendOverride);
}

export async function syncManagedBillingStatus(backendOverride?: string): Promise<ManagedBillingStatus | null> {
  const config = await loadConfig();
  const billing = await fetchManagedBillingStatusFromConfig(config, backendOverride);
  if (!billing || !config.account) {
    return billing;
  }

  const updated: AppConfig = {
    ...config,
    account: {
      ...config.account,
      ...(billing.nickname ? { nickname: billing.nickname } : {}),
      plan: billing.plan,
      trialTokensTotal: billing.usage.totalTrialTokens,
      trialTokensRemaining: billing.usage.remainingTrialTokens,
      trialGranted: billing.usage.trialGranted,
    },
  };
  await saveConfig(updated);
  return billing;
}

async function tryBrowserLogin(
  authBaseUrls: string[],
  emit: (message: string) => void,
  machineFingerprintHash: string,
  mode: ManagedAuthMode,
) {
  const server = createServer();
  const codePromise = new Promise<string>((resolvePromise, rejectPromise) => {
    server.on("request", (request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const code = url.searchParams.get("code");
      if (!code) {
        response.statusCode = 400;
        response.end("Missing code");
        rejectPromise(new Error("missing auth code"));
        return;
      }

      response.statusCode = 200;
      response.end(`North login completed. ${AGENT_NAME} is ready in the terminal.`);
      resolvePromise(code);
    });
  });

  await new Promise<void>((resolvePromise) => {
    server.listen(0, "127.0.0.1", () => resolvePromise());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("failed to open localhost callback");
  }

  const redirectUri = `http://127.0.0.1:${address.port}/callback`;
  const authBaseUrl = authBaseUrls.at(-1) ?? authBaseUrls[0] ?? DEFAULT_BACKEND_URL;
  const authUrl =
    `${authBaseUrl.replace(/\/+$/, "")}/auth/start?redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&machine_fingerprint=${encodeURIComponent(machineFingerprintHash)}` +
    `&mode=${encodeURIComponent(mode)}`;
  emit(`Opening browser login at ${authUrl}`);
  emit(`Waiting for approval on ${redirectUri}`);
  emit("If the browser does not open, copy the URL above into your browser.");
  await open(authUrl);

  const code = await Promise.race([
    codePromise,
    new Promise<string>((_, rejectPromise) => {
      setTimeout(() => rejectPromise(new Error("login timed out")), 120_000);
    }),
  ]);
  server.close();

  const { payload: tokenPayload } = await fetchManagedAuthJson<
    | { ok: true; accessToken: string; user: ManagedAccountUser }
    | { ok: false; error: string }
  >(
    [authBaseUrl],
    "/auth/token",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({ code }),
    },
    emit,
  );
  if (!tokenPayload.ok) {
    throw new Error(tokenPayload.error);
  }

  return tokenPayload;
}

async function fetchManagedAuthJson<T>(
  baseUrls: string[],
  path: string,
  init?: RequestInit,
  emit?: (message: string) => void,
): Promise<{ payload: T; authBaseUrl: string }> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const candidates = Array.from(new Set(baseUrls.map((value) => value.replace(/\/+$/, "")).filter(Boolean)));
  const failures: string[] = [];

  for (const baseUrl of candidates) {
    const targetUrl = `${baseUrl}${normalizedPath}`;
    try {
      const response = await fetch(targetUrl, init);
      if (!response.ok) {
        const responseText = await response.text();
        throw new Error(`Auth request failed (${response.status}) at ${targetUrl}: ${responseText}`);
      }

      return {
        payload: (await response.json()) as T,
        authBaseUrl: baseUrl,
      };
    } catch (error) {
      const formattedError = formatNetworkError(error);
      failures.push(`${targetUrl}: ${formattedError}`);
      if (emit && candidates.length > 1 && baseUrl !== candidates.at(-1)) {
        emit(`Auth endpoint ${targetUrl} failed, retrying with the next North auth origin.`);
      }
    }
  }

  throw new Error(failures.join(" | "));
}

export function buildManagedAuthBaseUrls(backendUrl: string): string[] {
  const normalizedBackendUrl = backendUrl.replace(/\/+$/, "");
  const candidates = [normalizedBackendUrl];

  try {
    const parsedUrl = new URL(normalizedBackendUrl);
    if (parsedUrl.hostname.startsWith("api.")) {
      candidates.push(`${parsedUrl.protocol}//${parsedUrl.hostname.slice(4)}`);
    }
  } catch {
    return candidates;
  }

  return Array.from(new Set(candidates));
}

export function formatNetworkError(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }

  const cause = error.cause;
  if (cause instanceof Error) {
    return `${error.message}: ${cause.message}`;
  }

  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") {
    return `${error.message}: ${cause.message}`;
  }

  return error.message;
}

async function fetchManagedBillingStatusFromConfig(
  config: AppConfig,
  backendOverride?: string,
): Promise<ManagedBillingStatus | null> {
  const account = config.account;
  if (!account?.tokenRef) {
    return null;
  }

  const token = await secretStore.getSecret("account", account.tokenRef);
  if (!token) {
    return null;
  }

  const backendUrl = backendOverride ?? account.backendUrl ?? config.sync.backendUrl ?? DEFAULT_BACKEND_URL;
  const response = await fetch(`${backendUrl.replace(/\/+$/, "")}/billing/status`, {
    headers: {
      authorization: `Bearer ${token}`,
    },
  });

  if (response.status === 401) {
    throw new Error("Managed session expired. Run \"north login\" again.");
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch billing status (${response.status}).`);
  }

  return (await response.json()) as ManagedBillingStatus;
}

async function storeManagedAccount(
  config: AppConfig,
  backendUrl: string,
  accessToken: string,
  user: ManagedAccountUser,
) {
  const tokenRef = "managed-default-token";
  await secretStore.setSecret("account", tokenRef, accessToken);
  const updated: AppConfig = {
    ...config,
    account: {
      userId: user.id,
      email: user.email,
      ...(user.nickname ? { nickname: user.nickname } : {}),
      plan: user.plan,
      ...(typeof user.trialTokensTotal === "number" ? { trialTokensTotal: user.trialTokensTotal } : {}),
      ...(typeof user.trialTokensRemaining === "number"
        ? { trialTokensRemaining: user.trialTokensRemaining }
        : {}),
      ...(typeof user.trialGranted === "boolean" ? { trialGranted: user.trialGranted } : {}),
      backendUrl,
      tokenRef,
    },
    sync: {
      ...config.sync,
      backendUrl,
      enabled: true,
    },
  };
  await saveConfig(updated);
}

async function sleep(ms: number) {
  await new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}
