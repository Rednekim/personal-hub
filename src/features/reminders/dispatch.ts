import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";

import { env } from "@/lib/env";
import { db } from "@/server/db";
import {
  notificationLog,
  pushSubscription,
  reminder,
  reminderAlert,
  reminderAttachment,
  user,
} from "@/server/db/schema";
import { logger } from "@/server/logger";
import { type EmailAttachment, sendReminderEmail } from "@/server/notifications/email";
import { sendTickleWebPush } from "@/server/notifications/web-push";
import { getAttachmentObject } from "@/server/storage/attachments";

import {
  deliverReminderNotification,
  dispatchDueAlertsBatch,
  type DueAlertRecord,
  type NotificationLogEntry,
} from "./service";

/** Cap total raw email attachment bytes to stay well below Resend's 40 MB encoded limit and Worker memory. */
export const MAX_EMAIL_ATTACHMENTS_BYTES = 15 * 1024 * 1024;

/** Maximum due alerts processed per cron tick to stay well within Worker CPU and memory budgets. */
export const MAX_DUE_ALERTS_PER_RUN = 50;

/** Maximum concurrent reminder deliveries in flight at once. */
export const DISPATCH_CONCURRENCY = 5;

interface AttachmentMetadataRow {
  storageKey: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

/** Loads attachment binaries in parallel from R2/local storage up to the per-email byte cap. */
export async function loadEmailAttachments(rows: AttachmentMetadataRow[]): Promise<{
  attachments: EmailAttachment[];
  skippedFilenames: string[];
}> {
  const eligibleRows: AttachmentMetadataRow[] = [];
  const skippedFilenames: string[] = [];
  let estimatedBytes = 0;

  for (const row of rows) {
    if (estimatedBytes + row.sizeBytes > MAX_EMAIL_ATTACHMENTS_BYTES) {
      skippedFilenames.push(row.filename);
      continue;
    }
    eligibleRows.push(row);
    estimatedBytes += row.sizeBytes;
  }

  const fetched = await Promise.all(eligibleRows.map((row) => getAttachmentObject(row.storageKey)));

  const attachments: EmailAttachment[] = [];
  let actualTotalBytes = 0;

  for (const [index, row] of eligibleRows.entries()) {
    const bytes = fetched[index];
    if (!bytes || actualTotalBytes + bytes.byteLength > MAX_EMAIL_ATTACHMENTS_BYTES) {
      skippedFilenames.push(row.filename);
      continue;
    }
    attachments.push({
      filename: row.filename,
      content: bytes,
      contentType: row.contentType,
    });
    actualTotalBytes += bytes.byteLength;
  }

  return { attachments, skippedFilenames };
}

async function recordNotificationLogs(entries: NotificationLogEntry[]): Promise<void> {
  if (entries.length === 0) {
    return;
  }
  await db.insert(notificationLog).values(
    entries.map((entry) => ({
      id: crypto.randomUUID(),
      userId: entry.userId,
      reminderId: entry.reminderId,
      alertId: entry.alertId,
      channel: entry.channel,
      mode: entry.mode,
      status: entry.status,
      recipient: entry.recipient,
      subject: entry.subject,
      bodyPreview: entry.bodyPreview,
    })),
  );
}

/** Dispatches up to 50 pending due reminder alerts (optionally scoped to one user) and records logs. */
export async function dispatchPendingDueAlerts(options?: {
  userId?: string;
  now?: Date;
}): Promise<{ processed: number; emailCount: number; pushCount: number }> {
  const now = options?.now ?? new Date();

  const whereClauses = [
    isNull(reminderAlert.sentAt),
    lte(reminderAlert.triggerAt, now),
    eq(reminder.status, "active"),
  ];
  if (options?.userId) {
    whereClauses.push(eq(reminder.userId, options.userId));
  }

  const rows = await db
    .select({
      alertId: reminderAlert.id,
      reminderId: reminder.id,
      userId: reminder.userId,
      userEmail: user.email,
      reminderTitle: reminder.title,
      reminderNotes: reminder.notes,
      dueAt: reminder.dueAt,
      alertLabel: reminderAlert.label,
      notifyEmail: reminder.notifyEmail,
      notifyPush: reminder.notifyPush,
    })
    .from(reminderAlert)
    .innerJoin(reminder, eq(reminderAlert.reminderId, reminder.id))
    .innerJoin(user, eq(reminder.userId, user.id))
    .where(and(...whereClauses))
    .orderBy(asc(reminderAlert.triggerAt))
    .limit(MAX_DUE_ALERTS_PER_RUN);

  if (rows.length === 0) {
    return { processed: 0, emailCount: 0, pushCount: 0 };
  }

  const userIds = Array.from(new Set(rows.map((r) => r.userId)));
  const emailReminderIds = Array.from(
    new Set(rows.filter((r) => r.notifyEmail).map((r) => r.reminderId)),
  );

  const [subs, attachmentRows] = await Promise.all([
    db
      .select({
        userId: pushSubscription.userId,
        endpoint: pushSubscription.endpoint,
      })
      .from(pushSubscription)
      .where(inArray(pushSubscription.userId, userIds)),
    emailReminderIds.length > 0
      ? db
          .select({
            reminderId: reminderAttachment.reminderId,
            storageKey: reminderAttachment.storageKey,
            filename: reminderAttachment.filename,
            contentType: reminderAttachment.contentType,
            sizeBytes: reminderAttachment.sizeBytes,
          })
          .from(reminderAttachment)
          .where(inArray(reminderAttachment.reminderId, emailReminderIds))
      : Promise.resolve([]),
  ]);

  const endpointsByUser = new Map<string, string[]>();
  for (const sub of subs) {
    const existing = endpointsByUser.get(sub.userId) ?? [];
    existing.push(sub.endpoint);
    endpointsByUser.set(sub.userId, existing);
  }

  const metaByReminder = new Map<string, AttachmentMetadataRow[]>();
  for (const att of attachmentRows) {
    const list = metaByReminder.get(att.reminderId) ?? [];
    list.push(att);
    metaByReminder.set(att.reminderId, list);
  }

  const batch: DueAlertRecord[] = rows.map((row) => {
    const attachmentMeta = metaByReminder.get(row.reminderId);
    return {
      ...row,
      pushEndpoints: endpointsByUser.get(row.userId) ?? [],
      ...(row.notifyEmail && attachmentMeta && attachmentMeta.length > 0
        ? { loadAttachments: () => loadEmailAttachments(attachmentMeta) }
        : {}),
    };
  });

  const summary = await dispatchDueAlertsBatch(
    batch,
    {
      appUrl: env.NEXT_PUBLIC_APP_URL,
      sendEmail: sendReminderEmail,
      sendPush: sendTickleWebPush,
      recordLogs: recordNotificationLogs,
      markAlertSent: async (alertId, sentAt) => {
        await db.update(reminderAlert).set({ sentAt }).where(eq(reminderAlert.id, alertId));
      },
    },
    now,
    DISPATCH_CONCURRENCY,
  );

  logger.info("reminders.due_alerts_dispatched", summary);
  return summary;
}

/** Sends an immediate test notification across enabled channels without mutating scheduled alerts. */
export async function dispatchTestNotificationForReminder(params: {
  userId: string;
  userEmail: string;
  reminderId: string;
}): Promise<{ emailCount: number; pushCount: number }> {
  const rows = await db
    .select({
      id: reminder.id,
      title: reminder.title,
      notes: reminder.notes,
      dueAt: reminder.dueAt,
      notifyEmail: reminder.notifyEmail,
      notifyPush: reminder.notifyPush,
    })
    .from(reminder)
    .where(and(eq(reminder.id, params.reminderId), eq(reminder.userId, params.userId)))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new Error("Reminder not found.");
  }

