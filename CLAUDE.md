# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

North is a CLI shell for Atlas, a commercial coding agent. This monorepo contains:

- **apps/cli**: The `north` binary - interactive TUI shell with blessed/ink, command handling, auth flows
- **apps/cloud-backend**: Mock managed backend (Fastify) - auth, billing, model gateway, session sync
- **apps/site**: Marketing site (React + Vite)
- **apps/monitoring**: Monitoring dashboard (React + Vite) - system metrics and health visualization
- **packages/agent-core**: Core agent runtime - trust policy, patch engine, session management, tools, MCP client, skills
- **packages/provider-layer**: Provider adapters - managed gateway, OpenAI-compatible, Claude-compatible
- **packages/site-shared**: Shared routing and content utilities
- **packages/ai-integration-tests**: AI integration test suite for provider adapters and billing

## Development Commands

```bash
# Install dependencies
npm install

# Build all packages (TypeScript compilation)
npm run build

# Development servers
npm run dev:cli          # Run CLI with tsx (apps/cli/src/index.tsx)
npm run dev:backend      # Run backend with watch (port 8787)
npm run dev:site         # Run Vite dev server (marketing site)
npm run dev:monitoring   # Run monitoring dashboard dev server

# Testing
npm test                 # Run all tests with vitest
npm run test:ai          # Run AI integration tests only
npx vitest               # Run tests in watch mode
npx vitest run <path>    # Run specific test file
npm run typecheck        # Type check all packages

# Local installation
npm run install:north    # Build and install north command locally
npm run install:north:global  # Install as global npm package
```

## Environment Setup

For local development, point CLI to local backend:

```bash
# Bash/Linux/macOS
export NORTH_BACKEND_URL=http://127.0.0.1:8787

# PowerShell
$env:NORTH_BACKEND_URL="http://127.0.0.1:8787"

# Windows CMD
set NORTH_BACKEND_URL=http://127.0.0.1:8787
```

Then run in separate terminals:
1. `npm run build && npm run dev:backend` (starts backend on port 8787)
2. `node apps/cli/dist/index.js` (starts CLI pointing to local backend)

## Architecture

### Monorepo Structure

This is an npm workspaces monorepo with TypeScript composite projects. Packages depend on each other:
- `apps/cli` depends on `@north/agent-core` and `@north/provider-layer`
- `apps/cloud-backend` depends on `@north/provider-layer`
- `apps/site` and `apps/monitoring` are independent React apps
- All packages share `tsconfig.base.json` configuration

Build order matters: run `npm run build` at root to compile all packages in dependency order.

### Trust and Security Model

- **Workspace Trust**: Users must explicitly trust a workspace before autonomous file edits. On first run in a new workspace, CLI prompts for trust confirmation.
- **Trust Store**: `~/.north/trust.json` tracks trusted workspace hashes (computed from absolute path)
- **Policy Guards**: Block dangerous operations (shell commands with `sudo`, `rm -rf`, HTTP mutations, paths outside workspace)
- **Patch Engine**: All file writes go through patch engine with undo checkpoints stored in `~/.north/undo/`

### Agent Runtime Flow

The CLI (`apps/cli`) initializes an `AgentRuntime` instance which orchestrates the agent loop:

1. **Trust Check**: Verify workspace is trusted, prompt if not
2. **Session Creation**: Each task creates or resumes a session (stored in `~/.north/sessions/`)
3. **Workspace Scanning**: Scans workspace respecting .gitignore, caches results in `~/.north/cache/`
4. **Provider Resolution**: Load config, resolve provider adapter (managed/openai/claude), retrieve API key from keychain
5. **Conversation Loop**: Max 3 turns (configurable via `MAX_AGENT_TURNS` constant in `packages/agent-core/src/constants.ts`)
6. **Tool Execution**: Tools return audit entries persisted to `~/.north/audit/`
7. **Verification**: Optional targeted verification after task completion (runs linters/type checkers on changed files)
8. **Session Sync**: If managed provider, sync session to cloud backend

