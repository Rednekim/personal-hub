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
