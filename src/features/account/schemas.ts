import { z } from "zod";

export const deleteAccountInputSchema = z.object({
  confirmation: z.literal("DELETE"),
});

export type DeleteAccountInput = z.infer<typeof deleteAccountInputSchema>;

export const exportedUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  emailVerified: z.boolean(),
  image: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const exportedProviderSchema = z.object({
  providerId: z.string(),
  accountId: z.string(),
  createdAt: z.string().datetime(),
});

export const exportedSessionSchema = z.object({
  id: z.string(),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  userAgent: z.string().nullable(),
});

export const exportedExpenseSchema = z.object({
  id: z.string(),
  occurredDate: z.string(),
  merchant: z.string(),
  description: z.string(),
  category: z.string(),
  amountCents: z.number().int(),
  currency: z.string(),
  createdAt: z.string().datetime(),
});

export const exportedReminderSchema = z.object({
  id: z.string(),
  title: z.string(),
  notes: z.string(),
  kind: z.string(),
  dueAt: z.string().datetime(),
  status: z.string(),
  notifyEmail: z.boolean(),
  notifyPush: z.boolean(),
  createdAt: z.string().datetime(),
});

export const exportedNotificationLogSchema = z.object({
  id: z.string(),
  channel: z.string(),
  mode: z.string(),
  status: z.string(),
  subject: z.string(),
  createdAt: z.string().datetime(),
});

export const userDataExportSchema = z.object({
  exportedAt: z.string().datetime(),
  user: exportedUserSchema,
  linkedProviders: z.array(exportedProviderSchema),
  sessions: z.array(exportedSessionSchema),
  expenses: z.array(exportedExpenseSchema),
  reminders: z.array(exportedReminderSchema),
  notificationLogs: z.array(exportedNotificationLogSchema),
});

export type UserDataExport = z.infer<typeof userDataExportSchema>;
