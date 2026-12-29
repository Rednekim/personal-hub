"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getDictionary } from "@/lib/i18n";
import { type ActionResult, errorText, requireActionSession } from "@/server/action-utils";
import { db } from "@/server/db";
import {
  pushSubscription,
  reminder,
  reminderAlert,
  reminderAttachment,
  user,
} from "@/server/db/schema";
import { getServerLocale } from "@/server/i18n";
import { logger } from "@/server/logger";
import { deleteAttachmentObject, putAttachmentObject } from "@/server/storage/attachments";

import { ATTACHMENT_EXTENSIONS, type ReminderKind } from "./constants";
import { dispatchPendingDueAlerts, dispatchTestNotificationForReminder } from "./dispatch";
import type { ScheduledAlertSpec } from "./lib/alert-schedule";
import {
  type AlertOffsetInput,
  attachmentIdSchema,
  pushSubscriptionInputSchema,
  reminderIdSchema,
  toggleReminderStatusSchema,
} from "./schemas";
import {
  diffAlertSchedule,
  type DispatchSummary,
  type PreparedReminderPlan,
  prepareReminderPlan,
  ReminderValidationError,
  validateAttachmentMetadata,
} from "./service";

export type { ActionResult };

function parseReminderFormData(formData: FormData): PreparedReminderPlan {
  const alertsRaw = String(formData.get("alertsJson") ?? "[]");
  let parsedAlerts: AlertOffsetInput[];
  try {
    parsedAlerts = JSON.parse(alertsRaw) as AlertOffsetInput[];
  } catch {
    throw new ReminderValidationError("invalidAlertSchedule");
  }

  return prepareReminderPlan({
    title: String(formData.get("title") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    kind: String(formData.get("kind") ?? "deadline") as ReminderKind,
    dueDate: String(formData.get("dueDate") ?? ""),
    dueTime: String(formData.get("dueTime") ?? "09:00"),
    alerts: parsedAlerts,
    notifyEmail: formData.get("notifyEmail") === "true",
    notifyPush: formData.get("notifyPush") === "true",
  });
}

/** Validates and stores a file, and returns its attachment row for the caller to insert. */
async function storeAttachment(userId: string, reminderId: string, file: File) {
  const validated = validateAttachmentMetadata({
    filename: file.name,
    contentType: file.type,
    sizeBytes: file.size,
  });
  const id = crypto.randomUUID();
  const storageKey = `${userId}/${reminderId}/${id}.${ATTACHMENT_EXTENSIONS[validated.contentType]}`;

  await putAttachmentObject(
    storageKey,
    new Uint8Array(await file.arrayBuffer()),
    validated.contentType,
  );

  return { id, reminderId, userId, storageKey, ...validated };
}

/** Deletes a stored file whose row is gone or was never saved. A leftover file is only logged. */
async function discardStoredFile(storageKey: string): Promise<void> {
  try {
    await deleteAttachmentObject(storageKey);
  } catch (error) {
    logger.error("reminders.attachment_file_delete_failed", { error, storageKey });
  }
}

function toAlertRows(reminderId: string, userId: string, alerts: ScheduledAlertSpec[]) {
  return alerts.map((alert) => ({ id: crypto.randomUUID(), reminderId, userId, ...alert }));
}

/** A reminder that is still ahead needs an alert that can still go out, or it stays silent. */
async function noUpcomingAlert(): Promise<{ ok: false; error: string }> {
  const t = getDictionary(await getServerLocale());
  return { ok: false, error: t.reminders.noUpcomingAlert };
}

function isTimeZone(value: string): boolean {
  try {
    // The constructor throws a RangeError for a zone it does not know.
    return Boolean(new Intl.DateTimeFormat("en", { timeZone: value }));
  } catch {
    return false;
  }
}

/**
 * Remembers the browser's timezone and the app language, which reminder emails are written in.
 * The reminder is already saved by now, so a failure here is only logged.
 */
async function saveDeliveryPreferences(userId: string, formData: FormData): Promise<void> {
  try {
    const locale = await getServerLocale();
    const sentZone = String(formData.get("timeZone") ?? "");
    const timeZone = isTimeZone(sentZone) ? sentZone : undefined;
    const changed = timeZone
      ? sql`(${user.locale} is distinct from ${locale} or ${user.timeZone} is distinct from ${timeZone})`
      : sql`${user.locale} is distinct from ${locale}`;
    await db
      .update(user)
      .set({ locale, timeZone })
      .where(and(eq(user.id, userId), changed));
  } catch (error) {
    logger.error("reminders.delivery_preferences_failed", { error });
  }
}

/** Creates a deadline or one-off reminder with scheduled alerts and optional initial attachment. */
export async function createReminderAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const authResult = await requireActionSession("signInToCreateReminders");
    if (!authResult.ok) {
      return authResult;
    }
    const userId = authResult.session.user.id;

    const plan = parseReminderFormData(formData);
    const reminderId = crypto.randomUUID();
    const now = new Date();
    const { added, remaining } = diffAlertSchedule([], plan.alerts, now);
    if (remaining === 0 && plan.dueAt > now) {
      return await noUpcomingAlert();
    }

    const file = formData.get("attachment");
    const attachment =
      file instanceof File && file.size > 0
        ? await storeAttachment(userId, reminderId, file)
        : null;

    // One batch is one Neon transaction, so a failed save leaves no half-created reminder.
    try {
      await db.batch([
        db.insert(reminder).values({
          id: reminderId,
          userId,
          title: plan.title,
          notes: plan.notes,
          kind: plan.kind,
          dueAt: plan.dueAt,
          status: "active",
          notifyEmail: plan.notifyEmail,
          notifyPush: plan.notifyPush,
        }),
        // Drizzle throws on an empty insert, here and in the update.
        ...(added.length > 0
          ? [db.insert(reminderAlert).values(toAlertRows(reminderId, userId, added))]
          : []),
        ...(attachment ? [db.insert(reminderAttachment).values(attachment)] : []),
      ]);
    } catch (error) {
      if (attachment) {
        await discardStoredFile(attachment.storageKey);
      }
      throw error;
    }

    await saveDeliveryPreferences(userId, formData);
    revalidatePath("/reminders");
    return { ok: true, data: { id: reminderId } };
  } catch (error) {
    if (error instanceof ReminderValidationError) {
      return { ok: false, error: await errorText(error.key) };
    }
    logger.error("reminders.create_failed", { error });
    return { ok: false, error: await errorText("saveReminderFailed") };
  }
}

