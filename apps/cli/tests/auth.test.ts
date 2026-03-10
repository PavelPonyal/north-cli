import { describe, expect, test } from "vitest";

import { buildManagedAuthBaseUrls, formatNetworkError } from "../src/auth.js";

describe("managed auth helpers", () => {
  test("adds the root site as a fallback for api hosts", () => {
    expect(buildManagedAuthBaseUrls("https://api.northai.ru")).toEqual([
      "https://api.northai.ru",
      "https://northai.ru",
    ]);
  });

  test("keeps non-api hosts unchanged", () => {
    expect(buildManagedAuthBaseUrls("https://northai.ru")).toEqual(["https://northai.ru"]);
  });

  test("formats nested network causes", () => {
    const error = new Error("fetch failed", {
      cause: new Error("connect ETIMEDOUT 144.31.48.208:443"),
    });

    expect(formatNetworkError(error)).toBe("fetch failed: connect ETIMEDOUT 144.31.48.208:443");
  });
});
