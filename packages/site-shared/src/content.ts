import { en } from "./en.js";
import { ru } from "./ru.js";
import type { SiteDictionary, SiteLocale } from "./types.js";

export const siteContent: Record<SiteLocale, SiteDictionary> = {
  en,
  ru,
};
