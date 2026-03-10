import { randomUUID } from "node:crypto";

import cors from "@fastify/cors";
import Fastify from "fastify";
import { buildAuthUrl, buildSiteUrl, normalizeSiteLocale, renderBrandCssVariables, siteContent, type SiteLocale } from "@north/site-shared";

import { AuthError, CloudDatabase, MODEL_TOKEN_COSTS, TRIAL_TOKEN_TOTAL } from "./db.js";
import { buildManagedUpstreamUrl } from "./managed-upstream.js";

const app = Fastify({
  logger: {
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.x-api-key",
        "request.headers.authorization",
        "request.headers.x-api-key",
        "headers.authorization",
        "headers.x-api-key",
      ],
      remove: true,
    },
  },
});

const database = new CloudDatabase();

const DEFAULT_PORT = Number(process.env.PORT ?? 8787);
const DEFAULT_HOST = process.env.HOST ?? "127.0.0.1";
const DEFAULT_BASE_DOMAIN = process.env.NORTH_BASE_DOMAIN ?? "northai.ru";
const DEFAULT_URL_SCHEME = process.env.NORTH_URL_SCHEME ?? "https";
const PUBLIC_SITE_URL = process.env.NORTH_SITE_URL ?? `${DEFAULT_URL_SCHEME}://${DEFAULT_BASE_DOMAIN}`;
const PUBLIC_APP_URL = process.env.NORTH_APP_URL ?? `${DEFAULT_URL_SCHEME}://app.${DEFAULT_BASE_DOMAIN}`;
const PUBLIC_API_URL =
  process.env.NORTH_API_URL ?? process.env.NORTH_BACKEND_URL ?? `${DEFAULT_URL_SCHEME}://api.${DEFAULT_BASE_DOMAIN}`;
const MANAGED_UPSTREAM_BASE_URL = process.env.NORTH_MANAGED_ANTHROPIC_BASE_URL ?? "https://api.kiro.cheap";
const MANAGED_UPSTREAM_API_KEY =
  process.env.NORTH_MANAGED_ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_API_KEY ?? "";
const MANAGED_MAX_OUTPUT_TOKENS = Number(process.env.NORTH_MANAGED_MAX_OUTPUT_TOKENS ?? 64_000);
const MANAGED_UPSTREAM_TIMEOUT_MS = Number(process.env.NORTH_MANAGED_UPSTREAM_TIMEOUT_MS ?? 180_000);
const NORTH_FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%23ffffff'/%3E%3Cstop offset='0.5' stop-color='%238fd7ff'/%3E%3Cstop offset='1' stop-color='%230d6db4'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx='32' cy='32' r='24' fill='url(%23g)'/%3E%3C/svg%3E";
const ALLOWED_CORS_ORIGINS = buildAllowedCorsOrigins(
  process.env.NORTH_CORS_ORIGINS,
  PUBLIC_SITE_URL,
  PUBLIC_APP_URL,
  PUBLIC_API_URL,
);

const authCodes = new Map<string, { userId: string; createdAt: string }>();
const deviceCodes = new Map<
  string,
  {
    userCode: string;
    machineFingerprintHash?: string;
    approvedUserId?: string;
    createdAt: string;
  }
>();

await app.register(cors, {
  origin: (origin, callback) => {
    if (!origin || ALLOWED_CORS_ORIGINS.has(normalizeOrigin(origin))) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS.`), false);
  },
});

// Monitoring middleware - log all requests
app.addHook("onRequest", async (request) => {
  database.logMonitoringEvent("http_request", "info", `${request.method} ${request.url}`, {
    method: request.method,
    url: request.url,
    ip: request.ip,
  });
});

// Monitoring middleware - log errors
app.addHook("onError", async (request, reply, error) => {
  database.logMonitoringEvent("http_error", "error", error.message, {
    method: request.method,
    url: request.url,
    statusCode: reply.statusCode,
    error: error.message,
    stack: error.stack,
  });
});

app.get("/health", async () => ({
  ok: true,
  service: "north-cloud-backend",
  bind: {
    host: DEFAULT_HOST,
    port: DEFAULT_PORT,
  },
  public: {
    siteUrl: PUBLIC_SITE_URL,
    appUrl: PUBLIC_APP_URL,
    apiUrl: PUBLIC_API_URL,
  },
}));

app.get("/", async (request, reply) => {
  const host = normalizeHostHeader(request.headers.host);
  const locale = normalizeSiteLocale(String((request.query as { lang?: string }).lang ?? ""));
  if (host.startsWith("api.")) {
    return {
      ok: true,
      service: "north-cloud-backend",
      appUrl: PUBLIC_APP_URL,
      siteUrl: PUBLIC_SITE_URL,
      docsUrl: `https://docs.${DEFAULT_BASE_DOMAIN}`,
    };
  }

  return reply.type("text/html").send(
    renderFallbackLandingPage({
      locale,
      siteUrl: PUBLIC_SITE_URL,
      appUrl: PUBLIC_APP_URL,
      apiUrl: PUBLIC_API_URL,
    }),
  );
});

app.get("/signup", async (request, reply) => {
  const locale = normalizeSiteLocale(String((request.query as { lang?: string }).lang ?? ""));
  reply.redirect(buildAuthUrl(PUBLIC_APP_URL, locale, "register"));
});

app.get("/signin", async (request, reply) => {
  const locale = normalizeSiteLocale(String((request.query as { lang?: string }).lang ?? ""));
  reply.redirect(buildAuthUrl(PUBLIC_APP_URL, locale, "login"));
});

app.get("/models", async () => ({
  models: database.listModels(),
}));

app.get("/monitoring/health", async () => {
  const recentErrors = database.getRecentErrors(10);
  const hasRecentCriticalErrors = recentErrors.some((e: any) => e.severity === "critical");

  return {
    ok: !hasRecentCriticalErrors,
    status: hasRecentCriticalErrors ? "degraded" : "healthy",
    timestamp: new Date().toISOString(),
    recentErrorCount: recentErrors.length,
  };
});

app.get("/monitoring/metrics", async (request) => {
  const query = request.query as { since?: string };
  const metrics = database.getMonitoringMetrics(query.since);

  return {
    metrics,
    timestamp: new Date().toISOString(),
  };
});

app.get("/monitoring/errors", async (request) => {
  const query = request.query as { limit?: string };
  const limit = query.limit ? Number(query.limit) : 50;
  const errors = database.getRecentErrors(limit);

  return {
    errors,
    count: errors.length,
    timestamp: new Date().toISOString(),
  };
});

app.get("/billing/status", async (request, reply) => {
  const user = requireUser(request.headers.authorization, reply);
  if (!user) {
    return reply;
  }

  return {
    active: true,
    plan: user.plan,
    nickname: user.nickname,
    usage: database.getBillingStatus(user.id),
  };
});

app.get("/billing/history", async (request, reply) => {
  const user = requireUser(request.headers.authorization, reply);
  if (!user) {
    return reply;
  }

  const query = request.query as { limit?: string };
  const limit = query.limit ? Number(query.limit) : 100;
  const history = database.getBillingHistory(user.id, limit);

  return {
    history,
    count: history.length,
  };
});

app.get("/auth/start", async (request, reply) => {
  const query = request.query as {
    redirect_uri?: string;
    machine_fingerprint?: string;
    mode?: string;
    lang?: string;
  };
  reply.type("text/html").send(
    renderNorthAuthPage({
      redirectUri: String(query.redirect_uri ?? ""),
      machineFingerprintHash: String(query.machine_fingerprint ?? ""),
      locale: normalizeSiteLocale(String(query.lang ?? "")),
      mode: query.mode === "login" ? "login" : "register",
    }),
  );
});