### Provider System

Three provider types in `packages/provider-layer`:
- **managed**: Routes through North Cloud backend, handles auth/billing (requires `north login`)
- **openai-compatible**: Direct OpenAI API or compatible endpoints (requires API key in keychain)
- **claude-compatible**: Direct Anthropic API (requires API key in keychain)

Provider configs stored in `~/.north/config.json` with secrets in OS keychain via keytar. Configure providers via:
- TUI: Use `/provider` command to add/switch providers
- CLI: `north providers` to list, `north config` to view configuration
- Manual: Edit `~/.north/config.json` and use keychain for secrets

Each provider config includes: `id`, `type`, `label`, `baseUrl` (for compatible providers), and `defaultModel`.

### MCP Integration

- MCP client in `packages/agent-core/src/mcp.ts`
- Spawns MCP servers as child processes, communicates via JSON-RPC over stdio
- MCP servers configured in `~/.north/config.json` (global) or `.mcp.json` (workspace-specific)
- Tools from MCP servers exposed alongside built-in tools
- Configure via TUI: Use `/mcp` command to add/remove servers
- Server format: `{ "command": "node", "args": ["server.js"], "env": {...} }`
- **Note**: `.mcp.json` in workspace is for North CLI only, not for Claude Code's MCP configuration

### Skills System

Built-in skills (prompt modifiers) in `packages/agent-core/src/skills.ts`:
- **patchsmith**: Prefer minimal diffs, clean edits, reversible changes
- **reviewer**: Look for regressions, missing verification, broken assumptions
- **researcher**: Front-load context gathering, compare implementation options
- **shipper**: Bias toward end-to-end completion, not partial analysis

Skills add prompt additions to agent context. Toggle via `/skill` in TUI or configure in `~/.north/config.json`.

### Tools Registry

Built-in tools in `packages/agent-core/src/tools.ts`:
- **fs**: Read files, list workspace, write files (via patch engine), undo writes
- **shell**: Execute shell commands with policy guards (blocks `sudo`, `rm -rf`, etc.)
- **git**: Git operations (status, diff, log, commit)
- **web_search**: Web search (if configured with search provider)
- **web_fetch**: Fetch and parse web content
- **http_request**: HTTP requests with policy guards (requires confirmation for POST/PUT/DELETE)
- **mcp_call**: Call MCP server tools

Tool execution returns `ToolExecutionResult` with audit entry. All tool calls logged to `~/.north/audit/`.

## CLI Usage

The CLI has two modes:

**Interactive TUI** (default): Run `north` to enter the interactive shell with slash commands:
- `/workspace` - Switch workspace or show current
- `/login`, `/logout` - Managed account auth
- `/provider`, `/model` - Switch provider/model
- `/resume` - Resume previous sessions
- `/skill` - Toggle built-in skills
- `/theme` - Change accent color (ice, glacier, arctic)
- `/diff`, `/commit`, `/undo` - Git operations
- `/help` - Show command help

**One-shot commands**: Run tasks directly from shell:
- `north run "task description"` - Execute single task
- `north login` - Open auth flow
- `north config` - Show configuration
- `north providers`, `north skills`, `north mcp` - List resources
- `north update --apply` - Self-update

## Key Files

- `packages/agent-core/src/agent.ts`: Main AgentRuntime class, conversation loop
- `packages/agent-core/src/patch-engine.ts`: File mutation with undo support
- `packages/agent-core/src/tools.ts`: Tool definitions and execution
- `packages/agent-core/src/policy.ts`: Security policy evaluation
- `packages/agent-core/src/trust-store.ts`: Workspace trust management
- `apps/cli/src/tui.ts`: Terminal UI implementation (blessed-based)
- `apps/cli/src/index.tsx`: CLI command definitions (commander)
- `apps/cloud-backend/src/index.ts`: Backend API routes and auth flows

## Testing

