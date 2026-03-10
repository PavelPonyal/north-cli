import { basename } from "node:path";

import blessed from "blessed";

import {
  AGENT_NAME,
  APP_VERSION,
  CLI_NAME,
  DEFAULT_MANAGED_PROVIDER_ID,
  MANAGED_MODEL_COSTS,
  ToolRegistry,
  type AgentRunResult,
  getThemePalette,
  getManagedModelCatalog,
  listBuiltinSkills,
  loadConfig,
  saveConfig,
  type AppConfig,
  type StoredSession,
  type ToolExecutionResult,
} from "@north/agent-core";
import type { ProviderConfig } from "@north/provider-layer";

import {
  handleManagedLogin,
  handleManagedLogout,
  syncManagedBillingStatus,
  type ManagedAuthMode,
  type ManagedBillingStatus,
} from "./auth.js";
import { ensureWorkspaceTrusted, resolveWorkspaceRoot } from "./workspace.js";

type TranscriptKind = "system" | "user" | "assistant" | "tool" | "error";
type ActionId = "welcome" | "billing" | "providers" | "models" | "skills" | "sessions" | "theme" | "help";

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

interface SlashCommandItem extends MenuItem {
  needsArgument?: boolean;
}

export interface NorthTuiOptions {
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
        onToolResult?: (name: string, result: ToolExecutionResult) => void;
      },
    ) => Promise<Pick<AgentRunResult, "session" | "output" | "verification">>;
    resumeSession: (sessionId: string) => Promise<StoredSession | null>;
    listSessions: () => Promise<StoredSession[]>;
    trustWorkspace: (workspaceRoot: string) => Promise<void>;
  };
  workspaceRoot: string;
  initialProviderId: string;
  initialModel: string;
  initialSession?: StoredSession | null;
  initialModal?: ActionId | "chat";
}

const THEME_ACCENTS = ["ice", "glacier", "arctic"] as const;
const SPINNER_FRAMES = ["Atlas", "Atlas.", "Atlas..", "Atlas..."];

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "signup",
    label: "/signup",
    description: "Open the North welcome flow in create-account mode.",
  },
  {
    id: "signin",
    label: "/signin",
    description: "Open the North welcome flow in sign-in mode.",
  },
  {
    id: "billing",
    label: "/billing",
    description: "Open the managed billing view and refresh the current trial balance.",
  },
  {
    id: "provider",
    label: "/provider",
    description: "Open the provider picker or switch providers directly.",
  },
  {
    id: "model",
    label: "/model",
    description: "Open the model picker or set a model id directly.",
  },
  {
    id: "resume",
    label: "/resume",
    description: "Open recent sessions or resume a saved session id.",
  },
  {
    id: "workspace",
    label: "/workspace",
    description: "Show the current workspace or switch directories. Use /workspace <path> --trust for a new repo.",
  },
  {
    id: "skill",
    label: "/skill",
    description: "Toggle built-in Atlas skills.",
  },
  {
    id: "theme",
    label: "/theme",
    description: "Switch the North frost accent between ice, glacier, and arctic.",
  },
  {
    id: "login",
    label: "/login",
    description: "Connect the managed North account. Use /login --device to skip browser flow.",
  },
  {
    id: "logout",
    label: "/logout",
    description: "Disconnect the managed North account and clear the local token.",
  },
  {
    id: "undo",
    label: "/undo",
    description: "Rollback the latest patch checkpoint.",
  },
  {
    id: "commit",
    label: "/commit",
    description: "Create a git commit with a message.",
    needsArgument: true,
  },
  {
    id: "diff",
    label: "/diff",
    description: "Show the current git diff in the console feed.",
  },
  {
    id: "clear",
    label: "/clear",
    description: "Clear the visible console feed.",
  },
  {
    id: "help",
    label: "/help",
    description: "Open the help picker with controls and shell guidance.",
  },
];

export async function runNorthTui(options: NorthTuiOptions): Promise<void> {
  const ui = new NorthTui(options);
  return ui.start();
}

class NorthTui {
  private readonly screen: blessed.Widgets.Screen;
  private readonly dashboardBox: blessed.Widgets.BoxElement;
  private readonly leftInfoBox: blessed.Widgets.BoxElement;
  private readonly rightInfoBox: blessed.Widgets.BoxElement;
  private readonly actionBar: blessed.Widgets.BoxElement;
  private readonly noticeBox: blessed.Widgets.BoxElement;
  private readonly feedBox: blessed.Widgets.BoxElement;
  private readonly composerBox: blessed.Widgets.BoxElement;
  private readonly composerHintBox: blessed.Widgets.BoxElement;
  private readonly composerInputBox: blessed.Widgets.BoxElement;
  private readonly footerBox: blessed.Widgets.BoxElement;
  private readonly footerLeftBox: blessed.Widgets.BoxElement;
  private readonly footerRightBox: blessed.Widgets.BoxElement;
  private readonly slashBox: blessed.Widgets.BoxElement;
  private readonly slashList: blessed.Widgets.ListElement;
  private readonly slashDescription: blessed.Widgets.BoxElement;
  private readonly modalBox: blessed.Widgets.BoxElement;
  private readonly modalList: blessed.Widgets.ListElement;
  private readonly modalDescription: blessed.Widgets.BoxElement;

  private readonly donePromise: Promise<void>;
  private resolveDone!: () => void;

  private config: AppConfig | null = null;
  private sessions: StoredSession[] = [];
  private transcript: TranscriptEntry[] = [];
  private workspaceRoot: string;
  private providerId: string;
  private model: string;
  private sessionId: string | undefined;
  private assistantDraft = "";
  private lastPatchOperationId: string | undefined;
  private status = "North shell ready.";
  private inputValue = "";
  private cursorIndex = 0;
  private busy = false;
  private spinnerIndex = 0;
  private spinnerTimer: NodeJS.Timeout | undefined;
  private activeModal: ActionId | null = null;
  private modalItems: MenuItem[] = [];
  private modalSelected = 0;
  private slashItems: SlashCommandItem[] = [];
  private slashSelected = 0;
  private managedBilling: ManagedBillingStatus | null = null;
  private lastKeypressAt = 0;
  private lastKeypressSignature = "";
  private lastUiActionAt = 0;
  private lastUiActionSignature = "";

  public constructor(private readonly options: NorthTuiOptions) {
    this.workspaceRoot = options.initialSession?.workspaceRoot ?? options.workspaceRoot;
    this.providerId = options.initialSession?.providerId ?? options.initialProviderId;
    this.model = options.initialSession?.model ?? options.initialModel;
    this.sessionId = options.initialSession?.id;
    this.transcript = options.initialSession
      ? options.initialSession.messages.map((message: StoredSession["messages"][number]) => ({
          kind: message.role,
          text: message.content,
        }))
      : [];

    const palette = getThemePalette("north-frost", "ice");

    this.donePromise = new Promise<void>((resolvePromise) => {
      this.resolveDone = resolvePromise;
    });

    this.screen = blessed.screen({
      smartCSR: true,
      dockBorders: true,
      fullUnicode: true,
      mouse: true,
      title: CLI_NAME,
    });

    this.dashboardBox = blessed.box({
      parent: this.screen,
      top: 0,
      left: 0,
      width: "100%",
      height: 7,
      border: { type: "line" },
      label: ` ${CLI_NAME} v${APP_VERSION} `,
      style: {
        fg: palette.text,
        bg: palette.chromeBg,
        border: { fg: palette.border },
      },
    });

    this.leftInfoBox = blessed.box({
      parent: this.dashboardBox,
      top: 1,
      left: 1,
      width: "34%",
      height: 3,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
      },
    });

