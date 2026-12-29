import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n";

import type { AlertOffsetUnit } from "../constants";
import type { AlertOffsetInput } from "../schemas";

/** The alert at the due time itself. Offset zero is only allowed in hours. */
export const AT_DUE_TIME_ALERT: AlertOffsetInput = { offsetValue: 0, offsetUnit: "hours" };

/** Formats an alert offset like "2 months before", "2 mesi prima" or "At due time". */
export function formatAlertOffsetLabel(
  offsetValue: number,
  offsetUnit: AlertOffsetUnit,
  locale: AppLocale = DEFAULT_LOCALE,
): string {
  if (offsetValue === 0) {
    return locale === "it" ? "All'ora di scadenza" : "At due time";
  }

  if (locale === "it") {
    const singularIt: Record<AlertOffsetUnit, string> = {
      months: "mese",
      weeks: "settimana",
      days: "giorno",
      hours: "ora",
    };
    const pluralIt: Record<AlertOffsetUnit, string> = {
      months: "mesi",
      weeks: "settimane",
      days: "giorni",
      hours: "ore",
    };
    const unitLabel = offsetValue === 1 ? singularIt[offsetUnit] : pluralIt[offsetUnit];
    return `${offsetValue} ${unitLabel} prima`;
  }

  const singularMap: Record<AlertOffsetUnit, string> = {
    months: "month",
    weeks: "week",
    days: "day",
    hours: "hour",
  };
  const unitLabel = offsetValue === 1 ? singularMap[offsetUnit] : offsetUnit;
  return `${offsetValue} ${unitLabel} before`;
}

/**
 * Computes the UTC alert timestamp before a due date, clamping calendar month ends
 * (for example, 31 March minus 1 month becomes 28 February rather than overflowing into March).
 */
export function computeAlertTriggerAt(
  dueAt: Date,
  offsetValue: number,
  offsetUnit: AlertOffsetUnit,
): Date {
  if (offsetUnit === "months") {
    const year = dueAt.getUTCFullYear();
    const month = dueAt.getUTCMonth();
    const day = dueAt.getUTCDate();
    const hours = dueAt.getUTCHours();
    const minutes = dueAt.getUTCMinutes();

    const targetMonthIndex = month - offsetValue;
    const probe = new Date(Date.UTC(year, targetMonthIndex, 1, hours, minutes, 0, 0));
    const maxDay = new Date(
      Date.UTC(probe.getUTCFullYear(), probe.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const clampedDay = Math.min(day, maxDay);

    return new Date(
      Date.UTC(probe.getUTCFullYear(), probe.getUTCMonth(), clampedDay, hours, minutes, 0, 0),
    );
  }

  const msPerUnit: Record<Exclude<AlertOffsetUnit, "months">, number> = {
    weeks: 7 * 24 * 60 * 60 * 1000,
    days: 24 * 60 * 60 * 1000,
    hours: 60 * 60 * 1000,
  };

  return new Date(dueAt.getTime() - offsetValue * msPerUnit[offsetUnit]);
}

/** Default alerts for a due time: the candidates still ahead, or "At due time" when none is. */
export function resolveDefaultAlerts(
  candidates: AlertOffsetInput[],
  dueAt: Date,
  nowMs: number,
): AlertOffsetInput[] {
  const upcoming = candidates.filter(
    ({ offsetValue, offsetUnit }) =>
      computeAlertTriggerAt(dueAt, offsetValue, offsetUnit).getTime() >= nowMs,
  );
  return upcoming.length > 0 ? upcoming : [AT_DUE_TIME_ALERT];
}

/** What the custom alert row holds while it is open: the text as typed, and its unit. */
export interface CustomAlertDraft {
  text: string;
  unit: AlertOffsetUnit;
}

/** Reads a typed custom offset, limited to 1 to 24. Returns null for an empty field. */
export function parseCustomOffset(text: string): number | null {
  const value = Math.trunc(Number(text));
  if (text.trim() === "" || !Number.isFinite(value)) {
    return null;
  }
  return Math.min(24, Math.max(1, value));
}

/** The chosen alerts plus the custom value still in its row, which counts when saving. */
export function withPendingCustomAlert(
  alerts: AlertOffsetInput[],
  draft: CustomAlertDraft | null,
): AlertOffsetInput[] {
  const offsetValue = draft ? parseCustomOffset(draft.text) : null;
  if (!draft || offsetValue === null || alerts.length >= 6) {
    return alerts;
  }
  const exists = alerts.some(
    (alert) => alert.offsetValue === offsetValue && alert.offsetUnit === draft.unit,
  );
  return exists ? alerts : [...alerts, { offsetValue, offsetUnit: draft.unit }];
}

export interface ScheduledAlertSpec {
  offsetValue: number;
  offsetUnit: AlertOffsetUnit;
  label: string;
  triggerAt: Date;
}

/** Builds deduplicated, chronologically sorted alert specs for a reminder due date. */
export function buildScheduledAlerts(
  dueAt: Date,
  offsets: AlertOffsetInput[],
): ScheduledAlertSpec[] {
  const seen = new Set<string>();
  const specs: ScheduledAlertSpec[] = [];

  for (const offset of offsets) {
    const key = `${offset.offsetValue}:${offset.offsetUnit}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    specs.push({
      offsetValue: offset.offsetValue,
      offsetUnit: offset.offsetUnit,
      label: formatAlertOffsetLabel(offset.offsetValue, offset.offsetUnit),
      triggerAt: computeAlertTriggerAt(dueAt, offset.offsetValue, offset.offsetUnit),
    });
  }

  return specs.toSorted((a, b) => a.triggerAt.getTime() - b.triggerAt.getTime());
}
