import { parseLocalIsoDate } from "@/lib/date";

const REMINDER_FILTERS = ["all", "deadline", "one_off", "completed"] as const;

export type ReminderFilterTab = (typeof REMINDER_FILTERS)[number];

/** Reads what `/reminders` keeps in the URL, so that a reload shows the same list. */
export function parseReminderViewParams(params: URLSearchParams): {
  filter: ReminderFilterTab;
  day: string | null;
  q: string;
} {
  const rawFilter = params.get("filter");
  const filter = REMINDER_FILTERS.find((value) => value === rawFilter) ?? "all";
  const rawDay = params.get("day");
  // The completed list has no week strip, so it has no selected day.
  const day = filter !== "completed" && rawDay && parseLocalIsoDate(rawDay) ? rawDay : null;
  return { filter, day, q: params.get("q") ?? "" };
}
