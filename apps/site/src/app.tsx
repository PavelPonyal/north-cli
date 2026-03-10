import { useEffect } from "react";

import {
  buildAlternateLocalePath,
  buildAuthPath,
  buildAuthUrl,
  buildPageMetadata,
  buildSitePath,
  resolveSiteRoute,
  siteContent,
  type ContactCard,
  type FaqItem,
  type SiteLocale,
  type SitePage,
} from "@north/site-shared";

const isLocalPreview = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
const SITE_URL = import.meta.env.VITE_SITE_URL ?? (isLocalPreview ? window.location.origin : "https://northai.ru");
const APP_URL = import.meta.env.VITE_APP_URL ?? (isLocalPreview ? "http://127.0.0.1:8787" : "https://app.northai.ru");
const API_URL = import.meta.env.VITE_API_URL ?? (isLocalPreview ? "http://127.0.0.1:8787" : "https://api.northai.ru");

const pageOrder: SitePage[] = ["home", "about", "product", "faq", "contact"];

interface InstallGuideStep {
  title: string;
  body: string;
  command: string;
  note: string;
}

interface InstallGuideCopy {
  eyebrow: string;
  title: string;
  lead: string;
  requirement: string;
  steps: InstallGuideStep[];
  tips: string[];
}

const installGuideContent: Record<SiteLocale, InstallGuideCopy> = {
  en: {
    eyebrow: "Install north",
    title: "Go from signup to a live Atlas session in three steps.",
    lead:
      "Install the CLI globally, sign in once with your North account, and start coding in the current repository. North Cloud trial credits attach to the account automatically after signup.",
    requirement: "Works on all platforms",
    steps: [
      {
        title: "1. Install the CLI",
        body: "Download and install North CLI directly from our site. Windows PowerShell: iwr \"URL\" | iex. Git Bash/WSL/macOS/Linux: curl -sSL \"URL\" | bash",
        command: "curl -sSL https://gist.githubusercontent.com/PavelPonyal/395a64031509fe6bfd971b38bbf9e15a/raw/ed2ae89a46a234292c4ba4c1583cac8008d88128/gistfile1.txt | bash",
        note: "Works on all platforms. The installer detects your OS and downloads the right binary.",
      },
      {
        title: "2. Connect your account",
        body: "Create an account on the site or sign in once from the terminal. The managed North Cloud trial is linked to that account.",
        command: "north login",
        note: "A fresh account starts with 15 trial credits and can switch models later without exposing provider secrets.",
      },
      {
        title: "3. Start a session",
        body: "Open a repository and launch Atlas interactively, or run a one-shot task from the current directory.",
        command: "north\nnorth run \"inspect this repo\"",
        note: "Inside the shell use /model to switch between Claude Haiku 4.5, Sonnet 4.5, Sonnet 4.5 Thinking, and Opus 4.6.",
      },
    ],
    tips: [
      "Default flow: install, north login, then run north inside the repo you want Atlas to work on.",
      "Managed trial pricing: Haiku 4.5 = 1 credit, Sonnet 4.5 = 2, Sonnet 4.5 Thinking = 3, Opus 4.6 = 4.",
      "When a new version ships, update in place with north update --apply.",
    ],
  },
  ru: {
    eyebrow: "Установка north",
    title: "От регистрации до живой сессии Atlas за три шага.",
    lead:
      "Установи CLI глобально, один раз войди в аккаунт North и запускай Atlas прямо в текущем репозитории. Trial-кредиты North Cloud автоматически привязываются к аккаунту после регистрации.",
    requirement: "Works on all platforms",
    steps: [
      {
        title: "1. Установи CLI",
        body: "Скачай и установи North CLI напрямую с нашего сайта. Windows PowerShell: iwr \"URL\" | iex. Git Bash/WSL/macOS/Linux: curl -sSL \"URL\" | bash",
        command: "curl -sSL https://gist.githubusercontent.com/PavelPonyal/395a64031509fe6bfd971b38bbf9e15a/raw/ed2ae89a46a234292c4ba4c1583cac8008d88128/gistfile1.txt | bash",
        note: "Работает на всех платформах. Установщик сам определит твою ОС и скачает нужный бинарник.",
      },
      {
        title: "2. Подключи аккаунт",
        body: "Создай аккаунт на сайте или один раз войди из терминала. Managed trial North Cloud привязывается именно к аккаунту.",
        command: "north login",
        note: "Новый аккаунт получает 15 trial-кредитов и может переключать модели без раскрытия provider secret пользователю.",
      },
      {
        title: "3. Запусти сессию",
        body: "Открой репозиторий и запусти интерактивный Atlas или выполни разовую задачу из текущей папки.",
        command: "north\nnorth run \"inspect this repo\"",
        note: "Внутри shell используй /model, чтобы переключаться между Claude Haiku 4.5, Sonnet 4.5, Sonnet 4.5 Thinking и Opus 4.6.",
      },
    ],
    tips: [
      "Базовый путь: установка, north login, потом north внутри нужного репозитория.",
      "Стоимость managed trial: Haiku 4.5 = 1 кредит, Sonnet 4.5 = 2, Sonnet 4.5 Thinking = 3, Opus 4.6 = 4.",
      "Когда выходит новая версия, обновляй CLI через north update --apply.",
    ],
  },
};

