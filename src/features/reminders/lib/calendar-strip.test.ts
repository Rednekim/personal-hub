import { describe, expect, it } from "vitest";

import {
  buildWeekStripDays,
  type CalendarStripReminder,
  getMondayOfWeek,
  reminderMatchesCalendarDay,
} from "./calendar-strip";

function makeLocalIso(year: number, monthIndex: number, day: number, hours = 9, minutes = 0) {
  return new Date(year, monthIndex, day, hours, minutes, 0, 0).toISOString();
}

describe("calendar-strip helpers", () => {
  it("anchors weeks on Monday and formats cross-year month labels", () => {
    // 2026-12-30 is a Wednesday; Monday is 2026-12-28 and Sunday is 2027-01-03.
    const wednesday = new Date(2026, 11, 30, 12, 0, 0, 0);
    const monday = getMondayOfWeek(wednesday, 0);
    expect(monday.getFullYear()).toBe(2026);
    expect(monday.getMonth()).toBe(11);
    expect(monday.getDate()).toBe(28);

    const model = buildWeekStripDays({
      reference: wednesday,
      weekOffset: 0,
      reminders: [],
      locale: "en",
    });

    expect(model.days).toHaveLength(7);
    expect(model.days[0]?.isoDate).toBe("2026-12-28");
    expect(model.days[6]?.isoDate).toBe("2027-01-03");
    expect(model.monthLabel).toBe("Dec 2026 / Jan 2027");
    expect(model.hasAnyInWeek).toBe(false);
    expect(model.nextScheduledWeekOffset).toBeNull();
  });

  it("distinguishes due dates, urgent due dates, and advance-alert-only days while ignoring completed items", () => {
    const friday = new Date(2026, 11, 25, 14, 0, 0, 0);
    const reminders: CalendarStripReminder[] = [
      {
        id: "r-today",
        dueAt: makeLocalIso(2026, 11, 25, 18, 0),
        status: "active",
        alerts: [{ id: "a-1", triggerAt: makeLocalIso(2026, 11, 24, 9, 0) }],
      },
      {
        id: "r-sat",
        dueAt: makeLocalIso(2026, 11, 26, 9, 0),
        status: "active",
        alerts: [],
      },
      {
        id: "r-done",
        dueAt: makeLocalIso(2026, 11, 22, 9, 0),
        status: "completed",
        alerts: [],
      },
    ];

    const model = buildWeekStripDays({
      reference: friday,
      weekOffset: 0,
      reminders,
      locale: "it",
    });

    const tue22 = model.days.find((d) => d.isoDate === "2026-12-22");
    const thu24 = model.days.find((d) => d.isoDate === "2026-12-24");
    const fri25 = model.days.find((d) => d.isoDate === "2026-12-25");
    const sat26 = model.days.find((d) => d.isoDate === "2026-12-26");

    expect(tue22?.hasDue).toBe(false);
    expect(tue22?.hasUrgentDue).toBe(false);

    expect(thu24?.hasDue).toBe(false);
    expect(thu24?.hasAlert).toBe(true);
    expect(thu24?.hasUrgentDue).toBe(false);

    expect(fri25?.isToday).toBe(true);
    expect(fri25?.hasDue).toBe(true);
    expect(fri25?.hasUrgentDue).toBe(true);

    expect(sat26?.hasDue).toBe(true);
    expect(sat26?.hasUrgentDue).toBe(false);

    expect(reminderMatchesCalendarDay(reminders[0] as CalendarStripReminder, "2026-12-24")).toEqual(
      {
        matchesDue: false,
        matchingAlertIds: ["a-1"],
      },
    );
    expect(reminderMatchesCalendarDay(reminders[0] as CalendarStripReminder, "2026-12-25")).toEqual(
      {
        matchesDue: true,
        matchingAlertIds: [],
      },
    );
  });

  it("computes nextScheduledWeekOffset when the visible week has no events", () => {
    const friday = new Date(2026, 11, 25, 10, 0, 0, 0);
    const reminders: CalendarStripReminder[] = [
      {
        id: "r-feb",
        dueAt: makeLocalIso(2027, 1, 20, 9, 0),
        status: "active",
        alerts: [{ id: "a-jan", triggerAt: makeLocalIso(2027, 0, 20, 9, 0) }],
      },
    ];

    const model = buildWeekStripDays({
      reference: friday,
      weekOffset: 0,
      reminders,
      locale: "en",
    });

    expect(model.hasAnyInWeek).toBe(false);
    // Earliest future event is 2027-01-20 (Monday 2027-01-18), 4 weeks after Monday 2026-12-21.
    expect(model.nextScheduledWeekOffset).toBe(4);
  });
});
