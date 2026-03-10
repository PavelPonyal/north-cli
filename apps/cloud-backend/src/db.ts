import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const TRIAL_TOKEN_TOTAL = 15;
export const MODEL_TOKEN_COSTS: Record<string, number> = {
  "claude-opus-4.6": 4,
  "claude-haiku-4.5": 1,
  "claude-sonnet-4.5": 2,
  "claude-sonnet-4.5-thinking": 3,
};

export interface CloudUser {
  id: string;
  email: string;
  nickname: string;
  plan: string;
  trialTokensTotal: number;
  trialTokensRemaining: number;
  trialGranted: boolean;
  createdAt: string;
}

export interface RegisterUserInput {
  email: string;
  nickname: string;
  password: string;
  machineFingerprintHash?: string;
}

export interface ConsumeTrialResult {
  ok: boolean;
  cost: number;
  remaining: number;
  total: number;
}

interface UserRow {
  id: string;
  email: string;
  nickname: string;
  password_hash: string;
  plan: string;
  trial_tokens_total: number;
  trial_tokens_remaining: number;
  trial_granted: number;
  created_at: string;
}

export class AuthError extends Error {
  public constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
  }
}

export class CloudDatabase {
  private readonly db: DatabaseSync;

  public constructor(databasePath = resolveDatabasePath()) {
    mkdirSync(dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.createSchema();
  }

  public listModels(): string[] {
    return Object.keys(MODEL_TOKEN_COSTS);
  }

  public registerUser(input: RegisterUserInput): CloudUser {
    const email = normalizeEmail(input.email);
    if (!email) {
      throw new AuthError("Email is required.");
    }
    if (!isValidEmail(email)) {
      throw new AuthError("Email format is invalid.");
    }
    if (!input.nickname.trim()) {
      throw new AuthError("Nickname is required.");
    }
    if (input.password.length < 8) {
      throw new AuthError("Password must contain at least 8 characters.");
    }

    const existing = this.getUserByEmail(email);
    if (existing) {
      throw new AuthError("Email is already registered.", 409);
    }

    const now = new Date().toISOString();
    const id = `usr_${randomUUID()}`;
    const machineFingerprintHash = input.machineFingerprintHash?.trim();
    const trialGranted = machineFingerprintHash ? !this.hasTrialClaim(machineFingerprintHash) : true;
    const passwordHash = hashPassword(input.password);
    const trialTokensTotal = trialGranted ? TRIAL_TOKEN_TOTAL : 0;
    const trialTokensRemaining = trialGranted ? TRIAL_TOKEN_TOTAL : 0;
    const plan = trialGranted ? "trial" : "free";

    this.db
      .prepare(
        `
          INSERT INTO users (
            id,
            email,
            nickname,
            password_hash,
            plan,
            trial_tokens_total,
            trial_tokens_remaining,
            trial_granted,
            created_at
          ) VALUES (
            $id,
            $email,
            $nickname,
            $passwordHash,
            $plan,
            $trialTokensTotal,
            $trialTokensRemaining,
            $trialGranted,
            $createdAt
          )
        `,
      )
      .run({
        id,
        email,
        nickname: input.nickname.trim(),
        passwordHash,
        plan,
        trialTokensTotal,
        trialTokensRemaining,
        trialGranted: trialGranted ? 1 : 0,
        createdAt: now,
      });

    if (trialGranted && machineFingerprintHash) {
      this.db
        .prepare(
          `
            INSERT INTO trial_devices (fingerprint_hash, user_id, claimed_at)
            VALUES ($fingerprintHash, $userId, $claimedAt)
          `,
        )
        .run({
          fingerprintHash: machineFingerprintHash,
          userId: id,
          claimedAt: now,
        });
    }

    return this.getRequiredUserById(id);
  }

  public authenticateUser(email: string, password: string): CloudUser {
    const row = this.getUserRowByEmail(normalizeEmail(email));
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new AuthError("Invalid email or password.", 401);
    }

    return toCloudUser(row);
  }

  public issueAccessToken(userId: string): string {
    const token = `atk_${randomUUID()}`;
    this.db
      .prepare(
        `
          INSERT INTO access_tokens (token, user_id, created_at, revoked_at)
          VALUES ($token, $userId, $createdAt, NULL)
        `,
      )
      .run({
        token,
        userId,
        createdAt: new Date().toISOString(),
      });
    return token;
  }

  public revokeAccessToken(token: string): void {
    this.db
      .prepare(
        `
          UPDATE access_tokens
          SET revoked_at = $revokedAt
          WHERE token = $token
        `,
      )
      .run({
        token,
        revokedAt: new Date().toISOString(),
      });
  }

  public resolveUserByAccessToken(token: string): CloudUser | null {
    const row = this.db
      .prepare(
        `
          SELECT users.*
          FROM access_tokens
          INNER JOIN users ON users.id = access_tokens.user_id
          WHERE access_tokens.token = $token AND access_tokens.revoked_at IS NULL
        `,
      )
      .get({
        token,
      }) as UserRow | undefined;
    return row ? toCloudUser(row) : null;
  }

