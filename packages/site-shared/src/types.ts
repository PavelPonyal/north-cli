export const SITE_LOCALES = ["en", "ru"] as const;

export type SiteLocale = (typeof SITE_LOCALES)[number];
export type SitePage = "home" | "about" | "product" | "faq" | "contact";
export type AuthMode = "register" | "login";

export interface PageMeta {
  title: string;
  description: string;
}

export interface HomeShowcase {
  eyebrow: string;
  title: string;
  body: string;
  bullets: string[];
  mockup: "shell" | "billing" | "auth";
}

export interface ProductModule {
  title: string;
  body: string;
  bullets: string[];
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface ContactCard {
  title: string;
  body: string;
  href?: string;
  label?: string;
  meta: string;
}

export interface SiteDictionary {
  localeName: string;
  alternateLocaleName: string;
  navigation: Record<SitePage, string>;
  common: {
    brand: string;
    productName: string;
    agentName: string;
    commandLabel: string;
    homeKicker: string;
    siteTagline: string;
    primaryCta: string;
    secondaryCta: string;
    tertiaryCta: string;
    finalCta: string;
    languageLabel: string;
    footerNote: string;
  };
  meta: Record<SitePage, PageMeta>;
  home: {
    heroEyebrow: string;
    heroTitle: string;
    heroLead: string;
    proof: Array<{ value: string; label: string }>;
    showcase: HomeShowcase[];
    operatorsTitle: string;
    operatorsLead: string;
    operators: Array<{ title: string; body: string }>;
    faqPreviewTitle: string;
    faqPreviewLead: string;
    faqPreview: FaqItem[];
    finalTitle: string;
    finalLead: string;
  };
  about: {
    heroEyebrow: string;
    heroTitle: string;
    heroLead: string;
    principles: Array<{ title: string; body: string }>;
    timeline: Array<{ year: string; title: string; body: string }>;
    closing: string;
  };
  product: {
    heroEyebrow: string;
    heroTitle: string;
    heroLead: string;
    modules: ProductModule[];
    workflowTitle: string;
    workflow: string[];
    surfacesTitle: string;
    surfacesLead: string;
  };
  faq: {
    heroEyebrow: string;
    heroTitle: string;
    heroLead: string;
    items: FaqItem[];
  };
  contact: {
    heroEyebrow: string;
    heroTitle: string;
    heroLead: string;
    cards: ContactCard[];
  };
  auth: {
    siteLabel: string;
    eyebrow: string;
    registerTitle: string;
    loginTitle: string;
    registerLead: string;
    loginLead: string;
    bannerDefault: string;
    bannerDevicePrefix: string;
    bannerDeviceSuffix: string;
    backToSite: string;
    tabs: {
      register: string;
      login: string;
    };
    pricingTitle: string;
    pricingLeadPrefix: string;
    pricingLeadSuffix: string;
    labels: {
      nickname: string;
      email: string;
      password: string;
    };
    buttons: {
      register: string;
      login: string;
    };
    hints: {
      register: string;
      login: string;
    };
    working: string;
    requestFailed: string;
    complete: string;
    invalidDeviceCode: string;
  };
}