app.post("/auth/register", async (request, reply) => {
  try {
    const body = request.body as {
      email?: string;
      password?: string;
      nickname?: string;
      machineFingerprintHash?: string;
      redirectUri?: string;
      deviceCode?: string;
    };

    const deviceRecord = body.deviceCode ? deviceCodes.get(body.deviceCode) : undefined;
    const registrationInput: {
      email: string;
      password: string;
      nickname: string;
      machineFingerprintHash?: string;
    } = {
      email: String(body.email ?? ""),
      password: String(body.password ?? ""),
      nickname: String(body.nickname ?? ""),
    };
    const machineFingerprintHash = String(body.machineFingerprintHash ?? "").trim() || deviceRecord?.machineFingerprintHash;
    if (machineFingerprintHash) {
      registrationInput.machineFingerprintHash = machineFingerprintHash;
    }

    const user = database.registerUser(registrationInput);

    return completeManagedAuth(user.id, {
      ...(body.redirectUri ? { redirectUri: body.redirectUri } : {}),
      ...(body.deviceCode ? { deviceCode: body.deviceCode } : {}),
    });
  } catch (error) {
    return sendAuthError(reply, error);
  }
});

app.post("/auth/login/password", async (request, reply) => {
  try {
    const body = request.body as {
      email?: string;
      password?: string;
      redirectUri?: string;
      deviceCode?: string;
    };
    const user = database.authenticateUser(String(body.email ?? ""), String(body.password ?? ""));
    return completeManagedAuth(user.id, {
      ...(body.redirectUri ? { redirectUri: body.redirectUri } : {}),
      ...(body.deviceCode ? { deviceCode: body.deviceCode } : {}),
    });
  } catch (error) {
    return sendAuthError(reply, error);
  }
});

app.post("/auth/token", async (request) => {
  const body = request.body as { code?: string };
  const code = String(body.code ?? "");
  const record = authCodes.get(code);
  if (!record) {
    return {
      ok: false,
      error: "invalid_code",
    };
  }

  authCodes.delete(code);
  const accessToken = database.issueAccessToken(record.userId);
  return {
    ok: true,
    accessToken,
    user: database.getUserById(record.userId),
  };
});

app.post("/auth/device/start", async (request) => {
  const body = request.body as {
    machineFingerprintHash?: string;
    lang?: string;
  };
  const locale = normalizeSiteLocale(String(body.lang ?? ""));
  const deviceCode = `dc_${randomUUID()}`;
  const userCode = randomUUID().slice(0, 6).toUpperCase();
  deviceCodes.set(deviceCode, {
    userCode,
    ...(String(body.machineFingerprintHash ?? "").trim()
      ? { machineFingerprintHash: String(body.machineFingerprintHash ?? "").trim() }
      : {}),
    createdAt: new Date().toISOString(),
  });

  return {
    deviceCode,
    userCode,
    verificationUrl:
      `${PUBLIC_APP_URL.replace(/\/+$/, "")}/auth/device/verify?device_code=${encodeURIComponent(deviceCode)}` +
      `&user_code=${encodeURIComponent(userCode)}&lang=${encodeURIComponent(locale)}`,
    interval: 2,
  };
});

app.get("/auth/device/verify", async (request, reply) => {
  const query = request.query as {
    device_code?: string;
    user_code?: string;
    mode?: string;
    lang?: string;
  };
  const locale = normalizeSiteLocale(String(query.lang ?? ""));
  const deviceCode = String(query.device_code ?? "");
  const record = deviceCodes.get(deviceCode);
  if (!record || record.userCode !== String(query.user_code ?? "")) {
    reply.code(404);
    return reply.type("text/html").send(renderSimpleErrorPage(locale, siteContent[locale].auth.invalidDeviceCode));
  }

  return reply.type("text/html").send(
    renderNorthAuthPage({
      deviceCode,
      userCode: record.userCode,
      locale,
      ...(record.machineFingerprintHash ? { machineFingerprintHash: record.machineFingerprintHash } : {}),
      mode: query.mode === "login" ? "login" : "register",
    }),
  );
});

app.get("/auth/device/status", async (request) => {
  const deviceCode = String((request.query as { device_code?: string }).device_code ?? "");
  const record = deviceCodes.get(deviceCode);
  if (!record) {
    return {
      status: "not_found",
    };
  }

  if (!record.approvedUserId) {
    return {
      status: "pending",
    };
  }

  const accessToken = database.issueAccessToken(record.approvedUserId);
  const user = database.getUserById(record.approvedUserId);
  deviceCodes.delete(deviceCode);

  return {
    status: "approved",
    accessToken,
    user,
  };
});

app.post("/auth/logout", async (request) => {
  const token = extractBearer(request.headers.authorization);
  if (token) {
    database.revokeAccessToken(token);
  }

  return {
    ok: true,
  };
});

app.get("/sessions", async (request, reply) => {
  const user = requireUser(request.headers.authorization, reply);
  if (!user) {
    return reply;
  }

  return {
    sessions: database.listSessions(user.id),
  };
});

app.get("/sessions/:id", async (request, reply) => {
  const user = requireUser(request.headers.authorization, reply);
  if (!user) {
    return reply;
  }

  const session = database.getSession(user.id, (request.params as { id: string }).id);
  return session ?? {
    ok: false,
    error: "not_found",
  };
});

app.post("/sessions", async (request, reply) => {
  const user = requireUser(request.headers.authorization, reply);
  if (!user) {
    return reply;
  }

  const session = request.body as { id?: string; updatedAt?: string };
  if (!session.id) {
    reply.code(400);
    return {
      ok: false,
      error: "missing_session_id",
    };
  }

  database.saveSession(user.id, session as { id: string; updatedAt?: string });
  return {
    ok: true,
  };
});

app.post("/telemetry", async (request) => {
  const user = resolveUser(request.headers.authorization);
  database.storeTelemetry(user?.id ?? null, {
    at: new Date().toISOString(),
    payload: request.body,
  });
  return {
    ok: true,
  };
});

app.get("/updates/latest", async () => ({
  version: "0.1.0",
  notes: [
    "North now supports email and password onboarding with nickname-based accounts.",
    `Managed pricing now maps credits by model: Haiku 4.5 = 1, Sonnet 4.5 = 2, Sonnet 4.5 Thinking = 3, Opus 4.6 = 4.`,
  ],
  npm: {
    latest: "0.1.0",
    installCommand: "npm install -g north",
  },
}));

app.get("/gateway/search", async (request) => {
  const query = String((request.query as { q?: string }).q ?? "");
  return {
    query,
    results: [
      {
        title: `Search support for "${query}" is wired to the hosted backend.`,
        url: "https://docs.northai.ru/search",
        snippet: "Replace this mock result list with a real search provider in production.",
      },
      {
        title: "Managed search result 2",
        url: "https://docs.northai.ru/search/providers",
        snippet: "The CLI can consume JSON from this endpoint today.",
      },
    ],
  };
});

