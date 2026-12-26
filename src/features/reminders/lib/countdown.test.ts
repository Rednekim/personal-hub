import { describe, expect, it } from "vitest";

import { getCountdownBadgeClass, getCountdownToneClass } from "./countdown";

describe("src/features/reminders/lib/countdown", () => {
  const now = new Date("2026-12-20T12:00:00.000Z").getTime();

  it("maps urgency windows to tone classes", () => {
    expect(getCountdownToneClass("2026-12-19T12:00:00.000Z", "active", now)).toContain(
      "text-destructive",
    );
    expect(getCountdownToneClass("2026-12-22T12:00:00.000Z", "active", now)).toContain(
      "text-destructive",
    );
    expect(getCountdownToneClass("2026-12-30T12:00:00.000Z", "active", now)).toContain(
      "text-foreground",
    );
    expect(getCountdownToneClass("2027-02-01T12:00:00.000Z", "active", now)).toContain(
      "text-muted-foreground",
    );
    expect(getCountdownToneClass("2026-12-19T12:00:00.000Z", "completed", now)).toContain(
      "text-muted-foreground",
    );
  });

  it("maps urgency windows to badge variants", () => {
    expect(getCountdownBadgeClass("2026-12-19T12:00:00.000Z", "active", now)).toContain(
      "bg-danger-soft",
    );
    expect(getCountdownBadgeClass("2026-12-22T12:00:00.000Z", "active", now)).toContain(
      "bg-danger-soft",
    );
    expect(getCountdownBadgeClass("2026-12-30T12:00:00.000Z", "active", now)).toContain(
      "text-foreground",
    );
    expect(getCountdownBadgeClass("2027-02-01T12:00:00.000Z", "active", now)).toContain(
      "text-muted-foreground",
    );
    expect(getCountdownBadgeClass("2026-12-19T12:00:00.000Z", "completed", now)).toContain(
      "text-muted-foreground",
    );
  });
});
