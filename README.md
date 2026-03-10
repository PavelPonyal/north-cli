# north

`north` is the CLI shell. `Atlas` is the coding agent inside it.

Default production domain layout:

- `northai.ru` - marketing site
- `app.northai.ru` - auth and account-facing web flows
- `api.northai.ru` - managed backend, billing, updates, gateway chat
- `docs.northai.ru` - docs
- `dl.northai.ru` - release archives and installers

This monorepo ships:

- `apps/cli`: the `north` binary, interactive Atlas shell, install/update commands, provider/session/MCP management
- `packages/agent-core`: trust policy, patch/undo, session sync, telemetry, themes, skills, install metadata
- `packages/provider-layer`: managed, OpenAI-compatible, and Claude-compatible adapters
- `apps/cloud-backend`: mock managed backend for auth, billing, models, gateway chat, updates, and session sync

## Quick start

For local development, keep the CLI pointed at the local backend:

```bash
set NORTH_BACKEND_URL=http://127.0.0.1:8787
npm install
npm run build
npm run dev:backend
node apps/cli/dist/index.js
```

PowerShell:

```powershell
$env:NORTH_BACKEND_URL="http://127.0.0.1:8787"
npm install
npm run build
npm run dev:backend
node apps/cli/dist/index.js
```

## Global install

Build a real npm release tarball:

```bash
npm run release:npm
```

Install that release globally on the current machine:

```bash
npm run install:north:global
```

This simulates the real published flow. Once the package is published, the install path becomes:

```bash
npm install -g north
```

`north update --apply` uses the npm channel when the CLI was installed that way.

## Production URLs

The CLI now reads managed endpoints from environment variables first:

- `NORTH_API_URL` or `NORTH_BACKEND_URL`
- `NORTH_APP_URL`
- `NORTH_SITE_URL`
- `NORTH_BASE_DOMAIN`

Without overrides, the production defaults are:

- `https://northai.ru`
- `https://app.northai.ru`
- `https://api.northai.ru`

## Linked local install

Build and install a real `north` command from the current workspace:

```bash
npm run install:north
```

This creates a linked local install and writes an install manifest so `north update --apply` can rebuild from the same workspace later.

## Core commands

```bash
north
north run "inspect this repo"
north login
north logout
north config
north theme --accent glacier
north skills
north providers
north mcp
north resume
north diff
north commit -m "message"
north update
north update --apply
```

## Interactive shell

The default shell is a branded terminal UI with:

- Atlas conversation panel
- slash command palette
- provider, model, skills, and session pickers
- `/workspace` switching inside the shell
- white and blue `north-frost` theme with accent cycling
- mouse and arrow-key support in menus and the console feed

Core slash commands:

- `/workspace`
- `/login`
- `/provider`
- `/model`
- `/resume`
- `/skill`
- `/theme`
- `/diff`
- `/commit`
- `/undo`
- `/help`

## Notes

- Secrets are stored through the OS keychain via `keytar`.
- Workspace trust is local and required before autonomous edits.
- File writes go through the patch engine and create undo checkpoints.
- The managed backend in this repo is still a mock gateway, but the CLI surface and install/update loop are real.

## Deployment

Production deployment assets live here:

- `docs/deployment/northai-ru.md`
- `deploy/caddy/Caddyfile`
- `deploy/nginx/northai.conf`
- `deploy/systemd/north-cloud-backend.service`
- `deploy/scripts/bootstrap-ubuntu.sh`
- `.env.production.example`