/** Updates a reminder and its alert schedule. Unchanged alerts keep their sent state. */
export async function updateReminderAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }
    const userId = authResult.session.user.id;

    const parsedId = reminderIdSchema.safeParse({ id: String(formData.get("id") ?? "") });
    if (!parsedId.success) {
      return { ok: false, error: await errorText("reminderNotFound") };
    }
    const reminderId = parsedId.data.id;

    const plan = parseReminderFormData(formData);

    const ownsReminder = and(eq(reminder.id, reminderId), eq(reminder.userId, userId));
    // Must run before the batch: there the insert would run even if the update matched no row.
    const owned = await db.select({ id: reminder.id }).from(reminder).where(ownsReminder).limit(1);
    if (!owned[0]) {
      return { ok: false, error: await errorText("reminderNotFound") };
    }

    const current = await db
      .select({
        id: reminderAlert.id,
        offsetValue: reminderAlert.offsetValue,
        offsetUnit: reminderAlert.offsetUnit,
        triggerAt: reminderAlert.triggerAt,
      })
      .from(reminderAlert)
      .where(eq(reminderAlert.reminderId, reminderId));

    const now = new Date();
    const { removedIds, added, remaining } = diffAlertSchedule(current, plan.alerts, now);
    if (remaining === 0 && plan.dueAt > now) {
      return await noUpcomingAlert();
    }

    await db.batch([
      db
        .update(reminder)
        .set({
          title: plan.title,
          notes: plan.notes,
          kind: plan.kind,
          dueAt: plan.dueAt,
          notifyEmail: plan.notifyEmail,
          notifyPush: plan.notifyPush,
          updatedAt: new Date(),
        })
        .where(ownsReminder),
      ...(removedIds.length > 0
        ? [db.delete(reminderAlert).where(inArray(reminderAlert.id, removedIds))]
        : []),
      ...(added.length > 0
        ? [db.insert(reminderAlert).values(toAlertRows(reminderId, userId, added))]
        : []),
    ]);

    await saveDeliveryPreferences(userId, formData);
    revalidatePath("/reminders");
    return { ok: true, data: { id: reminderId } };
  } catch (error) {
    if (error instanceof ReminderValidationError) {
      return { ok: false, error: await errorText(error.key) };
    }
    logger.error("reminders.update_failed", { error });
    return { ok: false, error: await errorText("updateReminderFailed") };
  }
}

/** Toggles a reminder between active and completed. */
export async function toggleReminderStatusAction(input: {
  id: string;
  status: "active" | "completed";
}): Promise<ActionResult<{ id: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = toggleReminderStatusSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await errorText("invalidReminderStatus") };
    }

    await db
      .update(reminder)
      .set({
        status: parsed.data.status,
        completedAt: parsed.data.status === "completed" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(reminder.id, parsed.data.id), eq(reminder.userId, authResult.session.user.id)));

    revalidatePath("/reminders");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("reminders.toggle_failed", { error });
    return { ok: false, error: await errorText("reminderStatusFailed") };
  }
}

