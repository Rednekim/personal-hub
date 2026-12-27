function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Formats a local Date into a YYYY-MM-DD calendar date string. */
export function toLocalIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Parses a YYYY-MM-DD string into a local Date anchored at 12:00 local time
 * to stay immune to daylight saving time midnight transitions.
 * Returns undefined for malformed or rolled-over calendar dates.
 */
export function parseLocalIsoDate(isoDate: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return undefined;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return undefined;
  }
  return date;
}

/** Returns a local YYYY-MM-DD date shifted by the given number of days. */
export function getLocalIsoDateOffset(offsetDays: number, reference: Date = new Date()): string {
  const target = new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate() + offsetDays,
    12,
    0,
    0,
    0,
  );
  return toLocalIsoDate(target);
}

/** Returns a local YYYY-MM-DD date shifted by whole months, clamping end-of-month overflow. */
export function getLocalIsoDateMonthOffset(
  offsetMonths: number,
  reference: Date = new Date(),
): string {
  const targetYear = reference.getFullYear();
  const targetMonthIndex = reference.getMonth() + offsetMonths;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0, 12, 0, 0, 0).getDate();
  const clampedDay = Math.min(reference.getDate(), lastDayOfTargetMonth);
  const target = new Date(targetYear, targetMonthIndex, clampedDay, 12, 0, 0, 0);
  return toLocalIsoDate(target);
}

/** Returns the number of calendar days in a YYYY-MM month key (defaults to 30 if invalid). */
export function daysInMonth(monthKey: string): number {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return 30;
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Picks today when inside activeMonth, otherwise the last calendar day of activeMonth. */
export function resolveDefaultExpenseDate(activeMonth: string, todayIso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(todayIso) && todayIso.startsWith(activeMonth)) {
    return todayIso;
  }
  if (/^\d{4}-\d{2}$/.test(activeMonth)) {
    const lastDay = daysInMonth(activeMonth);
    return `${activeMonth}-${String(lastDay).padStart(2, "0")}`;
  }
  return todayIso;
}

/** Parses an HH:MM 24-hour time string into numeric hour and minute parts. */
export function parseTimeParts(time: string): { hours: number; minutes: number } | undefined {
  const match = /^(\d{2}):(\d{2})$/.exec(time.trim());
  if (!match) {
    return undefined;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return undefined;
  }
  return { hours, minutes };
}

/** Formats numeric 24-hour parts into a zero-padded HH:MM string. */
export function formatTimeParts(hours: number, minutes: number): string {
  return `${pad2(hours)}:${pad2(minutes)}`;
}

/**
 * Returns sorted minute options at the given step interval (0..59),
 * preserving an existing off-step selected minute so edits never lose precision.
 */
export function getMinuteOptions(step = 5, selectedMinute?: number): number[] {
  const safeStep = step >= 1 && step <= 30 ? Math.floor(step) : 5;
  const values: number[] = [];
  for (let m = 0; m < 60; m += safeStep) {
    values.push(m);
  }
  if (
    selectedMinute !== undefined &&
    Number.isInteger(selectedMinute) &&
    selectedMinute >= 0 &&
    selectedMinute <= 59 &&
    !values.includes(selectedMinute)
  ) {
    values.push(selectedMinute);
    values.sort((a, b) => a - b);
  }
  return values;
}

/** Converts local YYYY-MM-DD and HH:MM strings into UTC date and time strings for server persistence. */
export function localDateTimeToUtcParts(
  localDate: string,
  localTime: string,
): { dueDate: string; dueTime: string } {
  const parsedDate = parseLocalIsoDate(localDate);
  const parsedTime = parseTimeParts(localTime);
  if (!parsedDate || !parsedTime) {
    return { dueDate: localDate, dueTime: localTime || "09:00" };
  }
  const local = new Date(
    parsedDate.getFullYear(),
    parsedDate.getMonth(),
    parsedDate.getDate(),
    parsedTime.hours,
    parsedTime.minutes,
    0,
    0,
  );
  if (Number.isNaN(local.getTime())) {
    return { dueDate: localDate, dueTime: localTime || "09:00" };
  }
  const utcMonth = String(local.getUTCMonth() + 1).padStart(2, "0");
  const utcDay = String(local.getUTCDate()).padStart(2, "0");
  return {
    dueDate: `${local.getUTCFullYear()}-${utcMonth}-${utcDay}`,
    dueTime: formatTimeParts(local.getUTCHours(), local.getUTCMinutes()),
  };
}
