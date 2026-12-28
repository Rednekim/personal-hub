import { and, asc, count, desc, eq, lt } from "drizzle-orm";

import { env } from "@/lib/env";
import { db } from "@/server/db";
import {
  notificationLog,
  pushSubscription,
  reminder,
  reminderAlert,
  reminderAttachment,
} from "@/server/db/schema";

import { type AlertOffsetUnit, isAlertOffsetUnit } from "./constants";

export interface ReminderAlertView {
  id: string;
  offsetValue: number;
  offsetUnit: AlertOffsetUnit;
  label: string;
  triggerAt: string;
  sentAt: string | null;
}

export interface ReminderAttachmentView {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ReminderView {
  id: string;
  title: string;
  notes: string;
  kind: "deadline" | "one_off";
  dueAt: string;
  status: "active" | "completed";
  notifyEmail: boolean;
  notifyPush: boolean;
  completedAt: string | null;
  createdAt: string;
  alerts: ReminderAlertView[];
  attachments: ReminderAttachmentView[];
}

export interface NotificationLogView {
  id: string;
  reminderId: string | null;
  channel: string;
  mode: string;
  status: string;
  recipient: string;
  subject: string;
  bodyPreview: string;
  createdAt: string;
}

export interface RemindersPageData {
  reminders: ReminderView[];
  notificationLogs: NotificationLogView[];
  pushSubscriptionCount: number;
  pushSubscriptionEndpoints: string[];
  deliveryCapabilities: {
    emailLive: boolean;
    pushLive: boolean;
    vapidPublicKey: string | null;
  };
}

/** Counts active reminders whose due timestamp is in the past for the navigation badge. */
export async function getOverdueReminderCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(reminder)
    .where(
      and(
        eq(reminder.userId, userId),
        eq(reminder.status, "active"),
        lt(reminder.dueAt, new Date()),
      ),
    );
  return row?.value ?? 0;
}

/** Loads all reminders, nested alerts/attachments, push subscription status, and delivery logs. */
export async function getRemindersPageData(userId: string): Promise<RemindersPageData> {
  const [rawReminders, rawAlerts, rawAttachments, rawLogs, rawSubs] = await Promise.all([
    db
      .select({
        id: reminder.id,
        title: reminder.title,
        notes: reminder.notes,
        kind: reminder.kind,
        dueAt: reminder.dueAt,
        status: reminder.status,
        notifyEmail: reminder.notifyEmail,
        notifyPush: reminder.notifyPush,
        completedAt: reminder.completedAt,
        createdAt: reminder.createdAt,
      })
      .from(reminder)
      .where(eq(reminder.userId, userId))
      .orderBy(asc(reminder.dueAt), desc(reminder.createdAt)),
    db
      .select({
        id: reminderAlert.id,
        reminderId: reminderAlert.reminderId,
        offsetValue: reminderAlert.offsetValue,
        offsetUnit: reminderAlert.offsetUnit,
        label: reminderAlert.label,
        triggerAt: reminderAlert.triggerAt,
        sentAt: reminderAlert.sentAt,
      })
      .from(reminderAlert)
      .where(eq(reminderAlert.userId, userId))
      .orderBy(asc(reminderAlert.triggerAt)),
    db
      .select({
        id: reminderAttachment.id,
        reminderId: reminderAttachment.reminderId,
        filename: reminderAttachment.filename,
        contentType: reminderAttachment.contentType,
        sizeBytes: reminderAttachment.sizeBytes,
        createdAt: reminderAttachment.createdAt,
      })
      .from(reminderAttachment)
      .where(eq(reminderAttachment.userId, userId))
      .orderBy(desc(reminderAttachment.createdAt)),
    db
      .select({
        id: notificationLog.id,
        reminderId: notificationLog.reminderId,
        channel: notificationLog.channel,
        mode: notificationLog.mode,
        status: notificationLog.status,
        recipient: notificationLog.recipient,
        subject: notificationLog.subject,
        bodyPreview: notificationLog.bodyPreview,
        createdAt: notificationLog.createdAt,
      })
      .from(notificationLog)
      .where(eq(notificationLog.userId, userId))
      .orderBy(desc(notificationLog.createdAt))
      .limit(20),
    db
      .select({ endpoint: pushSubscription.endpoint })
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, userId)),
  ]);

  const alertsByReminder = new Map<string, ReminderAlertView[]>();
  for (const alert of rawAlerts) {
    const list = alertsByReminder.get(alert.reminderId) ?? [];
    list.push({
      id: alert.id,
      offsetValue: alert.offsetValue,
      offsetUnit: isAlertOffsetUnit(alert.offsetUnit) ? alert.offsetUnit : "days",
      label: alert.label,
      triggerAt: alert.triggerAt.toISOString(),
      sentAt: alert.sentAt ? alert.sentAt.toISOString() : null,
    });
    alertsByReminder.set(alert.reminderId, list);
  }

  const attachmentsByReminder = new Map<string, ReminderAttachmentView[]>();
  for (const att of rawAttachments) {
    const list = attachmentsByReminder.get(att.reminderId) ?? [];
    list.push({
      id: att.id,
      filename: att.filename,
      contentType: att.contentType,
      sizeBytes: att.sizeBytes,
      createdAt: att.createdAt.toISOString(),
    });
    attachmentsByReminder.set(att.reminderId, list);
  }

  const reminders: ReminderView[] = rawReminders.map((row) => ({
    id: row.id,
    title: row.title,
    notes: row.notes,
    kind: row.kind === "one_off" ? "one_off" : "deadline",
    dueAt: row.dueAt.toISOString(),
    status: row.status === "completed" ? "completed" : "active",
    notifyEmail: row.notifyEmail,
    notifyPush: row.notifyPush,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    alerts: alertsByReminder.get(row.id) ?? [],
    attachments: attachmentsByReminder.get(row.id) ?? [],
  }));

  return {
    reminders,
    notificationLogs: rawLogs.map((log) => ({
      id: log.id,
      reminderId: log.reminderId,
      channel: log.channel,
      mode: log.mode,
      status: log.status,
      recipient: log.recipient,
      subject: log.subject,
      bodyPreview: log.bodyPreview,
      createdAt: log.createdAt.toISOString(),
    })),
    pushSubscriptionCount: rawSubs.length,
    pushSubscriptionEndpoints: rawSubs.map((sub) => sub.endpoint),
    deliveryCapabilities: {
      emailLive: Boolean(env.RESEND_API_KEY),
      pushLive: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
      vapidPublicKey: env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? env.VAPID_PUBLIC_KEY ?? null,
    },
  };
}