    this.rightInfoBox = blessed.box({
      parent: this.dashboardBox,
      top: 1,
      left: "35%",
      width: "65%-2",
      height: 3,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
      },
    });

    this.actionBar = blessed.box({
      parent: this.dashboardBox,
      top: 4,
      left: 1,
      right: 1,
      height: 1,
      style: {
        bg: palette.chromeBg,
        fg: palette.muted,
      },
    });

    this.noticeBox = blessed.box({
      parent: this.screen,
      top: 7,
      left: 1,
      width: "100%-2",
      height: 1,
      style: {
        fg: palette.warning,
        bg: palette.background,
      },
    });

    this.feedBox = blessed.box({
      parent: this.screen,
      top: 8,
      left: 0,
      right: 0,
      bottom: 4,
      border: { type: "line" },
      label: ` ${AGENT_NAME} Console `,
      scrollable: true,
      alwaysScroll: true,
      mouse: true,
      keys: false,
      scrollbar: {
        ch: " ",
        style: {
          bg: palette.border,
        },
      },
      style: {
        fg: palette.text,
        bg: palette.panelBg,
        border: { fg: palette.border },
      },
      padding: {
        left: 1,
        right: 1,
      },
    });

    this.composerBox = blessed.box({
      parent: this.screen,
      left: 0,
      right: 0,
      bottom: 1,
      height: 3,
      border: { type: "line" },
      label: ` Ask ${AGENT_NAME} `,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
        border: { fg: palette.border },
      },
    });

    this.composerHintBox = blessed.box({
      parent: this.composerBox,
      top: 0,
      left: 1,
      width: "100%-2",
      height: 1,
      style: {
        fg: palette.muted,
        bg: palette.panelBg,
      },
    });

    this.composerInputBox = blessed.box({
      parent: this.composerBox,
      top: 1,
      left: 1,
      width: "100%-2",
      height: 1,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
      },
    });

    this.footerBox = blessed.box({
      parent: this.screen,
      left: 0,
      right: 0,
      bottom: 0,
      height: 1,
      style: {
        fg: palette.muted,
        bg: palette.chromeBg,
      },
    });

    this.footerLeftBox = blessed.box({
      parent: this.footerBox,
      top: 0,
      left: 1,
      width: "65%",
      height: 1,
      style: {
        fg: palette.muted,
        bg: palette.chromeBg,
      },
    });

    this.footerRightBox = blessed.box({
      parent: this.footerBox,
      top: 0,
      right: 1,
      width: "35%-1",
      height: 1,
      align: "right",
      style: {
        fg: palette.accent,
        bg: palette.chromeBg,
      },
    });

    this.slashBox = blessed.box({
      parent: this.screen,
      left: "center",
      width: "84%",
      bottom: 4,
      height: 7,
      border: { type: "line" },
      label: " Command Palette ",
      hidden: true,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
        border: { fg: palette.border },
      },
    });

    this.slashList = blessed.list({
      parent: this.slashBox,
      top: 0,
      left: 0,
      width: "32%",
      height: "100%-2",
      mouse: true,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
        selected: {
          fg: palette.selectedFg,
          bg: palette.panelBg,
        },
        item: {
          hover: {
            fg: palette.accentSoft,
            bg: palette.panelBg,
          },
        },
      },
    });

    this.slashDescription = blessed.box({
      parent: this.slashBox,
      top: 0,
      left: "33%",
      width: "67%-1",
      height: "100%-2",
      style: {
        fg: palette.text,
        bg: palette.panelAltBg,
      },
      padding: {
        left: 1,
        right: 1,
      },
    });

    this.modalBox = blessed.box({
      parent: this.screen,
      top: "center",
      left: "center",
      width: "68%",
      height: "56%",
      border: { type: "line" },
      label: " North Menu ",
      hidden: true,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
        border: { fg: palette.border },
      },
    });

    this.modalList = blessed.list({
      parent: this.modalBox,
      top: 1,
      left: 1,
      width: "38%",
      height: "100%-3",
      mouse: true,
      style: {
        fg: palette.text,
        bg: palette.panelBg,
        selected: {
          fg: palette.selectedFg,
          bg: palette.panelBg,
        },
        item: {
          hover: {
            fg: palette.accentSoft,
            bg: palette.panelBg,
          },
        },
      },
    });

    this.modalDescription = blessed.box({
      parent: this.modalBox,
      top: 1,
      left: "40%",
      width: "60%-2",
      height: "100%-3",
      style: {
        fg: palette.text,
        bg: palette.panelAltBg,
      },
      padding: {
        left: 1,
        right: 1,
      },
    });

    this.createActionButtons();
    this.registerEvents();
  }

  public async start(): Promise<void> {
    await this.refreshState();
    this.ensureWelcomeMessage();
    this.renderAll();
    if (this.options.initialModal && this.options.initialModal !== "chat") {
      this.openModal(this.options.initialModal);
    } else if (!this.config?.account) {
      this.openModal("welcome");
    }
    this.screen.render();
    return this.donePromise;
  }

  private createActionButtons() {
    this.actionBar.setContent("");
  }

  private registerEvents() {
    this.screen.on("keypress", (character: string, key: blessed.Widgets.Events.IKeyEventArg) => {
      void this.handleKeypress(character, key);
    });

    this.slashList.on("select item", (_, index: number) => {
      this.slashSelected = index;
      this.updateSlashDescription();
      this.screen.render();
    });
    this.slashList.on("action", (_, index: number) => {
      this.slashSelected = index;
      this.applySlashSelection();
    });

    this.modalList.on("select item", (_, index: number) => {
      this.modalSelected = index;
      this.updateModalDescription();
      this.screen.render();
    });
    this.modalList.on("action", (_, index: number) => {
      this.modalSelected = index;
      void this.applyModalSelection();
    });

    this.feedBox.on("wheelup", () => {
      this.feedBox.scroll(-4);
      this.screen.render();
    });
    this.feedBox.on("wheeldown", () => {
      this.feedBox.scroll(4);
      this.screen.render();
    });

    this.composerBox.on("click", () => {
      this.closeModal();
      this.renderAll();
      this.screen.render();
    });

    this.screen.on("destroy", () => {
      this.stopSpinner();
      this.resolveDone();
    });
  }

  private async handleKeypress(character: string, key: blessed.Widgets.Events.IKeyEventArg) {
    if (this.shouldIgnoreDuplicateKeypress(character, key)) {
      return;
    }

    if (key.full === "C-c") {
      this.screen.destroy();
      return;
    }

    if (this.busy) {
      if (key.name === "escape") {
        this.closeModal();
        this.renderAll();
        this.screen.render();
      }
      return;
    }

    if (this.activeModal) {
      if (key.name === "escape") {
        this.closeModal();
        this.renderAll();
        this.screen.render();
        return;
      }

      if (key.name === "up") {
        this.shiftModalSelection(-1);
        return;
      }

      if (key.name === "down") {
        this.shiftModalSelection(1);
        return;
      }

      if (key.name === "return") {
        await this.applyModalSelection();
        return;
      }

      return;
    }

    if (this.isSlashMenuVisible() && key.name === "escape") {
      this.updateSlashMenu(true);
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.name === "pageup") {
      this.feedBox.scroll(-8);
      this.screen.render();
      return;
    }

    if (key.name === "pagedown") {
      this.feedBox.scroll(8);
      this.screen.render();
      return;
    }

    if (this.isSlashMenuVisible() && key.name === "up") {
      this.shiftSlashSelection(-1);
      return;
    }

    if (this.isSlashMenuVisible() && key.name === "down") {
      this.shiftSlashSelection(1);
      return;
    }

    if (key.name === "tab") {
      if (this.isSlashMenuVisible() && !this.inputValue.trim().slice(1).includes(" ")) {
        this.applySlashSelection();
      }
      return;
    }

    if (key.name === "left") {
      this.cursorIndex = Math.max(0, this.cursorIndex - 1);
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.name === "right") {
      this.cursorIndex = Math.min(this.inputValue.length, this.cursorIndex + 1);
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.name === "home") {
      this.cursorIndex = 0;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.name === "end") {
      this.cursorIndex = this.inputValue.length;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.full === "C-u") {
      this.inputValue = "";
      this.cursorIndex = 0;
      this.updateSlashMenu();
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.name === "backspace") {
      if (this.cursorIndex > 0) {
        this.inputValue =
          this.inputValue.slice(0, this.cursorIndex - 1) + this.inputValue.slice(this.cursorIndex);
        this.cursorIndex -= 1;
      }
      this.updateSlashMenu();
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.name === "delete") {
      if (this.cursorIndex < this.inputValue.length) {
        this.inputValue =
          this.inputValue.slice(0, this.cursorIndex) + this.inputValue.slice(this.cursorIndex + 1);
      }
      this.updateSlashMenu();
      this.renderAll();
      this.screen.render();
      return;
    }

    if (key.name === "return") {
      if (this.inputValue.trim().length === 0) {
        return;
      }

      if (this.isSlashMenuVisible() && !this.inputValue.trim().slice(1).includes(" ")) {
        this.applySlashSelection();
        return;
      }

      await this.submitInput();
      return;
    }

    if (!key.ctrl && !key.meta && character) {
      this.insertCharacter(character);
    }
  }

  private async refreshState() {
    this.config = await loadConfig();
    this.sessions = await this.options.runtime.listSessions();
    this.providerId = this.providerId || this.config.defaultProvider;
    this.model = this.model || this.config.defaultModel;
    if (!this.config.account) {
      this.managedBilling = null;
    }
  }

  private ensureWelcomeMessage() {
    if (this.transcript.length > 0) {
      return;
    }

    this.transcript.push({
      kind: "system",
      text: "Welcome to North. Atlas is ready. Create an account to unlock the managed gateway, or continue locally with BYOK providers.",
    });
  }

  private renderAll() {
    const palette = getThemePalette(
      this.config?.ui.theme.id ?? "north-frost",
      this.config?.ui.theme.accent ?? "ice",
    );

    this.dashboardBox.style.bg = palette.chromeBg;
    this.dashboardBox.style.border.fg = palette.border;
    this.dashboardBox.style.fg = palette.text;
    this.leftInfoBox.style.fg = palette.text;
    this.leftInfoBox.style.bg = palette.panelBg;
    this.rightInfoBox.style.fg = palette.text;
    this.rightInfoBox.style.bg = palette.panelBg;
    this.actionBar.style.bg = palette.chromeBg;
    this.noticeBox.style.fg = this.noticeColor(palette);
    this.noticeBox.style.bg = palette.background;
    this.feedBox.style.border.fg = palette.border;
    this.feedBox.style.fg = palette.text;
    this.feedBox.style.bg = palette.panelBg;
    this.feedBox.style.scrollbar.bg = palette.border;
    this.composerBox.style.border.fg = palette.border;
    this.composerBox.style.fg = palette.text;
    this.composerBox.style.bg = palette.panelBg;
    this.composerHintBox.style.fg = palette.muted;
    this.composerHintBox.style.bg = palette.panelBg;
    this.composerInputBox.style.fg = palette.text;
    this.composerInputBox.style.bg = palette.panelBg;
    this.footerLeftBox.style.fg = palette.muted;
    this.footerLeftBox.style.bg = palette.chromeBg;
    this.footerRightBox.style.fg = palette.accent;
    this.footerRightBox.style.bg = palette.chromeBg;
    this.footerBox.style.bg = palette.chromeBg;
    this.slashBox.style.border.fg = palette.border;
    this.slashBox.style.fg = palette.text;
    this.slashBox.style.bg = palette.panelBg;
    this.slashDescription.style.bg = palette.panelAltBg;
    this.slashList.style.selected.bg = palette.panelBg;
    this.slashList.style.item.hover.bg = palette.panelBg;
    this.slashList.style.selected.fg = palette.selectedFg;
    this.slashList.style.item.hover.fg = palette.accentSoft;
    this.slashList.style.bg = palette.panelBg;
    this.modalBox.style.border.fg = palette.border;
    this.modalBox.style.fg = palette.text;
    this.modalBox.style.bg = palette.panelBg;
    this.modalDescription.style.bg = palette.panelAltBg;
    this.modalList.style.selected.bg = palette.panelBg;
    this.modalList.style.item.hover.bg = palette.panelBg;
    this.modalList.style.selected.fg = palette.selectedFg;
    this.modalList.style.item.hover.fg = palette.accentSoft;
    this.modalList.style.bg = palette.panelBg;
    this.updateActionButtonStyles(palette);
    this.updateDashboard();
    this.updateNotice();
    this.updateFeed();
    this.updateComposer();
    this.updateFooter();
    this.updateSlashDescription();
    this.updateModalDescription();
  }

  private noticeColor(_palette: ReturnType<typeof getThemePalette>) {
    if (this.busy) {
      return _palette.accent;
    }

    if (!this.config?.account) {
      return _palette.warning;
    }

    return _palette.success;
  }

  private updateActionButtonStyles(palette: ReturnType<typeof getThemePalette>) {
    this.actionBar.style.fg = palette.muted;
    this.actionBar.style.bg = palette.chromeBg;
  }

  private updateDashboard() {
    const userName =
      this.config?.account?.nickname ?? this.config?.account?.email ?? process.env.USERNAME ?? "developer";
    const selectedProvider = this.selectedProvider();
    const recent = this.sessions[0];
    const workspaceName = basename(this.workspaceRoot);
    const accountSummary = this.config?.account
      ? truncate(this.config.account.nickname ?? this.config.account.email, 22)
      : "local only";
    const trialSummary =
      typeof this.config?.account?.trialTokensRemaining === "number"
        ? `${this.config.account.trialTokensRemaining}/${this.config.account.trialTokensTotal ?? 0}`
        : "n/a";

    this.leftInfoBox.setContent(
      [
        `Atlas ready for ${userName}`,
        `ws ${workspaceName}   acct ${accountSummary}`,
        `provider ${truncate(selectedProvider?.label ?? this.providerId, 16)}   model ${truncate(this.model, 18)}`,
        `theme ${this.config?.ui.theme.accent ?? "ice"}   trial ${trialSummary}`,
      ].join("\n"),
    );

    this.rightInfoBox.setContent(
      [
        this.config?.ui.showTips
          ? "Type a task or start with / for signup, signin, billing, workspace, provider, model, theme, resume, skill, commit, diff, undo, and help."
          : `path ${truncatePath(this.workspaceRoot, 56)}`,
        `recent ${recent ? `${truncate(recent.title, 42)}  ${formatTimestamp(recent.updatedAt)}` : "no saved session yet"}`,
        `patch checkpoint ${truncate(this.lastPatchOperationId ?? "none", 36)}`,
        `status ${truncate(this.status, 58)}`,
      ].join("\n"),
    );

    this.actionBar.setContent(
      truncate(
        `ws ${truncatePath(this.workspaceRoot, 34)}  |  provider ${selectedProvider?.label ?? this.providerId}  |  model ${this.model}  |  commands /signup /signin /billing /workspace /provider /model /theme /resume /skill /help`,
        132,
      ),
    );
  }

  private updateNotice() {
    let message: string;

    if (this.busy) {
      message = `${SPINNER_FRAMES[this.spinnerIndex] ?? "Atlas"}  working in trusted mode with patch checkpoints and targeted verification`;
    } else if (!this.config?.account) {
      message = `Managed account not connected. Use /signup here or run "${CLI_NAME} login" to open the welcome flow.`;
    } else {
      const tokenSummary =
        typeof this.config.account.trialTokensRemaining === "number"
          ? ` | trial ${this.config.account.trialTokensRemaining}/${this.config.account.trialTokensTotal ?? 0}`
          : "";
      message = `Connected as ${this.config.account.nickname ?? this.config.account.email} on ${this.config.account.plan}${tokenSummary}`;
    }

    this.noticeBox.setContent(message);
  }

  private updateFeed() {
    const lines = this.transcript.slice(-16).map((entry) => `${labelForEntry(entry.kind)} ${entry.text}`);
    if (this.assistantDraft) {
      lines.push(`${AGENT_NAME}> ${this.assistantDraft}`);
    }

    this.feedBox.setContent(lines.join("\n"));
    this.feedBox.setScrollPerc(100);
  }

  private updateComposer() {
    this.composerHintBox.setContent("/ commands  Enter send  arrows navigate  mouse menus  /billing usage  /workspace switch");

    if (this.inputValue.length === 0) {
      this.composerInputBox.setContent(`> ${cursorPlaceholder("Try \"inspect this repo\" or \"/provider\"", 0)}`);
      return;
    }

    const beforeCursor = this.inputValue.slice(0, this.cursorIndex);
    const afterCursor = this.inputValue.slice(this.cursorIndex);
    this.composerInputBox.setContent(`> ${beforeCursor}|${afterCursor}`);
  }

  private updateFooter() {
    const selectedProvider = this.selectedProvider();
    this.footerLeftBox.setContent("Slash-first shell  / for palette  /signup auth  /billing usage  /workspace switch  Enter send");
    this.footerRightBox.setContent(
      `${selectedProvider?.label ?? this.providerId} | ${truncate(this.model, 22)} | ${this.config?.ui.theme.accent ?? "ice"}`,
    );
  }

  private openModal(kind: ActionId) {
    this.activeModal = kind;
    this.modalItems = this.buildModalItems(kind);
    this.modalSelected = this.initialModalSelection(kind, this.modalItems);
    this.modalBox.setLabel(` ${modalTitle(kind)} `);
    this.modalBox.show();
    this.modalList.setItems(this.modalItems.map(formatMenuItem));
    this.modalList.select(this.modalSelected);
    this.updateModalDescription();
    this.renderAll();
    this.screen.render();
  }

  private closeModal() {
    this.activeModal = null;
    this.modalItems = [];
    this.modalSelected = 0;
    this.modalBox.hide();
  }

  private shiftModalSelection(step: number) {
    if (this.modalItems.length === 0) {
      return;
    }

    this.modalSelected = (this.modalSelected + step + this.modalItems.length) % this.modalItems.length;
    this.modalList.select(this.modalSelected);
    this.updateModalDescription();
    this.screen.render();
  }

  private updateModalDescription() {
    if (!this.activeModal) {
      this.modalDescription.setContent("");
      return;
    }

    const item = this.modalItems[this.modalSelected];
    if (!item) {
      this.modalDescription.setContent("No options available.");
      return;
    }

    const help = helpTextForModal(this.activeModal, item);
    const billingSummary = this.activeModal === "billing" ? this.describeBillingStatus() : "";
    this.modalDescription.setContent(
      [
        billingSummary,
        item.label,
        item.meta ? `Meta: ${item.meta}` : "",
        "",
        item.description,
        "",
        help,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  private buildModalItems(kind: ActionId): MenuItem[] {
    if (kind === "welcome") {
      return [
        {
          id: "signup",
          label: "Create Trial Account",
          description: "Open the North welcome page to register with email, password, and nickname. New hardware receives 15 managed trial credits.",
        },
        {
          id: "signin",
          label: "Sign In",
          description: "Open the North welcome page in sign-in mode for an existing account.",
        },
        {
          id: "local",
          label: "Continue Local Only",
          description: "Skip the managed gateway for now and keep using local or BYOK providers.",
        },
      ];
    }

    if (kind === "billing") {
      return [
        {
          id: "refresh",
          label: "Refresh From Cloud",
          description: "Re-fetch the managed trial balance and model pricing from the North backend.",
          meta: "sync",
        },
        ...Object.entries(this.currentManagedModelCosts()).map(([modelId, cost]) => ({
          id: `model:${modelId}`,
          label: managedModelLabel(modelId),
          description: `Pin ${managedModelLabel(modelId)} as the active managed model in this shell.`,
          meta: `${cost} credit${cost === 1 ? "" : "s"}`,
        })),
      ];
    }

    if (kind === "providers") {
      return (this.config?.providers ?? []).map((provider) => ({
        id: provider.id,
        label: provider.label,
        description:
          provider.id === DEFAULT_MANAGED_PROVIDER_ID
            ? "Managed North Cloud provider with account-backed trial and subscription billing."
            : `${provider.type} provider configured in your local North settings.`,
        meta: provider.id,
      }));
    }

    if (kind === "models") {
      return buildModelItems(this.selectedProvider(), this.model);
    }

    if (kind === "skills") {
      return listBuiltinSkills().map((skill) => ({
        id: skill.id,
        label: skill.label,
        description: skill.description,
        meta: this.config?.skills.enabled.includes(skill.id) ? "enabled" : "off",
      }));
    }

    if (kind === "sessions") {
      return this.sessions.map((session) => ({
        id: session.id,
        label: session.title,
        description: session.workspaceRoot,
        meta: formatTimestamp(session.updatedAt),
      }));
    }

    if (kind === "theme") {
      return THEME_ACCENTS.map((accent) => ({
        id: accent,
        label: capitalize(accent),
        description: `North frost accent set to ${accent}.`,
        ...(this.config?.ui.theme.accent === accent ? { meta: "active" } : {}),
      }));
    }

    return [
      {
        id: "commands",
        label: "Slash Commands",
        description: "Use /signup, /signin, /billing, /workspace, /logout, /provider, /model, /resume, /skill, /theme, /undo, /commit, /diff, /clear, /help.",
      },
      {
        id: "keyboard",
        label: "Keyboard Controls",
        description: "Arrows move in menus and the composer, Enter applies, Esc closes popups, and Page Up/Down scroll the feed.",
      },
      {
        id: "mouse",
        label: "Mouse Controls",
        description: "Click modal rows and slash palette items, or use the mouse wheel over the console feed.",
      },
      {
        id: "autopilot",
        label: "Trusted Autopilot",
        description: "Atlas can edit files, run bounded shell and git commands, and use web/http tools inside a trusted repo.",
      },
      {
        id: "update",
        label: "Install And Update",
        description: `Use "npm install -g north" for the npm release or "${CLI_NAME} install" for a linked workspace build. Then run "${CLI_NAME} update --apply" to pull the latest channel update.`,
      },
    ];
  }

  private initialModalSelection(kind: ActionId, items: MenuItem[]) {
    if (kind === "providers") {
      const index = items.findIndex((item) => item.id === this.providerId);
      return index >= 0 ? index : 0;
    }

    if (kind === "models") {
      const index = items.findIndex((item) => item.id === this.model);
      return index >= 0 ? index : 0;
    }

    if (kind === "theme") {
      const index = items.findIndex((item) => item.id === this.config?.ui.theme.accent);
      return index >= 0 ? index : 0;
    }

    if (kind === "billing") {
      const index = items.findIndex((item) => item.id === `model:${this.model}`);
      return index >= 0 ? index : 0;
    }

    return 0;
  }

  private async applyModalSelection() {
    if (!this.activeModal || !this.config) {
      return;
    }

    const item = this.modalItems[this.modalSelected];
    if (!item) {
      return;
    }

    if (this.shouldIgnoreDuplicateUiAction(`modal:${this.activeModal}`, item.id)) {
      return;
    }

    if (this.activeModal === "welcome") {
      if (item.id === "local") {
        this.closeModal();
        this.status = "Continuing without a managed account.";
        this.renderAll();
        this.screen.render();
        return;
      }

      await this.runManagedAuthFlow(item.id === "signin" ? "login" : "register");
      return;
    }

    if (this.activeModal === "billing") {
      if (item.id === "refresh") {
        await this.refreshManagedBilling(true);
        this.modalItems = this.buildModalItems("billing");
        this.modalList.setItems(this.modalItems.map(formatMenuItem));
        this.modalSelected = this.initialModalSelection("billing", this.modalItems);
        this.modalList.select(this.modalSelected);
        this.updateModalDescription();
        this.renderAll();
        this.screen.render();
        return;
      }

      if (item.id.startsWith("model:")) {
        const modelId = item.id.slice("model:".length);
        this.providerId = "managed";
        this.model = modelId;
        const updated: AppConfig = {
          ...this.config,
          defaultProvider: "managed",
          defaultModel: modelId,
        };
        await saveConfig(updated);
        this.config = updated;
        this.status = `Managed model switched to ${managedModelLabel(modelId)}.`;
        this.closeModal();
        this.renderAll();
        this.screen.render();
        return;
      }
    }

    if (this.activeModal === "providers") {
      const provider = this.config.providers.find((candidate) => candidate.id === item.id);
      if (!provider) {
        return;
      }

      this.providerId = provider.id;
      const nextModel = pickModelForProvider(provider, this.model);
      this.model = nextModel;
      const updated: AppConfig = {
        ...this.config,
        defaultProvider: provider.id,
        defaultModel: nextModel,
      };
      await saveConfig(updated);
      this.config = updated;
      this.status = `Provider switched to ${provider.label}.`;
      this.closeModal();
      this.renderAll();
      this.screen.render();
      return;
    }

    if (this.activeModal === "models") {
      this.model = item.id;
      const updated: AppConfig = {
        ...this.config,
        defaultModel: item.id,
      };
      await saveConfig(updated);
      this.config = updated;
      this.status = `Model switched to ${item.label}.`;
      this.closeModal();
      this.renderAll();
      this.screen.render();
      return;
    }

    if (this.activeModal === "skills") {
      const enabled = new Set(this.config.skills.enabled);
      if (enabled.has(item.id)) {
        enabled.delete(item.id);
      } else {
        enabled.add(item.id);
      }

      const updated: AppConfig = {
        ...this.config,
        skills: {
          ...this.config.skills,
          enabled: [...enabled],
        },
      };
      await saveConfig(updated);
      this.config = updated;
      this.modalItems = this.buildModalItems("skills");
      this.modalList.setItems(this.modalItems.map(formatMenuItem));
      this.modalList.select(this.modalSelected);
      this.status = `${item.label} ${enabled.has(item.id) ? "enabled" : "disabled"}.`;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (this.activeModal === "sessions") {
      const session = await this.options.runtime.resumeSession(item.id);
      if (!session) {
        this.pushTranscript("error", `Session ${item.id} no longer exists.`);
        this.closeModal();
        this.renderAll();
        this.screen.render();
        return;
      }

      this.sessionId = session.id;
      this.providerId = session.providerId;
      this.model = session.model;
      this.transcript = session.messages.map((message) => ({
        kind: message.role,
        text: message.content,
      }));
      this.status = `Resumed ${session.title}.`;
      this.closeModal();
      this.renderAll();
      this.screen.render();
      return;
    }

    if (this.activeModal === "theme") {
      const updated: AppConfig = {
        ...this.config,
        ui: {
          ...this.config.ui,
          theme: {
            ...this.config.ui.theme,
            accent: item.id,
          },
        },
      };
      await saveConfig(updated);
      this.config = updated;
      this.status = `Theme accent switched to ${item.id}.`;
      this.closeModal();
      this.renderAll();
      this.screen.render();
      return;
    }

    this.pushTranscript("system", item.description);
    this.closeModal();
    this.renderAll();
    this.screen.render();
  }

  private insertCharacter(character: string) {
    this.inputValue =
      this.inputValue.slice(0, this.cursorIndex) + character + this.inputValue.slice(this.cursorIndex);
    this.cursorIndex += character.length;
    this.updateSlashMenu();
    this.renderAll();
    this.screen.render();
  }

  private updateSlashMenu(forceHide = false) {
    if (forceHide) {
      this.slashItems = [];
      this.slashSelected = 0;
      this.slashBox.hide();
      return;
    }

    const trimmed = this.inputValue.trimStart();
    const visible = trimmed.startsWith("/") && !trimmed.slice(1).includes(" ");
    if (!visible) {
      this.slashItems = [];
      this.slashSelected = 0;
      this.slashBox.hide();
      return;
    }

    const query = trimmed.slice(1).toLowerCase();
    const filtered = SLASH_COMMANDS.filter((command) => command.id.startsWith(query));
    this.slashItems = filtered.length > 0 ? filtered : SLASH_COMMANDS;
    if (this.slashSelected >= this.slashItems.length) {
      this.slashSelected = 0;
    }

    this.slashList.setItems(this.slashItems.map(formatMenuItem));
    this.slashList.select(this.slashSelected);
    this.updateSlashDescription();
    this.slashBox.show();
  }

  private isSlashMenuVisible() {
    return !this.slashBox.hidden && this.slashItems.length > 0;
  }

  private shiftSlashSelection(step: number) {
    if (this.slashItems.length === 0) {
      return;
    }

    this.slashSelected = (this.slashSelected + step + this.slashItems.length) % this.slashItems.length;
    this.slashList.select(this.slashSelected);
    this.updateSlashDescription();
    this.screen.render();
  }

  private updateSlashDescription() {
    if (!this.isSlashMenuVisible()) {
      this.slashDescription.setContent("");
      return;
    }

    const item = this.slashItems[this.slashSelected];
    if (!item) {
      this.slashDescription.setContent("");
      return;
    }

    this.slashDescription.setContent(
      [
        item.label,
        "",
        item.description,
        "",
        item.needsArgument
          ? "Selecting this command inserts a trailing space for the commit message."
          : "Press Enter or click to run the command immediately.",
      ].join("\n"),
    );
  }

  private applySlashSelection() {
    const item = this.slashItems[this.slashSelected];
    if (!item) {
      return;
    }

    if (this.shouldIgnoreDuplicateUiAction("slash", item.id)) {
      return;
    }

    if (item.needsArgument) {
      this.inputValue = `${item.label} `;
      this.cursorIndex = this.inputValue.length;
      this.updateSlashMenu(true);
      this.renderAll();
      this.screen.render();
      return;
    }

    this.inputValue = item.label;
    this.cursorIndex = this.inputValue.length;
    this.updateSlashMenu(true);
    void this.submitInput();
  }

  private async submitInput() {
    const command = this.inputValue.trim();
    if (!command) {
      return;
    }

    this.inputValue = "";
    this.cursorIndex = 0;
    this.updateSlashMenu(true);
    this.renderAll();
    this.screen.render();

    const shellShortcut = normalizeInteractiveShortcut(command);
    if (command.startsWith("/") || shellShortcut) {
      await this.handleSlashCommand(shellShortcut ?? command);
      return;
    }

    this.busy = true;
    this.assistantDraft = "";
    this.pushTranscript("user", command);
    this.status = `${AGENT_NAME} is working.`;
    this.startSpinner();
    this.renderAll();
    this.screen.render();

    try {
      const result = await this.options.runtime.runTask(command, this.workspaceRoot, {
        ...(this.sessionId ? { sessionId: this.sessionId } : {}),
        providerId: this.providerId,
        model: this.model,
        streamText: (chunk: string) => {
          this.assistantDraft += chunk;
          this.renderAll();
          this.screen.render();
        },
        onToolCall: (name: string, input: Record<string, unknown>) => {
          this.pushTranscript("tool", `call ${name} ${JSON.stringify(input)}`);
          this.renderAll();
          this.screen.render();
        },
        onToolResult: (name: string, result: ToolExecutionResult) => {
          const operationId =
            typeof result.audit.metadata?.operationId === "string"
              ? result.audit.metadata.operationId
              : undefined;
          if (operationId) {
            this.lastPatchOperationId = operationId;
          }
          this.pushTranscript("tool", `result ${name}: ${result.audit.summary}`);
          this.renderAll();
          this.screen.render();
        },
      });

      this.sessionId = result.session.id;
      this.workspaceRoot = result.session.workspaceRoot;
      this.pushTranscript("assistant", result.output || this.assistantDraft || "(no assistant output)");
      this.assistantDraft = "";
      await this.refreshState();
      if (this.providerId === "managed" && this.config?.account) {
        await this.refreshManagedBilling();
      }
      this.status = `Completed. Verification ${result.verification.succeeded.length}/${result.verification.attempted.length} succeeded.`;
    } catch (error) {
      this.assistantDraft = "";
      this.pushTranscript("error", error instanceof Error ? error.message : String(error));
      this.status = "Run failed.";
    } finally {
      this.busy = false;
      this.stopSpinner();
      this.renderAll();
      this.screen.render();
    }
  }

  private async handleSlashCommand(commandLine: string) {
    const [command, ...rest] = commandLine.slice(1).trim().split(/\s+/);
    const argument = rest.join(" ").trim();

    if (command === "login" || command === "signup" || command === "signin") {
      const forceDevice = argument.includes("--device");
      const mode: ManagedAuthMode = command === "signin" ? "login" : "register";
      await this.runManagedAuthFlow(mode, forceDevice);
      return;
    }

    if (command === "billing") {
      await this.openBillingModal();
      return;
    }

    if (command === "logout") {
      this.busy = true;
      this.status = "Signing out.";
      this.startSpinner();
      this.renderAll();
      this.screen.render();

      try {
        await handleManagedLogout({
          onStatus: (message) => {
            this.pushTranscript("system", message);
            this.status = message;
            this.renderAll();
            this.screen.render();
          },
        });
        await this.refreshState();
        this.status = "Managed account disconnected.";
      } catch (error) {
        this.pushTranscript("error", error instanceof Error ? error.message : String(error));
        this.status = "Logout failed.";
      } finally {
        this.busy = false;
        this.stopSpinner();
        this.renderAll();
        this.screen.render();
      }
      return;
    }

    if (command === "provider") {
      if (!argument) {
        this.openModal("providers");
        return;
      }

      const provider = this.config?.providers.find((candidate) => candidate.id === argument);
      if (!provider || !this.config) {
        this.pushTranscript("error", `Provider ${argument} not found.`);
        this.renderAll();
        this.screen.render();
        return;
      }

      this.providerId = provider.id;
      const nextModel = pickModelForProvider(provider, this.model);
      this.model = nextModel;
      const updated: AppConfig = {
        ...this.config,
        defaultProvider: provider.id,
        defaultModel: nextModel,
      };
      await saveConfig(updated);
      this.config = updated;
      this.status = `Provider switched to ${provider.label}.`;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "model") {
      if (!argument) {
        this.openModal("models");
        return;
      }

      this.model = argument;
      if (this.config) {
        const updated: AppConfig = {
          ...this.config,
          defaultModel: argument,
        };
        await saveConfig(updated);
        this.config = updated;
      }
      this.status = `Model switched to ${argument}.`;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "resume") {
      if (!argument) {
        this.openModal("sessions");
        return;
      }

      const session = await this.options.runtime.resumeSession(argument);
      if (!session) {
        this.pushTranscript("error", `Session ${argument} not found.`);
        this.renderAll();
        this.screen.render();
        return;
      }

      this.sessionId = session.id;
      this.workspaceRoot = session.workspaceRoot;
      this.providerId = session.providerId;
      this.model = session.model;
      this.transcript = session.messages.map((message) => ({
        kind: message.role,
        text: message.content,
      }));
      this.status = `Resumed ${session.title}.`;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "workspace" || command === "cd") {
      if (!argument) {
        this.pushTranscript("system", `Current workspace: ${this.workspaceRoot}`);
        this.status = `Workspace ${basename(this.workspaceRoot)} is active.`;
        this.renderAll();
        this.screen.render();
        return;
      }

      const forceTrust = /(^|\s)--trust(?=\s|$)/.test(argument);
      const targetArgument = stripSlashFlag(argument, "--trust");
      if (!targetArgument) {
        this.pushTranscript("error", "Usage: /workspace <path> [--trust]");
        this.status = "Workspace switch failed.";
        this.renderAll();
        this.screen.render();
        return;
      }

      try {
        const workspaceRoot = await resolveWorkspaceRoot(stripWrappingQuotes(targetArgument), this.workspaceRoot);
        await ensureWorkspaceTrusted(this.options.runtime, workspaceRoot, {
          ...(forceTrust ? { autoTrust: true } : {}),
        });
        this.workspaceRoot = workspaceRoot;
        this.sessionId = undefined;
        this.lastPatchOperationId = undefined;
        this.assistantDraft = "";
        this.transcript = [];
        this.ensureWelcomeMessage();
        this.pushTranscript("system", `Workspace switched to ${workspaceRoot}.`);
        await this.refreshState();
        this.status = `Workspace switched to ${basename(workspaceRoot)}.`;
      } catch (error) {
        this.pushTranscript("error", error instanceof Error ? error.message : String(error));
        this.status = "Workspace switch failed.";
      }

      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "skill") {
      if (!argument) {
        this.openModal("skills");
        return;
      }

      if (!this.config) {
        return;
      }

      const enabled = new Set(this.config.skills.enabled);
      if (enabled.has(argument)) {
        enabled.delete(argument);
      } else {
        enabled.add(argument);
      }

      const updated: AppConfig = {
        ...this.config,
        skills: {
          ...this.config.skills,
          enabled: [...enabled],
        },
      };
      await saveConfig(updated);
      this.config = updated;
      this.status = `Skill ${argument} ${enabled.has(argument) ? "enabled" : "disabled"}.`;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "theme") {
      if (!argument) {
        this.openModal("theme");
        return;
      }

      if (!THEME_ACCENTS.includes(argument as (typeof THEME_ACCENTS)[number]) || !this.config) {
        this.pushTranscript("error", `Unknown accent ${argument}. Use ice, glacier, or arctic.`);
        this.renderAll();
        this.screen.render();
        return;
      }

      const updated: AppConfig = {
        ...this.config,
        ui: {
          ...this.config.ui,
          theme: {
            ...this.config.ui.theme,
            accent: argument,
          },
        },
      };
      await saveConfig(updated);
      this.config = updated;
      this.status = `Theme accent switched to ${argument}.`;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "undo") {
      const operationId = argument || this.lastPatchOperationId;
      if (!operationId) {
        this.pushTranscript("error", "No patch checkpoint is available to undo.");
        this.renderAll();
        this.screen.render();
        return;
      }

      const result = await this.runLocalTool("fs", {
        action: "undo_write",
        operationId,
      });
      this.pushTranscript("system", result.content);
      this.status = `Undo complete for ${operationId}.`;
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "commit") {
      if (!argument) {
        this.pushTranscript("error", "Usage: /commit <message>");
        this.renderAll();
        this.screen.render();
        return;
      }

      const result = await this.runLocalTool("git", {
        action: "commit",
        message: argument,
      });
      this.pushTranscript("system", result.content);
      this.status = "Git commit created.";
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "diff") {
      const result = await this.runLocalTool("git", {
        action: "diff",
      });
      this.pushTranscript("system", result.content || "No diff output.");
      this.status = "Git diff loaded into the console feed.";
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "clear") {
      this.transcript = [];
      this.ensureWelcomeMessage();
      this.status = "Console feed cleared.";
      this.renderAll();
      this.screen.render();
      return;
    }

    if (command === "help") {
      this.openModal("help");
      return;
    }

    this.pushTranscript("error", `Unknown slash command: /${command}`);
    this.renderAll();
    this.screen.render();
  }

  private async runManagedAuthFlow(mode: ManagedAuthMode, forceDevice = false) {
    this.busy = true;
    this.status = mode === "login" ? "Opening sign-in flow." : "Opening registration flow.";
    this.startSpinner();
    this.renderAll();
    this.screen.render();

    try {
      await handleManagedLogin(
        undefined,
        forceDevice,
        {
          onStatus: (message) => {
            this.pushTranscript("system", message);
            this.status = message;
            this.renderAll();
            this.screen.render();
          },
        },
        mode,
      );
      await this.refreshState();
      await this.refreshManagedBilling();
      this.closeModal();
      const accountLabel = this.config?.account?.nickname ?? this.config?.account?.email ?? "managed account";
      const trialLabel =
        typeof this.config?.account?.trialTokensRemaining === "number"
          ? ` Trial ${this.config.account.trialTokensRemaining}/${this.config.account.trialTokensTotal ?? 0}.`
          : "";
      this.status = `Connected as ${accountLabel}.${trialLabel}`;
    } catch (error) {
      this.pushTranscript("error", error instanceof Error ? error.message : String(error));
      this.status = mode === "login" ? "Sign-in failed." : "Registration failed.";
    } finally {
      this.busy = false;
      this.stopSpinner();
      this.renderAll();
      this.screen.render();
    }
  }

  private async openBillingModal() {
    if (!this.config?.account) {
      this.openModal("welcome");
      return;
    }

    this.status = "Refreshing managed billing.";
    this.renderAll();
    this.screen.render();
    await this.refreshManagedBilling(true);
    this.openModal("billing");
  }

  private async refreshManagedBilling(showErrors = false) {
    if (!this.config?.account) {
      this.managedBilling = null;
      return null;
    }

    try {
      const billing = await syncManagedBillingStatus();
      if (billing) {
        this.managedBilling = billing;
        await this.refreshState();
      }
      return billing;
    } catch (error) {
      if (showErrors) {
        const message = error instanceof Error ? error.message : String(error);
        this.pushTranscript("error", message);
        this.status = "Billing refresh failed.";
        this.renderAll();
        this.screen.render();
      }
      return null;
    }
  }

  private currentManagedModelCosts() {
    return this.managedBilling?.usage.modelCosts ?? MANAGED_MODEL_COSTS;
  }

  private describeBillingStatus() {
    if (!this.config?.account) {
      return "No managed account is connected.";
    }

    const remaining =
      this.managedBilling?.usage.remainingTrialTokens ?? this.config.account.trialTokensRemaining ?? 0;
    const total = this.managedBilling?.usage.totalTrialTokens ?? this.config.account.trialTokensTotal ?? 0;
    const plan = this.managedBilling?.plan ?? this.config.account.plan;
    const nickname = this.managedBilling?.nickname ?? this.config.account.nickname ?? this.config.account.email;
    return `Account ${nickname}\nPlan ${plan}\nCredits ${remaining}/${total}`;
  }

  private async runLocalTool(name: string, input: Record<string, unknown>) {
    const config = await loadConfig();
    const registry = new ToolRegistry();
    const result = await registry.execute(name, input, {
      sessionId: this.sessionId ?? "interactive",
      workspaceRoot: this.workspaceRoot,
      config,
    });

    const operationId =
      typeof result.audit.metadata?.operationId === "string" ? result.audit.metadata.operationId : undefined;
    if (operationId) {
      this.lastPatchOperationId = operationId;
    }

    return result;
  }

  private pushTranscript(kind: TranscriptKind, text: string) {
    this.transcript.push({
      kind,
      text,
    });

    if (this.transcript.length > 120) {
      this.transcript = this.transcript.slice(-120);
    }
  }

  private selectedProvider() {
    return this.config?.providers.find((candidate) => candidate.id === this.providerId);
  }

  private startSpinner() {
    this.stopSpinner();
    this.spinnerIndex = 0;
    this.spinnerTimer = setInterval(() => {
      this.spinnerIndex = (this.spinnerIndex + 1) % SPINNER_FRAMES.length;
      this.updateNotice();
      this.screen.render();
    }, 220);
  }

  private stopSpinner() {
    if (!this.spinnerTimer) {
      return;
    }

    clearInterval(this.spinnerTimer);
    this.spinnerTimer = undefined;
    this.spinnerIndex = 0;
  }

  private shouldIgnoreDuplicateKeypress(character: string, key: blessed.Widgets.Events.IKeyEventArg) {
    const signature = [key.full ?? "", key.name ?? "", key.sequence ?? "", character ?? ""].join("|");
    const now = Date.now();
    if (signature === this.lastKeypressSignature && now - this.lastKeypressAt < 25) {
      return true;
    }

    this.lastKeypressSignature = signature;
    this.lastKeypressAt = now;
    return false;
  }

  private shouldIgnoreDuplicateUiAction(scope: string, id: string) {
    const signature = `${scope}:${id}`;
    const now = Date.now();
    if (signature === this.lastUiActionSignature && now - this.lastUiActionAt < 75) {
      return true;
    }

    this.lastUiActionSignature = signature;
    this.lastUiActionAt = now;
    return false;
  }
}

function normalizeInteractiveShortcut(value: string) {
  const normalized = value.trim();
  const lower = normalized.toLowerCase();
  if (normalized === "north signup" || normalized === "signup" || normalized === "north register" || normalized === "register") {
    return "/signup";
  }

  if (normalized === "north signin" || normalized === "signin") {
    return "/signin";
  }

  if (normalized === "north login" || normalized === "login") {
    return "/login";
  }

  if (normalized === "north login --device" || normalized === "login --device") {
    return "/login --device";
  }

  if (normalized === "north logout" || normalized === "logout") {
    return "/logout";
  }

  if (normalized === "north billing" || normalized === "billing") {
    return "/billing";
  }

  if (lower === "cd" || lower === "workspace" || lower === "pwd") {
    return "/workspace";
  }

  if (lower.startsWith("cd ")) {
    return `/workspace ${normalized.slice(3).trim()}`;
  }

  if (lower.startsWith("workspace ")) {
    return `/workspace ${normalized.slice(10).trim()}`;
  }

  return undefined;
}

function stripSlashFlag(value: string, flag: string) {
  return value
    .split(/\s+/)
    .filter((part) => part !== flag)
    .join(" ")
    .trim();
}

function stripWrappingQuotes(value: string) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

function modalTitle(kind: ActionId) {
  switch (kind) {
    case "welcome":
      return "Welcome To North";
    case "billing":
      return "Billing And Trial";
    case "providers":
      return "Choose Provider";
    case "models":
      return "Choose Model";
    case "skills":
      return "Toggle Skills";
    case "sessions":
      return "Resume Session";
    case "theme":
      return "Theme Accent";
    case "help":
      return "North Help";
  }
}

function helpTextForModal(kind: ActionId, item: MenuItem) {
  if (kind === "welcome") {
    return item.id === "local"
      ? "Press Enter or click to stay in local mode without creating an account."
      : "Press Enter or click to open the North welcome page in your browser.";
  }

  if (kind === "billing") {
    return item.id === "refresh"
      ? "Press Enter or click to sync trial balance and pricing from North Cloud."
      : "Press Enter or click to switch the current shell to this managed model.";
  }

  if (kind === "providers") {
    return "Press Enter or click to make this provider the default for the current shell.";
  }

  if (kind === "models") {
    return "Press Enter or click to pin this model as the default for the current shell.";
  }

  if (kind === "skills") {
    return "Press Enter or click to toggle this skill. Enabled skills extend the Atlas system prompt.";
  }

  if (kind === "sessions") {
    return "Press Enter or click to load this transcript into the current shell.";
  }

  if (kind === "theme") {
    return "Press Enter or click to switch the North frost accent color.";
  }

  return `Press Enter or click to send "${item.label}" into the console feed.`;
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
        description: "Lower-cost faster coding path.",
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

function managedModelLabel(modelId: string) {
  return (
    buildModelItems({ id: "managed", label: "Managed", type: "managed", baseUrl: "", managedAuth: true }, modelId).find(
      (item) => item.id === modelId,
    )?.label ?? modelId
  );
}

function pickModelForProvider(provider: ProviderConfig, currentModel: string) {
  const candidate = buildModelItems(provider, currentModel).find((item) => item.id === currentModel);
  if (candidate) {
    return candidate.id;
  }

  return buildModelItems(provider, currentModel)[0]?.id ?? currentModel;
}

function formatMenuItem(item: MenuItem) {
  return item.meta ? `${item.label}  |  ${item.meta}` : item.label;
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
      return `${CLI_NAME}>`;
  }
}

function formatTimestamp(value: string) {
  const normalized = value.replace("T", " ");
  return normalized.slice(0, 16);
}

function truncate(value: string, length: number) {
  return value.length > length ? `${value.slice(0, Math.max(0, length - 1))}...` : value;
}

function truncatePath(value: string, length: number) {
  if (value.length <= length) {
    return value;
  }

  const tailLength = Math.max(0, length - 4);
  return `...${value.slice(-tailLength)}`;
}

function cursorPlaceholder(value: string, cursor: number) {
  const beforeCursor = value.slice(0, cursor);
  const afterCursor = value.slice(cursor);
  return `${beforeCursor}|${afterCursor}`;
}

function capitalize(value: string) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}
