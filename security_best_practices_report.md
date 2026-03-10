# North Managed Models And Secret Handling Report

## Executive Summary

North now uses a real managed model catalog with server-side credit billing, a `15`-credit trial, and a server-only Anthropic-compatible upstream key path.

The most important security change is this:

- the managed upstream API key is no longer written into user-visible or user-readable CLI runtime settings
- the managed upstream API key is only read on the backend from server environment variables
- incoming auth headers and API-key-style headers are redacted from Fastify logs

This does **not** make the key magically impossible to steal in every threat model. If the VPS is compromised, the process environment is dumped, or the key is pasted into chats, screenshots, commits, or logs outside this repo, it can still be exposed. What has been fixed here is the product-side leakage path.

## Scope

Reviewed and changed:

- [C:\тест кодекса\apps\cloud-backend\src\db.ts](C:\тест кодекса\apps\cloud-backend\src\db.ts)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts](C:\тест кодекса\apps\cloud-backend\src\index.ts)
- [C:\тест кодекса\packages\agent-core\src\managed-runtime.ts](C:\тест кодекса\packages\agent-core\src\managed-runtime.ts)
- [C:\тест кодекса\packages\agent-core\src\config.ts](C:\тест кодекса\packages\agent-core\src\config.ts)
- [C:\тест кодекса\packages\agent-core\src\constants.ts](C:\тест кодекса\packages\agent-core\src\constants.ts)
- [C:\тест кодекса\apps\cli\src\tui.ts](C:\тест кодекса\apps\cli\src\tui.ts)
- [C:\тест кодекса\apps\cli\src\session-app.tsx](C:\тест кодекса\apps\cli\src\session-app.tsx)
- [C:\тест кодекса\apps\site\src\app.tsx](C:\тест кодекса\apps\site\src\app.tsx)
- [C:\тест кодекса\packages\site-shared\src\en.ts](C:\тест кодекса\packages\site-shared\src\en.ts)
- [C:\тест кодекса\packages\site-shared\src\ru.ts](C:\тест кодекса\packages\site-shared\src\ru.ts)
- [C:\тест кодекса\packages\agent-core\tests\managed-runtime.test.ts](C:\тест кодекса\packages\agent-core\tests\managed-runtime.test.ts)

## Implemented Product Changes

### 1. Trial balance raised to 15 credits

The managed trial total is now `15`, not `10`.

Evidence:

- [C:\тест кодекса\apps\cloud-backend\src\db.ts:6](C:\тест кодекса\apps\cloud-backend\src\db.ts:6)
- [C:\тест кодекса\apps\cloud-backend\src\db.ts:100](C:\тест кодекса\apps\cloud-backend\src\db.ts:100)
- [C:\тест кодекса\apps\cloud-backend\src\db.ts:101](C:\тест кодекса\apps\cloud-backend\src\db.ts:101)

User-facing copy was updated in:

- [C:\тест кодекса\apps\cli\src\tui.ts:1005](C:\тест кодекса\apps\cli\src\tui.ts:1005)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:826](C:\тест кодекса\apps\cloud-backend\src\index.ts:826)
- [C:\тест кодекса\packages\site-shared\src\en.ts:57](C:\тест кодекса\packages\site-shared\src\en.ts:57)
- [C:\тест кодекса\packages\site-shared\src\en.ts:76](C:\тест кодекса\packages\site-shared\src\en.ts:76)
- [C:\тест кодекса\packages\site-shared\src\en.ts:230](C:\тест кодекса\packages\site-shared\src\en.ts:230)
- [C:\тест кодекса\packages\site-shared\src\ru.ts:57](C:\тест кодекса\packages\site-shared\src\ru.ts:57)
- [C:\тест кодекса\packages\site-shared\src\ru.ts:76](C:\тест кодекса\packages\site-shared\src\ru.ts:76)
- [C:\тест кодекса\packages\site-shared\src\ru.ts:230](C:\тест кодекса\packages\site-shared\src\ru.ts:230)
- [C:\тест кодекса\apps\site\src\app.tsx:425](C:\тест кодекса\apps\site\src\app.tsx:425)
- [C:\тест кодекса\apps\site\src\app.tsx:426](C:\тест кодекса\apps\site\src\app.tsx:426)

### 2. Managed model catalog is fixed and credit-based

Active managed models:

- `claude-haiku-4.5` = `1` credit
- `claude-sonnet-4.5` = `2` credits
- `claude-sonnet-4.5-thinking` = `3` credits
- `claude-opus-4.6` = `4` credits

