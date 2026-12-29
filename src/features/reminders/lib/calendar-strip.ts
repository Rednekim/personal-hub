import { parseLocalIsoDate, toLocalIsoDate } from "@/lib/date";
import { MONTH_NAMES } from "@/lib/format";
import type { AppLocale } from "@/lib/i18n";

const WEEKDAY_SHORT: Record<AppLocale, readonly string[]> = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  it: ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"],
};

export interface CalendarStripReminder {
  id: string;
  dueAt: string;
  status: "active" | "completed";
  alerts: ReadonlyArray<{
    id: string;
    triggerAt: string;
  }>;
}

export interface WeekStripDay {
  isoDate: string;
  weekdayShort: string;
  dayNumber: number;
  isToday: boolean;
  hasDue: boolean;
  hasAlert: boolean;
  hasUrgentDue: boolean;
  matchingCount: number;
}

export interface WeekStripModel {
  days: WeekStripDay[];
  monthLabel: string;
  hasAnyInWeek: boolean;
  nextScheduledWeekOffset: number | null;
}

/** Returns the Monday of the week shifted by weekOffset, anchored at local 12:00. */
export function getMondayOfWeek(reference: Date, weekOffset = 0): Date {
  const localDay = reference.getDay();
  const diffFromMonday = (localDay + 6) % 7;
  return new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate() - diffFromMonday + weekOffset * 7,
    12,
    0,
    0,
    0,
  );
}

/** Checks whether a reminder's local due date or any scheduled alert date matches targetIsoDate. */
export function reminderMatchesCalendarDay(
  reminder: CalendarStripReminder,
  targetIsoDate: string,
): { matchesDue: boolean; matchingAlertIds: string[] } {
  const dueDate = new Date(reminder.dueAt);
  const matchesDue = !Number.isNaN(dueDate.getTime()) && toLocalIsoDate(dueDate) === targetIsoDate;

  const matchingAlertIds: string[] = [];
  for (const alert of reminder.alerts) {
    const triggerDate = new Date(alert.triggerAt);
    if (!Number.isNaN(triggerDate.getTime()) && toLocalIsoDate(triggerDate) === targetIsoDate) {
      matchingAlertIds.push(alert.id);
    }
  }

  return { matchesDue, matchingAlertIds };
}

function formatWeekMonthLabel(monday: Date, sunday: Date, locale: AppLocale): string {
  const months = MONTH_NAMES[locale];
  const startMonth = months[monday.getMonth()] ?? "Jan";
  const endMonth = months[sunday.getMonth()] ?? startMonth;
  const startYear = monday.getFullYear();
  const endYear = sunday.getFullYear();

  if (startYear === endYear && startMonth === endMonth) {
    return `${startMonth} ${startYear}`;
  }
  if (startYear === endYear) {
    return `${startMonth} / ${endMonth} ${endYear}`;
  }
  return `${startMonth} ${startYear} / ${endMonth} ${endYear}`;
}

function computeWeekOffsetBetween(baseMonday: Date, targetDate: Date): number {
  const targetMonday = getMondayOfWeek(targetDate, 0);
  const diffMs = targetMonday.getTime() - baseMonday.getTime();
  return Math.round(diffMs / (7 * 24 * 60 * 60 * 1000));
}

/** Weeks between the week of `reference` and the week of a YYYY-MM-DD day. */
export function getWeekOffsetOfDay(reference: Date, isoDate: string): number {
  const day = parseLocalIsoDate(isoDate);
  return day ? computeWeekOffsetBetween(getMondayOfWeek(reference), day) : 0;
}

