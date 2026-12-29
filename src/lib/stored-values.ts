// The fixed values of database text columns. The schema and the feature constants both use them.

export const REMINDER_KINDS = ["deadline", "one_off"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const REMINDER_STATUSES = ["active", "completed"] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const ALERT_OFFSET_UNITS = ["months", "weeks", "days", "hours"] as const;
export type AlertOffsetUnit = (typeof ALERT_OFFSET_UNITS)[number];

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

export type StatementFileType = "csv" | "pdf";
export type NotificationChannel = "email" | "push";
export type NotificationStatus = "sent" | "logged" | "failed";
