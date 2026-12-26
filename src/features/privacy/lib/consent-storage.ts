export const CONSENT_COOKIE_NAME = "cc_cookie";

interface ParsedConsentCookie {
  categories: string[];
}

function readCookieString(cookieString?: string): string {
  if (typeof cookieString === "string") {
    return cookieString;
  }
  return typeof document !== "undefined" ? document.cookie : "";
}

function parseConsentCookie(cookieString?: string): ParsedConsentCookie | null {
  const raw = readCookieString(cookieString);
  const entry = raw
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CONSENT_COOKIE_NAME}=`));

  if (!entry) {
    return null;
  }

  const encodedValue = entry.slice(CONSENT_COOKIE_NAME.length + 1);
  if (!encodedValue) {
    return null;
  }

  try {
    const parsed = JSON.parse(decodeURIComponent(encodedValue)) as { categories?: unknown };
    if (!Array.isArray(parsed.categories)) {
      return null;
    }
    return {
      categories: parsed.categories.filter((item): item is string => typeof item === "string"),
    };
  } catch {
    return null;
  }
}

/** Returns true when vanilla-cookieconsent has persisted a valid consent payload in cc_cookie. */
export function hasConsentCookie(cookieString?: string): boolean {
  return parseConsentCookie(cookieString) !== null;
}

/** Returns true only when cc_cookie explicitly includes the optional "analytics" category. */
export function hasAnalyticsConsent(cookieString?: string): boolean {
  const parsed = parseConsentCookie(cookieString);
  return parsed !== null && parsed.categories.includes("analytics");
}
