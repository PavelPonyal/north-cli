# AGENTS.md

Coding guidelines for AI agents working in this repository.

## Quick Reference

**Project**: North CLI and Atlas coding agent monorepo  
**Language**: TypeScript (ES2022, NodeNext modules)  
**Package Manager**: npm workspaces  
**Test Framework**: Vitest  
**Node**: >=22.0.0

## Build & Test Commands

```bash
# Build all packages (required before running)
npm run build

# Type checking
npm run typecheck

# Tests
npm test                                                      # All tests
npx vitest run packages/ai-integration-tests/src/file.test.ts # Single test file
npx vitest run -t "test name pattern"                        # Specific test
npm run test:ai                                               # AI tests (needs ANTHROPIC_API_KEY)

# Development servers
npm run dev:cli          # CLI with tsx watch
npm run dev:backend      # Backend on port 8787
npm run dev:site         # Marketing site
npm run dev:monitoring   # Monitoring dashboard
```

## Code Style

### Imports - CRITICAL

**Always use `.js` extensions in imports, even for `.ts` files** (ESM requirement):

```typescript
// ✅ Correct
import { loadConfig } from "./config.js";
import { AgentRuntime } from "@north/agent-core";

// ❌ Wrong - build will fail
import { loadConfig } from "./config";
```

**Import order**: Node built-ins (`node:*`) → External packages → Workspace packages (`@north/*`) → Relative imports → Type imports

### TypeScript

- **Strict mode**: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`
- **Target**: ES2022, **Modules**: NodeNext (ESM)
- **Avoid `any`**: Use `unknown` or proper types
- **Prefer interfaces** for objects, **type aliases** for unions
- **Export types** from `types.ts` files

### Formatting & Naming

- **Indentation**: 2 spaces, **Quotes**: Double, **Semicolons**: Required
- **Files**: kebab-case (`agent-runtime.ts`)
- **Classes/Interfaces**: PascalCase (`AgentRuntime`, `AppConfig`)
- **Functions/Variables**: camelCase (`loadConfig`, `workspaceRoot`)
- **Constants**: SCREAMING_SNAKE_CASE (`MAX_AGENT_TURNS`)

### Error Handling

```typescript
// Descriptive errors with context
throw new Error(`Workspace ${workspaceRoot} is not trusted. Trust it first.`);

// Try-catch for expected failures
try {
  return normalizeConfig(JSON.parse(raw));
} catch {
  return buildDefaultConfig();
}
```

**No silent failures**: Log or throw, don't swallow errors.

### Async & Exports

- **Always async/await**, never raw Promises
- **Use Promise.all** for parallel operations
- **Barrel exports** in `index.ts`: `export * from "./agent.js";`
- **Named exports only** (no default exports)

## Architecture

**Dependency Injection**: Classes accept optional dependencies via constructor:
```typescript
export class AgentRuntime {
  constructor(options?: { providerRegistry?: ProviderRegistry }) {
    this.providerRegistry = options?.providerRegistry ?? new ProviderRegistry();
  }
}
```

**Interface-Based Abstractions**: Define interfaces for swappable implementations:
```typescript
export interface SecretStore {
  getSecret(account: string, key: string): Promise<string | null>;
}
export class KeychainSecretStore implements SecretStore { /* ... */ }
```

## Testing

- **Files**: `*.test.ts`, **Globals**: `describe`, `test`, `expect`
- **Naming**: Descriptive sentences: `test('validates valid SSE event format', () => { ... })`
- **Async**: Use `async` functions, await promises
- **Timeouts**: Configure in `vitest.config.ts` (default 30s)

## Common Pitfalls

1. Forgetting `.js` extensions → Build fails
2. Using `any` type → Type safety lost
3. Not awaiting promises → Race conditions
4. Hardcoding paths → Use `resolve()` and workspace root
5. Silent error swallowing → Debugging nightmare

## Workflow

1. `npm run typecheck` after changes
2. `npx vitest run <path>` for tests
3. `npm run build` before testing CLI
4. Check `.js` extensions in imports
5. Add tests for new functionality

## Monorepo Structure

```
apps/
  cli/              # north binary (blessed/ink TUI)
  cloud-backend/    # Fastify backend (port 8787)
  site/             # React marketing site
  monitoring/       # React monitoring dashboard
packages/
  agent-core/       # Core runtime, tools, trust, patch engine
  provider-layer/   # Provider adapters (managed/openai/claude)
  site-shared/      # Shared utilities
  ai-integration-tests/  # Test suite
```

**Build order matters**: Run `npm run build` at root to compile in dependency order.

## Additional Resources

- `CLAUDE.md` - Detailed architecture and development workflow
- `README.md` - Quick start and deployment info
- `TODO.md` - Current development status
