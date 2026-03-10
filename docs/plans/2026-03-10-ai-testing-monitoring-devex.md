# AI Testing, Monitoring & Developer Experience

**Date:** 2026-03-10
**Status:** Approved
**Priority:** High

## Overview

Improve developer experience and confidence in AI functionality through comprehensive testing, real-time monitoring, automated deployment, and debugging tools.

## Goals

1. **Verify AI works correctly** - Integration tests with real Claude API calls
2. **Detect issues early** - Monitoring dashboard and automated health checks
3. **Faster iteration** - CI/CD pipeline with automated deployment
4. **Better debugging** - CLI commands for troubleshooting

## Non-Goals

- Full observability stack (Prometheus/Grafana) - too heavy for current scale
- Distributed tracing - single backend, not needed yet
- Load testing - current traffic doesn't require it

## Design

### 1. AI Integration Tests

**Location:** `packages/ai-integration-tests/`

**Structure:**
```
packages/ai-integration-tests/
├── src/
│   ├── streaming.test.ts      # SSE streaming validation
│   ├── billing.test.ts        # Token charging verification
│   ├── models.test.ts         # All 4 models respond correctly
│   ├── error-handling.test.ts # Rate limits, timeouts, errors
│   └── helpers/
│       ├── test-client.ts     # HTTP client for tests
│       └── assertions.ts      # Custom SSE/billing assertions
```

**How it works:**

1. Tests use real backend (localhost:8787 or production API)
2. Create test user with trial tokens
3. Make real AI requests through `/gateway/chat`
4. Verify:
   - SSE events arrive in correct order (metadata → text-delta → message-stop)
   - Tokens charged correctly (Haiku=1, Sonnet=2, Thinking=3, Opus=4)
   - Response contains text
   - Errors handled properly (rate limits, timeouts, invalid requests)

**API Keys:**

