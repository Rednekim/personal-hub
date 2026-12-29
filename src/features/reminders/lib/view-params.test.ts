import { describe, expect, it } from "vitest";

import { getWeekOffsetOfDay } from "./calendar-strip";
import { parseReminderViewParams } from "./view-params";

describe("parseReminderViewParams", () => {
  it("reads the filter, the day and the search", () => {
    const params = new URLSearchParams("filter=deadline&day=2026-12-28&q=rent");
    expect(parseReminderViewParams(params)).toEqual({
      filter: "deadline",
      day: "2026-12-28",
      q: "rent",
    });
  });

  it("falls back on values it does not know", () => {
    const params = new URLSearchParams("filter=nope&day=2026-02-30");
    expect(parseReminderViewParams(params)).toEqual({ filter: "all", day: null, q: "" });
  });

  it("drops the day on the completed list", () => {
    const params = new URLSearchParams("filter=completed&day=2026-12-28");
    expect(parseReminderViewParams(params).day).toBeNull();
  });
});

describe("getWeekOffsetOfDay", () => {
  // Wednesday 2026-12-30, whose week starts on Monday 2026-12-28.
  const reference = new Date(2026, 11, 30, 12);

  it.each([
    ["2027-01-03", 0],
    ["2027-01-04", 1],
    ["2026-12-27", -1],
  ])("puts %s %i weeks away", (day, offset) => {
    expect(getWeekOffsetOfDay(reference, day)).toBe(offset);
  });
});
