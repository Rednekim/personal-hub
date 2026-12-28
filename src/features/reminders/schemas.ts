import { z } from "zod";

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

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export const alertOffsetSchema = z.object({
  offsetValue: z.number().int().min(1).max(24),
  offsetUnit: z.enum(ALERT_OFFSET_UNITS),
});

export type AlertOffsetInput = z.infer<typeof alertOffsetSchema>;

export const createReminderInputSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    notes: z.string().trim().max(2000).default(""),
    kind: z.enum(REMINDER_KINDS),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dueTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .default("09:00"),
    alerts: z.array(alertOffsetSchema).min(1).max(6),
    notifyEmail: z.boolean().default(true),
    notifyPush: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "one_off" && value.alerts.length > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "One-off reminders support a single alert offset.",
        path: ["alerts"],
      });
    }
  });

export type CreateReminderInput = z.infer<typeof createReminderInputSchema>;

export const reminderIdSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export const toggleReminderStatusSchema = z.object({
  id: z.string().trim().min(1).max(128),
  status: z.enum(REMINDER_STATUSES),
});

export const attachmentIdSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export const pushSubscriptionInputSchema = z.object({
  endpoint: z.string().url(),
  p256dh: z.string().min(1),
  auth: z.string().min(1),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;