/** Builds a Monday-through-Sunday calendar strip with due-date dots, alert rings, and next-week jump. */
export function buildWeekStripDays(params: {
  reference: Date;
  weekOffset: number;
  reminders: ReadonlyArray<CalendarStripReminder>;
  locale: AppLocale;
}): WeekStripModel {
  const { reference, weekOffset, reminders, locale } = params;
  const todayIso = toLocalIsoDate(reference);
  const nowMs = reference.getTime();
  const baseMonday = getMondayOfWeek(reference, 0);
  const weekMonday = getMondayOfWeek(reference, weekOffset);
  const weekSunday = new Date(
    weekMonday.getFullYear(),
    weekMonday.getMonth(),
    weekMonday.getDate() + 6,
    12,
    0,
    0,
    0,
  );

  const activeReminders = reminders.filter((item) => item.status === "active");
  const dueMap = new Map<string, Set<string>>();
  const alertMap = new Map<string, Set<string>>();
  const urgentDueDays = new Set<string>();

  let earliestFutureEventMs: number | null = null;
  const weekEndMs = new Date(
    weekSunday.getFullYear(),
    weekSunday.getMonth(),
    weekSunday.getDate(),
    23,
    59,
    59,
    999,
  ).getTime();

  for (const item of activeReminders) {
    const dueDate = new Date(item.dueAt);
    if (!Number.isNaN(dueDate.getTime())) {
      const dueIso = toLocalIsoDate(dueDate);
      const dueSet = dueMap.get(dueIso) ?? new Set<string>();
      dueSet.add(item.id);
      dueMap.set(dueIso, dueSet);

      if (dueDate.getTime() < nowMs || dueIso === todayIso) {
        urgentDueDays.add(dueIso);
      }

      if (dueDate.getTime() > weekEndMs) {
        if (earliestFutureEventMs === null || dueDate.getTime() < earliestFutureEventMs) {
          earliestFutureEventMs = dueDate.getTime();
        }
      }
    }

    for (const alert of item.alerts) {
      const triggerDate = new Date(alert.triggerAt);
      if (Number.isNaN(triggerDate.getTime())) {
        continue;
      }
      const alertIso = toLocalIsoDate(triggerDate);
      const alertSet = alertMap.get(alertIso) ?? new Set<string>();
      alertSet.add(item.id);
      alertMap.set(alertIso, alertSet);

      if (triggerDate.getTime() > weekEndMs) {
        if (earliestFutureEventMs === null || triggerDate.getTime() < earliestFutureEventMs) {
          earliestFutureEventMs = triggerDate.getTime();
        }
      }
    }
  }

  const weekdays = WEEKDAY_SHORT[locale];
  const days: WeekStripDay[] = [];
  let hasAnyInWeek = false;

  for (let i = 0; i < 7; i += 1) {
    const dayDate = new Date(
      weekMonday.getFullYear(),
      weekMonday.getMonth(),
      weekMonday.getDate() + i,
      12,
      0,
      0,
      0,
    );
    const isoDate = toLocalIsoDate(dayDate);
    const dueIds = dueMap.get(isoDate);
    const alertIds = alertMap.get(isoDate);
    const combined = new Set<string>([...(dueIds ?? []), ...(alertIds ?? [])]);

    const hasDue = (dueIds?.size ?? 0) > 0;
    const hasAlert = (alertIds?.size ?? 0) > 0;
    if (hasDue || hasAlert) {
      hasAnyInWeek = true;
    }

    days.push({
      isoDate,
      weekdayShort: weekdays[i] ?? "Mon",
      dayNumber: dayDate.getDate(),
      isToday: isoDate === todayIso,
      hasDue,
      hasAlert,
      hasUrgentDue: urgentDueDays.has(isoDate),
      matchingCount: combined.size,
    });
  }

  const nextScheduledWeekOffset =
    !hasAnyInWeek && earliestFutureEventMs !== null
      ? computeWeekOffsetBetween(baseMonday, new Date(earliestFutureEventMs))
      : null;

  return {
    days,
    monthLabel: formatWeekMonthLabel(weekMonday, weekSunday, locale),
    hasAnyInWeek,
    nextScheduledWeekOffset,
  };
}
