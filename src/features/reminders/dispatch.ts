import { and, eq, inArray, isNull, lte } from "drizzle-orm";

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
import { renderReminderEmail } from "@/server/notifications/reminder-email-template";
import { sendTickleWebPush } from "@/server/notifications/web-push";
import { getAttachmentObject } from "@/server/storage/attachments";

import { dispatchDueAlertsBatch, type DueAlertRecord } from "./service";

/** Cap total raw email attachment bytes to stay well below Resend's 40 MB encoded limit and Worker memory. */
export const MAX_EMAIL_ATTACHMENTS_BYTES = 15 * 1024 * 1024;

interface AttachmentMetadataRow {
  storageKey: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

/** Loads attachment binaries from R2/local storage up to the per-email byte cap. */
export async function loadEmailAttachments(rows: AttachmentMetadataRow[]): Promise<{
  attachments: EmailAttachment[];
  skippedFilenames: string[];
}> {
  const attachments: EmailAttachment[] = [];
  const skippedFilenames: string[] = [];
  let totalBytes = 0;

  for (const row of rows) {
    if (totalBytes + row.sizeBytes > MAX_EMAIL_ATTACHMENTS_BYTES) {
      skippedFilenames.push(row.filename);
      continue;
    }

    const bytes = await getAttachmentObject(row.storageKey);
    if (!bytes || totalBytes + bytes.byteLength > MAX_EMAIL_ATTACHMENTS_BYTES) {
      skippedFilenames.push(row.filename);
      continue;
    }

    attachments.push({
      filename: row.filename,
      content: bytes,
      contentType: row.contentType,
    });
    totalBytes += bytes.byteLength;
  }

  return { attachments, skippedFilenames };
}

/** Dispatches all pending due reminder alerts (optionally scoped to one user) and records logs. */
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
    .where(and(...whereClauses));

  if (rows.length === 0) {
    return { processed: 0, emailCount: 0, pushCount: 0 };
  }

  const userIds = Array.from(new Set(rows.map((r) => r.userId)));
  const subs = await db
    .select({
      userId: pushSubscription.userId,
      endpoint: pushSubscription.endpoint,
    })
    .from(pushSubscription)
    .where(inArray(pushSubscription.userId, userIds));

  const endpointsByUser = new Map<string, string[]>();
  for (const sub of subs) {
    const existing = endpointsByUser.get(sub.userId) ?? [];
    existing.push(sub.endpoint);
    endpointsByUser.set(sub.userId, existing);
  }

  const emailReminderIds = Array.from(
    new Set(rows.filter((r) => r.notifyEmail).map((r) => r.reminderId)),
  );
  const loadedAttachmentsByReminder = new Map<
    string,
    { attachments: EmailAttachment[]; skippedFilenames: string[] }
  >();

  if (emailReminderIds.length > 0) {
    const attachmentRows = await db
      .select({
        reminderId: reminderAttachment.reminderId,
        storageKey: reminderAttachment.storageKey,
        filename: reminderAttachment.filename,
        contentType: reminderAttachment.contentType,
        sizeBytes: reminderAttachment.sizeBytes,
      })
      .from(reminderAttachment)
      .where(inArray(reminderAttachment.reminderId, emailReminderIds));

    const metaByReminder = new Map<string, AttachmentMetadataRow[]>();
    for (const att of attachmentRows) {
      const list = metaByReminder.get(att.reminderId) ?? [];
      list.push(att);
      metaByReminder.set(att.reminderId, list);
    }

    for (const [reminderId, metaList] of metaByReminder) {
      loadedAttachmentsByReminder.set(reminderId, await loadEmailAttachments(metaList));
    }
  }

  const batch: DueAlertRecord[] = rows.map((row) => {
    const loaded = loadedAttachmentsByReminder.get(row.reminderId);
    return {
      ...row,
      pushEndpoints: endpointsByUser.get(row.userId) ?? [],
      attachments: loaded?.attachments,
      skippedAttachmentNames: loaded?.skippedFilenames,
    };
  });

  const summary = await dispatchDueAlertsBatch(
    batch,
    {
      appUrl: env.NEXT_PUBLIC_APP_URL,
      sendEmail: sendReminderEmail,
      sendPush: sendTickleWebPush,
      recordLog: async (entry) => {
        await db.insert(notificationLog).values({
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
        });
      },
      markAlertSent: async (alertId, sentAt) => {
        await db.update(reminderAlert).set({ sentAt }).where(eq(reminderAlert.id, alertId));
      },
    },
    now,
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
    .select()
    .from(reminder)
    .where(and(eq(reminder.id, params.reminderId), eq(reminder.userId, params.userId)))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new Error("Reminder not found.");
  }

  const subs = await db
    .select({ endpoint: pushSubscription.endpoint })
    .from(pushSubscription)
    .where(eq(pushSubscription.userId, params.userId));

  const dueIso = target.dueAt.toISOString().slice(0, 10);
  const subject = `Test alert: ${target.title}`;
  const bodyPreview = `Test delivery for "${target.title}" due ${dueIso}.${
    target.notes ? ` ${target.notes}` : ""
  }`;

  let emailCount = 0;
  let pushCount = 0;

  if (target.notifyEmail) {
    const attachmentRows = await db
      .select({
        storageKey: reminderAttachment.storageKey,
        filename: reminderAttachment.filename,
        contentType: reminderAttachment.contentType,
        sizeBytes: reminderAttachment.sizeBytes,
      })
      .from(reminderAttachment)
      .where(eq(reminderAttachment.reminderId, target.id));

    const { attachments, skippedFilenames } = await loadEmailAttachments(attachmentRows);
    const rendered = renderReminderEmail({
      title: target.title,
      dueDate: dueIso,
      alertLabel: "Test alert",
      notes: target.notes,
      appUrl: env.NEXT_PUBLIC_APP_URL,
      isTest: true,
      attachedFilenames: attachments.map((attachment) => attachment.filename),
      skippedFilenames,
    });

    const emailOutcome = await sendReminderEmail({
      to: params.userEmail,
      subject,
      text: rendered.text,
      html: rendered.html,
      attachments,
    });
    await db.insert(notificationLog).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      reminderId: target.id,
      alertId: null,
      channel: "email",
      mode: emailOutcome.mode,
      status: emailOutcome.status,
      recipient: params.userEmail,
      subject,
      bodyPreview,
    });
    emailCount += 1;
  }

  if (target.notifyPush) {
    const endpoints =
      subs.length > 0 ? subs.map((s) => s.endpoint) : ["in-app://browser-push-preview"];
    for (const endpoint of endpoints) {
      const isSynthetic = endpoint.startsWith("in-app://");
      const pushOutcome = isSynthetic
        ? { mode: "preview" as const, status: "logged" as const }
        : await sendTickleWebPush(endpoint);
      await db.insert(notificationLog).values({
        id: crypto.randomUUID(),
        userId: params.userId,
        reminderId: target.id,
        alertId: null,
        channel: "push",
        mode: pushOutcome.mode,
        status: pushOutcome.status,
        recipient: isSynthetic ? "Browser push preview" : new URL(endpoint).host,
        subject,
        bodyPreview,
      });
      pushCount += 1;
    }
  }

  return { emailCount, pushCount };
}
