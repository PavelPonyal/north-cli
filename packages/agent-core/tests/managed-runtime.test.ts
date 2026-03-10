import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  buildDefaultConfig,
  getAppPaths,
  getManagedModelCatalog,
  loadManagedRuntimeSettings,
  syncManagedRuntimeSettings,
} from "../src/index.js";

describe("managed runtime settings", () => {
  afterEach(() => {
    delete process.env.NORTH_HOME;
    delete process.env.NORTH_MANAGED_RUNTIME_ANTHROPIC_API_KEY;
    delete process.env.NORTH_MANAGED_ANTHROPIC_API_KEY;
  });

  it("exposes the expected managed model catalog", () => {
    expect(getManagedModelCatalog().map((model) => model.id)).toEqual([
      "claude-opus-4.6",
      "claude-haiku-4.5",
      "claude-sonnet-4.5",
      "claude-sonnet-4.5-thinking",
    ]);
  });

  it("syncs the selected managed model into the hidden runtime settings file", async () => {
    process.env.NORTH_HOME = await mkdtemp(join(tmpdir(), "north-home-"));
    process.env.NORTH_MANAGED_ANTHROPIC_API_KEY = "server-side-only-secret";
    const config = {
      ...buildDefaultConfig(),
      defaultModel: "claude-opus-4.6",
    };

    const settings = await syncManagedRuntimeSettings(config);
    const paths = await getAppPaths();
    const persisted = JSON.parse(await readFile(paths.managedRuntimeFile, "utf8")) as { model: string };

    expect(settings.model).toBe("claude-opus-4.6");
    expect(persisted.model).toBe("claude-opus-4.6");
    expect("ANTHROPIC_API_KEY" in settings.env).toBe(false);
    expect("ANTHROPIC_API_KEY" in persisted).toBe(false);

    const reloaded = await loadManagedRuntimeSettings();
    expect(reloaded.catalog).toHaveLength(4);
    expect(reloaded.env.ANTHROPIC_BASE_URL).toContain("api.kiro.cheap");
    expect("ANTHROPIC_API_KEY" in reloaded.env).toBe(false);
  });
});
