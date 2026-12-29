export const EXPENSE_CATEGORIES = [
  "Groceries",
  "Housing",
  "Transport",
  "Dining",
  "Utilities",
  "Health",
  "Subscriptions",
  "Shopping",
  "Travel",
  "Other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_GROUP_BY = ["week", "month"] as const;
export const EXPENSE_BREAKDOWN_BY = ["category", "merchant"] as const;
export const EXPENSE_TABS = ["transactions", "analytics"] as const;
export const EXPENSE_SORTS = ["date_desc", "date_asc", "amount_desc", "amount_asc"] as const;

export const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
