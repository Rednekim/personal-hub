// Reminder values shared with client components. Keep this module free of Zod.

export const REMINDER_KINDS = ["deadline", "one_off"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const REMINDER_STATUSES = ["active", "completed"] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const ALERT_OFFSET_UNITS = ["months", "weeks", "days", "hours"] as const;
export type AlertOffsetUnit = (typeof ALERT_OFFSET_UNITS)[number];

/** Type guard for validating stored or form-selected alert offset units. */
export function isAlertOffsetUnit(value: string): value is AlertOffsetUnit {
  return (ALERT_OFFSET_UNITS as readonly string[]).includes(value);
}

export const ALLOWED_ATTACHMENT_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type AttachmentMime = (typeof ALLOWED_ATTACHMENT_MIMES)[number];

/** Type guard for validating an uploaded file's MIME type. */
export function isAttachmentMime(value: string): value is AttachmentMime {
  return (ALLOWED_ATTACHMENT_MIMES as readonly string[]).includes(value);
}

/** File extension used in storage keys, so keys never contain the user's file name. */
export const ATTACHMENT_EXTENSIONS: Record<AttachmentMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
