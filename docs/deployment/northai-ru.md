# North AI Production Deployment

This repo is ready to run the current managed backend behind the `northai.ru` domain family.

## Recommended domain layout

- `northai.ru` - public landing page
- `app.northai.ru` - welcome, signup, signin, account flows
- `api.northai.ru` - backend API, billing, updates, sessions, managed chat
- `docs.northai.ru` - docs
- `dl.northai.ru` - installers and release artifacts

For v1, the Fastify backend still powers `app.northai.ru` and `api.northai.ru`, but `northai.ru` now serves a separate static React site built from `apps/site`.

## DNS

Create these records first:

- `@` -> your web server or edge
- `app` -> the server or proxy that fronts the backend
- `api` -> the same server or proxy as `app`
- `www` -> the same server or a redirect to `northai.ru`
- `docs` -> docs hosting
- `dl` -> release hosting or object storage

If you are keeping everything on one VPS at first, `@`, `app`, and `api` can all point to the same IP.

## Environment

Use [`.env.production.example`](../../.env.production.example) as the starting point.

Important variables:

- `NORTH_SITE_URL=https://northai.ru`
- `NORTH_APP_URL=https://app.northai.ru`
- `NORTH_API_URL=https://api.northai.ru`
- `NORTH_CORS_ORIGINS=https://northai.ru,https://app.northai.ru,https://api.northai.ru`
- `NORTH_CLOUD_DB=/var/lib/north/north-cloud.sqlite`

## Reverse proxy

Ready-to-use templates:

- [`deploy/caddy/Caddyfile`](../../deploy/caddy/Caddyfile)
- [`deploy/nginx/northai.conf`](../../deploy/nginx/northai.conf)
- [`deploy/systemd/north-cloud-backend.service`](../../deploy/systemd/north-cloud-backend.service)
- [`deploy/scripts/bootstrap-ubuntu.sh`](../../deploy/scripts/bootstrap-ubuntu.sh)

The templates now:

- serve `/opt/north/apps/site/dist` for `northai.ru`
- redirect `www.northai.ru` to `northai.ru`
- proxy `app.northai.ru` and `api.northai.ru` to `127.0.0.1:8787`

After deploy, make sure the static site build exists:

```bash
cd /opt/north
npm install
npm run build
```

## What changed in code

The CLI now defaults to the public production URLs unless you override them with env vars:

- [`packages/agent-core/src/constants.ts`](../../packages/agent-core/src/constants.ts)

The backend now:

- emits public device-login URLs on `app.northai.ru`
- uses an origin allowlist instead of wildcard CORS
- exposes public URL metadata in `/health`
- renders locale-aware auth pages with the same brand tokens as the public site

The public site now lives in:

- [`apps/site`](../../apps/site)
- [`packages/site-shared`](../../packages/site-shared)

File:

- [`apps/cloud-backend/src/index.ts`](../../apps/cloud-backend/src/index.ts)

## Local development

For local work, override the backend URL before running the CLI:

PowerShell:

```powershell
$env:NORTH_BACKEND_URL="http://127.0.0.1:8787"
```

That keeps local development on localhost even though production defaults point at `api.northai.ru`.

## Rollout order

1. Point DNS for `northai.ru`, `app.northai.ru`, and `api.northai.ru`.
2. Issue TLS certificates.
3. Build the monorepo so `apps/site/dist` exists.
4. Deploy the backend behind the reverse proxy.
5. Set production env vars from `.env.production.example`.
6. Verify `https://northai.ru`.
7. Verify `https://api.northai.ru/health`.
8. Verify `north login` opens the welcome flow on `app.northai.ru`.
9. Publish `north` so default installs use the production backend.

## VPS note

Your current target of one small VPS is acceptable for v1. The included bootstrap script assumes Ubuntu and installs Node 22 plus Caddy:

```bash
sudo bash deploy/scripts/bootstrap-ubuntu.sh
```
