import { and, asc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";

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

import { isAlertOffsetUnit } from "./constants";
import {
  deliverReminderNotification,
  deviceEndpoints,
  dispatchDueAlertsBatch,
  type DispatchSummary,
  type DueAlertRecord,
  type NotificationLogEntry,
} from "./service";

/** Cap total raw email attachment bytes to stay well below Resend's 40 MB encoded limit and Worker memory. */
export const MAX_EMAIL_ATTACHMENTS_BYTES = 15 * 1024 * 1024;

/** Maximum due alerts per cron tick, within Worker CPU and memory budgets. */
export const MAX_DUE_ALERTS_PER_RUN = 10;

/** Maximum concurrent reminder deliveries in flight at once. */
export const DISPATCH_CONCURRENCY = 2;

/**
 * Cloudflare Free allows 50 external requests per run. The rest of that is left for the
 * session and page render when the run comes from the "Send due alerts now" button.
 */
const REQUEST_BUDGET_PER_RUN = 40;

/** Four reads and one delete of gone devices. */
const FIXED_REQUESTS_PER_RUN = 5;

/** An alert with a failed attempt this recent waits, so it cannot crowd out newer ones. */
const RETRY_DELAY_MS = 60 * 60 * 1000;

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

  const fetched = await Promise.all(
    eligibleRows.map((row) =>
      getAttachmentObject(row.storageKey).catch((error: unknown) => {
        logger.warn("reminders.attachment_load_failed", { error });
        return null;
      }),
    ),
  );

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

function insertNotificationLogs(entries: NotificationLogEntry[]) {
  return db
    .insert(notificationLog)
    .values(entries.map((entry) => ({ id: crypto.randomUUID(), ...entry })));
}

/** Writes an alert's log rows and, when it is finished, its sentAt in one transaction. */
async function saveAlertOutcome(
  alertId: string,
  logs: NotificationLogEntry[],
  sentAt: Date | null,
): Promise<void> {
  const [first, ...rest] = [
    ...(logs.length > 0 ? [insertNotificationLogs(logs)] : []),
    ...(sentAt
      ? [db.update(reminderAlert).set({ sentAt }).where(eq(reminderAlert.id, alertId))]
      : []),
  ];
  if (first) {
    await db.batch([first, ...rest]);
  }
}

async function removeGoneSubscriptions(endpoints: string[]): Promise<void> {
  if (endpoints.length === 0) {
    return;
  }
  try {
    await db.delete(pushSubscription).where(inArray(pushSubscription.endpoint, endpoints));
  } catch (error) {
    logger.error("reminders.push_cleanup_failed", { error });
  }
}

/** Takes alerts in order while the run stays within its request budget, and at least one. */
function takeWithinBudget(alerts: DueAlertRecord[]): DueAlertRecord[] {
  let requests = FIXED_REQUESTS_PER_RUN;
  const taken: DueAlertRecord[] = [];
  for (const alert of alerts) {
    const email = alert.notifyEmail ? 1 : 0;
    const pushes = alert.notifyPush ? deviceEndpoints(alert.pushEndpoints).length : 0;
    requests += email + pushes + 1;
    if (taken.length > 0 && requests > REQUEST_BUDGET_PER_RUN) {
      break;
    }
    taken.push(alert);
  }
  return taken;
}

/** Dispatches pending due reminder alerts (optionally scoped to one user) and records logs. */
export async function dispatchPendingDueAlerts(options?: {
  userId?: string;
  now?: Date;
}): Promise<DispatchSummary> {
  const now = options?.now ?? new Date();

  const recentFailure = sql`not exists (select 1 from ${notificationLog} where ${and(
    eq(notificationLog.alertId, reminderAlert.id),
    eq(notificationLog.status, "failed"),
    gt(notificationLog.createdAt, new Date(now.getTime() - RETRY_DELAY_MS)),
  )})`;
  const whereClauses = [
    isNull(reminderAlert.sentAt),
    lte(reminderAlert.triggerAt, now),
    eq(reminder.status, "active"),
    recentFailure,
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
      offsetValue: reminderAlert.offsetValue,
      offsetUnit: reminderAlert.offsetUnit,
      timeZone: user.timeZone,
      locale: user.locale,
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
    return { processed: 0, failed: 0, emailCount: 0, pushCount: 0 };
  }

  const userIds = Array.from(new Set(rows.map((r) => r.userId)));
  const alertIds = rows.map((r) => r.alertId);
  const emailReminderIds = Array.from(
    new Set(rows.filter((r) => r.notifyEmail).map((r) => r.reminderId)),
  );

  const [subs, attachmentRows, historyRows] = await Promise.all([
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
    db
      .select({
        alertId: notificationLog.alertId,
        channel: notificationLog.channel,
        status: notificationLog.status,
        createdAt: notificationLog.createdAt,
      })
      .from(notificationLog)
      .where(inArray(notificationLog.alertId, alertIds)),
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

  // A channel that already went out on an earlier run is not sent again.
  const delivered = new Set<string>();
  const firstFailedAt = new Map<string | null, Date>();
  for (const row of historyRows) {
    if (row.status !== "failed") {
      delivered.add(`${row.alertId}:${row.channel}`);
    } else if (row.createdAt < (firstFailedAt.get(row.alertId) ?? now)) {
      firstFailedAt.set(row.alertId, row.createdAt);
    }
  }
  const candidates: DueAlertRecord[] = rows.map(({ offsetValue, offsetUnit, ...row }) => {
    const attachmentMeta = metaByReminder.get(row.reminderId);
    return {
      ...row,
      alert: { offsetValue, offsetUnit: isAlertOffsetUnit(offsetUnit) ? offsetUnit : "days" },
      firstFailedAt: firstFailedAt.get(row.alertId),
      notifyEmail: row.notifyEmail && !delivered.has(`${row.alertId}:email`),
      notifyPush: row.notifyPush && !delivered.has(`${row.alertId}:push`),
      pushEndpoints: endpointsByUser.get(row.userId) ?? [],
      ...(attachmentMeta ? { loadAttachments: () => loadEmailAttachments(attachmentMeta) } : {}),
    };
  });

  const { goneEndpoints, ...summary } = await dispatchDueAlertsBatch(
    takeWithinBudget(candidates),
    {
      appUrl: env.NEXT_PUBLIC_APP_URL,
      sendEmail: sendReminderEmail,
      sendPush: sendTickleWebPush,
      saveOutcome: saveAlertOutcome,
    },
    now,
    DISPATCH_CONCURRENCY,
  );
  await removeGoneSubscriptions(goneEndpoints);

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
      timeZone: user.timeZone,
      locale: user.locale,
    })
    .from(reminder)
    .innerJoin(user, eq(reminder.userId, user.id))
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

  const { logs, goneEndpoints, emailCount, pushCount } = await deliverReminderNotification(
    {
      alertId: null,
      reminderId: target.id,
      userId: params.userId,
      userEmail: params.userEmail,
      reminderTitle: target.title,
      reminderNotes: target.notes,
      dueAt: target.dueAt,
      alert: null,
      timeZone: target.timeZone,
      locale: target.locale,
      notifyEmail: target.notifyEmail,
      notifyPush: target.notifyPush,
      pushEndpoints: subs.map((s) => s.endpoint),
      ...(attachmentRows.length > 0
        ? { loadAttachments: () => loadEmailAttachments(attachmentRows) }
        : {}),
    },
    {
      appUrl: env.NEXT_PUBLIC_APP_URL,
      sendEmail: sendReminderEmail,
      sendPush: sendTickleWebPush,
    },
  );
  if (logs.length > 0) {
    await insertNotificationLogs(logs);
  }
  await removeGoneSubscriptions(goneEndpoints);

  return { emailCount, pushCount };
}
