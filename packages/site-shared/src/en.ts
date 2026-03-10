import type { SiteDictionary } from "./types.js";

export const en: SiteDictionary = {
  localeName: "English",
  alternateLocaleName: "Russian",
  navigation: {
    home: "Home",
    about: "About",
    product: "Product",
    faq: "FAQ",
    contact: "Contact",
  },
  common: {
    brand: "North AI",
    productName: "north",
    agentName: "Atlas",
    commandLabel: "north run \"ship the refactor\"",
    homeKicker: "Terminal-native coding infrastructure for solo developers and tech leads.",
    siteTagline: "North is the shell. Atlas is the agent inside it.",
    primaryCta: "Start free trial",
    secondaryCta: "Explore product",
    tertiaryCta: "Sign in",
    finalCta: "Create your account",
    languageLabel: "RU",
    footerNote: "Web-first signup, one-time CLI login, and a clean route from first trial to daily use.",
  },
  meta: {
    home: {
      title: "North AI | north CLI and Atlas agent",
      description: "North is the coding shell and Atlas is the agent inside it. Web-first signup, CLI login, patch-first edits, and managed trial access.",
    },
    about: {
      title: "About North AI",
      description: "Learn how North AI is building a terminal-native coding product for solo developers and tech leads.",
    },
    product: {
      title: "North AI Product",
      description: "See how north and Atlas combine shell workflows, managed auth, providers, billing, and patch-first editing.",
    },
    faq: {
      title: "North AI FAQ",
      description: "Answers about North accounts, trial usage, CLI login, providers, and deployment.",
    },
    contact: {
      title: "Contact North AI",
      description: "Get in touch with North AI for product questions, support, billing, and security topics.",
    },
  },
  home: {
    heroEyebrow: "north CLI + Atlas",
    heroTitle: "A coding shell that feels built for real terminal work.",
    heroLead:
      "North keeps signup, billing, and account state on the web while Atlas works inside a fast terminal surface. The result is a product that reads your project, patches files cleanly, previews diffs, and keeps session context where developers actually work.",
    proof: [
      { value: "Patch-first", label: "Atomic edits with undo checkpoints" },
      { value: "One login", label: "Web account, then a single north login in the CLI" },
      { value: "15 trial credits", label: "Managed web trial tied to account and hardware eligibility" },
    ],
    showcase: [
      {
        eyebrow: "North shell",
        title: "Keep the command line as the center of gravity.",
        body: "North gives you a deliberate shell for coding tasks instead of a bolt-on prompt box. Atlas understands sessions, providers, slash commands, recent workspaces, and targeted verification.",
        bullets: [
          "Interactive shell and first-class one-shot commands",
          "Provider/model switching without leaving the session",
          "Trust-aware workspace flow with focused verification",
        ],
        mockup: "shell",
      },
      {
        eyebrow: "Managed trial and billing",
        title: "Put account creation, trial logic, and plan state where users expect them.",
        body: "Signup happens on the website, not inside a brittle terminal wizard. Trial balance, billing state, and session sync stay attached to the account, while the CLI just signs in once and keeps moving.",
        bullets: [
          "15 managed trial credits on first eligible hardware",
          "Model pricing ranges from Haiku 4.5 at 1 credit to Opus 4.6 at 4 credits",
          "Account balance and plan state remain visible from both web and CLI",
        ],
        mockup: "billing",
      },
      {
        eyebrow: "North app",
        title: "Make the web layer feel like part of the product, not an afterthought.",
        body: "Auth pages, device verification, and onboarding use the same design language as the public site. That keeps the journey coherent from first impression through first CLI login.",
        bullets: [
          "Bilingual public site and auth flow",
          "Device login and password login with the same account model",
          "Clear path from signup to north login to daily coding work",
        ],
        mockup: "auth",
      },
    ],
    operatorsTitle: "Built for operators, not spectators.",
    operatorsLead:
      "North focuses on the work loop that matters: understand the repo, make a patch, inspect the diff, run the right checks, keep the account state sane, and stay in motion.",
    operators: [
      {
        title: "Repo-aware context",
        body: "Use live workspace scans, git-aware context, and targeted follow-up work instead of pretending every request starts from zero.",
      },
      {
        title: "Commercial surface",
        body: "Keep signup, billing, trial state, and plan status in a proper product surface rather than leaking everything through environment variables.",
      },
      {
        title: "Real workflows",
        body: "The site sells a workflow, not abstract AI. The product page shows shell, auth, billing, and provider states that mirror the actual system.",
      },
    ],
    faqPreviewTitle: "The short version",
    faqPreviewLead: "A few of the questions developers ask before installing.",
    faqPreview: [
      {
        question: "Where does signup happen?",
        answer: "On the website. The CLI signs in once and then uses the same managed account.",
      },
      {
        question: "Can I still use external providers?",
        answer: "Yes. Managed gateway, OpenAI-compatible, and Claude-compatible providers can coexist in the same product surface.",
      },
      {
        question: "Why a separate web layer?",
        answer: "Because billing, auth, onboarding, and trust messaging are clearer on the web than inside a terminal-only flow.",
      },
    ],
    finalTitle: "Start on the site. Work in the terminal.",
    finalLead:
      "Create a North account, claim the managed trial if your hardware is eligible, then sign in once from the CLI and keep the rest of the flow inside north.",
  },
  about: {
    heroEyebrow: "About North",
    heroTitle: "We are building a coding product with a web-grade account layer and a terminal-grade execution loop.",
    heroLead:
      "North exists because a serious coding agent needs both sides of the product done well: the terminal where the work happens and the website where trust, onboarding, billing, and user memory live.",
    principles: [
      {
        title: "Developer-first surface area",
        body: "The product is built around real coding sessions, not generic chatbot theater. That means file diffs, shell runs, provider control, and fast workspace switching.",
      },
      {
        title: "Commercial clarity",
        body: "Signup, plans, trial status, and account state should look and behave like a polished product. North keeps those concerns on the web where they belong.",
      },
      {
        title: "Deliberate product rhythm",
        body: "The public site explains the workflow, the app handles signup and verification, and the CLI executes tasks. Each surface has a clear job.",
      },
    ],
    timeline: [
      {
        year: "v1",
        title: "north, Atlas, managed auth",
        body: "Launch a coding shell, one-time CLI login, managed trial credits, web signup, and a bilingual marketing surface.",
      },
      {
        year: "next",
        title: "Finer product polish",
        body: "Tighten session memory, release handling, docs, and conversion paths without turning the product into a bloated platform.",
      },
      {
        year: "later",
        title: "Deeper operator workflows",
        body: "Expand around the proven loop: repo work, verification, review, and accountable billing for serious users.",
      },
    ],
    closing:
      "North is opinionated on purpose: the shell should stay fast, the web layer should stay understandable, and the whole experience should earn repeat use.",
  },
  product: {
    heroEyebrow: "Product",
    heroTitle: "North is a coordinated system, not just a terminal wrapper around a model.",
    heroLead:
      "The CLI, the agent core, the provider layer, and the hosted account surface each do a separate job. That split keeps the product readable for users and maintainable for the team.",
    modules: [
      {
        title: "north shell",
        body: "Interactive sessions, one-shot commands, slash-driven controls, and workflow-level visibility over provider, model, billing, and session state.",
        bullets: [
          "Interactive terminal shell plus command execution",
          "Workspace switching, trust state, diff preview, undo",
          "Provider and model awareness exposed in the UI",
        ],
      },
      {
        title: "Atlas agent core",
        body: "Repo scan, patch-first edits, tool contracts, and targeted verification live in the core so the shell can stay focused on interaction quality.",
        bullets: [
          "Git-aware workspace scanning and patch application",
          "Undo checkpoints and focused post-edit verification",
          "Structured tools for fs, shell, git, web, and MCP",
        ],
      },
      {
        title: "North account layer",
        body: "The website and auth flow handle email signup, password login, device verification, trial enforcement, billing visibility, and session sync.",
        bullets: [
          "Web-first signup and one-time CLI login",
          "Hardware-aware trial eligibility",
          "Bilingual public site and auth surfaces",
        ],
      },
    ],
    workflowTitle: "A typical operator loop",
    workflow: [
      "Create an account on the site and review the managed trial terms.",
      "Run north login once in the terminal and complete device approval on the web.",
      "Open a repo, let Atlas inspect context, and apply patch-first edits with diff preview.",
      "Run targeted checks, inspect billing or model state, and continue without leaving the shell.",
    ],
    surfacesTitle: "Surfaces that match the workflow",
    surfacesLead:
      "Public site, auth, billing, and CLI mockups all represent real product surfaces rather than decorative placeholders.",
  },
  faq: {
    heroEyebrow: "FAQ",
    heroTitle: "Clear answers before you install.",
    heroLead: "North keeps the first-run experience direct: learn the product on the site, create an account on the web, then sign in once in the CLI.",
    items: [
      {
        question: "Is north only a terminal app?",
        answer: "No. The terminal is the execution surface, but signup, billing, trial state, and account persistence live on the web.",
      },
      {
        question: "Why keep auth on app.northai.ru?",
        answer: "Because password login, device approval, and trial messaging are cleaner on a proper app surface than inside a transient terminal screen.",
      },
      {
        question: "What does the free trial include?",
        answer: "New eligible hardware receives 15 managed trial credits. Claude Haiku 4.5 costs 1, Claude Sonnet 4.5 costs 2, Claude Sonnet 4.5 Thinking costs 3, and Claude Opus 4.6 costs 4 credits per request.",
      },
      {
        question: "Can I use my own provider keys?",
        answer: "Yes. North supports managed gateway, OpenAI-compatible, and Claude-compatible provider modes.",
      },
      {
        question: "Does the public site replace the backend landing page?",
        answer: "Yes. northai.ru becomes a dedicated site app, while app.northai.ru and api.northai.ru stay on the backend.",
      },
      {
        question: "Is Russian supported?",
        answer: "Yes. English is the default public language, and Russian is available under /ru plus a matching auth language toggle.",
      },
    ],
  },
  contact: {
    heroEyebrow: "Contact",
    heroTitle: "Reach North through the channel that matches the question.",
    heroLead: "Support, billing, and security should be easy to route. We keep the contact surface simple in v1 and use email-first escalation.",
    cards: [
      {
        title: "General product contact",
        body: "Questions about the product, onboarding, roadmap, and early access.",
        href: "mailto:northai.ru@gmail.com",
        label: "northai.ru@gmail.com",
        meta: "Best for product and partnership conversations.",
      },
      {
        title: "Support and billing",
        body: "Issues with signup, trial balance, billing state, or CLI login.",
        href: "https://t.me/northaisupport",
        label: "@northaisupport",
        meta: "Use this first if a user-facing flow is broken.",
      },
      {
        title: "Security",
        body: "Private reports related to auth, account integrity, or hosted service issues.",
        href: "mailto:northai.ru@gmail.com",
        label: "northai.ru@gmail.com",
        meta: "For responsible disclosure and sensitive reports.",
      },
      {
        title: "Telegram during early access",
        body: "Telegram support is available selectively for onboarding and pilot users after signup.",
        meta: "Request access after creating an account.",
      },
    ],
  },
  auth: {
    siteLabel: "North AI",
    eyebrow: "North account",
    registerTitle: "Create your North account",
    loginTitle: "Sign in to North",
    registerLead:
      "Create an account with email, password, and nickname. Trial credits are granted only if this hardware fingerprint has not claimed one before.",
    loginLead:
      "Sign in with the account you created on the site. Device approval and CLI login resolve against the same account state.",
    bannerDefault: "Create a North account or sign in to continue in Atlas.",
    bannerDevicePrefix: "Approve device code",
    bannerDeviceSuffix: "after signing in or creating an account.",
    backToSite: "Back to northai.ru",
    tabs: {
      register: "Create account",
      login: "Sign in",
    },
    pricingTitle: "Managed trial pricing",
    pricingLeadPrefix: "New eligible hardware receives",
    pricingLeadSuffix: "managed trial credits. Managed requests spend credits by model weight.",
    labels: {
      nickname: "Nickname",
      email: "Email",
      password: "Password",
    },
    buttons: {
      register: "Create North account",
      login: "Sign in to North",
    },
    hints: {
      register: "Trial will be granted only if this machine fingerprint has not claimed one before.",
      login: "Use the same email and password from your first signup.",
    },
    working: "Working...",
    requestFailed: "Request failed.",
    complete: "North authorization complete. You can return to the terminal.",
    invalidDeviceCode: "Invalid device code",
  },
};
