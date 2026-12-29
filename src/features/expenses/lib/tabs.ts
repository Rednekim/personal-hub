import type { ExpenseTab } from "../types";

/** Normalizes a raw `?tab=` query parameter to a supported Expenses tab. */
export function resolveExpenseTab(raw?: string | null): ExpenseTab {
  return raw === "analytics" ? "analytics" : "transactions";
}
