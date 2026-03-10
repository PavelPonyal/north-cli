import React, { useEffect, useState } from "react";
import { Box, Text, useApp, useInput } from "ink";

import {
  AGENT_NAME,
  CLI_NAME,
  DEFAULT_MANAGED_PROVIDER_ID,
  ToolRegistry,
  getManagedModelCatalog,
  getThemePalette,
  listBuiltinSkills,
  loadConfig,
  saveConfig,
  type AppConfig,
  type StoredSession,
} from "@north/agent-core";
import type { ProviderConfig } from "@north/provider-layer";

type TranscriptKind = "system" | "user" | "assistant" | "tool" | "error";
type FocusArea = "chat" | "providers" | "models" | "skills" | "sessions" | "help";

interface TranscriptEntry {
  kind: TranscriptKind;
  text: string;
}

interface MenuItem {
  id: string;
  label: string;
  description: string;
  meta?: string;
}

export interface NorthSessionAppProps {
  runtime: {
    runTask: (
      task: string,
      workspaceRoot: string,
      options?: {
        sessionId?: string;
        providerId?: string;
        model?: string;
        streamText?: (chunk: string) => void;
        onToolCall?: (name: string, input: Record<string, unknown>) => void;
        onToolResult?: (name: string, result: { audit: { summary: string; metadata?: Record<string, unknown> } }) => void;
      },
    ) => Promise<{
      session: StoredSession;
      output: string;
      verification: {
        attempted: Array<unknown>;
        succeeded: Array<unknown>;
      };
    }>;
    resumeSession: (sessionId: string) => Promise<StoredSession | null>;
    listSessions: () => Promise<StoredSession[]>;
  };
  workspaceRoot: string;
  initialProviderId: string;
  initialModel: string;
  initialSession?: StoredSession | null;
}

const FOCUS_ORDER: FocusArea[] = ["chat", "providers", "models", "skills", "sessions", "help"];
const THEME_ACCENTS = ["ice", "glacier", "arctic"] as const;

