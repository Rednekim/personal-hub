import { describe, expect, it } from "vitest";

import {
  AT_DUE_TIME_ALERT,
  buildScheduledAlerts,
  formatAlertOffsetLabel,
  resolveDefaultAlerts,
  withPendingCustomAlert,
} from "./alert-schedule";

describe("alert schedule", () => {
  const dueAt = new Date("2027-01-31T09:00:00.000Z");

  it("schedules an alert at the due time and labels it in both languages", () => {
    expect(buildScheduledAlerts(dueAt, [AT_DUE_TIME_ALERT])[0]?.triggerAt).toEqual(dueAt);
    expect(formatAlertOffsetLabel(0, "hours", "en")).toBe("At due time");
    expect(formatAlertOffsetLabel(0, "hours", "it")).toBe("All'ora di scadenza");
  });

  it("leaves out passed default offsets and falls back to the due time", () => {
    const defaults = [
      { offsetValue: 1, offsetUnit: "months" },
      { offsetValue: 1, offsetUnit: "weeks" },
    ] as const;

    // One month before 31 January has passed, one week before has not.
    expect(
      resolveDefaultAlerts([...defaults], dueAt, Date.parse("2027-01-01T12:00:00.000Z")),
    ).toEqual([defaults[1]]);
    expect(
      resolveDefaultAlerts([...defaults], dueAt, Date.parse("2027-01-30T12:00:00.000Z")),
    ).toEqual([AT_DUE_TIME_ALERT]);
  });
});

describe("pending custom alert", () => {
  const chosen = [{ offsetValue: 1, offsetUnit: "days" }] as const;

  it("adds the typed value, limited to 1 to 24, and ignores an empty field", () => {
    expect(withPendingCustomAlert([...chosen], { text: "30", unit: "hours" })).toEqual([
      ...chosen,
      { offsetValue: 24, offsetUnit: "hours" },
    ]);
    expect(withPendingCustomAlert([...chosen], { text: "", unit: "hours" })).toEqual(chosen);
  });
});
