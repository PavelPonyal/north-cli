#!/usr/bin/env node
import { cwd as processCwd } from "node:process";
import { fileURLToPath } from "node:url";

import { confirm, input as promptInput, password } from "@inquirer/prompts";
import {
  AGENT_NAME,
  AgentRuntime,
  CLI_NAME,
  ToolExecutionResult,
  DEFAULT_BACKEND_URL,
  KeychainSecretStore,
  ToolRegistry,
  createMcpServerId,
  listBuiltinSkills,
  loadConfig,
  loadInstallManifest,
  saveConfig,
  type AppConfig,
} from "@north/agent-core";
import { ProviderRegistry, type ProviderConfig } from "@north/provider-layer";
import { Command } from "commander";

import { handleManagedLogin, handleManagedLogout, syncManagedBillingStatus } from "./auth.js";
import { applySelfUpdate, detectMonorepoRootFromCliFile, installLinkedWorkspace } from "./install.js";
import { runNorthTui } from "./tui.js";
import { ensureWorkspaceTrusted, resolveWorkspaceRoot } from "./workspace.js";

const runtime = new AgentRuntime();
const secretStore = new KeychainSecretStore();

const program = new Command();
program
  .name(CLI_NAME)
  .description(`${CLI_NAME} is the CLI shell for ${AGENT_NAME}, a commercial coding agent for trusted-autopilot work.`)
  .version("0.1.0");

program
  .command("run")
  .description(`Run a one-shot task through ${AGENT_NAME}.`)
  .argument("<task>", "task to execute")
  .option("-p, --provider <providerId>", "provider id")
  .option("-m, --model <model>", "model id")
  .option("--cwd <path>", "workspace root override")
  .action(async (task: string, options: { provider?: string; model?: string; cwd?: string }) => {
    const workspaceRoot = await resolveWorkspaceRoot(options.cwd);
    await ensureTrustedWithPrompt(workspaceRoot);
    const result = await runtime.runTask(task, workspaceRoot, {
      ...(options.provider ? { providerId: options.provider } : {}),
      ...(options.model ? { model: options.model } : {}),
      streamText: (chunk: string) => {
        process.stdout.write(chunk);
      },
      onToolCall: (name: string, input: Record<string, unknown>) => {
        process.stdout.write(`\n[tool call] ${name} ${JSON.stringify(input)}\n`);
      },
      onToolResult: (name: string, output: ToolExecutionResult) => {
        process.stdout.write(`\n[tool result] ${name}: ${output.audit.summary}\n`);
      },
    });

    process.stdout.write(`\n\nSession: ${result.session.id}\n`);
    if (result.verification.attempted.length > 0) {
      process.stdout.write(
        `Verification: ${result.verification.succeeded.length}/${result.verification.attempted.length} succeeded\n`,
      );
    }
  });

program
  .command("install")
  .description(`Create a real ${CLI_NAME} command on this machine from the current workspace build.`)
  .action(async () => {
    const repoRoot = detectMonorepoRootFromCliFile(fileURLToPath(import.meta.url));
    const manifest = await installLinkedWorkspace(repoRoot);
    process.stdout.write(
      `${CLI_NAME} installed.\nBinary: ${manifest.executablePath}\nSource: ${manifest.sourcePath}\nUpdate: ${manifest.updateCommand}\n`,
    );
  });

program
  .command("login")
  .description("Open the North welcome flow for account registration or sign-in.")
  .option("--backend <url>", "managed backend base URL")
  .option("--device", "skip browser login and use the device flow immediately")
  .option("--mode <mode>", "register | login")
  .action(async (options: { backend?: string; device?: boolean; mode?: string }) => {
    const mode = options.mode === "login" ? "login" : "register";
    await handleManagedLogin(options.backend, options.device ?? false, {
      onStatus: (message) => {
        process.stdout.write(`${message}\n`);
      },
    }, mode);
  });

program
  .command("logout")
  .description("Clear the current managed account token.")
  .action(async () => {
    await handleManagedLogout({
      onStatus: (message) => {
        process.stdout.write(`${message}\n`);
      },
    });
  });