  public getBillingStatus(userId: string) {
    const user = this.getRequiredUserById(userId);
    return {
      remainingTrialTokens: user.trialTokensRemaining,
      totalTrialTokens: user.trialTokensTotal,
      trialGranted: user.trialGranted,
      modelCosts: MODEL_TOKEN_COSTS,
    };
  }

  public getUserById(userId: string): CloudUser {
    return this.getRequiredUserById(userId);
  }

  public consumeManagedModelTokens(userId: string, model: string): ConsumeTrialResult {
    const user = this.getRequiredUserById(userId);
    const cost = MODEL_TOKEN_COSTS[model] ?? 1;

    if (user.plan !== "pro" && user.trialTokensRemaining < cost) {
      return {
        ok: false,
        cost,
        remaining: user.trialTokensRemaining,
        total: user.trialTokensTotal,
      };
    }

    const remaining = user.plan === "pro" ? user.trialTokensRemaining : Math.max(0, user.trialTokensRemaining - cost);
    if (user.plan !== "pro") {
      this.db
        .prepare(
          `
            UPDATE users
            SET
              trial_tokens_remaining = $remaining,
              plan = CASE
                WHEN trial_granted = 1 AND $remaining = 0 THEN 'trial-exhausted'
                ELSE plan
              END
            WHERE id = $userId
          `,
        )
        .run({
          remaining,
          userId,
        });

      // Log billing history
      this.logBillingHistory(userId, model, cost, remaining);
    }

    const latest = this.getRequiredUserById(userId);
    return {
      ok: true,
      cost,
      remaining: latest.trialTokensRemaining,
      total: latest.trialTokensTotal,
    };
  }

  public logBillingHistory(userId: string, model: string, cost: number, remainingTokens: number): void {
    this.db
      .prepare(
        `
          INSERT INTO billing_history (id, user_id, model, cost, remaining_tokens, created_at)
          VALUES ($id, $userId, $model, $cost, $remainingTokens, $createdAt)
        `,
      )
      .run({
        id: `bill_${randomUUID()}`,
        userId,
        model,
        cost,
        remainingTokens,
        createdAt: new Date().toISOString(),
      });
  }

  public getBillingHistory(userId: string, limit = 100): unknown[] {
    const rows = this.db
      .prepare(
        `
          SELECT id, model, cost, remaining_tokens, created_at
          FROM billing_history
          WHERE user_id = $userId
          ORDER BY created_at DESC
          LIMIT $limit
        `,
      )
      .all({
        userId,
        limit,
      }) as Array<{
        id: string;
        model: string;
        cost: number;
        remaining_tokens: number;
        created_at: string;
      }>;

    return rows.map((row) => ({
      id: row.id,
      model: row.model,
      cost: row.cost,
      remainingTokens: row.remaining_tokens,
      createdAt: row.created_at,
    }));
  }

  public listSessions(userId: string): unknown[] {
    const rows = this.db
      .prepare(
        `
          SELECT payload
          FROM remote_sessions
          WHERE user_id = $userId
          ORDER BY updated_at DESC
        `,
      )
      .all({
        userId,
      }) as Array<{ payload: string }>;

    return rows.map((row) => JSON.parse(row.payload));
  }

  public getSession(userId: string, sessionId: string): unknown | null {
    const row = this.db
      .prepare(
        `
          SELECT payload
          FROM remote_sessions
          WHERE user_id = $userId AND id = $id
        `,
      )
      .get({
        userId,
        id: sessionId,
      }) as { payload: string } | undefined;

    return row ? JSON.parse(row.payload) : null;
  }

  public saveSession(userId: string, session: { id: string; updatedAt?: string }) {
    const updatedAt = typeof session.updatedAt === "string" ? session.updatedAt : new Date().toISOString();
    this.db
      .prepare(
        `
          INSERT INTO remote_sessions (id, user_id, payload, updated_at)
          VALUES ($id, $userId, $payload, $updatedAt)
          ON CONFLICT(id) DO UPDATE SET
            user_id = excluded.user_id,
            payload = excluded.payload,
            updated_at = excluded.updated_at
        `,
      )
      .run({
        id: session.id,
        userId,
        payload: JSON.stringify(session),
        updatedAt,
      });
  }

  public storeTelemetry(userId: string | null, payload: unknown) {
    this.db
      .prepare(
        `
          INSERT INTO telemetry_events (id, user_id, payload, created_at)
          VALUES ($id, $userId, $payload, $createdAt)
        `,
      )
      .run({
        id: `tel_${randomUUID()}`,
        userId,
        payload: JSON.stringify(payload),
        createdAt: new Date().toISOString(),
      });
  }

