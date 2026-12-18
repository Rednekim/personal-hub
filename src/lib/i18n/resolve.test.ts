import { describe, expect, it } from "vitest";

import { enDictionary } from "./en";
import { getDictionary, normalizeLocale, resolveLocaleFromRequest } from "./index";
import { itDictionary } from "./it";

describe("i18n locale resolution and dictionaries", () => {
  it("normalizes supported locales and falls back cleanly", () => {
    expect(normalizeLocale("it")).toBe("it");
    expect(normalizeLocale("it-CH")).toBe("it");
    expect(normalizeLocale("EN-US")).toBe("en");
    expect(normalizeLocale("fr-CH")).toBeNull();
  });

  it("prefers the locale cookie over Accept-Language and respects q-weights", () => {
    expect(
      resolveLocaleFromRequest({
        cookieValue: "it",
        acceptLanguage: "en-US,en;q=0.9",
      }),
    ).toBe("it");

    expect(
      resolveLocaleFromRequest({
        cookieValue: null,
        acceptLanguage: "fr-CH,it-CH;q=0.9,en;q=0.8",
      }),
    ).toBe("it");

    expect(
      resolveLocaleFromRequest({
        cookieValue: null,
        acceptLanguage: "en-GB,en;q=0.9,it;q=0.5",
      }),
    ).toBe("en");

    expect(
      resolveLocaleFromRequest({
        cookieValue: null,
        acceptLanguage: "de-CH,fr-CH;q=0.8",
      }),
    ).toBe("it");

    expect(
      resolveLocaleFromRequest({
        cookieValue: null,
        acceptLanguage: null,
      }),
    ).toBe("it");
  });

  it("provides complete key parity between English and Italian dictionaries", () => {
    const enSections = Object.keys(enDictionary).toSorted();
    const itSections = Object.keys(itDictionary).toSorted();
    expect(itSections).toEqual(enSections);

    for (const section of enSections as Array<keyof typeof enDictionary>) {
      const enKeys = Object.keys(enDictionary[section]).toSorted();
      const itKeys = Object.keys(itDictionary[section]).toSorted();
      expect(itKeys).toEqual(enKeys);
    }

    expect(getDictionary("it").nav.expenses).toBe("Spese");
    expect(getDictionary("en").nav.expenses).toBe("Expenses");
  });
});