program
  .command("billing")
  .description("Fetch the managed billing status and current trial balance.")
  .option("--history", "show billing history")
  .option("--limit <limit>", "number of history entries to show", "20")
  .action(async (options: { history?: boolean; limit?: string }) => {
    if (options.history) {
      const config = await loadConfig();
      const backendUrl = config.sync.backendUrl || DEFAULT_BACKEND_URL;
      const token = await secretStore.getSecret("managed", "access-token");

      if (!token) {
        throw new Error("No managed account is configured. Run 'north login' first.");
      }

      const response = await fetch(`${backendUrl}/billing/history?limit=${options.limit}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch billing history: ${response.status}`);
      }

      const data = await response.json() as { history: Array<{ id: string; model: string; cost: number; remainingTokens: number; createdAt: string }>; count: number };

      if (data.count === 0) {
        process.stdout.write("No billing history found.\n");
        return;
      }

      process.stdout.write(`\nBilling History (${data.count} entries):\n\n`);
      process.stdout.write("Date                 Model                          Cost  Remaining\n");
      process.stdout.write("─────────────────────────────────────────────────────────────────────\n");

      for (const entry of data.history) {
        const date = new Date(entry.createdAt).toLocaleString();
        const model = entry.model.padEnd(30);
        const cost = String(entry.cost).padStart(4);
        const remaining = String(entry.remainingTokens).padStart(9);
        process.stdout.write(`${date}  ${model}  ${cost}  ${remaining}\n`);
      }

      process.stdout.write("\n");
      return;
    }

    const billing = await syncManagedBillingStatus();
    if (!billing) {
      throw new Error("No managed account is configured.");
    }

    process.stdout.write(`${JSON.stringify(billing, null, 2)}\n`);
  });

program
  .command("test-ai")
  .description("Test AI connectivity and verify models are available.")
  .option("--backend <url>", "backend URL to test")
  .action(async (options: { backend?: string }) => {
    const config = await loadConfig();
    const backendUrl = options.backend || config.sync.backendUrl || DEFAULT_BACKEND_URL;

    process.stdout.write("Testing AI connectivity...\n\n");

    // Test 1: Check backend health
    try {
      process.stdout.write("1. Checking backend health... ");
      const healthResponse = await fetch(`${backendUrl}/health`);
      if (healthResponse.ok) {
        process.stdout.write("✅ OK\n");
      } else {
        process.stdout.write(`❌ Failed (${healthResponse.status})\n`);
        return;
      }
    } catch (error) {
      process.stdout.write(`❌ Failed: ${error instanceof Error ? error.message : String(error)}\n`);
      return;
    }

    // Test 2: Check models endpoint
    try {
      process.stdout.write("2. Checking models endpoint... ");
      const modelsResponse = await fetch(`${backendUrl}/models`);
      if (!modelsResponse.ok) {
        process.stdout.write(`❌ Failed (${modelsResponse.status})\n`);
        return;
      }

      const modelsData = await modelsResponse.json() as { models?: string[] };
      const models = modelsData.models || [];
      process.stdout.write(`✅ OK (${models.length} models available)\n`);

      for (const model of models) {
        process.stdout.write(`   - ${model}\n`);
      }
    } catch (error) {
      process.stdout.write(`❌ Failed: ${error instanceof Error ? error.message : String(error)}\n`);
      return;
    }

    // Test 3: Check managed auth status
    try {
      process.stdout.write("3. Checking managed auth... ");
      const billing = await syncManagedBillingStatus();
      if (billing) {
        process.stdout.write(`✅ Authenticated (${billing.usage.remainingTrialTokens}/${billing.usage.totalTrialTokens} tokens)\n`);
      } else {
        process.stdout.write("⚠️  Not authenticated (run 'north login')\n");
      }
    } catch (error) {
      process.stdout.write("⚠️  Not authenticated\n");
    }

    process.stdout.write("\n✅ AI connectivity test completed successfully!\n");
  });

