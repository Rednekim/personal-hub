import { z } from "zod";

import { ALERT_OFFSET_UNITS, REMINDER_KINDS, REMINDER_STATUSES } from "./constants";

export const alertOffsetSchema = z
  .object({
    offsetValue: z.number().int().min(0).max(24),
    offsetUnit: z.enum(ALERT_OFFSET_UNITS),
  })
  .refine((alert) => alert.offsetValue > 0 || alert.offsetUnit === "hours", {
    message: "An alert offset must be at least 1.",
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
