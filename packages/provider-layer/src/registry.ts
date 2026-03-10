import { ClaudeCompatibleAdapter } from "./claude-compatible.js";
import { ManagedGatewayAdapter } from "./managed.js";
import { OpenAiCompatibleAdapter } from "./openai-compatible.js";
import type { ProviderAdapter, ProviderConfig, ProviderKind } from "./types.js";

export class ProviderRegistry {
  private readonly adapters = new Map<ProviderKind, ProviderAdapter>([
    ["managed", new ManagedGatewayAdapter()],
    ["openai-compatible", new OpenAiCompatibleAdapter()],
    ["claude-compatible", new ClaudeCompatibleAdapter()],
  ]);

  public getAdapter(kind: ProviderKind): ProviderAdapter {
    const adapter = this.adapters.get(kind);
    if (!adapter) {
      throw new Error(`Unsupported provider kind: ${kind}`);
    }

    return adapter;
  }

  public async validate(config: ProviderConfig) {
    return this.getAdapter(config.type).validateConfig(config);
  }

  public kinds(): ProviderKind[] {
    return [...this.adapters.keys()];
  }
}