program
  .command("doctor")
  .description("Run system diagnostics to verify North is configured correctly.")
  .option("--backend <url>", "backend URL to check")
  .action(async (options: { backend?: string }) => {
    const config = await loadConfig();
    const backendUrl = options.backend || config.sync.backendUrl || DEFAULT_BACKEND_URL;

    process.stdout.write("Running North diagnostics...\n\n");

    let hasErrors = false;

    // Check 1: Backend accessibility
    try {
      process.stdout.write("1. Backend accessibility... ");
      const healthResponse = await fetch(`${backendUrl}/health`);
      if (healthResponse.ok) {
        const health = await healthResponse.json() as { service?: string };
        process.stdout.write(`✅ OK (${health.service || 'backend'})\n`);
      } else {
        process.stdout.write(`❌ Failed (${healthResponse.status})\n`);
        hasErrors = true;
      }
    } catch (error) {
      process.stdout.write(`❌ Failed: ${error instanceof Error ? error.message : String(error)}\n`);
      hasErrors = true;
    }

    // Check 2: Auth token validity
    try {
      process.stdout.write("2. Auth token validity... ");
      const billing = await syncManagedBillingStatus();
      if (billing) {
        process.stdout.write(`✅ Valid (${billing.plan} plan, ${billing.usage.remainingTrialTokens} tokens)\n`);
      } else {
        process.stdout.write("⚠️  No auth token (run 'north login')\n");
      }
    } catch (error) {
      process.stdout.write("⚠️  No auth token\n");
    }

    // Check 3: AI models availability
    try {
      process.stdout.write("3. AI models availability... ");
      const modelsResponse = await fetch(`${backendUrl}/models`);
      if (modelsResponse.ok) {
        const modelsData = await modelsResponse.json() as { models?: string[] };
        const models = modelsData.models || [];
        process.stdout.write(`✅ OK (${models.length} models)\n`);
      } else {
        process.stdout.write(`❌ Failed (${modelsResponse.status})\n`);
        hasErrors = true;
      }
    } catch (error) {
      process.stdout.write(`❌ Failed: ${error instanceof Error ? error.message : String(error)}\n`);
      hasErrors = true;
    }

    // Check 4: Workspace trust configuration
    try {
      process.stdout.write("4. Workspace trust... ");
      const workspaceRoot = await resolveWorkspaceRoot();
      process.stdout.write(`✅ OK (${workspaceRoot})\n`);
    } catch (error) {
      process.stdout.write(`⚠️  Could not check: ${error instanceof Error ? error.message : String(error)}\n`);
    }

    // Check 5: Version check
    try {
      process.stdout.write("5. Version check... ");
      const manifest = await loadInstallManifest();
      if (manifest) {
        process.stdout.write(`✅ OK (channel: ${manifest.channel})\n`);
      } else {
        process.stdout.write(`⚠️  No install manifest found\n`);
      }
    } catch (error) {
      process.stdout.write(`⚠️  Could not check version\n`);
    }

    process.stdout.write("\n");
    if (hasErrors) {
      process.stdout.write("❌ Diagnostics completed with errors\n");
      process.exitCode = 1;
    } else {
      process.stdout.write("✅ All diagnostics passed!\n");
    }
  });

program
  .command("logs")
  .description("View session logs for debugging.")
  .argument("[sessionId]", "session ID to view logs for (defaults to most recent)")
  .option("--limit <limit>", "number of log entries to show", "50")
  .action(async (sessionId: string | undefined, options: { limit?: string }) => {
    if (!sessionId) {
      // Get most recent session
      const sessions = await runtime.listSessions();
      if (sessions.length === 0) {
        process.stdout.write("No sessions found.\n");
        return;
      }

      const mostRecent = sessions[0];
      if (!mostRecent) {
        process.stdout.write("No sessions found.\n");
        return;
      }

      sessionId = mostRecent.id;
      process.stdout.write(`Showing logs for most recent session: ${sessionId}\n\n`);
    }

    const session = await runtime.resumeSession(sessionId);
    if (!session) {
      throw new Error(`Session not found: ${sessionId}`);
    }

    process.stdout.write(`Session: ${session.id}\n`);
    process.stdout.write(`Workspace: ${session.workspaceRoot}\n`);
    process.stdout.write(`Created: ${session.createdAt}\n`);
    process.stdout.write(`Updated: ${session.updatedAt}\n`);
    process.stdout.write(`Provider: ${session.providerId || 'default'}\n`);
    process.stdout.write(`Model: ${session.model || 'default'}\n\n`);

    // Show session as JSON for debugging
    process.stdout.write("Session data:\n");
    process.stdout.write(JSON.stringify(session, null, 2));
    process.stdout.write("\n");
  });

program
  .command("config")
  .description("Inspect the current north config.")
  .action(async () => {
    const config = await loadConfig();
    process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
  });

program
  .command("theme")
  .description("Inspect or update the terminal theme accent.")
  .option("--accent <accent>", "ice | glacier | arctic")
  .action(async (options: { accent?: string }) => {
    const config = await loadConfig();
    if (!options.accent) {
      process.stdout.write(`${JSON.stringify(config.ui.theme, null, 2)}\n`);
      return;
    }

    const updated: AppConfig = {
      ...config,
      ui: {
        ...config.ui,
        theme: {
          ...config.ui.theme,
          accent: options.accent,
        },
      },
    };
    await saveConfig(updated);
    process.stdout.write(`Theme accent set to ${options.accent}.\n`);
  });

