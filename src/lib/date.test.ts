import { describe, expect, it } from "vitest";

import {
  getLocalIsoDateMonthOffset,
  getLocalIsoDateOffset,
  parseLocalIsoDate,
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
});
