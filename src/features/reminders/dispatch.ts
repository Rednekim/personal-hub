import { and, eq, inArray, isNull, lte } from "drizzle-orm";

import { db } from "@/server/db";
import {
  notificationLog,
  pushSubscription,
  reminder,
  reminderAlert,
  user,
} from "@/server/db/schema";
import { logger } from "@/server/logger";
import { sendReminderEmail } from "@/server/notifications/email";
import { sendTickleWebPush } from "@/server/notifications/web-push";

import { dispatchDueAlertsBatch, type DueAlertRecord } from "./service";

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

  const batch: DueAlertRecord[] = rows.map((row) => ({
    ...row,
    pushEndpoints: endpointsByUser.get(row.userId) ?? [],
  }));

  const summary = await dispatchDueAlertsBatch(
    batch,
    {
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
    const emailOutcome = await sendReminderEmail({
      to: params.userEmail,
      subject,
      text: bodyPreview,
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