  const [subs, attachmentRows] = await Promise.all([
    db
      .select({ endpoint: pushSubscription.endpoint })
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, params.userId)),
    target.notifyEmail
      ? db
          .select({
            storageKey: reminderAttachment.storageKey,
            filename: reminderAttachment.filename,
            contentType: reminderAttachment.contentType,
            sizeBytes: reminderAttachment.sizeBytes,
          })
          .from(reminderAttachment)
          .where(eq(reminderAttachment.reminderId, target.id))
      : Promise.resolve([]),
  ]);

  return deliverReminderNotification(
    {
      alertId: null,
      reminderId: target.id,
      userId: params.userId,
      userEmail: params.userEmail,
      reminderTitle: target.title,
      reminderNotes: target.notes,
      dueAt: target.dueAt,
      alertLabel: "Test alert",
      notifyEmail: target.notifyEmail,
      notifyPush: target.notifyPush,
      pushEndpoints: subs.map((s) => s.endpoint),
      isTest: true,
      ...(target.notifyEmail && attachmentRows.length > 0
        ? { loadAttachments: () => loadEmailAttachments(attachmentRows) }
        : {}),
    },
    {
      appUrl: env.NEXT_PUBLIC_APP_URL,
      sendEmail: sendReminderEmail,
      sendPush: sendTickleWebPush,
      recordLogs: recordNotificationLogs,
    },
  );
}
