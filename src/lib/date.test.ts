import { describe, expect, it } from "vitest";

import {
  daysInMonth,
  formatTimeParts,
  getLocalIsoDateMonthOffset,
  getLocalIsoDateOffset,
  getMinuteOptions,
  localDateTimeToUtcParts,
  parseLocalIsoDate,
  parseTimeParts,
  resolveDefaultExpenseDate,
  toLocalIsoDate,
} from "./date";

describe("src/lib/date", () => {
  it("formats a local Date to YYYY-MM-DD", () => {
    const date = new Date(2026, 0, 5, 23, 59, 0, 0);
    expect(toLocalIsoDate(date)).toBe("2026-01-05");
  });

  it("parses valid ISO calendar dates at local noon", () => {
    const parsed = parseLocalIsoDate("2026-12-24");
    expect(parsed).toBeDefined();
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(11);
    expect(parsed?.getDate()).toBe(24);
    expect(parsed?.getHours()).toBe(12);
  });

  it("accepts leap day in leap years and rejects invalid rollover dates", () => {
    expect(parseLocalIsoDate("2028-02-29")).toBeDefined();
    expect(parseLocalIsoDate("2026-02-29")).toBeUndefined();
    expect(parseLocalIsoDate("2026-04-31")).toBeUndefined();
    expect(parseLocalIsoDate("2026-13-01")).toBeUndefined();
    expect(parseLocalIsoDate("not-a-date")).toBeUndefined();
    expect(parseLocalIsoDate("")).toBeUndefined();
  });

  it("computes local day offsets across month and year boundaries", () => {
    const ref = new Date(2026, 11, 31, 23, 45, 0, 0);
    expect(getLocalIsoDateOffset(0, ref)).toBe("2026-12-31");
    expect(getLocalIsoDateOffset(-1, ref)).toBe("2026-12-30");
    expect(getLocalIsoDateOffset(1, ref)).toBe("2027-01-01");
    expect(getLocalIsoDateOffset(7, ref)).toBe("2027-01-07");
  });

  it("clamps month offsets when target month has fewer days", () => {
    const jan31 = new Date(2026, 0, 31, 10, 0, 0, 0);
    expect(getLocalIsoDateMonthOffset(1, jan31)).toBe("2026-02-28");

    const leapJan31 = new Date(2028, 0, 31, 10, 0, 0, 0);
    expect(getLocalIsoDateMonthOffset(1, leapJan31)).toBe("2028-02-29");
  });

  it("parses and formats valid 24-hour HH:MM time strings", () => {
    expect(parseTimeParts("09:30")).toEqual({ hours: 9, minutes: 30 });
    expect(parseTimeParts("00:00")).toEqual({ hours: 0, minutes: 0 });
    expect(parseTimeParts("23:59")).toEqual({ hours: 23, minutes: 59 });
    expect(parseTimeParts("24:00")).toBeUndefined();
    expect(parseTimeParts("12:60")).toBeUndefined();
    expect(parseTimeParts("9:30")).toBeUndefined();
    expect(formatTimeParts(9, 5)).toBe("09:05");
  });

  it("builds minute options and preserves off-step selected minutes", () => {
    expect(getMinuteOptions(15)).toEqual([0, 15, 30, 45]);
    expect(getMinuteOptions(15, 17)).toEqual([0, 15, 17, 30, 45]);
    expect(getMinuteOptions(5)).toHaveLength(12);
  });

  it("returns calendar days in a month and falls back to 30 for invalid input", () => {
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
    expect(daysInMonth("2026-11")).toBe(30);
    expect(daysInMonth("invalid")).toBe(30);
  });

  it("resolves default expense dates inside the active month or falls back cleanly", () => {
    expect(resolveDefaultExpenseDate("2026-12", "2026-12-15")).toBe("2026-12-15");
    expect(resolveDefaultExpenseDate("2026-11", "2026-12-15")).toBe("2026-11-30");
    expect(resolveDefaultExpenseDate("invalid", "2026-12-15")).toBe("2026-12-15");
  });

  it("converts local date and time parts into UTC parts and falls back on malformed input", () => {
    const local = new Date(2026, 5, 15, 9, 30, 0, 0);
    const expectedUtcDate = `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`;
    const expectedUtcTime = formatTimeParts(local.getUTCHours(), local.getUTCMinutes());

    expect(localDateTimeToUtcParts("2026-06-15", "09:30")).toEqual({
      dueDate: expectedUtcDate,
      dueTime: expectedUtcTime,
    });
    expect(localDateTimeToUtcParts("bad-date", "")).toEqual({
      dueDate: "bad-date",
      dueTime: "09:00",
    });
  });
});
