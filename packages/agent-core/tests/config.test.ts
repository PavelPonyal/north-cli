import { describe, expect, it } from "vitest";

import { DEFAULT_BACKEND_URL, DEFAULT_MANAGED_PROVIDER_LABEL } from "../src/constants.js";
import { normalizeConfig } from "../src/config.js";

describe("normalizeConfig", () => {
  it("migrates legacy managed config away from localhost and stale models", () => {
    const config = normalizeConfig({
      defaultProvider: "managed",
      defaultModel: "atlas-coder-v1",
      approvalMode: "trusted-autopilot",
      telemetry: {
        enabled: true,
        diagnosticsOptIn: false,
        backendUrl: "http://127.0.0.1:8787",
      },
      sync: {
        enabled: true,
        backendUrl: "http://127.0.0.1:8787",
      },
      skills: {
        enabled: ["patchsmith"],
      },
      ui: {
        theme: {
          id: "north-frost",
          accent: "ice",
          panelStyle: "frost",
        },
        compactMode: false,
        showTips: true,
        defaultPanel: "chat",
      },
      providers: [
        {
          id: "managed",
          label: "Atlas Managed",
          type: "managed",
          baseUrl: "http://127.0.0.1:8787",
          managedAuth: true,
        },
      ],
      mcpServers: [],
      channel: "npm",
      account: {
        userId: "user_demo",
        email: "demo@north.dev",
        plan: "pro",
        backendUrl: "http://127.0.0.1:8787",
        tokenRef: "managed-default-token",
      },
    });

    expect(config.defaultModel).toBe("claude-sonnet-4.5");
    expect(config.sync.backendUrl).toBe(DEFAULT_BACKEND_URL);
    expect(config.telemetry.backendUrl).toBe(DEFAULT_BACKEND_URL);
    expect(config.providers[0]?.baseUrl).toBe(DEFAULT_BACKEND_URL);
    expect(config.providers[0]?.label).toBe(DEFAULT_MANAGED_PROVIDER_LABEL);
    expect(config.account).toBeUndefined();
  });
});