program
  .command("skills")
  .description(`List or toggle ${AGENT_NAME} skills.`)
  .option("--toggle <skillId>", "toggle a built-in skill")
  .action(async (options: { toggle?: string }) => {
    const config = await loadConfig();
    if (!options.toggle) {
      const catalog = listBuiltinSkills().map((skill: ReturnType<typeof listBuiltinSkills>[number]) => ({
        id: skill.id,
        label: skill.label,
        enabled: config.skills.enabled.includes(skill.id),
        description: skill.description,
      }));
      process.stdout.write(`${JSON.stringify(catalog, null, 2)}\n`);
      return;
    }

    const enabled = new Set(config.skills.enabled);
    if (enabled.has(options.toggle)) {
      enabled.delete(options.toggle);
    } else {
      enabled.add(options.toggle);
    }

    const updated: AppConfig = {
      ...config,
      skills: {
        ...config.skills,
        enabled: [...enabled],
      },
    };
    await saveConfig(updated);
    process.stdout.write(`Skill ${options.toggle} ${enabled.has(options.toggle) ? "enabled" : "disabled"}.\n`);
  });

program
  .command("providers")
  .description("List or add providers.")
  .option("--add", "add a provider")
  .option("--id <id>", "provider id")
  .option("--label <label>", "provider label")
  .option("--type <type>", "managed | openai-compatible | claude-compatible")
  .option("--base-url <baseUrl>", "provider base URL")
  .option("--api-key <apiKey>", "store a provider api key in the OS keychain")
  .option("--managed-auth", "provider uses managed auth")
  .option("--default", "set as default provider")
  .action(async (options) => {
    const config = await loadConfig();
    if (!options.add) {
      process.stdout.write(`${JSON.stringify(config.providers, null, 2)}\n`);
      return;
    }

    const id = options.id ?? (await promptInput({ message: "Provider id:" }));
    const label = options.label ?? (await promptInput({ message: "Provider label:" }));
    const type = options.type ?? (await promptInput({ message: "Provider type:" }));
    const baseUrl = options.baseUrl ?? (await promptInput({ message: "Base URL:" }));
    const apiKey =
      options.apiKey ??
      (!(options.managedAuth ?? false) ? await password({ message: "API key (leave empty for none):" }) : "");

    const provider: ProviderConfig = {
      id,
      label,
      type,
      baseUrl,
      managedAuth: Boolean(options.managedAuth),
      ...(apiKey ? { apiKeyRef: `provider-${id}` } : {}),
    };

    if (apiKey) {
      await secretStore.setSecret("providers", `provider-${id}`, apiKey);
    }

    const registry = new ProviderRegistry();
    const validation = await registry.validate(provider);
    if (!validation.ok) {
      throw new Error(validation.errors.join("\n"));
    }

    const nextProviders = [...config.providers.filter((candidate: ProviderConfig) => candidate.id !== id), provider];
    const updated: AppConfig = {
      ...config,
      providers: nextProviders,
      defaultProvider: options.default ? id : config.defaultProvider,
    };
    await saveConfig(updated);
    process.stdout.write(`Saved provider ${id}.\n`);
  });

program
  .command("mcp")
  .description("List, add, or call MCP servers.")
  .option("--add", "add a server")
  .option("--name <name>", "server display name")
  .option("--command <command>", "launch command")
  .option("--args <args...>", "command args")
  .option("--cwd <cwd>", "server working directory")
  .option("--server-id <id>", "existing server id")
  .option("--list-tools", "list tools on a server")
  .option("--call-tool <name>", "call a tool on a server")
  .option("--arguments <json>", "json arguments for the MCP tool")
  .action(async (options) => {
    const config = await loadConfig();
    if (options.add) {
      const name = options.name ?? (await promptInput({ message: "Server name:" }));
      const command = options.command ?? (await promptInput({ message: "Command:" }));
      const server = {
        id: createMcpServerId(name),
        name,
        command,
        args: (options.args as string[] | undefined) ?? [],
        cwd: options.cwd,
        enabled: true,
      };
      config.mcpServers.push(server);
      await saveConfig(config);
      process.stdout.write(`Added MCP server ${server.id}.\n`);
      return;
    }

    if (options.serverId && options.listTools) {
      const result = await runLocalTool("mcp_call", {
        serverId: options.serverId,
        action: "list_tools",
      });
      process.stdout.write(`${result.content}\n`);
      return;
    }

    if (options.serverId && options.callTool) {
      const result = await runLocalTool("mcp_call", {
        serverId: options.serverId,
        action: "call_tool",
        toolName: options.callTool,
        arguments: options.arguments ? JSON.parse(options.arguments) : {},
      });
      process.stdout.write(`${result.content}\n`);
      return;
    }

    process.stdout.write(`${JSON.stringify(config.mcpServers, null, 2)}\n`);
  });

