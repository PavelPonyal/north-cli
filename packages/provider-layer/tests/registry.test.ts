import { describe, expect, it } from "vitest";

import { ProviderRegistry } from "../src/index.js";

describe("ProviderRegistry", () => {
  const registry = new ProviderRegistry();

  it("exposes the expected provider kinds", () => {
    expect(registry.kinds()).toEqual(["managed", "openai-compatible", "claude-compatible"]);
  });

  it("validates managed configs", async () => {
    const result = await registry.validate({
      id: "managed",
      type: "managed",
      label: "Managed",
      baseUrl: "http://127.0.0.1:8787",
      managedAuth: true,
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects missing BYOK api keys for compatible providers", async () => {
    const result = await registry.validate({
      id: "claude",
      type: "claude-compatible",
      label: "Claude",
      baseUrl: "https://example.com/v1",
    });

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("apiKeyRef");
  });
});
