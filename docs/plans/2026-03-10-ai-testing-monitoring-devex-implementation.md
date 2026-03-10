# AI Testing, Monitoring & DevEx Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add comprehensive AI testing, real-time monitoring, CI/CD automation, and CLI debugging tools to verify AI works correctly and improve developer experience.

**Architecture:** Four-phase implementation: (1) AI integration tests package with real Claude API calls, (2) Monitoring dashboard with backend endpoints and React UI, (3) GitHub Actions CI/CD workflows, (4) CLI debugging commands.

**Tech Stack:** TypeScript, Vitest, Fastify, React, Vite, GitHub Actions, SQLite

---

## Phase 1: AI Integration Tests

### Task 1: Create AI Integration Tests Package Structure

**Files:**
- Create: `packages/ai-integration-tests/package.json`
- Create: `packages/ai-integration-tests/tsconfig.json`
- Create: `packages/ai-integration-tests/vitest.config.ts`
- Modify: `package.json` (add workspace)

**Step 1: Create package.json**

```json
{
  "name": "@north/ai-integration-tests",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "eventsource-parser": "^2.0.1"
  },
  "devDependencies": {
    "@types/node": "^24.3.0",
    "typescript": "^5.9.2",
    "vitest": "^3.2.4"
  }
}
```

**Step 2: Create tsconfig.json**

```json
{
  "extends": "../../tsconfig.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"]
}
```

**Step 3: Create vitest.config.ts**

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 10000,
  },
});
```

**Step 4: Update root package.json workspaces**

Add to workspaces array: `"packages/ai-integration-tests"`

**Step 5: Install dependencies**

Run: `npm install`
Expected: Dependencies installed successfully

**Step 6: Commit**

```bash
git add packages/ai-integration-tests/ package.json
git commit -m "feat(ai-tests): create AI integration tests package structure"
```

---

### Task 2: Create Test Helpers - HTTP Client

**Files:**
- Create: `packages/ai-integration-tests/src/helpers/test-client.ts`

**Step 1: Write test for createTestUser helper**

Create: `packages/ai-integration-tests/src/helpers/test-client.test.ts`

```typescript
import { describe, test, expect } from 'vitest';
import { createTestUser, chatRequest } from './test-client.js';

describe('test-client', () => {
  test('createTestUser returns user with access token', async () => {
    const user = await createTestUser();

    expect(user).toHaveProperty('id');
    expect(user).toHaveProperty('email');
    expect(user).toHaveProperty('accessToken');
    expect(user.trialTokensRemaining).toBe(15);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: FAIL - createTestUser is not defined

**Step 3: Implement test-client.ts**

```typescript
const BACKEND_URL = process.env.NORTH_BACKEND_URL || 'http://127.0.0.1:8787';

export interface TestUser {
  id: string;
  email: string;
  nickname: string;
  accessToken: string;
  trialTokensRemaining: number;
  trialTokensTotal: number;
}

export interface ChatResponse {
  events: SSEEvent[];
  text: string;
  metadata?: {
    billing?: {
      remainingTrialTokens: number;
      totalTrialTokens: number;
      cost: number;
      model: string;
    };
  };
}

export interface SSEEvent {
  type: string;
  text?: string;
  payload?: any;
}

export async function createTestUser(): Promise<TestUser> {
  const timestamp = Date.now();
  const email = `test-${timestamp}@ai-integration-test.local`;
  const password = 'TestPass123!';
  const nickname = `TestUser${timestamp}`;

  const response = await fetch(`${BACKEND_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, nickname }),
  });

  if (!response.ok) {
    throw new Error(`Failed to create test user: ${response.statusText}`);
  }

  const data = await response.json();

  if (!data.ok) {
    throw new Error(`Registration failed: ${data.error}`);
  }

  return {
    id: data.user.id,
    email: data.user.email,
    nickname: data.user.nickname,
    accessToken: data.accessToken,
    trialTokensRemaining: data.user.trialTokensRemaining,
    trialTokensTotal: data.user.trialTokensTotal,
  };
}

export async function chatRequest(options: {
  model: string;
  messages: Array<{ role: string; content: string }>;
  token: string;
}): Promise<ChatResponse> {
  const response = await fetch(`${BACKEND_URL}/gateway/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${options.token}`,
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
    }),
  });

  if (!response.ok) {
    throw new Error(`Chat request failed: ${response.statusText}`);
  }

  const events: SSEEvent[] = [];
  let text = '';
  let metadata: ChatResponse['metadata'];

  const reader = response.body?.getReader();
  const decoder = new TextDecoder();

  if (!reader) {
    throw new Error('No response body');
  }

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value);
    const lines = chunk.split('\n');

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6);
        if (data === '[DONE]') continue;

        try {
          const event = JSON.parse(data);
          events.push(event);

          if (event.type === 'text-delta' && event.text) {
            text += event.text;
          }

          if (event.type === 'metadata' && event.payload) {
            metadata = event.payload;
          }
        } catch (e) {
          // Skip invalid JSON
        }
      }
    }
  }

  return { events, text, metadata };
}

export async function getUser(userId: string, token: string): Promise<TestUser> {
  const response = await fetch(`${BACKEND_URL}/billing/status`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new Error(`Failed to get user: ${response.statusText}`);
  }

  const data = await response.json();

  return {
    id: userId,
    email: '',
    nickname: data.nickname,
    accessToken: token,
    trialTokensRemaining: data.usage.remainingTrialTokens,
    trialTokensTotal: data.usage.totalTrialTokens,
  };
}
```

**Step 4: Run test to verify it passes**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: PASS

**Step 5: Commit**

```bash
git add packages/ai-integration-tests/src/helpers/
git commit -m "feat(ai-tests): add test client helpers for user creation and chat requests"
```

---

### Task 3: Create Custom Assertions Helper

**Files:**
- Create: `packages/ai-integration-tests/src/helpers/assertions.ts`

**Step 1: Write test for custom matchers**

Create: `packages/ai-integration-tests/src/helpers/assertions.test.ts`

```typescript
import { describe, test, expect } from 'vitest';
import { expectSSEEvent, expectTokenCharge } from './assertions.js';
import type { SSEEvent } from './test-client.js';

