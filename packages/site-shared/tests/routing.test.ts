import { describe, expect, it } from "vitest";

import { buildAuthPath, buildAuthUrl, buildSitePath, normalizeSiteLocale, resolveSiteRoute } from "../src/index.js";

describe("site routing helpers", () => {
  it("resolves english and russian routes", () => {
    expect(resolveSiteRoute("/")).toEqual({ locale: "en", page: "home" });
    expect(resolveSiteRoute("/product")).toEqual({ locale: "en", page: "product" });
    expect(resolveSiteRoute("/ru")).toEqual({ locale: "ru", page: "home" });
    expect(resolveSiteRoute("/ru/contact")).toEqual({ locale: "ru", page: "contact" });
  });

  it("builds locale-aware site paths", () => {
    expect(buildSitePath("en", "home")).toBe("/");
    expect(buildSitePath("en", "faq")).toBe("/faq");
    expect(buildSitePath("ru", "home")).toBe("/ru");
    expect(buildSitePath("ru", "about")).toBe("/ru/about");
  });

  it("normalizes locale input and preserves auth locale", () => {
    expect(normalizeSiteLocale("ru")).toBe("ru");
    expect(normalizeSiteLocale("anything")).toBe("en");
    expect(buildAuthPath("en", "login")).toBe("/auth/start?mode=login&lang=en");
    expect(buildAuthUrl("https://app.northai.ru", "ru", "register")).toBe(
      "https://app.northai.ru/auth/start?mode=register&lang=ru",
    );
  });
});