program
  .command("resume")
  .description("Resume a saved session or list recent sessions.")
  .argument("[sessionId]", "session id")
  .option("--cwd <path>", "workspace root override when opening a new shell")
  .action(async (sessionId: string | undefined, options: { cwd?: string }) => {
    const config = await loadConfig();

    if (!sessionId) {
      const workspaceRoot = await resolveWorkspaceRoot(options.cwd);
      await ensureTrustedWithPrompt(workspaceRoot);
      await runNorthTui({
        runtime,
        workspaceRoot,
        initialProviderId: config.defaultProvider,
        initialModel: config.defaultModel,
        initialModal: "sessions",
      });
      return;
    }

    const session = await runtime.resumeSession(sessionId);
    if (!session) {
      throw new Error(`Unknown session: ${sessionId}`);
    }

    await runNorthTui({
      runtime,
      workspaceRoot: session.workspaceRoot,
      initialProviderId: session.providerId ?? config.defaultProvider,
      initialModel: session.model ?? config.defaultModel,
      initialSession: session,
    });
  });

program
  .command("diff")
  .description("Show git diff for the current workspace.")
  .option("--cwd <path>", "workspace root override")
  .action(async (options: { cwd?: string }) => {
    const workspaceRoot = await resolveWorkspaceRoot(options.cwd);
    await ensureTrustedWithPrompt(workspaceRoot);
    const result = await runLocalTool("git", {
      action: "diff",
    }, workspaceRoot);
    process.stdout.write(`${result.content}\n`);
  });

program
  .command("commit")
  .description("Create a git commit from the current workspace changes.")
  .requiredOption("-m, --message <message>", "commit message")
  .option("--cwd <path>", "workspace root override")
  .action(async (options: { message: string; cwd?: string }) => {
    const workspaceRoot = await resolveWorkspaceRoot(options.cwd);
    await ensureTrustedWithPrompt(workspaceRoot);
    const result = await runLocalTool("git", {
      action: "commit",
      message: options.message,
    }, workspaceRoot);
    process.stdout.write(`${result.content}\n`);
  });

program
  .command("update")
  .description("Check for North updates and optionally apply them.")
  .option("--apply", "apply the available update for the current install channel")
  .action(async (options: { apply?: boolean }) => {
    const config = await loadConfig();
    const backendUrl = config.sync.backendUrl || DEFAULT_BACKEND_URL;
    const response = await fetch(`${backendUrl.replace(/\/+$/, "")}/updates/latest`);
    const payload = await response.json();
    const manifest = await loadInstallManifest();

    process.stdout.write(`${JSON.stringify({ release: payload, install: manifest }, null, 2)}\n`);
    if (!options.apply) {
      return;
    }

    const result = await applySelfUpdate();
    process.stdout.write(`${result.message}\n`);
  });

program
  .command("open")
  .description("Open the interactive North shell in a specific workspace.")
  .argument("<path>", "workspace path")
  .action(async (path: string) => {
    const workspaceRoot = await resolveWorkspaceRoot(path);
    await ensureTrustedWithPrompt(workspaceRoot);
    const config = await loadConfig();
    await runNorthTui({
      runtime,
      workspaceRoot,
      initialProviderId: config.defaultProvider,
      initialModel: config.defaultModel,
      ...(config.ui.defaultPanel === "chat" ? {} : { initialModal: config.ui.defaultPanel }),
    });
  });

program.action(async () => {
  const workspaceRoot = await resolveWorkspaceRoot();
  await ensureTrustedWithPrompt(workspaceRoot);
  const config = await loadConfig();
  await runNorthTui({
    runtime,
    workspaceRoot,
    initialProviderId: config.defaultProvider,
    initialModel: config.defaultModel,
    ...(config.ui.defaultPanel === "chat" ? {} : { initialModal: config.ui.defaultPanel }),
  });
});

program.parseAsync(process.argv).catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});

async function ensureTrustedWithPrompt(workspaceRoot: string) {
  await ensureWorkspaceTrusted(runtime, workspaceRoot, {
    confirmTrust: async (message) =>
      confirm({
        message,
        default: true,
      }),
  });
}

async function runLocalTool(name: string, input: Record<string, unknown>, workspaceRoot = processCwd()) {
  const config = await loadConfig();
  const registry = new ToolRegistry();
  return registry.execute(name, input, {
    sessionId: "cli-command",
    workspaceRoot,
    config,
  });
}