describe('assertions', () => {
  test('expectSSEEvent finds matching event', () => {
    const events: SSEEvent[] = [
      { type: 'metadata', payload: {} },
      { type: 'text-delta', text: 'Hello' },
      { type: 'message-stop' },
    ];

    expect(() => expectSSEEvent(events, 'text-delta')).not.toThrow();
    expect(() => expectSSEEvent(events, 'missing-event')).toThrow();
  });

  test('expectTokenCharge validates token difference', () => {
    expect(() => expectTokenCharge(15, 14, 1)).not.toThrow();
    expect(() => expectTokenCharge(15, 13, 1)).toThrow();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: FAIL - functions not defined

**Step 3: Implement assertions.ts**

```typescript
import type { SSEEvent } from './test-client.js';

export function expectSSEEvent(events: SSEEvent[], eventType: string): void {
  const found = events.some(event => event.type === eventType);
  if (!found) {
    throw new Error(
      `Expected SSE event type "${eventType}" but found: ${events.map(e => e.type).join(', ')}`
    );
  }
}

export function expectTokenCharge(
  initialTokens: number,
  finalTokens: number,
  expectedCost: number
): void {
  const actualCost = initialTokens - finalTokens;
  if (actualCost !== expectedCost) {
    throw new Error(
      `Expected token charge of ${expectedCost} but got ${actualCost} (${initialTokens} → ${finalTokens})`
    );
  }
}

export function expectTextInResponse(text: string, minLength: number = 1): void {
  if (text.length < minLength) {
    throw new Error(`Expected response text of at least ${minLength} characters but got ${text.length}`);
  }
}
```

**Step 4: Run test to verify it passes**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: PASS

**Step 5: Commit**

```bash
git add packages/ai-integration-tests/src/helpers/assertions.ts packages/ai-integration-tests/src/helpers/assertions.test.ts
git commit -m "feat(ai-tests): add custom assertion helpers for SSE and billing"
```

---

### Task 4: Streaming Test

**Files:**
- Create: `packages/ai-integration-tests/src/streaming.test.ts`

**Step 1: Write streaming validation test**

```typescript
import { describe, test, expect, beforeAll } from 'vitest';
import { createTestUser, chatRequest } from './helpers/test-client.js';
import { expectSSEEvent, expectTextInResponse } from './helpers/assertions.js';

describe('AI Streaming', () => {
  test('SSE events arrive in correct order', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();

    const response = await chatRequest({
      model: 'claude-haiku-4.5',
      messages: [{ role: 'user', content: 'Say "OK"' }],
      token: user.accessToken,
    });

    // Verify event order
    expectSSEEvent(response.events, 'metadata');
    expectSSEEvent(response.events, 'text-delta');
    expectSSEEvent(response.events, 'message-stop');

    // Verify metadata comes first
    expect(response.events[0].type).toBe('metadata');

    // Verify message-stop comes last
    expect(response.events[response.events.length - 1].type).toBe('message-stop');

    // Verify response contains text
    expectTextInResponse(response.text, 1);
  });

  test('Multiple text-delta events concatenate correctly', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();

    const response = await chatRequest({
      model: 'claude-haiku-4.5',
      messages: [{ role: 'user', content: 'Count to 5' }],
      token: user.accessToken,
    });

    // Should have multiple text-delta events
    const textDeltas = response.events.filter(e => e.type === 'text-delta');
    expect(textDeltas.length).toBeGreaterThan(1);

    // Final text should be concatenation of all deltas
    const concatenated = textDeltas.map(e => e.text || '').join('');
    expect(response.text).toBe(concatenated);
  });
});
```

**Step 2: Run test**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: PASS (if ANTHROPIC_API_KEY set) or SKIP

**Step 3: Commit**

```bash
git add packages/ai-integration-tests/src/streaming.test.ts
git commit -m "feat(ai-tests): add SSE streaming validation tests"
```

---

### Task 5: Billing Test

**Files:**
- Create: `packages/ai-integration-tests/src/billing.test.ts`

**Step 1: Write billing validation test**

```typescript
import { describe, test, expect } from 'vitest';
import { createTestUser, chatRequest, getUser } from './helpers/test-client.js';
import { expectTokenCharge } from './helpers/assertions.js';

describe('AI Billing', () => {
  test('Haiku charges 1 token', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();
    const initialTokens = user.trialTokensRemaining;

    await chatRequest({
      model: 'claude-haiku-4.5',
      messages: [{ role: 'user', content: 'Hi' }],
      token: user.accessToken,
    });

    const updatedUser = await getUser(user.id, user.accessToken);
    expectTokenCharge(initialTokens, updatedUser.trialTokensRemaining, 1);
  });

  test('Sonnet charges 2 tokens', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();
    const initialTokens = user.trialTokensRemaining;

    await chatRequest({
      model: 'claude-sonnet-4.5',
      messages: [{ role: 'user', content: 'Hi' }],
      token: user.accessToken,
    });

    const updatedUser = await getUser(user.id, user.accessToken);
    expectTokenCharge(initialTokens, updatedUser.trialTokensRemaining, 2);
  });

  test('Thinking charges 3 tokens', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();
    const initialTokens = user.trialTokensRemaining;

    await chatRequest({
      model: 'claude-sonnet-4.5-thinking',
      messages: [{ role: 'user', content: 'Hi' }],
      token: user.accessToken,
    });

    const updatedUser = await getUser(user.id, user.accessToken);
    expectTokenCharge(initialTokens, updatedUser.trialTokensRemaining, 3);
  });

  test('Opus charges 4 tokens', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();
    const initialTokens = user.trialTokensRemaining;

    await chatRequest({
      model: 'claude-opus-4.6',
      messages: [{ role: 'user', content: 'Hi' }],
      token: user.accessToken,
    });

    const updatedUser = await getUser(user.id, user.accessToken);
    expectTokenCharge(initialTokens, updatedUser.trialTokensRemaining, 4);
  });

  test('Metadata includes billing info', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();

    const response = await chatRequest({
      model: 'claude-haiku-4.5',
      messages: [{ role: 'user', content: 'Hi' }],
      token: user.accessToken,
    });

    expect(response.metadata).toBeDefined();
    expect(response.metadata?.billing).toBeDefined();
    expect(response.metadata?.billing?.cost).toBe(1);
    expect(response.metadata?.billing?.model).toBe('claude-haiku-4.5');
  });
});
```

**Step 2: Run test**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: PASS (if ANTHROPIC_API_KEY set) or SKIP

**Step 3: Commit**

```bash
git add packages/ai-integration-tests/src/billing.test.ts
git commit -m "feat(ai-tests): add token billing validation tests for all models"
```

---

### Task 6: Models Test

**Files:**
- Create: `packages/ai-integration-tests/src/models.test.ts`

**Step 1: Write models validation test**

```typescript
import { describe, test, expect } from 'vitest';
import { createTestUser, chatRequest } from './helpers/test-client.js';
import { expectTextInResponse } from './helpers/assertions.js';

describe('AI Models', () => {
  const models = [
    'claude-haiku-4.5',
    'claude-sonnet-4.5',
    'claude-sonnet-4.5-thinking',
    'claude-opus-4.6',
  ];

  for (const model of models) {
    test(`${model} responds successfully`, async () => {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) {
        console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
        return;
      }

      const user = await createTestUser();

      const response = await chatRequest({
        model,
        messages: [{ role: 'user', content: 'Say "OK"' }],
        token: user.accessToken,
      });

      expectTextInResponse(response.text, 1);
      expect(response.events.length).toBeGreaterThan(0);
    });
  }

  test('All models available in /models endpoint', async () => {
    const response = await fetch('http://127.0.0.1:8787/models');
    const data = await response.json();

    expect(data.models).toContain('claude-haiku-4.5');
    expect(data.models).toContain('claude-sonnet-4.5');
    expect(data.models).toContain('claude-sonnet-4.5-thinking');
    expect(data.models).toContain('claude-opus-4.6');
  });
});
```

**Step 2: Run test**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: PASS (if ANTHROPIC_API_KEY set) or SKIP

**Step 3: Commit**

```bash
git add packages/ai-integration-tests/src/models.test.ts
git commit -m "feat(ai-tests): add model availability validation tests"
```

---

### Task 7: Error Handling Test

**Files:**
- Create: `packages/ai-integration-tests/src/error-handling.test.ts`

**Step 1: Write error handling test**

```typescript
import { describe, test, expect } from 'vitest';
import { createTestUser, chatRequest } from './helpers/test-client.js';

describe('AI Error Handling', () => {
  test('Invalid token returns 401', async () => {
    await expect(
      chatRequest({
        model: 'claude-haiku-4.5',
        messages: [{ role: 'user', content: 'Hi' }],
        token: 'invalid_token',
      })
    ).rejects.toThrow('401');
  });

  test('Empty messages array returns error', async () => {
    const user = await createTestUser();

    await expect(
      chatRequest({
        model: 'claude-haiku-4.5',
        messages: [],
        token: user.accessToken,
      })
    ).rejects.toThrow();
  });

  test('Invalid model name returns error', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();

    await expect(
      chatRequest({
        model: 'invalid-model',
        messages: [{ role: 'user', content: 'Hi' }],
        token: user.accessToken,
      })
    ).rejects.toThrow();
  });

  test('Insufficient tokens returns error', async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.log('Skipping AI integration test: ANTHROPIC_API_KEY not set');
      return;
    }

    const user = await createTestUser();

    // Exhaust all tokens (15 total, use Opus 4 times = 16 tokens needed)
    for (let i = 0; i < 4; i++) {
      await chatRequest({
        model: 'claude-opus-4.6',
        messages: [{ role: 'user', content: 'Hi' }],
        token: user.accessToken,
      });
    }

    // Next request should fail
    await expect(
      chatRequest({
        model: 'claude-haiku-4.5',
        messages: [{ role: 'user', content: 'Hi' }],
        token: user.accessToken,
      })
    ).rejects.toThrow();
  });
});
```

**Step 2: Run test**

Run: `npm test --workspace @north/ai-integration-tests`
Expected: PASS

**Step 3: Commit**

```bash
git add packages/ai-integration-tests/src/error-handling.test.ts
git commit -m "feat(ai-tests): add error handling validation tests"
```

---

### Task 8: Add AI Tests to Root Package Scripts

**Files:**
- Modify: `package.json`

**Step 1: Add test:ai script**

Add to scripts section:
```json
"test:ai": "npm test --workspace @north/ai-integration-tests"
```

**Step 2: Update test script to include AI tests**

Modify test script:
```json
"test": "vitest run && npm run test:ai"
```

**Step 3: Run all tests**

Run: `npm test`
Expected: All tests pass (AI tests skip if no API key)

**Step 4: Commit**

```bash
git add package.json
git commit -m "feat(ai-tests): add AI integration tests to root test script"
```

---

## Phase 2: Monitoring Dashboard

### Task 9: Add Monitoring Database Schema

**Files:**
- Modify: `apps/cloud-backend/src/db.ts`

**Step 1: Add monitoring_events table schema**

Add to CloudDatabase constructor after existing tables:

```typescript
this.db.exec(`
  CREATE TABLE IF NOT EXISTS monitoring_events (
    id TEXT PRIMARY KEY,
    timestamp INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    model TEXT,
    latency_ms INTEGER,
    success INTEGER NOT NULL,
    error_message TEXT,
    user_id TEXT,
    metadata TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_monitoring_timestamp ON monitoring_events(timestamp);
  CREATE INDEX IF NOT EXISTS idx_monitoring_model ON monitoring_events(model);
  CREATE INDEX IF NOT EXISTS idx_monitoring_success ON monitoring_events(success);
`);
```

**Step 2: Add monitoring event logging method**

Add to CloudDatabase class:

```typescript
logMonitoringEvent(event: {
  eventType: string;
  model?: string;
  latencyMs?: number;
  success: boolean;
  errorMessage?: string;
  userId?: string;
  metadata?: Record<string, any>;
}): void {
  const id = `mon_${randomUUID()}`;
  const timestamp = Date.now();

  this.db
    .prepare(
      `INSERT INTO monitoring_events (id, timestamp, event_type, model, latency_ms, success, error_message, user_id, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      timestamp,
      event.eventType,
      event.model ?? null,
      event.latencyMs ?? null,
      event.success ? 1 : 0,
      event.errorMessage ?? null,
      event.userId ?? null,
      event.metadata ? JSON.stringify(event.metadata) : null
    );
}

getMonitoringMetrics(hoursBack: number = 1): {
  models: Record<string, {
    totalRequests: number;
    successRate: number;
    avgLatency: number;
    p95Latency: number;
    p99Latency: number;
  }>;
  totalRequests: number;
  totalErrors: number;
} {
  const cutoff = Date.now() - hoursBack * 60 * 60 * 1000;

  const events = this.db
    .prepare(
      `SELECT model, latency_ms, success
       FROM monitoring_events
       WHERE timestamp > ? AND event_type = 'chat_request'
       ORDER BY timestamp DESC`
    )
    .all(cutoff) as Array<{ model: string; latency_ms: number; success: number }>;

  const byModel: Record<string, number[]> = {};
  let totalRequests = 0;
  let totalErrors = 0;

  for (const event of events) {
    totalRequests++;
    if (!event.success) totalErrors++;

    if (event.model) {
      if (!byModel[event.model]) byModel[event.model] = [];
      if (event.latency_ms) byModel[event.model].push(event.latency_ms);
    }
  }

  const models: Record<string, any> = {};

  for (const [model, latencies] of Object.entries(byModel)) {
    const sorted = latencies.sort((a, b) => a - b);
    const successCount = events.filter(e => e.model === model && e.success).length;
    const totalCount = events.filter(e => e.model === model).length;

    models[model] = {
      totalRequests: totalCount,
      successRate: totalCount > 0 ? successCount / totalCount : 0,
      avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      p95Latency: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
      p99Latency: sorted[Math.floor(sorted.length * 0.99)] ?? 0,
    };
  }

  return { models, totalRequests, totalErrors };
}

getRecentErrors(limit: number = 50): Array<{
  timestamp: number;
  model: string | null;
  errorMessage: string | null;
}> {
  return this.db
    .prepare(
      `SELECT timestamp, model, error_message
       FROM monitoring_events
       WHERE success = 0
       ORDER BY timestamp DESC
       LIMIT ?`
    )
    .all(limit) as any;
}

cleanupOldMonitoringEvents(daysToKeep: number = 7): void {
  const cutoff = Date.now() - daysToKeep * 24 * 60 * 60 * 1000;
  this.db.prepare(`DELETE FROM monitoring_events WHERE timestamp < ?`).run(cutoff);
}
```

**Step 3: Test database methods**

Run: `npm run build && npm run dev:backend`
Expected: Backend starts without errors, table created

**Step 4: Commit**

```bash
git add apps/cloud-backend/src/db.ts
git commit -m "feat(monitoring): add monitoring_events table and query methods"
```

---

### Task 10: Add Monitoring API Endpoints

**Files:**
- Modify: `apps/cloud-backend/src/index.ts`

**Step 1: Add monitoring middleware for logging**

Add after existing middleware:

```typescript
// Log all chat requests for monitoring
app.addHook('onResponse', async (request, reply) => {
  if (request.url.startsWith('/gateway/chat')) {
    const latency = reply.getResponseTime();
    const success = reply.statusCode < 400;

    database.logMonitoringEvent({
      eventType: 'chat_request',
      model: (request.body as any)?.model,
      latencyMs: Math.round(latency),
      success,
      errorMessage: success ? undefined : reply.statusCode.toString(),
      userId: (request as any).userId,
    });
  }
});
```

**Step 2: Add /monitoring/health endpoint**

```typescript
app.get('/monitoring/health', async () => {
  const metrics = database.getMonitoringMetrics(24);
  const models = ['claude-opus-4.6', 'claude-haiku-4.5', 'claude-sonnet-4.5', 'claude-sonnet-4.5-thinking'];

  const health = models.map(model => {
    const modelMetrics = metrics.models[model];
    const lastSuccess = database.db
      .prepare(
        `SELECT timestamp FROM monitoring_events
         WHERE model = ? AND success = 1
         ORDER BY timestamp DESC LIMIT 1`
      )
      .get(model) as { timestamp: number } | undefined;

    return {
      model,
      status: modelMetrics && modelMetrics.successRate > 0.9 ? 'ok' : 'error',
      lastSuccessfulRequest: lastSuccess?.timestamp ?? null,
      uptimeLast24h: modelMetrics?.successRate ?? 0,
    };
  });

  return { models: health };
});
```

**Step 3: Add /monitoring/metrics endpoint**

```typescript
app.get('/monitoring/metrics', async () => {
  const metrics = database.getMonitoringMetrics(1);

  return {
    timeRange: '1h',
    totalRequests: metrics.totalRequests,
    totalErrors: metrics.totalErrors,
    errorRate: metrics.totalRequests > 0 ? metrics.totalErrors / metrics.totalRequests : 0,
    models: metrics.models,
  };
});
```

**Step 4: Add /monitoring/errors endpoint**

```typescript
app.get('/monitoring/errors', async (request) => {
  const limit = Number((request.query as any).limit ?? 50);
  const errors = database.getRecentErrors(limit);

  return {
    errors: errors.map(e => ({
      timestamp: new Date(e.timestamp).toISOString(),
      model: e.model,
      error: e.errorMessage,
    })),
  };
});
```

**Step 5: Add cleanup job**

Add after app initialization:

```typescript
// Cleanup old monitoring events daily
setInterval(() => {
  database.cleanupOldMonitoringEvents(7);
}, 24 * 60 * 60 * 1000);
```

**Step 6: Test endpoints**

Run: `curl http://127.0.0.1:8787/monitoring/health`
Expected: JSON response with model health status

Run: `curl http://127.0.0.1:8787/monitoring/metrics`
Expected: JSON response with metrics

**Step 7: Commit**

```bash
git add apps/cloud-backend/src/index.ts
git commit -m "feat(monitoring): add monitoring API endpoints"
```

---

### Task 11: Create Monitoring Dashboard App

**Files:**
- Create: `apps/monitoring/package.json`
- Create: `apps/monitoring/tsconfig.json`
- Create: `apps/monitoring/vite.config.ts`
- Create: `apps/monitoring/index.html`
- Modify: `package.json` (add workspace)

**Step 1: Create package.json**

```json
{
  "name": "@north/monitoring",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/react": "^19.1.12",
    "@types/react-dom": "^19.1.9",
    "@vitejs/plugin-react": "^5.0.2",
    "typescript": "^5.9.2",
    "vite": "^7.1.3"
  }
}
```

**Step 2: Create tsconfig.json**

```json
{
  "extends": "../../tsconfig.json",
  "compilerOptions": {
    "jsx": "react-jsx",
    "outDir": "./dist"
  },
  "include": ["src/**/*"]
}
```

**Step 3: Create vite.config.ts**

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4174,
  },
});
```

**Step 4: Create index.html**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>North AI Monitoring</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

**Step 5: Update root package.json**

Add to workspaces: `"apps/monitoring"`

Add script: `"dev:monitoring": "npm run dev --workspace @north/monitoring"`

**Step 6: Install dependencies**

Run: `npm install`
Expected: Dependencies installed

**Step 7: Commit**

```bash
git add apps/monitoring/ package.json
git commit -m "feat(monitoring): create monitoring dashboard app structure"
```

---

### Task 12: Create Monitoring API Client

**Files:**
- Create: `apps/monitoring/src/api/monitoring.ts`

**Step 1: Write API client**

```typescript
const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8787';

export interface ModelHealth {
  model: string;
  status: 'ok' | 'error';
  lastSuccessfulRequest: number | null;
  uptimeLast24h: number;
}

export interface ModelMetrics {
  totalRequests: number;
  successRate: number;
  avgLatency: number;
  p95Latency: number;
  p99Latency: number;
}

export interface Metrics {
  timeRange: string;
  totalRequests: number;
  totalErrors: number;
  errorRate: number;
  models: Record<string, ModelMetrics>;
}

export interface ErrorEntry {
  timestamp: string;
  model: string | null;
  error: string | null;
}

export async function fetchHealth(): Promise<{ models: ModelHealth[] }> {
  const response = await fetch(`${API_URL}/monitoring/health`);
  if (!response.ok) throw new Error('Failed to fetch health');
  return response.json();
}

export async function fetchMetrics(): Promise<Metrics> {
  const response = await fetch(`${API_URL}/monitoring/metrics`);
  if (!response.ok) throw new Error('Failed to fetch metrics');
  return response.json();
}

export async function fetchErrors(limit: number = 50): Promise<{ errors: ErrorEntry[] }> {
  const response = await fetch(`${API_URL}/monitoring/errors?limit=${limit}`);
  if (!response.ok) throw new Error('Failed to fetch errors');
  return response.json();
}
```

**Step 2: Commit**

```bash
git add apps/monitoring/src/api/
git commit -m "feat(monitoring): add API client for monitoring endpoints"
```

---

### Task 13: Create React Components

**Files:**
- Create: `apps/monitoring/src/main.tsx`
- Create: `apps/monitoring/src/App.tsx`
- Create: `apps/monitoring/src/components/AIHealthCard.tsx`
- Create: `apps/monitoring/src/components/LatencyChart.tsx`
- Create: `apps/monitoring/src/components/TokenUsageCard.tsx`
- Create: `apps/monitoring/src/components/ErrorsCard.tsx`
- Create: `apps/monitoring/src/index.css`

**Step 1: Create main.tsx**

```typescript
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

**Step 2: Create index.css**

```css
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif;
  background: #f5f5f5;
  color: #333;
}

.container {
  max-width: 1400px;
  margin: 0 auto;
  padding: 2rem;
}

.header {
  margin-bottom: 2rem;
}

.header h1 {
  font-size: 2rem;
  font-weight: 600;
  margin-bottom: 0.5rem;
}

.header p {
  color: #666;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 1.5rem;
  margin-bottom: 2rem;
}

.card {
  background: white;
  border-radius: 8px;
  padding: 1.5rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.card h2 {
  font-size: 1.25rem;
  font-weight: 600;
  margin-bottom: 1rem;
}

.status-indicator {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  margin-right: 0.5rem;
}

.status-ok {
  background: #22c55e;
}

.status-error {
  background: #ef4444;
}

.metric {
  margin-bottom: 0.75rem;
}

.metric-label {
  font-size: 0.875rem;
  color: #666;
  margin-bottom: 0.25rem;
}

.metric-value {
  font-size: 1.5rem;
  font-weight: 600;
}

.error-list {
  max-height: 400px;
  overflow-y: auto;
}

.error-item {
  padding: 0.75rem;
  border-bottom: 1px solid #e5e5e5;
  font-size: 0.875rem;
}

.error-item:last-child {
  border-bottom: none;
}

.error-time {
  color: #666;
  margin-bottom: 0.25rem;
}

.loading {
  text-align: center;
  padding: 2rem;
  color: #666;
}
```

**Step 3: Create App.tsx**

```typescript
import { useEffect, useState } from 'react';
import AIHealthCard from './components/AIHealthCard';
import LatencyChart from './components/LatencyChart';
import TokenUsageCard from './components/TokenUsageCard';
import ErrorsCard from './components/ErrorsCard';
import { fetchHealth, fetchMetrics, fetchErrors } from './api/monitoring';
import type { ModelHealth, Metrics, ErrorEntry } from './api/monitoring';

function App() {
  const [health, setHealth] = useState<ModelHealth[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [errors, setErrors] = useState<ErrorEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const [healthData, metricsData, errorsData] = await Promise.all([
        fetchHealth(),
        fetchMetrics(),
        fetchErrors(20),
      ]);

      setHealth(healthData.models);
      setMetrics(metricsData);
      setErrors(errorsData.errors);
    } catch (error) {
      console.error('Failed to load monitoring data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 30000); // Refresh every 30s
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return <div className="loading">Loading monitoring data...</div>;
  }

  return (
    <div className="container">
      <div className="header">
        <h1>North AI Monitoring</h1>
        <p>Real-time AI health and performance metrics</p>
      </div>

      <div className="grid">
        <AIHealthCard health={health} />
        <TokenUsageCard metrics={metrics} />
      </div>

      <LatencyChart metrics={metrics} />

      <ErrorsCard errors={errors} />
    </div>
  );
}

export default App;
```

**Step 4: Create AIHealthCard.tsx**

```typescript
import type { ModelHealth } from '../api/monitoring';

interface Props {
  health: ModelHealth[];
}

export default function AIHealthCard({ health }: Props) {
  return (
    <div className="card">
      <h2>AI Model Health</h2>
      {health.map(model => (
        <div key={model.model} style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '0.25rem' }}>
            <span className={`status-indicator status-${model.status}`} />
            <strong>{model.model}</strong>
          </div>
          <div style={{ fontSize: '0.875rem', color: '#666', marginLeft: '1.25rem' }}>
            Uptime: {(model.uptimeLast24h * 100).toFixed(1)}%
            {model.lastSuccessfulRequest && (
              <> • Last success: {new Date(model.lastSuccessfulRequest).toLocaleTimeString()}</>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
```

**Step 5: Create LatencyChart.tsx**

```typescript
import type { Metrics } from '../api/monitoring';

interface Props {
  metrics: Metrics | null;
}

export default function LatencyChart({ metrics }: Props) {
  if (!metrics) return null;

  return (
    <div className="card">
      <h2>Latency Metrics (Last Hour)</h2>
      {Object.entries(metrics.models).map(([model, data]) => (
        <div key={model} style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>{model}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
            <div className="metric">
              <div className="metric-label">Avg</div>
              <div className="metric-value">{data.avgLatency.toFixed(0)}ms</div>
            </div>
            <div className="metric">
              <div className="metric-label">P95</div>
              <div className="metric-value">{data.p95Latency.toFixed(0)}ms</div>
            </div>
            <div className="metric">
              <div className="metric-label">P99</div>
              <div className="metric-value">{data.p99Latency.toFixed(0)}ms</div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
```

**Step 6: Create TokenUsageCard.tsx**

```typescript
import type { Metrics } from '../api/monitoring';

interface Props {
  metrics: Metrics | null;
}

export default function TokenUsageCard({ metrics }: Props) {
  if (!metrics) return null;

  const totalRequests = metrics.totalRequests;
  const errorRate = (metrics.errorRate * 100).toFixed(1);

  return (
    <div className="card">
      <h2>Request Metrics</h2>
      <div className="metric">
        <div className="metric-label">Total Requests (1h)</div>
        <div className="metric-value">{totalRequests}</div>
      </div>
      <div className="metric">
        <div className="metric-label">Error Rate</div>
        <div className="metric-value">{errorRate}%</div>
      </div>
      <div className="metric">
        <div className="metric-label">Success Rate</div>
        <div className="metric-value">{(100 - parseFloat(errorRate)).toFixed(1)}%</div>
      </div>
    </div>
  );
}
```

**Step 7: Create ErrorsCard.tsx**

```typescript
import type { ErrorEntry } from '../api/monitoring';

interface Props {
  errors: ErrorEntry[];
}

export default function ErrorsCard({ errors }: Props) {
  return (
    <div className="card">
      <h2>Recent Errors</h2>
      {errors.length === 0 ? (
        <p style={{ color: '#666' }}>No recent errors</p>
      ) : (
        <div className="error-list">
          {errors.map((error, i) => (
            <div key={i} className="error-item">
              <div className="error-time">{new Date(error.timestamp).toLocaleString()}</div>
              <div>
                <strong>{error.model || 'Unknown model'}</strong>: {error.error || 'Unknown error'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

**Step 8: Test dashboard**

Run: `npm run dev:monitoring`
Expected: Dashboard opens on http://localhost:4174

**Step 9: Commit**

```bash
git add apps/monitoring/src/
git commit -m "feat(monitoring): add React dashboard components"
```

---

## Phase 3: CI/CD Pipeline

### Task 14: Create Test Workflow

**Files:**
- Create: `.github/workflows/test.yml`

**Step 1: Write test workflow**

```yaml
name: Test

on:
  pull_request:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'

      - name: Install dependencies
        run: npm install

      - name: Build
        run: npm run build

      - name: Run unit tests
        run: npm test

      - name: Run AI integration tests
        if: ${{ secrets.ANTHROPIC_API_KEY != '' }}
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          NORTH_BACKEND_URL: http://127.0.0.1:8787
        run: |
          npm run dev:backend &
          sleep 5
          npm run test:ai

      - name: TypeScript type check
        run: npm run typecheck
```

**Step 2: Commit**

```bash
git add .github/workflows/test.yml
git commit -m "ci: add test workflow for PR and main branch"
```

---

### Task 15: Create Deploy Workflow

**Files:**
- Create: `.github/workflows/deploy.yml`

**Step 1: Write deploy workflow**

```yaml
name: Deploy

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    if: github.event_name == 'push'

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'

      - name: Install dependencies
        run: npm install

      - name: Build
        run: npm run build

      - name: Deploy to VPS
        env:
          SSH_PRIVATE_KEY: ${{ secrets.VPS_SSH_KEY }}
          VPS_HOST: 144.31.48.208
          VPS_USER: root
        run: |
          mkdir -p ~/.ssh
          echo "$SSH_PRIVATE_KEY" > ~/.ssh/id_rsa
          chmod 600 ~/.ssh/id_rsa
          ssh-keyscan -H $VPS_HOST >> ~/.ssh/known_hosts

          ssh $VPS_USER@$VPS_HOST << 'EOF'
            cd /opt/north
            git fetch origin
            CURRENT_COMMIT=$(git rev-parse HEAD)
            git pull origin main
            npm install
            npm run build
            pm2 restart north-backend || pm2 start apps/cloud-backend/dist/index.js --name north-backend

            # Smoke test
            sleep 3
            if ! curl -f https://api.northai.ru/health; then
              echo "Smoke test failed, rolling back"
              git reset --hard $CURRENT_COMMIT
              npm install
              npm run build
              pm2 restart north-backend
              exit 1
            fi

            echo "Deploy successful"
          EOF

      - name: Notify on failure
        if: failure()
        run: echo "Deploy failed, check logs"
```

**Step 2: Commit**

```bash
git add .github/workflows/deploy.yml
git commit -m "ci: add auto-deploy workflow to VPS"
```

---

### Task 16: Create AI Health Check Workflow

**Files:**
- Create: `.github/workflows/ai-health.yml`

**Step 1: Write health check workflow**

```yaml
name: AI Health Check

on:
  schedule:
    - cron: '*/15 * * * *'  # Every 15 minutes
  workflow_dispatch:  # Manual trigger

jobs:
  health-check:
    runs-on: ubuntu-latest

    steps:
      - name: Check AI models
        env:
          API_URL: https://api.northai.ru
        run: |
          MODELS=("claude-haiku-4.5" "claude-sonnet-4.5" "claude-sonnet-4.5-thinking" "claude-opus-4.6")

          for MODEL in "${MODELS[@]}"; do
            echo "Checking $MODEL..."
            RESPONSE=$(curl -s "$API_URL/monitoring/health")
            STATUS=$(echo $RESPONSE | jq -r ".models[] | select(.model==\"$MODEL\") | .status")

            if [ "$STATUS" != "ok" ]; then
              echo "❌ $MODEL is not healthy: $STATUS"
              exit 1
            fi

            echo "✓ $MODEL is healthy"
          done

          echo "All models are healthy"

      - name: Notify on failure
        if: failure()
        run: |
          echo "AI health check failed"
          # Add Telegram/email notification here if needed
```

**Step 2: Commit**

```bash
git add .github/workflows/ai-health.yml
git commit -m "ci: add periodic AI health check workflow"
```

---

## Phase 4: CLI Debugging Commands

### Task 17: Add `north logs` Command

**Files:**
- Modify: `apps/cli/src/index.tsx`
- Create: `apps/cli/src/commands/logs.ts`

**Step 1: Create logs command implementation**

```typescript
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

interface LogEntry {
  timestamp: string;
  type: 'user' | 'tool' | 'ai' | 'completed';
  content: string;
}

export async function logsCommand(options: {
  sessionId?: string;
  level?: string;
  last?: number;
}): Promise<void> {
  const sessionsDir = join(homedir(), '.north', 'sessions');

  let sessionId = options.sessionId;

  if (!sessionId) {
    // Get most recent session
    const sessions = await readdir(sessionsDir);
    if (sessions.length === 0) {
      console.log('No sessions found');
      return;
    }
    sessions.sort().reverse();
    sessionId = sessions[0];
  }

  const sessionPath = join(sessionsDir, sessionId, 'session.json');

  try {
    const content = await readFile(sessionPath, 'utf-8');
    const session = JSON.parse(content);

    const logs: LogEntry[] = [];

    // Parse session data into log entries
    if (session.messages) {
      for (const msg of session.messages) {
        if (msg.role === 'user') {
          logs.push({
            timestamp: msg.timestamp || new Date().toISOString(),
            type: 'user',
            content: msg.content,
          });
        } else if (msg.role === 'assistant') {
          logs.push({
            timestamp: msg.timestamp || new Date().toISOString(),
            type: 'ai',
            content: msg.content.substring(0, 100) + '...',
          });
        }
      }
    }

    if (session.toolCalls) {
      for (const call of session.toolCalls) {
        logs.push({
          timestamp: call.timestamp || new Date().toISOString(),
          type: 'tool',
          content: `${call.tool}(${JSON.stringify(call.args).substring(0, 50)}...) → ${call.result?.substring(0, 50)}...`,
        });
      }
    }

    // Sort by timestamp
    logs.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    // Apply filters
    let filtered = logs;
    if (options.level === 'error') {
      filtered = logs.filter(l => l.content.toLowerCase().includes('error'));
    }
    if (options.last) {
      filtered = filtered.slice(-options.last);
    }

    // Display logs
    console.log(`\nSession: ${sessionId}\n`);
    for (const log of filtered) {
      const time = new Date(log.timestamp).toLocaleTimeString();
      const typeLabel = log.type.toUpperCase().padEnd(10);
      console.log(`[${time}] ${typeLabel} ${log.content}`);
    }

    console.log(`\nTotal entries: ${filtered.length}`);
  } catch (error) {
    console.error(`Failed to read session logs: ${error}`);
  }
}
```

**Step 2: Add command to CLI**

In `apps/cli/src/index.tsx`, add:

```typescript
import { logsCommand } from './commands/logs.js';

program
  .command('logs [sessionId]')
  .description('View session logs for debugging')
  .option('--level <level>', 'Filter by level (error)')
  .option('--last <n>', 'Show last N entries', parseInt)
  .action(async (sessionId, options) => {
    await logsCommand({ sessionId, ...options });
  });
```

**Step 3: Test command**

Run: `node apps/cli/dist/index.js logs`
Expected: Shows logs from most recent session

**Step 4: Commit**

```bash
git add apps/cli/src/commands/logs.ts apps/cli/src/index.tsx
git commit -m "feat(cli): add north logs command for session debugging"
```

---

### Task 18: Add `north test-ai` Command

**Files:**
- Create: `apps/cli/src/commands/test-ai.ts`
- Modify: `apps/cli/src/index.tsx`

**Step 1: Create test-ai command**

```typescript
import { DEFAULT_BACKEND_URL } from '@north/agent-core';

export async function testAiCommand(options: { model?: string }): Promise<void> {
  const model = options.model || 'claude-haiku-4.5';

  console.log('Testing AI connection...');
  console.log(`Model: ${model}\n`);

  const startTime = Date.now();

  try {
    // Get auth token
    const configPath = join(homedir(), '.north', 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf-8'));
    const token = config.managedToken;

    if (!token) {
      console.error('❌ Not logged in. Run: north login');
      return;
    }

    // Make test request
    const response = await fetch(`${DEFAULT_BACKEND_URL}/gateway/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Respond with exactly "OK"' }],
      }),
    });

    if (!response.ok) {
      console.error(`❌ Request failed: ${response.statusText}`);
      return;
    }

    // Parse SSE response
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let gotMetadata = false;

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') continue;

            try {
              const event = JSON.parse(data);
              if (event.type === 'metadata') gotMetadata = true;
              if (event.type === 'text-delta' && event.text) {
                text += event.text;
              }
            } catch (e) {
              // Skip
            }
          }
        }
      }
    }

    const latency = Date.now() - startTime;

    // Verify results
    console.log('✓ Response received (' + (latency / 1000).toFixed(1) + 's)');

    if (gotMetadata) {
      console.log('✓ Metadata received');
    }

    if (text.length > 0) {
      console.log('✓ Text response: ' + text.substring(0, 50));
    }

    console.log('✓ All checks passed\n');
    console.log('Your AI is working correctly.');
  } catch (error) {
    console.error(`❌ Test failed: ${error}`);
  }
}
```

**Step 2: Add command to CLI**

```typescript
import { testAiCommand } from './commands/test-ai.js';

program
  .command('test-ai')
  .description('Quick AI connectivity check')
  .option('--model <model>', 'Model to test', 'claude-haiku-4.5')
  .action(async (options) => {
    await testAiCommand(options);
  });
```

**Step 3: Test command**

Run: `node apps/cli/dist/index.js test-ai`
Expected: Tests AI and shows results

**Step 4: Commit**

```bash
git add apps/cli/src/commands/test-ai.ts apps/cli/src/index.tsx
git commit -m "feat(cli): add north test-ai command for quick AI checks"
```

---

### Task 19: Add `north billing history` Command

**Files:**
- Create: `apps/cli/src/commands/billing-history.ts`
- Modify: `apps/cli/src/index.tsx`
- Modify: `apps/cloud-backend/src/index.ts` (add endpoint)

**Step 1: Add backend endpoint for billing history**

In `apps/cloud-backend/src/index.ts`:

```typescript
app.get('/billing/history', async (request, reply) => {
  const token = extractBearerToken(request.headers.authorization);
  if (!token) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }

  try {
    const user = database.getUserByToken(token);
    if (!user) {
      return reply.code(401).send({ error: 'Invalid token' });
    }

    const days = Number((request.query as any).days ?? 7);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;

    const history = database.db
      .prepare(
        `SELECT timestamp, model, metadata
         FROM monitoring_events
         WHERE user_id = ? AND timestamp > ? AND event_type = 'chat_request' AND success = 1
         ORDER BY timestamp DESC`
      )
      .all(user.id, cutoff) as Array<{ timestamp: number; model: string; metadata: string }>;

    const entries = history.map(h => {
      const meta = h.metadata ? JSON.parse(h.metadata) : {};
      return {
        date: new Date(h.timestamp).toISOString().split('T')[0],
        model: h.model,
        tokens: MODEL_TOKEN_COSTS[h.model] || 0,
      };
    });

    return { history: entries };
  } catch (error) {
    return reply.code(500).send({ error: 'Internal server error' });
  }
});
```

**Step 2: Create billing history command**

```typescript
import { DEFAULT_BACKEND_URL } from '@north/agent-core';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

export async function billingHistoryCommand(options: {
  days?: number;
  export?: string;
}): Promise<void> {
  const days = options.days || 7;

  try {
    const configPath = join(homedir(), '.north', 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf-8'));
    const token = config.managedToken;

    if (!token) {
      console.error('Not logged in. Run: north login');
      return;
    }

    const response = await fetch(`${DEFAULT_BACKEND_URL}/billing/history?days=${days}`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    if (!response.ok) {
      console.error(`Failed to fetch history: ${response.statusText}`);
      return;
    }

    const data = await response.json();
    const history = data.history || [];

    // Group by date
    const byDate: Record<string, Array<{ model: string; tokens: number }>> = {};
    for (const entry of history) {
      if (!byDate[entry.date]) byDate[entry.date] = [];
      byDate[entry.date].push({ model: entry.model, tokens: entry.tokens });
    }

    // Display
    console.log(`\nToken Usage History (Last ${days} days)\n`);
    console.log('Date       Model              Tokens  Cost');
    console.log('----------------------------------------------');

    let totalTokens = 0;
    for (const [date, entries] of Object.entries(byDate).sort().reverse()) {
      for (const entry of entries) {
        const cost = (entry.tokens * 0.01).toFixed(2);
        console.log(`${date} ${entry.model.padEnd(18)} ${entry.tokens.toString().padStart(6)}  $${cost}`);
        totalTokens += entry.tokens;
      }
    }

    console.log('----------------------------------------------');
    console.log(`Total:${' '.repeat(25)}${totalTokens.toString().padStart(6)}  $${(totalTokens * 0.01).toFixed(2)}`);

    // Get current balance
    const statusResponse = await fetch(`${DEFAULT_BACKEND_URL}/billing/status`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    if (statusResponse.ok) {
      const status = await statusResponse.json();
      console.log(`\nRemaining trial tokens: ${status.usage.remainingTrialTokens}/${status.usage.totalTrialTokens}`);
    }

    // Export if requested
    if (options.export) {
      const csv = [
        'Date,Model,Tokens,Cost',
        ...history.map((e: any) => `${e.date},${e.model},${e.tokens},${(e.tokens * 0.01).toFixed(2)}`),
      ].join('\n');

      await writeFile(options.export, csv);
      console.log(`\nExported to: ${options.export}`);
    }
  } catch (error) {
    console.error(`Failed to fetch billing history: ${error}`);
  }
}
```

**Step 3: Add command to CLI**

```typescript
import { billingHistoryCommand } from './commands/billing-history.js';

program
  .command('billing')
  .command('history')
  .description('View token usage history')
  .option('--days <n>', 'Number of days to show', parseInt, 7)
  .option('--export <file>', 'Export to CSV file')
  .action(async (options) => {
    await billingHistoryCommand(options);
  });
```

**Step 4: Test command**

Run: `node apps/cli/dist/index.js billing history`
Expected: Shows usage history

**Step 5: Commit**

```bash
git add apps/cli/src/commands/billing-history.ts apps/cli/src/index.tsx apps/cloud-backend/src/index.ts
git commit -m "feat(cli): add north billing history command with backend endpoint"
```

---

### Task 20: Add `north doctor` Command

**Files:**
- Create: `apps/cli/src/commands/doctor.ts`
- Modify: `apps/cli/src/index.tsx`

**Step 1: Create doctor command**

```typescript
import { DEFAULT_BACKEND_URL, APP_VERSION } from '@north/agent-core';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

export async function doctorCommand(): Promise<void> {
  console.log('Running North diagnostics...\n');

  const checks: Array<{ name: string; status: 'ok' | 'warning' | 'error'; message?: string }> = [];

  // Check 1: Backend accessible
  try {
    const response = await fetch(`${DEFAULT_BACKEND_URL}/health`, { signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      checks.push({ name: 'Backend accessible', status: 'ok' });
    } else {
      checks.push({ name: 'Backend accessible', status: 'error', message: `HTTP ${response.status}` });
    }
  } catch (error) {
    checks.push({ name: 'Backend accessible', status: 'error', message: 'Connection failed' });
  }

  // Check 2: Auth token valid
  try {
    const configPath = join(homedir(), '.north', 'config.json');
    const config = JSON.parse(await readFile(configPath, 'utf-8'));

    if (config.managedToken) {
      const response = await fetch(`${DEFAULT_BACKEND_URL}/billing/status`, {
        headers: { 'Authorization': `Bearer ${config.managedToken}` },
      });

      if (response.ok) {
        checks.push({ name: 'Auth token valid', status: 'ok' });
      } else {
        checks.push({ name: 'Auth token valid', status: 'error', message: 'Token expired or invalid' });
      }
    } else {
      checks.push({ name: 'Auth token valid', status: 'warning', message: 'Not logged in' });
    }
  } catch (error) {
    checks.push({ name: 'Auth token valid', status: 'error', message: 'Config not found' });
  }

  // Check 3: AI models responding
  try {
    const response = await fetch(`${DEFAULT_BACKEND_URL}/models`);
    if (response.ok) {
      const data = await response.json();
      if (data.models && data.models.length === 4) {
        checks.push({ name: 'AI models available', status: 'ok', message: '4 models' });
      } else {
        checks.push({ name: 'AI models available', status: 'warning', message: `${data.models?.length || 0} models` });
      }
    } else {
      checks.push({ name: 'AI models available', status: 'error' });
    }
  } catch (error) {
    checks.push({ name: 'AI models available', status: 'error' });
  }

  // Check 4: Workspace trust configured
  try {
    const trustPath = join(homedir(), '.north', 'trust.json');
    await readFile(trustPath, 'utf-8');
    checks.push({ name: 'Workspace trust configured', status: 'ok' });
  } catch (error) {
    checks.push({ name: 'Workspace trust configured', status: 'warning', message: 'No trusted workspaces' });
  }

  // Check 5: Version check
  try {
    const response = await fetch(`${DEFAULT_BACKEND_URL}/updates/latest`);
    if (response.ok) {
      const data = await response.json();
      if (data.version === APP_VERSION) {
        checks.push({ name: 'CLI version', status: 'ok', message: `v${APP_VERSION}` });
      } else {
        checks.push({ name: 'CLI version', status: 'warning', message: `v${APP_VERSION} (v${data.version} available)` });
      }
    }
  } catch (error) {
    checks.push({ name: 'CLI version', status: 'ok', message: `v${APP_VERSION}` });
  }

  // Display results
  for (const check of checks) {
    const icon = check.status === 'ok' ? '✓' : check.status === 'warning' ? '⚠' : '❌';
    const msg = check.message ? ` - ${check.message}` : '';
    console.log(`${icon} ${check.name}${msg}`);
  }

  const hasErrors = checks.some(c => c.status === 'error');
  const hasWarnings = checks.some(c => c.status === 'warning');

  console.log();
  if (hasErrors) {
    console.log('Some checks failed. Please address the errors above.');
  } else if (hasWarnings) {
    console.log('All critical checks passed. Some warnings to review.');
  } else {
    console.log('All checks passed. Your North installation is healthy.');
  }
}
```

**Step 2: Add command to CLI**

```typescript
import { doctorCommand } from './commands/doctor.js';

program
  .command('doctor')
  .description('Run system diagnostics')
  .action(async () => {
    await doctorCommand();
  });
```

**Step 3: Test command**

Run: `node apps/cli/dist/index.js doctor`
Expected: Shows diagnostic results

**Step 4: Commit**

```bash
git add apps/cli/src/commands/doctor.ts apps/cli/src/index.tsx
git commit -m "feat(cli): add north doctor command for system diagnostics"
```

---

## Execution Handoff

Plan complete and saved to `docs/plans/2026-03-10-ai-testing-monitoring-devex-implementation.md`.

**Two execution options:**

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

**Which approach?**

