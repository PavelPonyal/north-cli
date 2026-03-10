import { describe, expect, it } from "vitest";

import { buildManagedUpstreamUrl } from "../src/managed-upstream.js";

describe("buildManagedUpstreamUrl", () => {
  it("adds /v1 for a bare Anthropic-compatible base URL", () => {
    expect(buildManagedUpstreamUrl("https://api.kiro.cheap", "messages")).toBe(
      "https://api.kiro.cheap/v1/messages",
    );
  });

  it("preserves an explicit /v1 prefix", () => {
    expect(buildManagedUpstreamUrl("https://api.kiro.cheap/v1", "messages")).toBe(
      "https://api.kiro.cheap/v1/messages",
    );
  });

  it("preserves a prefixed proxy path before /v1", () => {
    expect(buildManagedUpstreamUrl("https://proxy.example/anthropic", "messages")).toBe(
      "https://proxy.example/anthropic/v1/messages",
    );
  });

  it("does not append the route twice when the base URL already targets messages", () => {
    expect(buildManagedUpstreamUrl("https://api.kiro.cheap/v1/messages", "messages")).toBe(
      "https://api.kiro.cheap/v1/messages",
    );
  });
});