app.post("/gateway/chat", async (request, reply) => {
  const user = requireUser(request.headers.authorization, reply);
  if (!user) {
    return;
  }

  const payload = request.body as {
    model?: string;
    systemPrompt?: string;
    messages?: Array<{ role: string; content: string; name?: string; toolCallId?: string }>;
    tools?: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>;
  };

  // Validate required fields
  if (!payload.messages) {
    reply.code(400);
    return {
      ok: false,
      error: "missing_required_field",
      message: "messages field is required",
    };
  }

  // Validate messages array is not empty
  if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
    reply.code(400);
    return {
      ok: false,
      error: "invalid_messages",
      message: "messages must be a non-empty array",
    };
  }

  const model = String(payload.model ?? "claude-sonnet-4.5");
  
  // Validate model is supported
  if (!MODEL_TOKEN_COSTS[model]) {
    reply.code(400);
    return {
      ok: false,
      error: "invalid_model",
      message: `Model "${model}" is not supported. Supported models: ${Object.keys(MODEL_TOKEN_COSTS).join(", ")}`,
    };
  }

  const cost = MODEL_TOKEN_COSTS[model];
  if (user.plan !== "pro" && user.trialTokensRemaining < cost) {
    reply.code(402);
    return {
      ok: false,
      error: "insufficient_trial_tokens",
      usage: {
        ...database.getBillingStatus(user.id),
        attemptedModel: model,
        cost,
      },
    };
  }

  if (MANAGED_UPSTREAM_API_KEY) {
    let upstreamResponse: Response;
    try {
      upstreamResponse = await fetch(buildManagedUpstreamUrl(MANAGED_UPSTREAM_BASE_URL, "messages"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01",
          "x-api-key": MANAGED_UPSTREAM_API_KEY,
        },
        body: JSON.stringify({
          model,
          system: payload.systemPrompt ?? "",
          messages: toManagedAnthropicMessages(payload.messages ?? []),
          tools: toManagedAnthropicTools(payload.tools ?? []),
          max_tokens: MANAGED_MAX_OUTPUT_TOKENS,
          stream: true,
        }),
        signal: AbortSignal.timeout(MANAGED_UPSTREAM_TIMEOUT_MS),
      });
    } catch (error) {
      reply.code(502);
      return {
        ok: false,
        error: "managed_upstream_unreachable",
        message: error instanceof Error ? error.message : String(error),
      };
    }

    if (!upstreamResponse.ok) {
      const text = await upstreamResponse.text();
      reply.code(502);
      return {
        ok: false,
        error: "managed_upstream_error",
        message: truncateText(text, 1200),
      };
    }

    const usage = database.consumeManagedModelTokens(user.id, model);
    if (!usage.ok) {
      reply.code(402);
      return {
        ok: false,
        error: "insufficient_trial_tokens",
        usage: {
          ...database.getBillingStatus(user.id),
          attemptedModel: model,
          cost: usage.cost,
        },
      };
    }

    startManagedEventStream(reply, usage, model);
    await proxyManagedAnthropicStream(reply, upstreamResponse);
    return;
  }

  const usage = database.consumeManagedModelTokens(user.id, model);
  if (!usage.ok) {
    reply.code(402);
    return {
      ok: false,
      error: "insufficient_trial_tokens",
      usage: {
        ...database.getBillingStatus(user.id),
        attemptedModel: model,
        cost: usage.cost,
      },
    };
  }

  startManagedEventStream(reply, usage, model);

  const events = buildManagedEvents(payload.messages ?? [], model);
  for (const event of events) {
    reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
  }
  reply.raw.write("data: [DONE]\n\n");
  reply.raw.end();
});

await app.listen({
  port: DEFAULT_PORT,
  host: DEFAULT_HOST,
});

// Cleanup old monitoring events daily
setInterval(() => {
  try {
    const deleted = database.cleanupOldMonitoringEvents(30);
    app.log.info(`Cleaned up ${deleted} old monitoring events`);
  } catch (error) {
    app.log.error(`Failed to cleanup monitoring events: ${error instanceof Error ? error.message : String(error)}`);
  }
}, 24 * 60 * 60 * 1000); // Run every 24 hours

function completeManagedAuth(
  userId: string,
  options: {
    redirectUri?: string;
    deviceCode?: string;
  },
) {
  const user = database.getUserById(userId);
  if (options.deviceCode) {
    const record = deviceCodes.get(options.deviceCode);
    if (!record) {
      throw new AuthError("Device code is invalid.", 404);
    }

    record.approvedUserId = userId;
    return {
      ok: true,
      user,
      message: `Device login approved for ${user.email}. Return to the terminal.`,
    };
  }

  if (options.redirectUri) {
    const code = randomUUID();
    authCodes.set(code, {
      userId,
      createdAt: new Date().toISOString(),
    });
    return {
      ok: true,
      user,
      redirectTo: appendQuery(options.redirectUri, "code", code),
    };
  }

  const accessToken = database.issueAccessToken(userId);
  return {
    ok: true,
    accessToken,
    user,
  };
}

function resolveUser(authorization?: string) {
  const token = extractBearer(authorization);
  return token ? database.resolveUserByAccessToken(token) : null;
}

function requireUser(authorization: string | undefined, reply: { code: (statusCode: number) => unknown }) {
  const user = resolveUser(authorization);
  if (user) {
    return user;
  }

  reply.code(401);
  return null;
}

function extractBearer(authorization?: string): string | null {
  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }

  return authorization.slice("Bearer ".length);
}