Tests use vitest. Test locations:
- `packages/agent-core/tests/` - Core runtime tests (config, patch-engine, managed-runtime)
- `apps/cli/tests/` - CLI-specific tests (auth)
- `apps/cloud-backend/tests/` - Backend tests (managed-upstream)
- `packages/ai-integration-tests/src/` - AI integration tests (billing, models, error-handling)

Run individual test files:

```bash
npx vitest run packages/agent-core/tests/patch-engine.test.ts
npx vitest run packages/ai-integration-tests/src/billing.test.ts
```

Test structure follows pattern: `describe` blocks with `it` test cases. AI integration tests require provider configuration and make real API calls (use sparingly).

## Installation Flows

Three installation channels:
1. **linked-workspace**: `npm run install:north` - creates launcher pointing to local build (for development)
2. **npm**: `npm install -g north` - published npm package (standard installation)
3. **github-release**: Download from releases, extract, run installer (alternative distribution)

Install manifest stored in `~/.north/install.json` tracks installation method. The `north update --apply` command uses this to determine update strategy (rebuild from workspace, npm update, or download new release).

## Production Deployment

Default domain layout:
- `northai.ru` - marketing site (apps/site)
- `app.northai.ru` - auth and account flows (apps/site auth pages)
- `api.northai.ru` - managed backend (apps/cloud-backend)
- `docs.northai.ru` - documentation
- `dl.northai.ru` - release archives

Deployment configs in `deploy/`:
- `deploy/caddy/Caddyfile` - Caddy reverse proxy config
- `deploy/nginx/northai.conf` - Nginx config
- `deploy/systemd/north-cloud-backend.service` - systemd service
- `deploy/scripts/bootstrap-ubuntu.sh` - Ubuntu setup script

Environment variables (see `.env.production.example`):
- `NORTH_BASE_DOMAIN`, `NORTH_SITE_URL`, `NORTH_APP_URL`, `NORTH_API_URL` - Domain configuration
- `NORTH_CLOUD_DB` - SQLite database path (default: `/var/lib/north/north-cloud.sqlite`)
- `NORTH_MANAGED_ANTHROPIC_BASE_URL`, `NORTH_MANAGED_ANTHROPIC_API_KEY` - Upstream API config
- `NORTH_CORS_ORIGINS` - Allowed CORS origins for browser requests

Backend runs on port 8787 by default. Use reverse proxy (Caddy/Nginx) for HTTPS and domain routing.

## TypeScript Configuration

- Base config: `tsconfig.base.json` - strict mode, NodeNext modules
- Each package has own `tsconfig.json` extending base
- Composite project setup for incremental builds
- Target: ES2022, Module: NodeNext

## Configuration and State

North stores configuration and state in `~/.north/`:
- `config.json` - Provider configs, enabled skills, theme preferences
- `trust.json` - Trusted workspace hashes
- `install.json` - Installation manifest for updates
- `sessions/` - Persisted conversation sessions
- `undo/` - Patch engine undo checkpoints
- `audit/` - Tool execution audit logs
- `cache/` - Workspace scan cache

Secrets (API keys, tokens) stored in OS keychain via keytar, not in config files.

## Gotchas

- **Keytar native dependency**: Requires node-gyp and build tools on Windows
- **Node version**: Requires Node.js >=22.0.0 (specified in package.json engines)
- **Blessed TUI**: Terminal UI requires compatible terminal emulator (works on most modern terminals)
- **Windows paths**: CLI handles Windows paths with spaces, uses WindowsApps or LocalAppData for binaries
- **Session state**: Sessions persist across CLI restarts, stored as JSON in `~/.north/sessions/`
- **Workspace cache**: Workspace scans cached in `~/.north/cache/`, invalidate by deleting cache files
- **MCP timeout**: MCP server requests timeout after 15 seconds
- **Max turns**: Agent conversation limited to 3 turns by default (configurable via `MAX_AGENT_TURNS` constant)
- **Security**: Never commit `.mcp.json` with credentials - add to `.gitignore` and use environment variables or keychain