/** Deletes a reminder and purges any attached storage objects. */
export async function deleteReminderAction(input: {
  id: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = reminderIdSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await errorText("invalidReminderId") };
    }
    const userId = authResult.session.user.id;

    const attachments = await db
      .select({ storageKey: reminderAttachment.storageKey })
      .from(reminderAttachment)
      .where(
        and(
          eq(reminderAttachment.reminderId, parsed.data.id),
          eq(reminderAttachment.userId, userId),
        ),
      );

    await db
      .delete(reminder)
      .where(and(eq(reminder.id, parsed.data.id), eq(reminder.userId, userId)));

    await Promise.all(attachments.map((att) => discardStoredFile(att.storageKey)));

    revalidatePath("/reminders");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("reminders.delete_failed", { error });
    return { ok: false, error: await errorText("deleteReminderFailed") };
  }
}

/** Uploads an image or PDF attachment to an existing reminder. */
export async function uploadAttachmentAction(
  formData: FormData,
): Promise<ActionResult<{ id: string; filename: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsedId = reminderIdSchema.safeParse({ id: String(formData.get("reminderId") ?? "") });
    const file = formData.get("file");
    if (!parsedId.success || !(file instanceof File)) {
      return { ok: false, error: await errorText("chooseAttachment") };
    }

    const userId = authResult.session.user.id;
    const reminderId = parsedId.data.id;

    const existing = await db
      .select({ id: reminder.id })
      .from(reminder)
      .where(and(eq(reminder.id, reminderId), eq(reminder.userId, userId)))
      .limit(1);

    if (!existing[0]) {
      return { ok: false, error: await errorText("reminderNotFound") };
    }

    const attachment = await storeAttachment(userId, reminderId, file);
    try {
      await db.insert(reminderAttachment).values(attachment);
    } catch (error) {
      await discardStoredFile(attachment.storageKey);
      throw error;
    }

    revalidatePath("/reminders");
    return { ok: true, data: { id: attachment.id, filename: attachment.filename } };
  } catch (error) {
    if (error instanceof ReminderValidationError) {
      return { ok: false, error: await errorText(error.key) };
    }
    logger.error("reminders.attachment_upload_failed", { error });
    return { ok: false, error: await errorText("uploadAttachmentFailed") };
  }
}

/** Deletes a single attachment from the database and purges its storage object. */
export async function deleteAttachmentAction(input: {
  id: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = attachmentIdSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await errorText("invalidAttachmentId") };
    }

    const deleted = await db
      .delete(reminderAttachment)
      .where(
        and(
          eq(reminderAttachment.id, parsed.data.id),
          eq(reminderAttachment.userId, authResult.session.user.id),
        ),
      )
      .returning({ storageKey: reminderAttachment.storageKey });

    const record = deleted[0];
    if (!record) {
      return { ok: false, error: await errorText("attachmentNotFound") };
    }

    await discardStoredFile(record.storageKey);

    revalidatePath("/reminders");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("reminders.attachment_delete_failed", { error });
    return { ok: false, error: await errorText("deleteAttachmentFailed") };
  }
}

/** Saves a Web Push subscription (or local browser push preview token) for the signed-in user. */
export async function savePushSubscriptionAction(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}): Promise<ActionResult<{ saved: true; alreadyRegistered: boolean }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = pushSubscriptionInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await errorText("invalidPushSubscription") };
    }

    const inserted = await db
      .insert(pushSubscription)
      .values({
        id: crypto.randomUUID(),
        userId: authResult.session.user.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.p256dh,
        auth: parsed.data.auth,
        userAgent: input.userAgent?.slice(0, 240) ?? null,
      })
      .onConflictDoNothing({
        target: [pushSubscription.userId, pushSubscription.endpoint],
      })
      .returning({ id: pushSubscription.id });

    revalidatePath("/reminders");
    return { ok: true, data: { saved: true, alreadyRegistered: inserted.length === 0 } };
  } catch (error) {
    logger.error("reminders.push_subscribe_failed", { error });
    return { ok: false, error: await errorText("savePushFailed") };
  }
}

/** Dispatches any due alerts for the signed-in user immediately (local cron simulator). */
export async function dispatchDueRemindersAction(): Promise<ActionResult<DispatchSummary>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const summary = await dispatchPendingDueAlerts({ userId: authResult.session.user.id });
    revalidatePath("/reminders");
    return { ok: true, data: summary };
  } catch (error) {
    logger.error("reminders.dispatch_action_failed", { error });
    return { ok: false, error: await errorText("dispatchFailed") };
  }
}

/** Triggers an immediate test alert across enabled email and push channels. */
export async function sendTestNotificationAction(input: {
  reminderId: string;
}): Promise<ActionResult<{ emailCount: number; pushCount: number }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = reminderIdSchema.safeParse({ id: input.reminderId });
    if (!parsed.success) {
      return { ok: false, error: await errorText("invalidReminderId") };
    }

    const outcome = await dispatchTestNotificationForReminder({
      userId: authResult.session.user.id,
      userEmail: authResult.session.user.email,
      reminderId: parsed.data.id,
    });
    revalidatePath("/reminders");
    return { ok: true, data: outcome };
  } catch (error) {
    logger.error("reminders.test_notification_failed", { error });
    return { ok: false, error: await errorText("testAlertFailed") };
  }
}
