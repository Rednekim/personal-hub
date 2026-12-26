import { describe, expect, it } from "vitest";

import { getDictionary } from "@/lib/i18n";

import { resolveSignedOutSubtitle } from "./redirect-context";

describe("resolveSignedOutSubtitle", () => {
  const en = getDictionary("en");

  it("returns workspace-specific context for expenses and reminders redirects", () => {
    expect(resolveSignedOutSubtitle("/expenses", en)).toBe(en.auth.redirectSubtitleExpenses);
    expect(resolveSignedOutSubtitle("/expenses?month=2026-11", en)).toBe(
      en.auth.redirectSubtitleExpenses,
    );
    expect(resolveSignedOutSubtitle("/reminders", en)).toBe(en.auth.redirectSubtitleReminders);
    expect(resolveSignedOutSubtitle("/reminders?tab=completed#top", en)).toBe(
      en.auth.redirectSubtitleReminders,
    );
  });

  it("falls back to generic signed-out copy for missing or other paths", () => {
    expect(resolveSignedOutSubtitle(undefined, en)).toBe(en.auth.signedOutSubtitle);
    expect(resolveSignedOutSubtitle("/account", en)).toBe(en.auth.signedOutSubtitle);
    expect(resolveSignedOutSubtitle("/expenses-other", en)).toBe(en.auth.signedOutSubtitle);
  });
});