  private getRequiredUserById(userId: string): CloudUser {
    const row = this.db
      .prepare(
        `
          SELECT *
          FROM users
          WHERE id = $id
        `,
      )
      .get({
        id: userId,
      }) as UserRow | undefined;

    if (!row) {
      throw new AuthError("User account was not found.", 404);
    }

    return toCloudUser(row);
  }

  private getUserByEmail(email: string): CloudUser | null {
    const row = this.getUserRowByEmail(email);
    return row ? toCloudUser(row) : null;
  }

  private getUserRowByEmail(email: string): UserRow | undefined {
    return this.db
      .prepare(
        `
          SELECT *
          FROM users
          WHERE email = $email
        `,
      )
      .get({
        email,
      }) as UserRow | undefined;
  }

  private hasTrialClaim(machineFingerprintHash: string): boolean {
    const row = this.db
      .prepare(
        `
          SELECT fingerprint_hash
          FROM trial_devices
          WHERE fingerprint_hash = $fingerprintHash
        `,
      )
      .get({
        fingerprintHash: machineFingerprintHash,
      }) as { fingerprint_hash: string } | undefined;

    return Boolean(row);
  }

  private createSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        nickname TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        plan TEXT NOT NULL,
        trial_tokens_total INTEGER NOT NULL DEFAULT 0,
        trial_tokens_remaining INTEGER NOT NULL DEFAULT 0,
        trial_granted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trial_devices (
        fingerprint_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        claimed_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS access_tokens (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        revoked_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS remote_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS telemetry_events (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS monitoring_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        message TEXT NOT NULL,
        metadata TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_monitoring_events_created_at ON monitoring_events(created_at);
      CREATE INDEX IF NOT EXISTS idx_monitoring_events_severity ON monitoring_events(severity);

      CREATE TABLE IF NOT EXISTS billing_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        model TEXT NOT NULL,
        cost INTEGER NOT NULL,
        remaining_tokens INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_billing_history_user_id ON billing_history(user_id);
      CREATE INDEX IF NOT EXISTS idx_billing_history_created_at ON billing_history(created_at);
    `);
  }

  public logMonitoringEvent(eventType: string, severity: string, message: string, metadata?: Record<string, unknown>): void {
    this.db
      .prepare(
        `
          INSERT INTO monitoring_events (id, event_type, severity, message, metadata, created_at)
          VALUES ($id, $eventType, $severity, $message, $metadata, $createdAt)
        `,
      )
      .run({
        id: `mon_${randomUUID()}`,
        eventType,
        severity,
        message,
        metadata: metadata ? JSON.stringify(metadata) : null,
        createdAt: new Date().toISOString(),
      });
  }

  public getMonitoringMetrics(since?: string): unknown[] {
    const sinceDate = since || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const rows = this.db
      .prepare(
        `
          SELECT event_type, severity, COUNT(*) as count
          FROM monitoring_events
          WHERE created_at >= $since
          GROUP BY event_type, severity
          ORDER BY count DESC
        `,
      )
      .all({
        since: sinceDate,
      }) as Array<{ event_type: string; severity: string; count: number }>;

    return rows;
  }

  public getRecentErrors(limit = 50): unknown[] {
    const rows = this.db
      .prepare(
        `
          SELECT id, event_type, severity, message, metadata, created_at
          FROM monitoring_events
          WHERE severity IN ('error', 'critical')
          ORDER BY created_at DESC
          LIMIT $limit
        `,
      )
      .all({
        limit,
      }) as Array<{
        id: string;
        event_type: string;
        severity: string;
        message: string;
        metadata: string | null;
        created_at: string;
      }>;

    return rows.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      severity: row.severity,
      message: row.message,
      metadata: row.metadata ? JSON.parse(row.metadata) : null,
      createdAt: row.created_at,
    }));
  }

  public cleanupOldMonitoringEvents(daysToKeep = 30): number {
    const cutoffDate = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000).toISOString();

    const result = this.db
      .prepare(
        `
          DELETE FROM monitoring_events
          WHERE created_at < $cutoffDate
        `,
      )
      .run({
        cutoffDate,
      });

    return Number(result.changes);
  }
}

function toCloudUser(row: UserRow): CloudUser {
  return {
    id: row.id,
    email: row.email,
    nickname: row.nickname,
    plan: row.plan,
    trialTokensTotal: row.trial_tokens_total,
    trialTokensRemaining: row.trial_tokens_remaining,
    trialGranted: Boolean(row.trial_granted),
    createdAt: row.created_at,
  };
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, encoded: string): boolean {
  const [salt, expected] = encoded.split(":");
  if (!salt || !expected) {
    return false;
  }

  const actual = scryptSync(password, salt, 64);
  const expectedBuffer = Buffer.from(expected, "hex");
  if (actual.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(actual, expectedBuffer);
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);
}

function resolveDatabasePath(): string {
  if (process.env.NORTH_CLOUD_DB) {
    return resolve(process.env.NORTH_CLOUD_DB);
  }

  return resolve(process.cwd(), ".agentctl-dev", "north-cloud.sqlite");
}