Backend billing source of truth:

- [C:\тест кодекса\apps\cloud-backend\src\db.ts:7](C:\тест кодекса\apps\cloud-backend\src\db.ts:7)
- [C:\тест кодекса\apps\cloud-backend\src\db.ts:231](C:\тест кодекса\apps\cloud-backend\src\db.ts:231)

CLI source of truth:

- [C:\тест кодекса\packages\agent-core\src\constants.ts:22](C:\тест кодекса\packages\agent-core\src\constants.ts:22)
- [C:\тест кодекса\apps\cli\src\tui.ts:2080](C:\тест кодекса\apps\cli\src\tui.ts:2080)
- [C:\тест кодекса\apps\cli\src\session-app.tsx:703](C:\тест кодекса\apps\cli\src\session-app.tsx:703)

### 3. CLI now hides the technical provider surface

Managed provider is shown as `North Cloud`, not as a raw endpoint with transport details.

Evidence:

- [C:\тест кодекса\apps\cli\src\tui.ts:1042](C:\тест кодекса\apps\cli\src\tui.ts:1042)
- [C:\тест кодекса\apps\cli\src\tui.ts:1043](C:\тест кодекса\apps\cli\src\tui.ts:1043)
- [C:\тест кодекса\apps\cli\src\session-app.tsx:694](C:\тест кодекса\apps\cli\src\session-app.tsx:694)
- [C:\тест кодекса\apps\cli\src\session-app.tsx:695](C:\тест кодекса\apps\cli\src\session-app.tsx:695)

When the user changes the managed model, the product keeps the model pinned across config/runtime sync.

### 4. Hidden managed runtime settings now contain no secret API key

The local runtime settings file still stores non-secret managed runtime knobs such as:

- base URL
- model id
- non-sensitive CLI/runtime flags
- catalog metadata

But it no longer persists `ANTHROPIC_API_KEY`.

Evidence:

- [C:\тест кодекса\packages\agent-core\src\managed-runtime.ts:47](C:\тест кодекса\packages\agent-core\src\managed-runtime.ts:47)
- [C:\тест кодекса\packages\agent-core\src\managed-runtime.ts:106](C:\тест кодекса\packages\agent-core\src\managed-runtime.ts:106)
- [C:\тест кодекса\packages\agent-core\tests\managed-runtime.test.ts:45](C:\тест кодекса\packages\agent-core\tests\managed-runtime.test.ts:45)
- [C:\тест кодекса\packages\agent-core\tests\managed-runtime.test.ts:51](C:\тест кодекса\packages\agent-core\tests\managed-runtime.test.ts:51)

Impact:

- a local user can inspect `%APPDATA%\\north\\config\\managed-runtime-settings.json`
- but they should no longer find the upstream Anthropic secret there

### 5. Managed upstream key is server-only

The backend reads the managed upstream secret from:

- `NORTH_MANAGED_ANTHROPIC_API_KEY`
- fallback `ANTHROPIC_API_KEY`

Evidence:

- [C:\тест кодекса\apps\cloud-backend\src\index.ts:35](C:\тест кодекса\apps\cloud-backend\src\index.ts:35)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:36](C:\тест кодекса\apps\cloud-backend\src\index.ts:36)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:37](C:\тест кодекса\apps\cloud-backend\src\index.ts:37)

The actual outbound request that uses the secret is backend-only:

- [C:\тест кодекса\apps\cloud-backend\src\index.ts:433](C:\тест кодекса\apps\cloud-backend\src\index.ts:433)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:441](C:\тест кодекса\apps\cloud-backend\src\index.ts:441)

There is no code path in the client that injects this key into:

- public site bundle
- auth HTML
- CLI config
- managed runtime settings file

### 6. Backend gateway now proxies real upstream responses

`/gateway/chat` now:

1. authenticates the North account
2. checks available credits
3. calls the upstream Anthropic-compatible endpoint from the server
4. streams the response back to the CLI
5. debits managed credits on success path

Evidence:

- [C:\тест кодекса\apps\cloud-backend\src\index.ts:405](C:\тест кодекса\apps\cloud-backend\src\index.ts:405)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:433](C:\тест кодекса\apps\cloud-backend\src\index.ts:433)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:486](C:\тест кодекса\apps\cloud-backend\src\index.ts:486)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:487](C:\тест кодекса\apps\cloud-backend\src\index.ts:487)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:1862](C:\тест кодекса\apps\cloud-backend\src\index.ts:1862)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:1893](C:\тест кодекса\apps\cloud-backend\src\index.ts:1893)

