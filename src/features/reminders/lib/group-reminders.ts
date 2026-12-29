const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Splits reminders into overdue, due within the next 7 days, and later, keeping their order. */
export function groupReminders<T extends { dueAt: string }>(items: T[], nowMs: number) {
  const groups: { overdue: T[]; next7: T[]; later: T[] } = { overdue: [], next7: [], later: [] };
  for (const item of items) {
    const dueMs = new Date(item.dueAt).getTime();
    const group = dueMs < nowMs ? "overdue" : dueMs <= nowMs + WEEK_MS ? "next7" : "later";
    groups[group].push(item);
  }
  return groups;
}