function appendQuery(url: string, key: string, value: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

function sendAuthError(reply: { code: (statusCode: number) => unknown }, error: unknown) {
  const authError = error instanceof AuthError ? error : new AuthError(error instanceof Error ? error.message : String(error));
  reply.code(authError.statusCode);
  return {
    ok: false,
    error: authError.message,
  };
}

function renderLandingPage(options: {
  siteUrl: string;
  appUrl: string;
  apiUrl: string;
}) {
  const docsUrl = `https://docs.${DEFAULT_BASE_DOMAIN}`;
  const downloadUrl = `https://dl.${DEFAULT_BASE_DOMAIN}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>North AI</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #02070f;
        --panel: rgba(8, 17, 31, 0.88);
        --panel-alt: rgba(10, 22, 43, 0.9);
        --border: rgba(126, 200, 255, 0.28);
        --text: #eef8ff;
        --muted: #9db4c8;
        --accent: #62c0ff;
        --accent-soft: #d4f2ff;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background:
          radial-gradient(circle at top left, rgba(98, 192, 255, 0.18), transparent 30%),
          radial-gradient(circle at 80% 20%, rgba(212, 242, 255, 0.12), transparent 28%),
          linear-gradient(180deg, #01050b 0%, #05101d 100%);
        color: var(--text);
        font-family: "Segoe UI", "Inter", sans-serif;
      }
      a { color: inherit; text-decoration: none; }
      .shell {
        width: min(1180px, calc(100% - 32px));
        margin: 22px auto 40px;
      }
      .nav, .hero, .grid, .footer {
        border: 1px solid var(--border);
        background: var(--panel);
      }
      .nav {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 14px 18px;
      }
      .brand {
        display: flex;
        gap: 10px;
        align-items: center;
        font-weight: 600;
      }
      .mark {
        width: 12px;
        height: 12px;
        border-radius: 999px;
        background: linear-gradient(135deg, #f8fdff, #67c4ff);
        box-shadow: 0 0 18px rgba(98, 192, 255, 0.45);
      }
      .nav-links {
        display: flex;
        gap: 18px;
        color: var(--muted);
        font-size: 14px;
      }
      .hero {
        margin-top: 18px;
        padding: 30px;
        display: grid;
        grid-template-columns: 1.15fr 0.85fr;
        gap: 22px;
      }
      .eyebrow {
        color: var(--accent);
        text-transform: uppercase;
        letter-spacing: 0.18em;
        font-size: 12px;
        margin: 0 0 14px;
      }
      h1 {
        margin: 0;
        font-size: clamp(42px, 6vw, 76px);
        line-height: 0.96;
      }
      .lead {
        margin: 18px 0 0;
        color: var(--muted);
        font-size: 18px;
        line-height: 1.65;
        max-width: 700px;
      }
      .cta {
        margin-top: 26px;
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
      }
      .button {
        padding: 14px 18px;
        border: 1px solid rgba(98, 192, 255, 0.24);
        background: rgba(255, 255, 255, 0.03);
      }
      .button.primary {
        background: linear-gradient(135deg, #f4fbff, #7eceff);
        color: #04101c;
        border-color: transparent;
        font-weight: 600;
      }
      .hero-card {
        background: var(--panel-alt);
        border: 1px solid rgba(126, 200, 255, 0.2);
        padding: 18px;
      }
      .hero-card h3 {
        margin: 0 0 12px;
        color: var(--accent-soft);
      }
      .hero-card p {
        margin: 0 0 14px;
        color: var(--muted);
        line-height: 1.6;
      }
      .hero-card ul {
        margin: 0;
        padding-left: 18px;
        color: var(--accent-soft);
        display: grid;
        gap: 8px;
      }
      .grid {
        margin-top: 18px;
        padding: 22px;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 14px;
      }
      .tile {
        background: var(--panel-alt);
        border: 1px solid rgba(126, 200, 255, 0.16);
        padding: 16px;
        min-height: 190px;
      }
      .tile h3 {
        margin: 0 0 10px;
      }
      .tile p, .tile li {
        color: var(--muted);
        line-height: 1.6;
      }
      .tile ul {
        margin: 0;
        padding-left: 18px;
      }
      .footer {
        margin-top: 18px;
        padding: 18px;
        display: flex;
        justify-content: space-between;
        gap: 16px;
        color: var(--muted);
        font-size: 14px;
        flex-wrap: wrap;
      }
      code {
        color: var(--accent-soft);
        font-family: "Cascadia Mono", Consolas, monospace;
      }
      @media (max-width: 900px) {
        .hero, .grid {
          grid-template-columns: 1fr;
        }
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <div class="nav">
        <div class="brand"><span class="mark"></span><span>North AI</span></div>
        <div class="nav-links">
          <a href="${escapeHtml(options.appUrl)}/auth/start?mode=register">Create account</a>
          <a href="${escapeHtml(options.appUrl)}/auth/start?mode=login">Sign in</a>
          <a href="${escapeHtml(downloadUrl)}">Downloads</a>
          <a href="${escapeHtml(docsUrl)}">Docs</a>
        </div>
      </div>

      <section class="hero">
        <div>
          <p class="eyebrow">north + Atlas</p>
          <h1>Code at terminal speed.</h1>
          <p class="lead">
            North is the coding shell. Atlas is the agent inside it. Create an account on the site, get your managed
            trial, and sign in once from the CLI. Your sessions, billing, and signup flow stay web-first.
          </p>
          <div class="cta">
            <a class="button primary" href="${escapeHtml(options.appUrl)}/auth/start?mode=register">Start free trial</a>
            <a class="button" href="${escapeHtml(options.appUrl)}/auth/start?mode=login">Sign in</a>
            <a class="button" href="${escapeHtml(options.apiUrl)}/health">API health</a>
          </div>
        </div>
        <aside class="hero-card">
          <h3>What ships in v1</h3>
          <p>Trusted autopilot for solo developers and tech leads, with patch-first edits, undo checkpoints, and managed billing.</p>
          <ul>
            <li>Web signup with email, password, nickname, and trial enforcement per machine.</li>
            <li>One-time CLI sign-in through <code>north login</code>.</li>
            <li>Managed gateway, BYOK providers, diff, undo, sessions, and MCP.</li>
          </ul>
        </aside>
      </section>

      <section class="grid">
        <article class="tile">
          <h3>Website-first account flow</h3>
          <p>Users register on the site. Accounts persist in the backend database. Trial rules live on the web side, not in a local-only CLI stub.</p>
        </article>
        <article class="tile">
          <h3>North CLI</h3>
          <p>Use <code>north</code> for the interactive shell, one-shot tasks, session resume, provider switching, and billing visibility.</p>
        </article>
        <article class="tile">
          <h3>Atlas managed trial</h3>
          <ul>
            <li>15 managed trial credits on first eligible machine.</li>
            <li>Model pricing runs from Claude Haiku 4.5 at 1 to Claude Opus 4.6 at 4.</li>
            <li>Billing stays attached to the account.</li>
          </ul>
        </article>
      </section>

      <div class="footer">
        <span>Site: ${escapeHtml(options.siteUrl)}</span>
        <span>App: ${escapeHtml(options.appUrl)}</span>
        <span>API: ${escapeHtml(options.apiUrl)}</span>
      </div>
    </div>
  </body>
</html>`;
}

function renderAuthPage(options: {
  redirectUri?: string;
  deviceCode?: string;
  userCode?: string;
  machineFingerprintHash?: string;
  mode: "register" | "login";
}) {
  const bootstrap = JSON.stringify({
    redirectUri: options.redirectUri ?? "",
    deviceCode: options.deviceCode ?? "",
    userCode: options.userCode ?? "",
    machineFingerprintHash: options.machineFingerprintHash ?? "",
    mode: options.mode,
  }).replaceAll("<", "\\u003c");

  const deviceBanner = options.deviceCode
    ? `<p class="banner">Approve device code <strong>${escapeHtml(options.userCode ?? "")}</strong> after signing in or creating an account.</p>`
    : `<p class="banner">Create a North account or sign in to continue in Atlas.</p>`;

  const modelRows = Object.entries(MODEL_TOKEN_COSTS)
    .map(([model, cost]) => `<li><code>${escapeHtml(model)}</code> <span>${cost} credit${cost === 1 ? "" : "s"}</span></li>`)
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>North Welcome</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #02070f;
        --panel: #08111f;
        --panel-alt: #0d1830;
        --border: #7ec8ff;
        --text: #eaf6ff;
        --muted: #9db7c8;
        --accent: #48b6ff;
        --accent-soft: #bfe8ff;
        --danger: #ff9da3;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background:
          radial-gradient(circle at top left, rgba(72, 182, 255, 0.16), transparent 32%),
          radial-gradient(circle at bottom right, rgba(191, 232, 255, 0.14), transparent 30%),
          var(--bg);
        color: var(--text);
        font-family: Consolas, "Cascadia Mono", monospace;
        display: grid;
        place-items: center;
        padding: 24px;
      }
      .shell {
        width: min(980px, 100%);
        border: 1px solid var(--border);
        background: rgba(8, 17, 31, 0.92);
        box-shadow: 0 24px 80px rgba(0, 0, 0, 0.34);
      }
      .header {
        display: grid;
        grid-template-columns: 1.15fr 0.85fr;
        border-bottom: 1px solid rgba(126, 200, 255, 0.28);
      }
      .hero, .pricing {
        padding: 24px;
      }
      .hero {
        border-right: 1px solid rgba(126, 200, 255, 0.18);
      }
      h1, h2, h3, p {
        margin: 0;
      }
      h1 {
        font-size: 32px;
        letter-spacing: 0.02em;
      }
      .eyebrow {
        color: var(--accent);
        margin-bottom: 10px;
      }
      .lead {
        margin-top: 10px;
        color: var(--muted);
        line-height: 1.6;
      }
      .banner {
        margin-top: 16px;
        padding: 12px 14px;
        background: rgba(72, 182, 255, 0.08);
        border: 1px solid rgba(72, 182, 255, 0.22);
        color: var(--accent-soft);
      }
      .pricing h3 {
        margin-bottom: 10px;
      }
      .pricing p {
        color: var(--muted);
        line-height: 1.5;
      }
      ul {
        list-style: none;
        padding: 0;
        margin: 16px 0 0;
        display: grid;
        gap: 10px;
      }
      li {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        padding-bottom: 10px;
        border-bottom: 1px solid rgba(126, 200, 255, 0.14);
      }
      li span {
        color: var(--accent-soft);
      }
      .body {
        padding: 24px;
      }
      .tabs {
        display: inline-flex;
        gap: 6px;
        padding: 4px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(126, 200, 255, 0.14);
      }
      .tabs button {
        background: transparent;
        color: var(--muted);
        border: 0;
        padding: 10px 16px;
        cursor: pointer;
        font: inherit;
      }
      .tabs button.active {
        color: var(--text);
        background: rgba(72, 182, 255, 0.16);
      }
      .form-grid {
        margin-top: 18px;
        display: grid;
        gap: 14px;
        max-width: 520px;
      }
      .field {
        display: grid;
        gap: 8px;
      }
      label {
        color: var(--muted);
      }
      input {
        width: 100%;
        padding: 12px 14px;
        border: 1px solid rgba(126, 200, 255, 0.24);
        background: rgba(13, 24, 48, 0.92);
        color: var(--text);
        font: inherit;
      }
      .actions {
        display: flex;
        gap: 10px;
        align-items: center;
      }
      .submit {
        background: var(--accent);
        color: #00131f;
        border: 0;
        padding: 12px 16px;
        cursor: pointer;
        font: inherit;
      }
      .hint {
        color: var(--muted);
      }
      .message {
        margin-top: 16px;
        min-height: 22px;
      }
      .message.error {
        color: var(--danger);
      }
      .message.success {
        color: var(--accent-soft);
      }
      .hidden {
        display: none;
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <div class="header">
        <section class="hero">
          <p class="eyebrow">north + Atlas</p>
          <h1>Welcome to North</h1>
          <p class="lead">Create an account with email, password, and nickname. Trial credits are issued once per machine fingerprint, so previously used hardware will not receive another free trial.</p>
          ${deviceBanner}
        </section>
        <section class="pricing">
          <h3>Trial Pricing</h3>
          <p>New hardware receives <strong>${TRIAL_TOKEN_TOTAL}</strong> managed trial credits. Managed Anthropic requests spend credits by model weight.</p>
          <ul>${modelRows}</ul>
        </section>
      </div>
      <div class="body">
        <div class="tabs">
          <button id="tab-register" type="button">Create account</button>
          <button id="tab-login" type="button">Sign in</button>
        </div>

        <form id="register-form" class="form-grid">
          <div class="field">
            <label for="register-nickname">Nickname</label>
            <input id="register-nickname" autocomplete="nickname" required />
          </div>
          <div class="field">
            <label for="register-email">Email</label>
            <input id="register-email" type="email" autocomplete="email" required />
          </div>
          <div class="field">
            <label for="register-password">Password</label>
            <input id="register-password" type="password" autocomplete="new-password" minlength="8" required />
          </div>
          <div class="actions">
            <button class="submit" type="submit">Create North account</button>
            <span class="hint">Trial will be granted only if this machine fingerprint has not claimed one before.</span>
          </div>
        </form>

        <form id="login-form" class="form-grid hidden">
          <div class="field">
            <label for="login-email">Email</label>
            <input id="login-email" type="email" autocomplete="email" required />
          </div>
          <div class="field">
            <label for="login-password">Password</label>
            <input id="login-password" type="password" autocomplete="current-password" required />
          </div>
          <div class="actions">
            <button class="submit" type="submit">Sign in to North</button>
            <span class="hint">Use the same email and password from your first signup.</span>
          </div>
        </form>

        <div id="message" class="message"></div>
      </div>
    </div>

    <script>
      const BOOTSTRAP = ${bootstrap};
      const registerForm = document.getElementById("register-form");
      const loginForm = document.getElementById("login-form");
      const registerTab = document.getElementById("tab-register");
      const loginTab = document.getElementById("tab-login");
      const message = document.getElementById("message");
      let mode = BOOTSTRAP.mode === "login" ? "login" : "register";

      registerTab.addEventListener("click", () => setMode("register"));
      loginTab.addEventListener("click", () => setMode("login"));
      registerForm.addEventListener("submit", (event) => {
        event.preventDefault();
        void submit("/auth/register", {
          nickname: document.getElementById("register-nickname").value,
          email: document.getElementById("register-email").value,
          password: document.getElementById("register-password").value,
        });
      });
      loginForm.addEventListener("submit", (event) => {
        event.preventDefault();
        void submit("/auth/login/password", {
          email: document.getElementById("login-email").value,
          password: document.getElementById("login-password").value,
        });
      });

      setMode(mode);

      function setMode(nextMode) {
        mode = nextMode;
        registerForm.classList.toggle("hidden", mode !== "register");
        loginForm.classList.toggle("hidden", mode !== "login");
        registerTab.classList.toggle("active", mode === "register");
        loginTab.classList.toggle("active", mode === "login");
        clearMessage();
      }

      function clearMessage() {
        message.textContent = "";
        message.className = "message";
      }

      function showMessage(kind, text) {
        message.textContent = text;
        message.className = "message " + kind;
      }

      async function submit(path, payload) {
        clearMessage();
        showMessage("success", "Working...");
        const response = await fetch(path, {
          method: "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({
            ...payload,
            redirectUri: BOOTSTRAP.redirectUri,
            deviceCode: BOOTSTRAP.deviceCode,
            machineFingerprintHash: BOOTSTRAP.machineFingerprintHash,
          }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          showMessage("error", result.error || "Request failed.");
          return;
        }

        if (result.redirectTo) {
          window.location.href = result.redirectTo;
          return;
        }

        showMessage("success", result.message || "North authorization complete. You can return to the terminal.");
      }
    </script>
  </body>
</html>`;
}

function renderFallbackLandingPage(options: {
  locale: SiteLocale;
  siteUrl: string;
  appUrl: string;
  apiUrl: string;
}) {
  const copy = siteContent[options.locale];
  const alternateLocale = options.locale === "en" ? "ru" : "en";
  const heroLead =
    options.locale === "ru"
      ? "Публичный маркетинговый сайт теперь живёт на northai.ru как отдельное React-приложение. Этот backend-хост отвечает за signup, sign in, device verification и API."
      : "The public marketing site now lives on northai.ru as a separate React app. This backend host handles signup, sign in, device verification, and the API.";

  return `<!doctype html>
<html lang="${escapeHtml(options.locale)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(copy.common.brand)}</title>
    <link rel="icon" href="${NORTH_FAVICON_DATA_URI}" />
    <style>
      :root {
        ${renderBrandCssVariables()}
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        color: var(--north-text);
        font-family: "Space Grotesk", "Segoe UI", sans-serif;
        background:
          radial-gradient(circle at 8% 14%, rgba(22, 135, 217, 0.14), transparent 25%),
          radial-gradient(circle at 92% 18%, rgba(150, 211, 255, 0.24), transparent 23%),
          linear-gradient(180deg, #f8fbff 0%, #edf6ff 52%, #f7fbff 100%);
      }
      a { color: inherit; text-decoration: none; }
      .shell {
        width: min(var(--north-grid-max), calc(100vw - 32px));
        margin: 22px auto;
      }
      .panel {
        background: var(--north-surface);
        border: 1px solid var(--north-border);
        box-shadow: var(--north-shadow-soft);
        backdrop-filter: blur(18px);
        border-radius: var(--north-radius-card);
      }
      .topbar, .hero {
        padding: 22px;
      }
      .topbar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
      }
      .hero {
        margin-top: 20px;
        display: grid;
        grid-template-columns: minmax(0, 1.1fr) minmax(280px, 0.9fr);
        gap: 28px;
      }
      .brand {
        display: inline-flex;
        align-items: center;
        gap: 12px;
      }
      .mark {
        width: 14px;
        height: 14px;
        border-radius: 999px;
        background: linear-gradient(135deg, #ffffff 0%, #8fd7ff 42%, #0d6db4 100%);
        box-shadow: 0 0 20px rgba(22, 135, 217, 0.35);
      }
      .nav, .actions {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
      }
      .chip, .button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 44px;
        padding: 0 16px;
        border-radius: var(--north-radius-pill);
        border: 1px solid var(--north-border);
      }
      .button.primary {
        border-color: transparent;
        background: linear-gradient(135deg, #ffffff 0%, #dff3ff 36%, #8fd7ff 100%);
      }
      .card {
        padding: 22px;
        border-radius: 24px;
        background: rgba(255, 255, 255, 0.66);
        border: 1px solid rgba(96, 149, 199, 0.12);
      }
      .eyebrow {
        margin: 0 0 14px;
        color: var(--north-accent);
        text-transform: uppercase;
        letter-spacing: 0.18em;
        font-size: 12px;
      }
      h1 {
        margin: 0;
        font-size: clamp(42px, 6vw, 74px);
        line-height: 0.95;
        letter-spacing: -0.05em;
        color: var(--north-text-strong);
      }
      .lead, li, small {
        color: var(--north-text-muted);
        line-height: 1.72;
      }
      ul {
        margin: 16px 0 0;
        padding-left: 18px;
        display: grid;
        gap: 10px;
      }
      code {
        font-family: "IBM Plex Mono", Consolas, monospace;
        color: var(--north-accent-strong);
      }
      @media (max-width: 900px) {
        .topbar, .hero {
          flex-direction: column;
          grid-template-columns: 1fr;
        }
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <div class="panel topbar">
        <a class="brand" href="${escapeHtml(buildSiteUrl(options.siteUrl, options.locale, "home"))}">
          <span class="mark"></span>
          <span>${escapeHtml(copy.common.brand)}</span>
        </a>
        <div class="nav">
          <a class="chip" href="${escapeHtml(buildSiteUrl(options.siteUrl, alternateLocale, "home"))}">${escapeHtml(copy.common.languageLabel)}</a>
          <a class="chip" href="${escapeHtml(options.apiUrl)}/health">API</a>
        </div>
      </div>
      <section class="panel hero">
        <div>
          <p class="eyebrow">${escapeHtml(copy.auth.eyebrow)}</p>
          <h1>North account surfaces live here.</h1>
          <p class="lead">${escapeHtml(heroLead)}</p>
          <div class="actions">
            <a class="button primary" href="${escapeHtml(buildAuthUrl(options.appUrl, options.locale, "register"))}">${escapeHtml(copy.common.primaryCta)}</a>
            <a class="button" href="${escapeHtml(buildAuthUrl(options.appUrl, options.locale, "login"))}">${escapeHtml(copy.common.tertiaryCta)}</a>
          </div>
        </div>
        <aside class="card">
          <p class="eyebrow">${escapeHtml(copy.common.siteTagline)}</p>
          <ul>
            <li><code>northai.ru</code> serves the public product site.</li>
            <li><code>app.northai.ru</code> handles auth and device verification.</li>
            <li><code>api.northai.ru</code> exposes health, billing, models, and gateway routes.</li>
          </ul>
          <small>${escapeHtml(copy.common.footerNote)}</small>
        </aside>
      </section>
    </div>
  </body>
</html>`;
}

function renderNorthAuthPage(options: {
  redirectUri?: string;
  deviceCode?: string;
  userCode?: string;
  machineFingerprintHash?: string;
  locale: SiteLocale;
  mode: "register" | "login";
}) {
  const copy = siteContent[options.locale];
  const alternateLocale = options.locale === "en" ? "ru" : "en";
  const languageSwitchUrl = buildAuthLanguageSwitchUrl(options, alternateLocale);
  const pageTitle = options.mode === "login" ? copy.auth.loginTitle : copy.auth.registerTitle;
  const deviceBanner = options.deviceCode
    ? `${escapeHtml(copy.auth.bannerDevicePrefix)} <strong>${escapeHtml(options.userCode ?? "")}</strong> ${escapeHtml(copy.auth.bannerDeviceSuffix)}`
    : escapeHtml(copy.auth.bannerDefault);
  const modelRows = Object.entries(MODEL_TOKEN_COSTS)
    .map(([model, cost]) => `<li><code>${escapeHtml(model)}</code><span>${cost} ${escapeHtml(formatTrialTokenLabel(options.locale, cost))}</span></li>`)
    .join("");
  const bootstrap = JSON.stringify({
    redirectUri: options.redirectUri ?? "",
    deviceCode: options.deviceCode ?? "",
    userCode: options.userCode ?? "",
    machineFingerprintHash: options.machineFingerprintHash ?? "",
    locale: options.locale,
    mode: options.mode,
  }).replaceAll("<", "\\u003c");

  return `<!doctype html>
<html lang="${escapeHtml(options.locale)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(pageTitle)}</title>
    <link rel="icon" href="${NORTH_FAVICON_DATA_URI}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;700&display=swap" rel="stylesheet" />
    <style>
      :root {
        ${renderBrandCssVariables()}
        --danger: #ce5260;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        padding: 24px;
        display: grid;
        place-items: center;
        color: var(--north-text);
        font-family: "Space Grotesk", "Segoe UI", sans-serif;
        background:
          radial-gradient(circle at 8% 14%, rgba(22, 135, 217, 0.14), transparent 25%),
          radial-gradient(circle at 92% 18%, rgba(150, 211, 255, 0.24), transparent 23%),
          linear-gradient(180deg, #f8fbff 0%, #edf6ff 52%, #f7fbff 100%);
      }
      a { color: inherit; text-decoration: none; }
      .shell {
        width: min(980px, 100%);
        border-radius: var(--north-radius-card);
        overflow: hidden;
        background: var(--north-surface);
        border: 1px solid var(--north-border);
        box-shadow: var(--north-shadow-strong);
        backdrop-filter: blur(18px);
      }
      .topbar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 14px;
        padding: 18px 24px;
        border-bottom: 1px solid rgba(96, 149, 199, 0.14);
        background: rgba(255, 255, 255, 0.72);
      }
      .brand {
        display: inline-flex;
        align-items: center;
        gap: 12px;
      }
      .mark {
        width: 14px;
        height: 14px;
        border-radius: 999px;
        background: linear-gradient(135deg, #ffffff 0%, #8fd7ff 42%, #0d6db4 100%);
        box-shadow: 0 0 22px rgba(22, 135, 217, 0.36);
      }
      .brand-copy {
        display: grid;
        gap: 3px;
      }
      .brand-copy small, .lead, .pricing p, label, .hint, .message, .meta-links a {
        color: var(--north-text-muted);
      }
      .meta-links {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
      }
      .meta-links a {
        min-height: 42px;
        padding: 0 14px;
        display: inline-flex;
        align-items: center;
        border-radius: var(--north-radius-pill);
        border: 1px solid var(--north-border);
        background: rgba(255, 255, 255, 0.58);
      }
      .header {
        display: grid;
        grid-template-columns: 1.15fr 0.85fr;
        border-bottom: 1px solid rgba(96, 149, 199, 0.16);
      }
      .hero, .pricing, .body {
        padding: 28px;
      }
      .hero {
        border-right: 1px solid rgba(96, 149, 199, 0.12);
      }
      .eyebrow {
        margin: 0 0 14px;
        color: var(--north-accent);
        text-transform: uppercase;
        letter-spacing: 0.18em;
        font-size: 12px;
      }
      h1 {
        margin: 0;
        font-size: clamp(2rem, 4vw, 3.25rem);
        line-height: 0.98;
        letter-spacing: -0.04em;
        color: var(--north-text-strong);
      }
      .lead {
        margin-top: 10px;
        line-height: 1.7;
      }
      .banner, .tabs, li, input {
        border-radius: 18px;
      }
      .banner {
        margin-top: 16px;
        padding: 12px 14px;
        background: rgba(22, 135, 217, 0.08);
        border: 1px solid rgba(22, 135, 217, 0.16);
        color: var(--north-accent-strong);
      }
      ul {
        list-style: none;
        padding: 0;
        margin: 16px 0 0;
        display: grid;
        gap: 10px;
      }
      li {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        padding: 12px 14px;
        background: rgba(255, 255, 255, 0.58);
        border: 1px solid rgba(96, 149, 199, 0.1);
      }
      li span, code {
        color: var(--north-accent-strong);
        font-family: "IBM Plex Mono", Consolas, monospace;
      }
      .tabs {
        display: inline-flex;
        gap: 6px;
        padding: 4px;
        background: rgba(255, 255, 255, 0.58);
        border: 1px solid rgba(96, 149, 199, 0.14);
      }
      .tabs button {
        background: transparent;
        color: var(--north-text-muted);
        border: 0;
        padding: 10px 16px;
        cursor: pointer;
        font: inherit;
        border-radius: var(--north-radius-pill);
      }
      .tabs button.active {
        color: var(--north-text-strong);
        background: rgba(22, 135, 217, 0.14);
      }
      .form-grid {
        margin-top: 18px;
        display: grid;
        gap: 14px;
        max-width: 520px;
      }
      .field {
        display: grid;
        gap: 8px;
      }
      input {
        width: 100%;
        padding: 12px 14px;
        border: 1px solid rgba(96, 149, 199, 0.18);
        background: rgba(255, 255, 255, 0.84);
        color: var(--north-text-strong);
        font: inherit;
      }
      .actions {
        display: flex;
        gap: 10px;
        align-items: center;
        flex-wrap: wrap;
      }
      .submit {
        border: 0;
        padding: 12px 16px;
        border-radius: var(--north-radius-pill);
        cursor: pointer;
        font: inherit;
        background: linear-gradient(135deg, #ffffff 0%, #dff3ff 36%, #8fd7ff 100%);
        color: var(--north-text-strong);
      }
      .message.error {
        color: var(--danger);
      }
      .message.success {
        color: var(--north-accent-strong);
      }
      .hidden {
        display: none;
      }
      @media (max-width: 900px) {
        .header {
          grid-template-columns: 1fr;
        }
        .hero {
          border-right: 0;
          border-bottom: 1px solid rgba(96, 149, 199, 0.12);
        }
        .topbar {
          flex-direction: column;
          align-items: flex-start;
        }
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <div class="topbar">
        <a class="brand" href="${escapeHtml(buildSiteUrl(PUBLIC_SITE_URL, options.locale, "home"))}">
          <span class="mark"></span>
          <span class="brand-copy">
            <strong>${escapeHtml(copy.auth.siteLabel)}</strong>
            <small>${escapeHtml(copy.common.siteTagline)}</small>
          </span>
        </a>
        <div class="meta-links">
          <a href="${escapeHtml(buildSiteUrl(PUBLIC_SITE_URL, options.locale, "home"))}">${escapeHtml(copy.auth.backToSite)}</a>
          <a href="${escapeHtml(languageSwitchUrl)}">${escapeHtml(siteContent[alternateLocale].localeName)}</a>
        </div>
      </div>
      <div class="header">
        <section class="hero">
          <p class="eyebrow">${escapeHtml(copy.auth.eyebrow)}</p>
          <h1>${escapeHtml(pageTitle)}</h1>
          <p class="lead">${escapeHtml(options.mode === "login" ? copy.auth.loginLead : copy.auth.registerLead)}</p>
          <p class="banner">${deviceBanner}</p>
        </section>
        <section class="pricing">
          <h3>${escapeHtml(copy.auth.pricingTitle)}</h3>
          <p>${escapeHtml(copy.auth.pricingLeadPrefix)} <strong>${TRIAL_TOKEN_TOTAL}</strong> ${escapeHtml(copy.auth.pricingLeadSuffix)}</p>
          <ul>${modelRows}</ul>
        </section>
      </div>
      <div class="body">
        <div class="tabs">
          <button id="tab-register" type="button">${escapeHtml(copy.auth.tabs.register)}</button>
          <button id="tab-login" type="button">${escapeHtml(copy.auth.tabs.login)}</button>
        </div>

        <form id="register-form" class="form-grid">
          <div class="field">
            <label for="register-nickname">${escapeHtml(copy.auth.labels.nickname)}</label>
            <input id="register-nickname" autocomplete="nickname" required />
          </div>
          <div class="field">
            <label for="register-email">${escapeHtml(copy.auth.labels.email)}</label>
            <input id="register-email" type="email" autocomplete="email" required />
          </div>
          <div class="field">
            <label for="register-password">${escapeHtml(copy.auth.labels.password)}</label>
            <input id="register-password" type="password" autocomplete="new-password" minlength="8" required />
          </div>
          <div class="actions">
            <button class="submit" type="submit">${escapeHtml(copy.auth.buttons.register)}</button>
            <span class="hint">${escapeHtml(copy.auth.hints.register)}</span>
          </div>
        </form>

        <form id="login-form" class="form-grid hidden">
          <div class="field">
            <label for="login-email">${escapeHtml(copy.auth.labels.email)}</label>
            <input id="login-email" type="email" autocomplete="email" required />
          </div>
          <div class="field">
            <label for="login-password">${escapeHtml(copy.auth.labels.password)}</label>
            <input id="login-password" type="password" autocomplete="current-password" required />
          </div>
          <div class="actions">
            <button class="submit" type="submit">${escapeHtml(copy.auth.buttons.login)}</button>
            <span class="hint">${escapeHtml(copy.auth.hints.login)}</span>
          </div>
        </form>

        <div id="message" class="message"></div>
      </div>
    </div>

    <script>
      const BOOTSTRAP = ${bootstrap};
      const registerForm = document.getElementById("register-form");
      const loginForm = document.getElementById("login-form");
      const registerTab = document.getElementById("tab-register");
      const loginTab = document.getElementById("tab-login");
      const message = document.getElementById("message");
      let mode = BOOTSTRAP.mode === "login" ? "login" : "register";

      registerTab.addEventListener("click", () => setMode("register"));
      loginTab.addEventListener("click", () => setMode("login"));
      registerForm.addEventListener("submit", (event) => {
        event.preventDefault();
        void submit("/auth/register", {
          nickname: document.getElementById("register-nickname").value,
          email: document.getElementById("register-email").value,
          password: document.getElementById("register-password").value,
        });
      });
      loginForm.addEventListener("submit", (event) => {
        event.preventDefault();
        void submit("/auth/login/password", {
          email: document.getElementById("login-email").value,
          password: document.getElementById("login-password").value,
        });
      });

      setMode(mode);

      function setMode(nextMode) {
        mode = nextMode;
        registerForm.classList.toggle("hidden", mode !== "register");
        loginForm.classList.toggle("hidden", mode !== "login");
        registerTab.classList.toggle("active", mode === "register");
        loginTab.classList.toggle("active", mode === "login");
        clearMessage();
      }

      function clearMessage() {
        message.textContent = "";
        message.className = "message";
      }

      function showMessage(kind, text) {
        message.textContent = text;
        message.className = "message " + kind;
      }

      async function submit(path, payload) {
        clearMessage();
        showMessage("success", ${JSON.stringify(copy.auth.working)});
        const response = await fetch(path, {
          method: "POST",
          headers: {
            "content-type": "application/json",
          },
          body: JSON.stringify({
            ...payload,
            redirectUri: BOOTSTRAP.redirectUri,
            deviceCode: BOOTSTRAP.deviceCode,
            machineFingerprintHash: BOOTSTRAP.machineFingerprintHash,
          }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          showMessage("error", result.error || ${JSON.stringify(copy.auth.requestFailed)});
          return;
        }

        if (result.redirectTo) {
          window.location.href = result.redirectTo;
          return;
        }

        showMessage("success", result.message || ${JSON.stringify(copy.auth.complete)});
      }
    </script>
  </body>
</html>`;
}

function renderSimpleErrorPage(locale: SiteLocale, message: string) {
  const copy = siteContent[locale];
  return `<!doctype html>
<html lang="${escapeHtml(locale)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(message)}</title>
    <link rel="icon" href="${NORTH_FAVICON_DATA_URI}" />
    <style>
      :root {
        ${renderBrandCssVariables()}
      }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        font-family: "Space Grotesk", "Segoe UI", sans-serif;
        background:
          radial-gradient(circle at 8% 14%, rgba(22, 135, 217, 0.14), transparent 25%),
          radial-gradient(circle at 92% 18%, rgba(150, 211, 255, 0.24), transparent 23%),
          linear-gradient(180deg, #f8fbff 0%, #edf6ff 52%, #f7fbff 100%);
      }
      .card {
        width: min(560px, 100%);
        padding: 28px;
        border-radius: var(--north-radius-card);
        background: var(--north-surface);
        border: 1px solid var(--north-border);
        box-shadow: var(--north-shadow-soft);
      }
      a { color: inherit; text-decoration: none; }
      .button {
        display: inline-flex;
        align-items: center;
        min-height: 44px;
        margin-top: 18px;
        padding: 0 16px;
        border-radius: var(--north-radius-pill);
        border: 1px solid var(--north-border);
        background: linear-gradient(135deg, #ffffff 0%, #dff3ff 36%, #8fd7ff 100%);
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${escapeHtml(message)}</h1>
      <p>${escapeHtml(copy.common.footerNote)}</p>
      <a class="button" href="${escapeHtml(buildSiteUrl(PUBLIC_SITE_URL, locale, "home"))}">${escapeHtml(copy.auth.backToSite)}</a>
    </div>
  </body>
</html>`;
}

function buildAuthLanguageSwitchUrl(options: {
  redirectUri?: string;
  deviceCode?: string;
  userCode?: string;
  machineFingerprintHash?: string;
  locale: SiteLocale;
  mode: "register" | "login";
}, nextLocale: SiteLocale) {
  const params = new URLSearchParams();
  params.set("mode", options.mode);
  params.set("lang", nextLocale);
  if (options.redirectUri) {
    params.set("redirect_uri", options.redirectUri);
  }
  if (options.machineFingerprintHash) {
    params.set("machine_fingerprint", options.machineFingerprintHash);
  }
  if (options.deviceCode) {
    params.set("device_code", options.deviceCode);
  }
  if (options.userCode) {
    params.set("user_code", options.userCode);
  }

  const path = options.deviceCode ? "/auth/device/verify" : "/auth/start";
  return `${path}?${params.toString()}`;
}

interface ManagedGatewayMessage {
  role: string;
  content: string;
  name?: string;
  toolCallId?: string;
}

interface ManagedGatewayTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

interface ManagedAnthropicEventPayload {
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

interface PendingManagedToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

function startManagedEventStream(
  reply: {
    raw: {
      writeHead: (statusCode: number, headers: Record<string, string>) => void;
      write: (chunk: string) => void;
    };
  },
  usage: { remaining: number; total: number; cost: number },
  model: string,
) {
  reply.raw.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });

  reply.raw.write(
    `data: ${JSON.stringify({
      type: "metadata",
      payload: {
        billing: {
          remainingTrialTokens: usage.remaining,
          totalTrialTokens: usage.total,
          cost: usage.cost,
          model,
        },
      },
    })}\n\n`,
  );
}

async function proxyManagedAnthropicStream(
  reply: {
    raw: {
      write: (chunk: string) => void;
      end: (chunk?: string) => void;
    };
  },
  response: Response,
) {
  const pendingToolCalls = new Map<number, PendingManagedToolCall>();

  try {
    for await (const event of parseManagedSseStream(response)) {
      if (!event.data || event.data === "[DONE]") {
        continue;
      }

      const payload = JSON.parse(event.data) as ManagedAnthropicEventPayload;

      switch (payload.type) {
        case "content_block_delta":
          if (payload.delta?.text) {
            reply.raw.write(`data: ${JSON.stringify({ type: "text-delta", text: payload.delta.text })}\n\n`);
          }

          if (typeof payload.index === "number" && payload.delta?.partial_json) {
            const current = pendingToolCalls.get(payload.index) ?? {
              id: `tool-${payload.index}`,
              name: "unknown",
              input: {},
            };
            current.input = appendManagedJsonChunk(current.input, payload.delta.partial_json);
            pendingToolCalls.set(payload.index, current);
          }
          break;
        case "content_block_start":
          if (payload.content_block?.type === "tool_use" && typeof payload.index === "number") {
            pendingToolCalls.set(payload.index, {
              id: payload.content_block.id ?? `tool-${payload.index}`,
              name: payload.content_block.name ?? "unknown",
              input: payload.content_block.input ?? {},
            });
          }
          break;
        case "message_stop":
          for (const toolCall of pendingToolCalls.values()) {
            reply.raw.write(`data: ${JSON.stringify({ type: "tool-call", toolCall })}\n\n`);
          }
          reply.raw.write(
            `data: ${JSON.stringify({
              type: "message-stop",
              ...(payload.stop_reason ? { stopReason: payload.stop_reason } : {}),
            })}\n\n`,
          );
          pendingToolCalls.clear();
          break;
        default:
          break;
      }
    }
  } catch (error) {
    reply.raw.write(
      `data: ${JSON.stringify({
        type: "text-delta",
        text: `North Cloud upstream stream ended unexpectedly: ${error instanceof Error ? error.message : String(error)}`,
      })}\n\n`,
    );
    reply.raw.write(`data: ${JSON.stringify({ type: "message-stop", stopReason: "error" })}\n\n`);
  }

  reply.raw.write("data: [DONE]\n\n");
  reply.raw.end();
}

async function* parseManagedSseStream(response: Response): AsyncGenerator<{ event?: string; data: string }, void, void> {
  if (!response.body) {
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const result = await reader.read();
    if (result.done) {
      break;
    }

    buffer += decoder.decode(result.value, { stream: true });

    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex >= 0) {
      const chunk = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      const parsed = parseManagedSseChunk(chunk);
      if (parsed) {
        yield parsed;
      }
      separatorIndex = buffer.indexOf("\n\n");
    }
  }

  buffer += decoder.decode();
  const tail = parseManagedSseChunk(buffer);
  if (tail) {
    yield tail;
  }
}

function parseManagedSseChunk(chunk: string): { event?: string; data: string } | undefined {
  const trimmed = chunk.trim();
  if (!trimmed) {
    return undefined;
  }

  const lines = trimmed.split(/\r?\n/);
  let event: string | undefined;
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
      continue;
    }

    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }

  return {
    ...(event ? { event } : {}),
    data: dataLines.join("\n"),
  };
}

function toManagedAnthropicMessages(messages: ManagedGatewayMessage[]) {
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

function toManagedAnthropicTools(tools: ManagedGatewayTool[]) {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema,
  }));
}

function appendManagedJsonChunk(previous: Record<string, unknown>, nextChunk: string): Record<string, unknown> {
  const previousSerialized = JSON.stringify(previous);
  const stitched = `${previousSerialized === "{}" ? "" : previousSerialized.slice(0, -1)}${nextChunk}`.trim();

  try {
    return JSON.parse(stitched) as Record<string, unknown>;
  } catch {
    return previous;
  }
}

function truncateText(value: string, length: number) {
  return value.length > length ? `${value.slice(0, Math.max(0, length - 3))}...` : value;
}

function formatTrialTokenLabel(locale: SiteLocale, cost: number) {
  if (locale === "ru") {
    return cost === 1 ? "trial токен" : "trial токена";
  }

  return cost === 1 ? "credit" : "credits";
}

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildManagedEvents(messages: Array<{ role: string; content: string; name?: string }>, model: string) {
  const lastMessage = messages.at(-1);
  const lastToolMessage = [...messages].reverse().find((message) => message.role === "tool");
  const userPrompt = lastMessage?.role === "user" ? lastMessage.content.toLowerCase() : "";

  if (lastToolMessage) {
    return [
      {
        type: "text-delta",
        text: `Tool ${lastToolMessage.name ?? "result"} returned:\n${String(lastToolMessage.content).slice(0, 1800)}`,
      },
      {
        type: "message-stop",
        stopReason: "end_turn",
      },
    ];
  }

  const readMatch = userPrompt.match(/read\s+([^\s]+)/i);
  if (userPrompt.includes("list files") || userPrompt.includes("scan workspace") || userPrompt.includes("show workspace")) {
    return [
      {
        type: "text-delta",
        text: `I will inspect the current workspace with ${model} before responding.\n`,
      },
      {
        type: "tool-call",
        toolCall: {
          id: "tool-fs-list",
          name: "fs",
          input: {
            action: "list_workspace",
          },
        },
      },
    ];
  }

  if (readMatch) {
    return [
      {
        type: "text-delta",
        text: `I will read ${readMatch[1]} first.\n`,
      },
      {
        type: "tool-call",
        toolCall: {
          id: "tool-fs-read",
          name: "fs",
          input: {
            action: "read_file",
            path: readMatch[1],
          },
        },
      },
    ];
  }

  if (userPrompt.includes("git status")) {
    return [
      {
        type: "tool-call",
        toolCall: {
          id: "tool-git-status",
          name: "git",
          input: {
            action: "status",
          },
        },
      },
    ];
  }

  if (userPrompt.includes("search ")) {
    const query = userPrompt.split("search ").slice(1).join(" ").trim();
    return [
      {
        type: "tool-call",
        toolCall: {
          id: "tool-web-search",
          name: "web_search",
          input: {
            query,
          },
        },
      },
    ];
  }

  return [
    {
      type: "text-delta",
      text: `North Cloud is reachable on ${model}. Managed billing is active and credits were debited for this request.`,
    },
    {
      type: "message-stop",
      stopReason: "end_turn",
    },
  ];
}

function buildAllowedCorsOrigins(
  configuredOrigins: string | undefined,
  siteUrl: string,
  appUrl: string,
  apiUrl: string,
) {
  const defaults = [
    siteUrl,
    appUrl,
    apiUrl,
    "http://127.0.0.1:3000",
    "http://127.0.0.1:4174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8787",
    "http://localhost:3000",
    "http://localhost:4174",
    "http://localhost:5173",
    "http://localhost:8787",
  ];
  const values = configuredOrigins
    ? configuredOrigins
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    : defaults;

  return new Set(values.map((origin) => normalizeOrigin(origin)));
}

function normalizeOrigin(value: string) {
  return value.replace(/\/+$/, "").toLowerCase();
}

function normalizeHostHeader(value: string | undefined) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
}
