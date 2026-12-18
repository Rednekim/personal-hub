import { type AppLocale, DEFAULT_LOCALE } from "./types";

/** Normalizes a raw cookie or language tag (such as "it-CH" or "IT") to a supported locale. */
export function normalizeLocale(raw: string | null | undefined): AppLocale | null {
  if (!raw) {
    return null;
  }
  const clean = raw.trim().toLowerCase();
  if (clean === "it" || clean.startsWith("it-")) {
    return "it";
  }
  if (clean === "en" || clean.startsWith("en-")) {
    return "en";
  }
  return null;
}

/** Resolves the active locale from the preference cookie first, then Accept-Language quality tags. */
export function resolveLocaleFromRequest(params: {
  cookieValue?: string | null;
  acceptLanguage?: string | null;
}): AppLocale {
  const fromCookie = normalizeLocale(params.cookieValue);
  if (fromCookie) {
    return fromCookie;
  }

  const header = params.acceptLanguage;
  if (!header) {
    return DEFAULT_LOCALE;
  }

  const candidates = header
    .split(",")
    .map((entry) => {
      const parts = entry.trim().split(";");
      const lang = parts[0]?.trim() ?? "";
      const qPart = parts.find((p) => p.trim().startsWith("q="));
      const qValue = qPart ? Number.parseFloat(qPart.trim().slice(2)) : 1;
      return {
        lang,
        q: Number.isFinite(qValue) ? qValue : 0,
      };
    })
    .toSorted((a, b) => b.q - a.q);

  for (const candidate of candidates) {
    const matched = normalizeLocale(candidate.lang);
    if (matched) {
      return matched;
    }
  }

  return DEFAULT_LOCALE;
}