Fallback behavior still exists if no managed upstream key is configured, but that fallback stays on the backend and does not expose a secret.

## Security Hardening Implemented

### A. Auth/API headers are redacted from backend logs

Fastify logger redaction now removes incoming secret-bearing headers from normal logs.

Evidence:

- [C:\тест кодекса\apps\cloud-backend\src\index.ts:11](C:\тест кодекса\apps\cloud-backend\src\index.ts:11)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:14](C:\тест кодекса\apps\cloud-backend\src\index.ts:14)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:16](C:\тест кодекса\apps\cloud-backend\src\index.ts:16)
- [C:\тест кодекса\apps\cloud-backend\src\index.ts:18](C:\тест кодекса\apps\cloud-backend\src\index.ts:18)

This protects:

- managed account bearer tokens sent by CLI
- accidental inbound `x-api-key` headers

### B. Repo secret scan result

A regex search for obvious secret patterns like `sk-...` returned no matches in the repo after this change.

This is a useful sanity check, not a full DLP system.

## Verification Performed

Commands executed:

```powershell
npm test
npm run build
rg -n "sk-[A-Za-z0-9_-]+" C:\тест кодекса
rg -n "10 trial|10 managed|ANTHROPIC_API_KEY|NORTH_MANAGED_RUNTIME_ANTHROPIC_API_KEY" C:\тест кодекса\apps C:\тест кодекса\packages
```

Observed results:

- test suite passed
- TypeScript build passed
- no obvious hard-coded API key patterns remained in repo files
- no local managed runtime path writes the upstream key anymore

## What Is Secure Now

### Stronger than before

- users do not receive the upstream Anthropic secret in CLI settings
- users do not receive the upstream Anthropic secret in hidden runtime settings
- the public site does not carry the upstream Anthropic secret
- the backend does not log bearer headers or x-api-key headers in standard Fastify logs
- managed model pricing is centralized and consistent across site, CLI, and backend

### Still true

Absolute “nobody and no way” security is impossible. The strongest correct statement is:

> In this codebase, the managed upstream key is now server-side only and is not intentionally exposed to users, client config, client bundles, or standard request logs.

## Residual Risks

### R1. Server compromise still exposes the key

If someone gets:

- root on the VPS
- access to the process environment
- access to systemd unit/env files
- access to secret stores used by deployment

then they can still extract the managed upstream key.

Severity: High  
Status: inherent to any server-side secret

### R2. Previously pasted key should be considered exposed

A key pasted into chat, screenshots, notes, or other human channels should be treated as compromised even if it never entered the repo.

Severity: High  
Recommendation: rotate the upstream key

### R3. Outbound secret is still present in process memory

The backend must hold the key in memory to call the upstream provider. That is normal, but it means memory dumps or advanced host compromise can still recover it.

Severity: Medium

### R4. Same-user local machine access is not a secure boundary

The runtime settings file is no longer secret-bearing, but a local user can still inspect it because it is part of app state under the user profile.

Severity: Low  
Status: acceptable because the file no longer contains the secret

## Required Deployment Practice

Do this on the server:

```env
NORTH_MANAGED_ANTHROPIC_BASE_URL=https://api.kiro.cheap
NORTH_MANAGED_ANTHROPIC_API_KEY=YOUR_REAL_SERVER_SIDE_KEY
```

Do **not** do this:

- do not put the real upstream key in repo files
- do not put the real upstream key in `VITE_*`
- do not put the real upstream key in public site HTML
- do not put the real upstream key in CLI config JSON
- do not put the real upstream key in `managed-runtime-settings.json`

## Recommended Next Steps

1. Rotate the current upstream key if it is the same key that was ever pasted outside the server.
2. Store the rotated key only in server env or a secret manager.
3. Rebuild and redeploy backend plus site to production.
4. Restart `north-cloud-backend`.
5. Verify:
   - `https://api.northai.ru/health`
   - site signup text shows `15` trial credits
   - CLI billing shows the new model pricing
   - `%APPDATA%\\north\\config\\managed-runtime-settings.json` has no `ANTHROPIC_API_KEY`

## Bottom Line

The product is now materially safer than before:

- `15`-credit trial is live in code
- managed pricing is consistent
- real managed upstream calls happen server-side
- the upstream API key no longer leaks into local managed settings
- auth and API-key headers are redacted from backend logs

The one thing you should still do immediately outside the codebase is rotate any real key that has ever been pasted into chat or otherwise shared manually.