export function App() {
  const resolvedRoute = resolveSiteRoute(window.location.pathname);
  const locale: SiteLocale =
    resolvedRoute?.locale ?? (window.location.pathname.startsWith("/ru") ? "ru" : "en");
  const page: SitePage = resolvedRoute?.page ?? "home";
  const metadata = buildPageMetadata(SITE_URL, locale, page);

  useEffect(() => {
    document.title = metadata.title;
    document.documentElement.lang = locale;
    updateMetaTag("description", metadata.description);
    updateLinkTag("canonical", metadata.canonicalUrl);
  }, [locale, metadata.canonicalUrl, metadata.description, metadata.title]);

  return (
    <div className="site">
      <div className="site__aura site__aura--left" />
      <div className="site__aura site__aura--right" />
      <Header locale={locale} page={page} />
      <main className="site__main">
        {resolvedRoute ? <Page locale={locale} page={page} /> : <NotFoundPage locale={locale} />}
      </main>
      <Footer locale={locale} />
    </div>
  );
}

// Generate machine fingerprint for trial enforcement
function generateMachineFingerprint(): string {
  // Simple fingerprint using available browser APIs
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillText('North AI fingerprint', 2, 2);
  }
  
  const fingerprint = [
    navigator.userAgent,
    navigator.language,
    screen.width + 'x' + screen.height,
    new Date().getTimezoneOffset(),
    canvas.toDataURL(),
  ].join('|');
  
  // Simple hash
  let hash = 0;
  for (let i = 0; i < fingerprint.length; i++) {
    const char = fingerprint.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  
  return Math.abs(hash).toString(16);
}

function buildSiteAuthHref(locale: SiteLocale, mode: "register" | "login") {
  if (isLocalPreview) {
    return buildAuthUrl(APP_URL, locale, mode);
  }
  
  // Add machine fingerprint for trial enforcement
  const fingerprint = generateMachineFingerprint();
  return `https://app.northai.ru/auth/start?mode=${mode}&lang=${locale}&machine_fingerprint=${fingerprint}`;
}

function Header(props: { locale: SiteLocale; page: SitePage }) {
  const dictionary = siteContent[props.locale];
  return (
    <header className="shell shell--header">
      <div className="topbar">
        <a className="brand" href={buildSitePath(props.locale, "home")}>
          <span className="brand__mark" />
          <span>
            <strong>{dictionary.common.brand}</strong>
            <small>{dictionary.common.siteTagline}</small>
          </span>
        </a>

        <nav className="nav">
          {pageOrder.map((page) => (
            <a
              key={page}
              className={page === props.page ? "nav__link nav__link--active" : "nav__link"}
              href={buildSitePath(props.locale, page)}
            >
              {dictionary.navigation[page]}
            </a>
          ))}
        </nav>

        <div className="topbar__actions">
          <a className="chip chip--ghost" href={buildAlternateLocalePath(props.locale, props.page)}>
            {dictionary.common.languageLabel}
          </a>
          <a className="chip chip--primary" href={buildSiteAuthHref(props.locale, "register")}>
            {dictionary.common.primaryCta}
          </a>
        </div>
      </div>
    </header>
  );
}

