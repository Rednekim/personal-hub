import { describe, expect, it } from "vitest";

import { hasAnalyticsConsent, hasConsentCookie } from "./consent-storage";

describe("consent-storage", () => {
  it("detects whether a valid cc_cookie payload is present", () => {
    const necessaryOnly = encodeURIComponent(JSON.stringify({ categories: ["necessary"] }));

    expect(hasConsentCookie("")).toBe(false);
    expect(hasConsentCookie("personalhub_locale=en")).toBe(false);
    expect(hasConsentCookie("cc_cookie=")).toBe(false);
    expect(hasConsentCookie("cc_cookie=not-valid-json")).toBe(false);
    expect(hasConsentCookie("cc_cookie=%7B%7D")).toBe(false);
    expect(hasConsentCookie(`personalhub_locale=en; cc_cookie=${necessaryOnly}`)).toBe(true);
  });

  it("returns true only when analytics is explicitly accepted in cc_cookie", () => {
    const necessaryOnly = encodeURIComponent(JSON.stringify({ categories: ["necessary"] }));
    const analyticsAccepted = encodeURIComponent(
      JSON.stringify({ categories: ["necessary", "analytics"] }),
    );

    expect(hasAnalyticsConsent("")).toBe(false);
    expect(hasAnalyticsConsent(`cc_cookie=${necessaryOnly}`)).toBe(false);
    expect(hasAnalyticsConsent(`personalhub_locale=en; cc_cookie=${analyticsAccepted}`)).toBe(true);
    expect(hasAnalyticsConsent("cc_cookie=not-valid-json")).toBe(false);
  });
});