export function NorthSessionApp(props: NorthSessionAppProps) {
  const { exit } = useApp();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [providerId, setProviderId] = useState(props.initialProviderId);
  const [model, setModel] = useState(props.initialModel);
  const [sessionId, setSessionId] = useState(props.initialSession?.id);
  const [assistantDraft, setAssistantDraft] = useState("");
  const [lastPatchOperationId, setLastPatchOperationId] = useState<string | undefined>(undefined);
  const [focusArea, setFocusArea] = useState<FocusArea>("chat");
  const [status, setStatus] = useState("North shell ready.");
  const [sessions, setSessions] = useState<StoredSession[]>(props.initialSession ? [props.initialSession] : []);
  const [selections, setSelections] = useState<Record<Exclude<FocusArea, "chat" | "help">, number>>({
    providers: 0,
    models: 0,
    skills: 0,
    sessions: 0,
  });
  const [transcript, setTranscript] = useState<TranscriptEntry[]>(() =>
    props.initialSession
      ? props.initialSession.messages.map((message: StoredSession["messages"][number]) => ({
          kind: message.role,
          text: message.content,
        }))
      : [
          {
            kind: "system",
            text:
              "Welcome to North. Atlas is ready. Use Tab to move between chat, providers, models, skills, sessions, and help.",
          },
        ],
  );

  const palette = getThemePalette(config?.ui.theme.id ?? "north-frost", config?.ui.theme.accent ?? "ice");
  const skillCatalog = listBuiltinSkills();
  const providerOptions = buildProviderItems(config?.providers ?? []);
  const selectedProvider = (config?.providers ?? []).find((candidate: ProviderConfig) => candidate.id === providerId);
  const modelOptions = buildModelItems(selectedProvider, model);
  const sessionOptions = sessions.map((session: StoredSession) => ({
    id: session.id,
    label: session.title,
    description: session.workspaceRoot,
    meta: session.updatedAt.replace("T", " ").slice(0, 16),
  }));
  const skillOptions = skillCatalog.map((skill: ReturnType<typeof listBuiltinSkills>[number]) => ({
    id: skill.id,
    label: skill.label,
    description: skill.description,
    meta: config?.skills.enabled.includes(skill.id) ? "enabled" : "off",
  }));

  useEffect(() => {
    void refreshState();
  }, []);

  useInput((value, key) => {
    if (key.ctrl && value === "c") {
      exit();
      return;
    }

    if (busy) {
      return;
    }

    if (key.tab) {
      cycleFocus(key.shift ? -1 : 1);
      return;
    }

    if (key.escape) {
      setFocusArea("chat");
      setStatus("Back to chat.");
      return;
    }

    if (key.ctrl && value === "p") {
      setFocusArea("providers");
      setStatus("Provider picker opened.");
      return;
    }

    if (key.ctrl && value === "m") {
      setFocusArea("models");
      setStatus("Model picker opened.");
      return;
    }

    if (key.ctrl && value === "s") {
      setFocusArea("skills");
      setStatus("Skills picker opened.");
      return;
    }

    if (key.ctrl && value === "r") {
      setFocusArea("sessions");
      setStatus("Sessions picker opened.");
      return;
    }

    if (key.ctrl && value === "h") {
      setFocusArea("help");
      setStatus("Help panel opened.");
      return;
    }

    if (key.ctrl && value === "t") {
      void cycleThemeAccent();
      return;
    }

    if (focusArea !== "chat") {
      if (key.upArrow) {
        shiftSelection(-1);
        return;
      }

      if (key.downArrow) {
        shiftSelection(1);
        return;
      }

      if (key.return) {
        void applyFocusedSelection();
        return;
      }
    }

    if (key.return) {
      const trimmed = input.trim();
      if (trimmed) {
        void submit(trimmed);
      }
      return;
    }

    if (key.backspace || key.delete) {
      setInput((current: string) => current.slice(0, -1));
      return;
    }

    if (key.ctrl && value === "u") {
      setInput("");
      return;
    }

    if (!key.ctrl && !key.meta && value) {
      setInput((current: string) => current + value);
    }
  });

  async function refreshState() {
    const latestConfig = await loadConfig();
    setConfig(latestConfig);
    setProviderId((current) => current || latestConfig.defaultProvider);
    setModel((current) => current || latestConfig.defaultModel);
    const latestSessions = await props.runtime.listSessions();
    setSessions(latestSessions);
  }

  function cycleFocus(step: number) {
    const currentIndex = FOCUS_ORDER.indexOf(focusArea);
    const nextIndex = (currentIndex + step + FOCUS_ORDER.length) % FOCUS_ORDER.length;
    const nextArea = FOCUS_ORDER[nextIndex] ?? "chat";
    setFocusArea(nextArea);
    setStatus(`Focused ${nextArea}.`);
  }

  function shiftSelection(step: number) {
    if (focusArea === "help" || focusArea === "chat") {
      return;
    }

    const items = currentMenuItems();
    if (items.length === 0) {
      return;
    }

    setSelections((current) => {
      const currentIndex = current[focusArea];
      const nextIndex = (currentIndex + step + items.length) % items.length;
      return {
        ...current,
        [focusArea]: nextIndex,
      };
    });
  }

  async function applyFocusedSelection() {
    if (!config) {
      return;
    }

    if (focusArea === "providers") {
      const option = providerOptions[selections.providers];
      if (!option) {
        return;
      }

      setProviderId(option.id);
      const updated: AppConfig = {
        ...config,
        defaultProvider: option.id,
      };
      await saveConfig(updated);
      setConfig(updated);
      setStatus(`Provider switched to ${option.label}.`);
      return;
    }

    if (focusArea === "models") {
      const option = modelOptions[selections.models];
      if (!option) {
        return;
      }

      setModel(option.id);
      const updated: AppConfig = {
        ...config,
        defaultModel: option.id,
      };
      await saveConfig(updated);
      setConfig(updated);
      setStatus(`Model switched to ${option.label}.`);
      return;
    }

    if (focusArea === "skills") {
      const option = skillOptions[selections.skills];
      if (!option) {
        return;
      }

      const enabled = new Set(config.skills.enabled);
      if (enabled.has(option.id)) {
        enabled.delete(option.id);
      } else {
        enabled.add(option.id);
      }

      const updated: AppConfig = {
        ...config,
        skills: {
          ...config.skills,
          enabled: [...enabled],
        },
      };
      await saveConfig(updated);
      setConfig(updated);
      setStatus(`${option.label} ${enabled.has(option.id) ? "enabled" : "disabled"}.`);
      return;
    }

    if (focusArea === "sessions") {
      const option = sessionOptions[selections.sessions];
      if (!option) {
        return;
      }

      const session = await props.runtime.resumeSession(option.id);
      if (!session) {
        setStatus(`Session ${option.id} no longer exists.`);
        return;
      }

      setSessionId(session.id);
      setProviderId(session.providerId);
      setModel(session.model);
      setTranscript(
        session.messages.map((message: StoredSession["messages"][number]) => ({
          kind: message.role,
          text: message.content,
        })),
      );
      setStatus(`Resumed ${session.title}.`);
    }
  }

  async function cycleThemeAccent() {
    if (!config) {
      return;
    }

    const currentIndex = THEME_ACCENTS.indexOf(
      (config.ui.theme.accent as (typeof THEME_ACCENTS)[number]) ?? "ice",
    );
    const nextAccent = THEME_ACCENTS[(currentIndex + 1 + THEME_ACCENTS.length) % THEME_ACCENTS.length] ?? "ice";
    const updated: AppConfig = {
      ...config,
      ui: {
        ...config.ui,
        theme: {
          ...config.ui.theme,
          accent: nextAccent,
        },
      },
    };
    await saveConfig(updated);
    setConfig(updated);
    setStatus(`Theme accent switched to ${nextAccent}.`);
  }

  async function submit(rawInput: string) {
    setInput("");
    if (rawInput.startsWith("/")) {
      await handleSlashCommand(rawInput);
      return;
    }

    setBusy(true);
    setAssistantDraft("");
    setTranscript((current: TranscriptEntry[]) => [...current, { kind: "user", text: rawInput }]);
    setStatus(`${AGENT_NAME} is working.`);

    try {
      const result = await props.runtime.runTask(rawInput, props.workspaceRoot, {
        ...(sessionId ? { sessionId } : {}),
        providerId,
        model,
        streamText: (chunk) => {
          setAssistantDraft((current: string) => current + chunk);
        },
        onToolCall: (name, toolInput) => {
          setTranscript((current: TranscriptEntry[]) => [
            ...current,
            {
              kind: "tool",
              text: `tool> ${name} ${JSON.stringify(toolInput)}`,
            },
          ]);
        },
        onToolResult: (name, toolResult) => {
          const operationId =
            typeof toolResult.audit.metadata?.operationId === "string"
              ? toolResult.audit.metadata.operationId
              : undefined;
          if (operationId) {
            setLastPatchOperationId(operationId);
          }

          setTranscript((current: TranscriptEntry[]) => [
            ...current,
            {
              kind: "tool",
              text: `tool< ${name}: ${toolResult.audit.summary}`,
            },
          ]);
        },
      });

      setSessionId(result.session.id);
      setTranscript((current: TranscriptEntry[]) => [
        ...current,
        {
          kind: "assistant",
          text: result.output || assistantDraft || "(no assistant output)",
        },
      ]);
      setAssistantDraft("");
      await refreshState();
      setStatus(
        `Completed. Verification ${result.verification.succeeded.length}/${result.verification.attempted.length} succeeded.`,
      );
    } catch (error) {
      setTranscript((current: TranscriptEntry[]) => [
        ...current,
        {
          kind: "error",
          text: error instanceof Error ? error.message : String(error),
        },
      ]);
      setAssistantDraft("");
      setStatus("Run failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSlashCommand(commandLine: string) {
    const [command, ...rest] = commandLine.slice(1).trim().split(/\s+/);
    const argument = rest.join(" ").trim();

    if (command === "provider") {
      if (!argument) {
        setFocusArea("providers");
        setStatus("Provider picker opened.");
        return;
      }
      setProviderId(argument);
      setStatus(`Provider set to ${argument}.`);
      return;
    }

    if (command === "model") {
      if (!argument) {
        setFocusArea("models");
        setStatus("Model picker opened.");
        return;
      }
      setModel(argument);
      setStatus(`Model set to ${argument}.`);
      return;
    }

    if (command === "resume") {
      if (!argument) {
        setFocusArea("sessions");
        setStatus("Sessions picker opened.");
        return;
      }
      const session = await props.runtime.resumeSession(argument);
      if (!session) {
        pushSystem(`Session ${argument} not found.`);
        return;
      }
      setSessionId(session.id);
      setProviderId(session.providerId);
      setModel(session.model);
      setTranscript(
        session.messages.map((message) => ({
          kind: message.role,
          text: message.content,
        })),
      );
      setStatus(`Resumed ${session.title}.`);
      return;
    }

    if (command === "undo") {
      const operationId = argument || lastPatchOperationId;
      if (!operationId) {
        pushSystem("No patch operation id available to undo.");
        return;
      }
      await runLocalTool("fs", {
        action: "undo_write",
        operationId,
      });
      setStatus(`Undo complete for ${operationId}.`);
      return;
    }

    if (command === "commit") {
      if (!argument) {
        pushSystem("Usage: /commit <message>");
        return;
      }
      const result = await runLocalTool("git", {
        action: "commit",
        message: argument,
      });
      pushSystem(result.content);
      setStatus("Git commit created.");
      return;
    }

    if (command === "skill") {
      setFocusArea("skills");
      setStatus(argument ? `Select ${argument} in skills.` : "Skills picker opened.");
      return;
    }

    if (command === "theme") {
      await cycleThemeAccent();
      return;
    }

    pushSystem(`Unknown slash command: /${command}`);
  }

  async function runLocalTool(name: string, input: Record<string, unknown>) {
    const latestConfig = await loadConfig();
    const registry = new ToolRegistry();
    const result = await registry.execute(name, input, {
      sessionId: sessionId ?? "interactive",
      workspaceRoot: props.workspaceRoot,
      config: latestConfig,
    });

    const operationId =
      typeof result.audit.metadata?.operationId === "string" ? result.audit.metadata.operationId : undefined;
    if (operationId) {
      setLastPatchOperationId(operationId);
    }

    return result;
  }

  function pushSystem(text: string) {
    setTranscript((current: TranscriptEntry[]) => [...current, { kind: "system", text }]);
  }

  function currentMenuItems(): MenuItem[] {
    if (focusArea === "providers") {
      return providerOptions;
    }

    if (focusArea === "models") {
      return modelOptions;
    }

    if (focusArea === "skills") {
      return skillOptions;
    }

    if (focusArea === "sessions") {
      return sessionOptions;
    }

    return [];
  }

  return (
    <Box flexDirection="column">
      <Box borderStyle="round" borderColor={palette.border} paddingX={1} paddingY={0} marginBottom={1}>
        <Box flexDirection="column" flexGrow={1}>
          <Text color={palette.brand}>{`${CLI_NAME}  |  ${AGENT_NAME} terminal shell`}</Text>
          <Text color={palette.muted}>
            {`workspace: ${props.workspaceRoot}  |  provider: ${selectedProvider?.label ?? providerId}  |  model: ${model}`}
          </Text>
        </Box>
        <Box flexDirection="column" alignItems="flex-end">
          <Text color={busy ? palette.warning : palette.success}>{busy ? "thinking" : "ready"}</Text>
          <Text color={palette.accentSoft}>{status}</Text>
        </Box>
      </Box>

      <Box>
        <Box
          width={34}
          flexDirection="column"
          borderStyle="round"
          borderColor={palette.border}
          paddingX={1}
          marginRight={1}
        >
          <PanelTitle title="shell" color={palette.panelTitle} />
          <Text color={palette.text}>{`focus     ${focusArea}`}</Text>
          <Text color={palette.text}>{`theme     ${(config?.ui.theme.accent ?? "ice").padEnd(8)} ctrl+t`}</Text>
          <Text color={palette.text}>{`provider  ${selectedProvider?.label ?? providerId}`}</Text>
          <Text color={palette.text}>{`model     ${truncate(model, 20)}`}</Text>
          <Text color={palette.text}>{`session   ${truncate(sessionId ?? "new", 20)}`}</Text>
          <Text color={palette.panelTitle}>skills</Text>
          {(config?.skills.enabled ?? []).slice(0, 6).map((skillId) => (
            <Text key={skillId} color={palette.accentSoft}>{`• ${skillId}`}</Text>
          ))}
          <Text color={palette.panelTitle}>hotkeys</Text>
          <Text color={palette.muted}>Tab cycle panels</Text>
          <Text color={palette.muted}>Ctrl+P providers</Text>
          <Text color={palette.muted}>Ctrl+M models</Text>
          <Text color={palette.muted}>Ctrl+S skills</Text>
          <Text color={palette.muted}>Ctrl+R sessions</Text>
          <Text color={palette.muted}>Ctrl+H help</Text>
          <Text color={palette.muted}>Esc return to chat</Text>
        </Box>

        <Box flexGrow={1} flexDirection="column">
          <Box borderStyle="round" borderColor={palette.border} paddingX={1} flexDirection="column" marginBottom={1}>
            <PanelTitle title="conversation" color={palette.panelTitle} />
            {transcript.slice(-12).map((entry: TranscriptEntry, index: number) => (
              <Text key={`${entry.kind}-${index}`} color={colorForEntry(entry.kind, palette)}>
                {`${labelForEntry(entry.kind)} ${entry.text}`}
              </Text>
            ))}
            {assistantDraft ? <Text color={palette.success}>{`${AGENT_NAME}> ${assistantDraft}`}</Text> : null}
          </Box>

          <Box borderStyle="round" borderColor={palette.border} paddingX={1} flexDirection="column" marginBottom={1}>
            <PanelTitle title={focusArea === "chat" ? "launchpad" : `${focusArea} picker`} color={palette.panelTitle} />
            {focusArea === "help" ? (
              <>
                <Text color={palette.text}>Type tasks directly in chat for Atlas.</Text>
                <Text color={palette.muted}>/provider, /model, /resume, /undo, /commit, /theme</Text>
                <Text color={palette.muted}>Use Enter in a picker panel to apply the highlighted row.</Text>
                <Text color={palette.muted}>The white and blue palette can be cycled with Ctrl+T.</Text>
              </>
            ) : focusArea === "chat" ? (
              <>
                <Text color={palette.text}>Pick panels to tune provider, model, skills, or resume sessions.</Text>
                <Text color={palette.muted}>North keeps Atlas in chat while the drawer acts as your control surface.</Text>
              </>
            ) : (
              currentMenuItems().map((item, index) => (
                <MenuRow
                  key={item.id}
                  item={item}
                  selected={index === selections[focusArea as Exclude<FocusArea, "chat" | "help">]}
                  palette={palette}
                />
              ))
            )}
          </Box>

          <Box borderStyle="round" borderColor={palette.border} paddingX={1} flexDirection="column">
            <PanelTitle title="composer" color={palette.panelTitle} />
            <Text color={palette.accentSoft}>Ask Atlas to inspect, patch, verify, commit, or research.</Text>
            <Text color={palette.text}>{`${AGENT_NAME}> ${input || "type here and press Enter"}`}</Text>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function PanelTitle(props: { title: string; color: string }) {
  return <Text color={props.color}>{`[ ${props.title} ]`}</Text>;
}

function MenuRow(props: { item: MenuItem; selected: boolean; palette: ReturnType<typeof getThemePalette> }) {
  return (
    <Box flexDirection="column" marginBottom={0}>
      <Text color={props.selected ? props.palette.brand : props.palette.text}>
        {`${props.selected ? ">" : " "} ${props.item.label}${props.item.meta ? `  ·  ${props.item.meta}` : ""}`}
      </Text>
      <Text color={props.selected ? props.palette.accentSoft : props.palette.muted}>
        {`  ${props.item.description}`}
      </Text>
    </Box>
  );
}

function buildProviderItems(providers: ProviderConfig[]): MenuItem[] {
  return providers.map((provider) => ({
    id: provider.id,
    label: provider.label,
    description:
      provider.id === DEFAULT_MANAGED_PROVIDER_ID
        ? "Managed North Cloud provider with account-backed trial and subscription billing."
        : `${provider.type} provider configured in your local North settings.`,
    meta: provider.id,
  }));
}

function buildModelItems(provider: ProviderConfig | undefined, currentModel: string): MenuItem[] {
  const presets: Record<string, MenuItem[]> = {
    managed: getManagedModelCatalog().map((model) => ({
      id: model.id,
      label: model.label,
      description: `${model.summary} Costs ${model.credits} credit${model.credits === 1 ? "" : "s"} per managed request.`,
    })),
    "openai-compatible": [
      {
        id: currentModel,
        label: currentModel,
        description: "Current OpenAI-compatible model.",
      },
      {
        id: "gpt-5",
        label: "gpt-5",
        description: "Strong reasoning and code generation.",
      },
      {
        id: "gpt-5-mini",
        label: "gpt-5-mini",
        description: "Faster lower-cost coding path.",
      },
    ],
    "claude-compatible": [
      {
        id: currentModel,
        label: currentModel,
        description: "Current Claude-compatible model.",
      },
      {
        id: "claude-sonnet",
        label: "claude-sonnet",
        description: "Balanced Claude-compatible reasoning profile.",
      },
      {
        id: "claude-opus",
        label: "claude-opus",
        description: "Higher-depth Claude-compatible reasoning profile.",
      },
    ],
  };

  const items = provider ? presets[provider.type] ?? [] : [];
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) {
      return false;
    }
    seen.add(item.id);
    return true;
  });
}

function colorForEntry(kind: TranscriptKind, palette: ReturnType<typeof getThemePalette>) {
  switch (kind) {
    case "assistant":
      return palette.success;
    case "user":
      return palette.brand;
    case "tool":
      return palette.accent;
    case "error":
      return palette.error;
    default:
      return palette.muted;
  }
}

function labelForEntry(kind: TranscriptKind) {
  switch (kind) {
    case "assistant":
      return `${AGENT_NAME}>`;
    case "user":
      return "you>";
    case "tool":
      return "tool>";
    case "error":
      return "error>";
    default:
      return "north>";
  }
}

function truncate(value: string, length: number) {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}