function Page(props: { locale: SiteLocale; page: SitePage }) {
  switch (props.page) {
    case "home":
      return <HomePage locale={props.locale} />;
    case "about":
      return <AboutPage locale={props.locale} />;
    case "product":
      return <ProductPage locale={props.locale} />;
    case "faq":
      return <FaqPage locale={props.locale} />;
    case "contact":
      return <ContactPage locale={props.locale} />;
  }
}

function HomePage(props: { locale: SiteLocale }) {
  const dictionary = siteContent[props.locale];
  const home = dictionary.home;

  return (
    <>
      <section className="shell hero">
        <div className="hero__copy reveal">
          <p className="eyebrow">{home.heroEyebrow}</p>
          <h1 className="display">{home.heroTitle}</h1>
          <p className="lead">{home.heroLead}</p>
          <div className="hero__actions">
            <a className="button button--primary" href={buildSiteAuthHref(props.locale, "register")}>
              {dictionary.common.primaryCta}
            </a>
            <a className="button button--secondary" href={buildSitePath(props.locale, "product")}>
              {dictionary.common.secondaryCta}
            </a>
            <a className="button button--ghost" href={buildSiteAuthHref(props.locale, "login")}>
              {dictionary.common.tertiaryCta}
            </a>
          </div>
          <div className="hero__command">
            <span className="eyebrow eyebrow--soft">{dictionary.common.homeKicker}</span>
            <code>{dictionary.common.commandLabel}</code>
          </div>
        </div>

        <div className="hero__media reveal reveal--delay-1">
          <ShellMockup locale={props.locale} />
          <div className="hero__stack">
            <BillingMockup locale={props.locale} />
            <AuthMockup locale={props.locale} />
          </div>
        </div>
      </section>

      <section className="shell proof-grid">
        {home.proof.map((item, index) => (
          <article className={`proof-card reveal reveal--delay-${(index % 3) + 1}`} key={item.value}>
            <strong>{item.value}</strong>
            <span>{item.label}</span>
          </article>
        ))}
      </section>

      <section className="shell section">
        {home.showcase.map((item, index) => (
          <div className={index % 2 === 0 ? "showcase" : "showcase showcase--reverse"} key={item.title}>
            <div className="showcase__copy reveal">
              <p className="eyebrow">{item.eyebrow}</p>
              <h2>{item.title}</h2>
              <p className="section__lead">{item.body}</p>
              <ul className="bullet-list">
                {item.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </div>
            <div className="showcase__visual reveal reveal--delay-1">{renderMockup(item.mockup, props.locale)}</div>
          </div>
        ))}
      </section>

      <section className="shell feature-band">
        <div className="section__intro reveal">
          <p className="eyebrow">{dictionary.common.siteTagline}</p>
          <h2>{home.operatorsTitle}</h2>
          <p className="section__lead">{home.operatorsLead}</p>
        </div>
        <div className="feature-band__grid">
          {home.operators.map((item, index) => (
            <article className={`feature-card reveal reveal--delay-${(index % 3) + 1}`} key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      </section>

      <InstallGuide locale={props.locale} />

      <section className="shell faq-preview">
        <div className="section__intro reveal">
          <p className="eyebrow">{dictionary.navigation.faq}</p>
          <h2>{home.faqPreviewTitle}</h2>
          <p className="section__lead">{home.faqPreviewLead}</p>
        </div>
        <div className="faq-preview__grid">
          {home.faqPreview.map((item, index) => (
            <article className={`faq-card reveal reveal--delay-${(index % 3) + 1}`} key={item.question}>
              <h3>{item.question}</h3>
              <p>{item.answer}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="shell callout">
        <div className="callout__body reveal">
          <p className="eyebrow">{dictionary.common.brand}</p>
          <h2>{home.finalTitle}</h2>
          <p>{home.finalLead}</p>
        </div>
        <div className="callout__actions reveal reveal--delay-1">
          <a className="button button--primary" href={buildSiteAuthHref(props.locale, "register")}>
            {dictionary.common.finalCta}
          </a>
          <a className="button button--secondary" href={API_URL}>
            API
          </a>
        </div>
      </section>
    </>
  );
}

function AboutPage(props: { locale: SiteLocale }) {
  const dictionary = siteContent[props.locale];
  const copy = dictionary.about;

  return (
    <>
      <PageHero locale={props.locale} eyebrow={copy.heroEyebrow} title={copy.heroTitle} lead={copy.heroLead} />
      <section className="shell feature-band">
        <div className="feature-band__grid">
          {copy.principles.map((item, index) => (
            <article className={`feature-card reveal reveal--delay-${(index % 3) + 1}`} key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="shell timeline">
        {copy.timeline.map((item, index) => (
          <article className={`timeline__item reveal reveal--delay-${(index % 3) + 1}`} key={`${item.year}-${item.title}`}>
            <span className="timeline__year">{item.year}</span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </div>
          </article>
        ))}
      </section>
      <section className="shell callout callout--compact">
        <div className="callout__body reveal">
          <p>{copy.closing}</p>
        </div>
        <div className="callout__actions reveal reveal--delay-1">
          <a className="button button--primary" href={buildSitePath(props.locale, "product")}>
            {dictionary.common.secondaryCta}
          </a>
        </div>
      </section>
    </>
  );
}

function ProductPage(props: { locale: SiteLocale }) {
  const copy = siteContent[props.locale].product;

  return (
    <>
      <PageHero locale={props.locale} eyebrow={copy.heroEyebrow} title={copy.heroTitle} lead={copy.heroLead} />
      <section className="shell feature-band">
        <div className="feature-band__grid">
          {copy.modules.map((item, index) => (
            <article className={`module-card reveal reveal--delay-${(index % 3) + 1}`} key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              <ul className="bullet-list">
                {item.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="shell showcase">
        <div className="showcase__copy reveal">
          <p className="eyebrow">{copy.workflowTitle}</p>
          <h2>{copy.surfacesTitle}</h2>
          <p className="section__lead">{copy.surfacesLead}</p>
          <ol className="workflow-list">
            {copy.workflow.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div className="showcase__visual reveal reveal--delay-1">
          <div className="stacked-mockups">
            <ShellMockup locale={props.locale} compact />
            <div className="stacked-mockups__row">
              <BillingMockup locale={props.locale} />
              <AuthMockup locale={props.locale} compact />
            </div>
          </div>
        </div>
      </section>

      <InstallGuide locale={props.locale} compact />
    </>
  );
}

function FaqPage(props: { locale: SiteLocale }) {
  const copy = siteContent[props.locale].faq;
  return (
    <>
      <PageHero locale={props.locale} eyebrow={copy.heroEyebrow} title={copy.heroTitle} lead={copy.heroLead} />
      <section className="shell faq-list">
        {copy.items.map((item, index) => (
          <FaqPanel item={item} key={item.question} delay={(index % 3) + 1} />
        ))}
      </section>
    </>
  );
}

function ContactPage(props: { locale: SiteLocale }) {
  const dictionary = siteContent[props.locale];
  const copy = dictionary.contact;

  return (
    <>
      <PageHero locale={props.locale} eyebrow={copy.heroEyebrow} title={copy.heroTitle} lead={copy.heroLead} />
      <section className="shell contact-grid">
        {copy.cards.map((card, index) => (
          <ContactPanel card={card} key={card.title} delay={(index % 3) + 1} />
        ))}
      </section>
      <section className="shell callout callout--compact">
        <div className="callout__body reveal">
          <p className="eyebrow">{dictionary.common.brand}</p>
          <h2>{dictionary.common.siteTagline}</h2>
          <p>{dictionary.common.footerNote}</p>
        </div>
        <div className="callout__actions reveal reveal--delay-1">
          <a className="button button--primary" href={buildSiteAuthHref(props.locale, "register")}>
            {dictionary.common.finalCta}
          </a>
        </div>
      </section>
    </>
  );
}

function NotFoundPage(props: { locale: SiteLocale }) {
  const dictionary = siteContent[props.locale];
  return (
    <section className="shell callout callout--missing">
      <div className="callout__body">
        <p className="eyebrow">404</p>
        <h2>{dictionary.common.brand}</h2>
        <p>{dictionary.common.siteTagline}</p>
      </div>
      <div className="callout__actions">
        <a className="button button--primary" href={buildSitePath(props.locale, "home")}>
          {dictionary.navigation.home}
        </a>
      </div>
    </section>
  );
}

function PageHero(props: { locale: SiteLocale; eyebrow: string; title: string; lead: string }) {
  const dictionary = siteContent[props.locale];
  return (
    <section className="shell page-hero">
      <div className="page-hero__copy reveal">
        <p className="eyebrow">{props.eyebrow}</p>
        <h1>{props.title}</h1>
        <p className="lead">{props.lead}</p>
      </div>
      <div className="page-hero__side reveal reveal--delay-1">
        <span className="chip chip--soft">{dictionary.common.productName}</span>
        <span className="chip chip--soft">{dictionary.common.agentName}</span>
        <span className="chip chip--soft">northai.ru</span>
      </div>
    </section>
  );
}

function InstallGuide(props: { locale: SiteLocale; compact?: boolean }) {
  const dictionary = siteContent[props.locale];
  const copy = installGuideContent[props.locale];

  return (
    <section className={props.compact ? "shell install-guide install-guide--compact" : "shell install-guide"}>
      <div className="section__intro reveal">
        <p className="eyebrow">{copy.eyebrow}</p>
        <h2>{copy.title}</h2>
        <p className="section__lead">{copy.lead}</p>
      </div>

      <div className="install-guide__meta reveal reveal--delay-1">
        <span className="chip chip--soft">Windows</span>
        <span className="chip chip--soft">macOS</span>
        <span className="chip chip--soft">Linux</span>
        <span className="chip chip--soft">{copy.requirement}</span>
      </div>

      <div className="install-guide__grid">
        {copy.steps.map((step, index) => (
          <article className={`install-card reveal reveal--delay-${(index % 3) + 1}`} key={step.title}>
            <p className="eyebrow">{step.title}</p>
            <p>{step.body}</p>
            <pre className="install-card__command">
              <code>{step.command}</code>
            </pre>
            <small>{step.note}</small>
          </article>
        ))}
      </div>

      <div className="install-guide__footer">
        <ul className="install-guide__tips">
          {copy.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
        <div className="callout__actions reveal reveal--delay-1">
          <a className="button button--primary" href={buildSiteAuthHref(props.locale, "register")}>
            {dictionary.common.primaryCta}
          </a>
          <a className="button button--secondary" href={buildSitePath(props.locale, "product")}>
            {dictionary.common.secondaryCta}
          </a>
        </div>
      </div>
    </section>
  );
}

function ShellMockup(props: { locale: SiteLocale; compact?: boolean }) {
  const dictionary = siteContent[props.locale];
  const command = props.locale === "ru" ? 'north run "почини auth flow"' : 'north run "tighten auth flow"';
  return (
    <article className={props.compact ? "mockup mockup--shell mockup--compact" : "mockup mockup--shell"}>
      <header className="mockup__header">
        <span>north</span>
        <span>Atlas session</span>
        <span>claude-sonnet-4.5</span>
      </header>
      <div className="mockup__body">
        <div className="terminal-line terminal-line--muted">$ {command}</div>
        <div className="terminal-line">Atlas &gt; scanning workspace, reading git status, selecting targeted checks</div>
        <div className="terminal-line terminal-line--accent">tool: fs.list_workspace, git.status, shell.run</div>
        <div className="terminal-line">diff preview ready • undo checkpoint saved • trial balance attached to account</div>
        <div className="terminal-footer">
          <span>{dictionary.common.productName}</span>
          <span>{dictionary.common.agentName}</span>
          <span>trusted workspace</span>
        </div>
      </div>
    </article>
  );
}

function BillingMockup(props: { locale: SiteLocale }) {
  const copy = siteContent[props.locale];
  return (
    <article className="mockup mockup--small">
      <p className="eyebrow">{copy.navigation.product}</p>
      <h3>Managed trial</h3>
      <div className="usage-meter">
        <div className="usage-meter__fill" />
      </div>
      <div className="usage-list">
        <span>15 total</span>
        <span>11 remaining</span>
      </div>
      <ul className="mini-list">
        <li>Claude Haiku 4.5 · 1 credit</li>
        <li>Claude Sonnet 4.5 · 2 credits</li>
        <li>Claude Sonnet 4.5 Thinking · 3 credits</li>
        <li>Claude Opus 4.6 · 4 credits</li>
      </ul>
    </article>
  );
}

function AuthMockup(props: { locale: SiteLocale; compact?: boolean }) {
  const copy = siteContent[props.locale].auth;
  return (
    <article className={props.compact ? "mockup mockup--small mockup--compact" : "mockup mockup--small"}>
      <p className="eyebrow">{copy.eyebrow}</p>
      <h3>{copy.registerTitle}</h3>
      <div className="form-preview">
        <span>{copy.labels.nickname}</span>
        <span>{copy.labels.email}</span>
        <span>{copy.labels.password}</span>
      </div>
      <div className="auth-preview__footer">
        <span>{copy.tabs.register}</span>
        <span>{copy.tabs.login}</span>
      </div>
    </article>
  );
}

function FaqPanel(props: { item: FaqItem; delay: number }) {
  return (
    <details className={`faq-panel reveal reveal--delay-${props.delay}`}>
      <summary>{props.item.question}</summary>
      <p>{props.item.answer}</p>
    </details>
  );
}

function ContactPanel(props: { card: ContactCard; delay: number }) {
  return (
    <article className={`contact-card reveal reveal--delay-${props.delay}`}>
      <p className="eyebrow">{props.card.title}</p>
      <p>{props.card.body}</p>
      {props.card.href && props.card.label ? (
        <a className="text-link" href={props.card.href}>
          {props.card.label}
        </a>
      ) : null}
      <small>{props.card.meta}</small>
    </article>
  );
}

function Footer(props: { locale: SiteLocale }) {
  const dictionary = siteContent[props.locale];
  return (
    <footer className="shell footer">
      <div>
        <a className="brand brand--footer" href={buildSitePath(props.locale, "home")}>
          <span className="brand__mark" />
          <span>
            <strong>{dictionary.common.brand}</strong>
            <small>{dictionary.common.footerNote}</small>
          </span>
        </a>
      </div>
      <div className="footer__links">
        {pageOrder.map((page) => (
          <a key={page} href={buildSitePath(props.locale, page)}>
            {dictionary.navigation[page]}
          </a>
        ))}
        <a href={buildSiteAuthHref(props.locale, "register")}>{dictionary.common.primaryCta}</a>
      </div>
    </footer>
  );
}

function renderMockup(kind: "shell" | "billing" | "auth", locale: SiteLocale) {
  switch (kind) {
    case "shell":
      return <ShellMockup locale={locale} compact />;
    case "billing":
      return <BillingMockup locale={locale} />;
    case "auth":
      return <AuthMockup locale={locale} compact />;
  }
}

function updateMetaTag(name: string, content: string) {
  let tag = document.head.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute("name", name);
    document.head.append(tag);
  }
  tag.setAttribute("content", content);
}

function updateLinkTag(rel: string, href: string) {
  let link = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", rel);
    document.head.append(link);
  }
  link.setAttribute("href", href);
}
