import { siteContent } from "./content.js";
import type { AuthMode, SiteLocale, SitePage } from "./types.js";

export function normalizeSiteLocale(input?: string): SiteLocale {
  return input === "ru" ? "ru" : "en";
}

export function normalizeSitePathname(pathname: string) {
  const normalized = pathname.replace(/\/+$/, "");
  return normalized === "" ? "/" : normalized;
}

export function buildSitePath(locale: SiteLocale, page: SitePage): string {
  if (locale === "en") {
    return page === "home" ? "/" : `/${page}`;
  }

  return page === "home" ? "/ru" : `/ru/${page}`;
}

export function buildSiteUrl(siteUrl: string, locale: SiteLocale, page: SitePage): string {
  return `${siteUrl.replace(/\/+$/, "")}${buildSitePath(locale, page)}`;
}

export function buildAuthUrl(appUrl: string, locale: SiteLocale, mode: AuthMode): string {
  const url = new URL("/auth/start", ensureAbsoluteBase(appUrl));
  url.searchParams.set("mode", mode);
  url.searchParams.set("lang", locale);
  return url.toString();
}

export function buildAuthPath(locale: SiteLocale, mode: AuthMode): string {
  return `/auth/start?mode=${encodeURIComponent(mode)}&lang=${encodeURIComponent(locale)}`;
}

export function buildAlternateLocalePath(locale: SiteLocale, page: SitePage) {
  return buildSitePath(locale === "en" ? "ru" : "en", page);
}

export function resolveSiteRoute(pathname: string): { locale: SiteLocale; page: SitePage } | null {
  const normalized = normalizeSitePathname(pathname);
  if (normalized === "/") {
    return { locale: "en", page: "home" };
  }

  if (normalized === "/ru") {
    return { locale: "ru", page: "home" };
  }

  const englishPage = normalized.slice(1) as SitePage;
  if (["about", "product", "faq", "contact"].includes(englishPage)) {
    return { locale: "en", page: englishPage };
  }

  const russianPage = normalized.replace(/^\/ru\//, "") as SitePage;
  if (normalized.startsWith("/ru/") && ["about", "product", "faq", "contact"].includes(russianPage)) {
    return { locale: "ru", page: russianPage };
  }

  return null;
}

export function buildPageMetadata(siteUrl: string, locale: SiteLocale, page: SitePage) {
  const meta = siteContent[locale].meta[page];
  return {
    ...meta,
    canonicalUrl: buildSiteUrl(siteUrl, locale, page),
  };
}

function ensureAbsoluteBase(input: string) {
  if (/^https?:\/\//.test(input)) {
    return input;
  }

  return `https://${input.replace(/^\/+/, "")}`;
}