- Local: `ANTHROPIC_API_KEY` from `.env`
- CI: GitHub Secrets
- Tests skip if key missing (don't block PRs)

**Example test:**

```typescript
test('Haiku model responds and charges 1 token', async () => {
  const user = await createTestUser();
  const initialTokens = user.trialTokensRemaining;

  const response = await chatRequest({
    model: 'claude-haiku-4.5',
    messages: [{ role: 'user', content: 'Hi' }],
    token: user.accessToken
  });

  expect(response.events).toContainSSEEvent('text-delta');
  expect(response.events).toContainSSEEvent('message-stop');

  const updatedUser = await getUser(user.id);
  expect(updatedUser.trialTokensRemaining).toBe(initialTokens - 1);
});
```

### 2. Monitoring Dashboard

**Location:** `apps/monitoring/` - lightweight React app

**Structure:**
```
apps/monitoring/
├── src/
│   ├── App.tsx
│   ├── components/
│   │   ├── AIHealthCard.tsx      # Model status indicators
│   │   ├── LatencyChart.tsx      # P50/P95/P99 latency
│   │   ├── TokenUsageCard.tsx    # Daily token consumption
│   │   └── ErrorsCard.tsx        # Recent errors list
│   └── api/
│       └── monitoring.ts         # API client
```

**Backend endpoints** (add to `apps/cloud-backend`):

```typescript
GET /monitoring/health
// Returns: status per model (ok/error), last successful request timestamp

GET /monitoring/metrics
// Returns last hour:
// - avg/p95/p99 latency by model
// - total requests, errors
// - tokens consumed

GET /monitoring/errors?limit=50
// Recent errors with timestamp, model, error message
```

**Dashboard displays:**

1. **AI Health Status** - Green/red indicator per model
   - Last successful request
   - 24h uptime percentage

2. **Latency Chart** - Line chart with P50/P95/P99
   - Auto-refresh every 30 seconds
   - Breakdown by model

3. **Token Usage** - Today's consumption
   - Total tokens
   - Breakdown by model
   - Estimated cost

4. **Recent Errors** - Last 20 errors
   - Timestamp, model, error type
   - Quick way to spot issues

**Access:**

- Protected by basic auth or admin token
- Available at `https://api.northai.ru/monitoring`
- Internal use only

**Metrics storage:**

- SQLite table: `monitoring_events`
- Keep last 7 days
- Auto-cleanup old records

### 3. CI/CD Pipeline

**Location:** `.github/workflows/`

**Workflows:**

**3.1 Test Workflow (`test.yml`)**

Runs on every PR and push to main:

```yaml
- Checkout code
- Setup Node 22
- npm install
- npm run build
- npm test (unit tests - always)
- npm run test:ai (integration tests - if ANTHROPIC_API_KEY exists)
- TypeScript type check
```

Result: PR blocked if tests fail

**3.2 Deploy Workflow (`deploy.yml`)**

Auto-deploy to VPS after merge to main:

```yaml
- Build project locally
- SSH to VPS (144.31.48.208)
- git pull on VPS
- npm install && npm run build
- Restart backend (pm2 restart north-backend)
- Smoke test: curl https://api.northai.ru/health
- If smoke test fails - rollback to previous commit
```

Security:
- SSH key in GitHub Secrets
- Deploy only from main branch
- Automatic rollback on errors

**3.3 AI Health Check (`ai-health.yml`)**

Runs every 15 minutes:

```yaml
- Make test request to production API
- Verify all 4 models respond
- If fail - send notification (Telegram/email)
```

Result: Know about issues before users do

**Required GitHub Secrets:**
- `VPS_SSH_KEY` - for deployment
- `ANTHROPIC_API_KEY` - for AI tests
- `TELEGRAM_BOT_TOKEN` (optional) - for alerts

### 4. CLI Debugging Commands

**Location:** `apps/cli/src/index.tsx`

**4.1 `north logs [sessionId]`**

View session logs for debugging:

```bash
north logs                    # Last session
north logs ses_abc123         # Specific session
north logs --level error      # Filter by level
north logs --last 50          # Last N entries
```

Output format:
```
[2026-03-10 03:15:23] USER: "Fix the bug in auth.ts"
[2026-03-10 03:15:25] TOOL: read_file(auth.ts) → 150 lines
[2026-03-10 03:15:28] AI: "I found the issue..."
[2026-03-10 03:15:30] TOOL: write_file(auth.ts) → success
[2026-03-10 03:15:32] COMPLETED (9.2s total)
```

**4.2 `north test-ai`**

Quick AI connectivity check:

```bash
north test-ai
north test-ai --model claude-haiku-4.5
```

Actions:
- Send simple request "Hi, respond with 'OK'"
- Verify response received
- Show latency
- Verify tokens charged

Output:
```
Testing AI connection...
✓ Model: claude-haiku-4.5
✓ Response received (1.2s)
✓ Tokens charged: 1
✓ All checks passed

Your AI is working correctly.
```

**4.3 `north billing history`**

Token usage history:

```bash
north billing history
north billing history --days 7
north billing history --export billing.csv
```

Output:
```
Token Usage History (Last 7 days)

Date       Model              Tokens  Cost
----------------------------------------------
2026-03-10 claude-sonnet-4.5  2       $0.02
2026-03-10 claude-haiku-4.5   1       $0.01
2026-03-09 claude-opus-4.6    4       $0.04
----------------------------------------------
Total:                         7       $0.07

Remaining trial tokens: 8/15
```

**4.4 `north doctor`**

System diagnostics (like `brew doctor`):

```bash
north doctor
```

Checks:
- ✓ Backend accessible
- ✓ Auth token valid
- ✓ AI models responding
- ✓ MCP servers start
- ✓ Workspace trust configured
- ⚠ Old CLI version (update available)

**Implementation notes:**

Commands use existing API endpoints + local data from `~/.north/`. Only `billing history` requires new backend endpoint `/billing/history`.

## Data Flow

### AI Integration Tests
```
Test → Create user → Chat request → Verify SSE events → Check token balance → Assert
```

### Monitoring
```
Backend → Log event to monitoring_events table → Dashboard polls /monitoring/metrics → Display charts
```

### CI/CD
```
PR → GitHub Actions → Run tests → Merge → Deploy workflow → SSH to VPS → Deploy → Smoke test
```

### CLI Commands
```
User runs command → CLI reads ~/.north/ or calls API → Format output → Display
```

## Error Handling

**AI Integration Tests:**
- Skip if no API key (don't block development)
- Retry on transient errors (rate limits)
- Clear error messages on failures

**Monitoring:**
- Graceful degradation if metrics unavailable
- Show "No data" instead of crashing
- Auto-reconnect on connection loss

**CI/CD:**
- Rollback on deployment failure
- Notify on health check failures
- Preserve logs for debugging

**CLI Commands:**
- Handle offline mode gracefully
- Show helpful error messages
- Suggest fixes for common issues

## Testing Strategy

**Unit tests:**
- Test helpers and utilities
- Mock API responses

**Integration tests:**
- Real API calls (with API key)
- Verify end-to-end flows

**Smoke tests:**
- Production health checks
- Basic functionality verification

## Deployment Plan

**Phase 1: AI Integration Tests**
1. Create package structure
2. Implement test helpers
3. Write 4 core test files
4. Add to CI pipeline

**Phase 2: Monitoring Dashboard**
1. Add monitoring endpoints to backend
2. Create monitoring_events table
3. Build React dashboard
4. Deploy to production

**Phase 3: CI/CD Pipeline**
1. Create GitHub Actions workflows
2. Set up GitHub Secrets
3. Test deployment to VPS
4. Enable auto-deploy

**Phase 4: CLI Commands**
1. Implement `north logs`
2. Implement `north test-ai`
3. Implement `north billing history`
4. Implement `north doctor`
5. Update CLI help text

## Success Metrics

- **AI reliability:** 99%+ success rate on integration tests
- **Monitoring:** < 5 minute detection time for AI issues
- **Deployment:** < 5 minute deploy time from merge to production
- **Developer experience:** Reduced time to diagnose issues by 50%

## Future Enhancements

- Alerting via Telegram/Slack
- Historical metrics (30+ days)
- Performance profiling tools
- Automated rollback on error spike
- Multi-region health checks
