"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { type ActionResult, requireActionSession } from "@/server/action-utils";
import { db } from "@/server/db";
import { pushSubscription, reminder, reminderAlert, reminderAttachment } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { deleteAttachmentObject, putAttachmentObject } from "@/server/storage/attachments";

import type { ReminderKind } from "./constants";
import { dispatchPendingDueAlerts, dispatchTestNotificationForReminder } from "./dispatch";
import {
  type AlertOffsetInput,
  attachmentIdSchema,
  pushSubscriptionInputSchema,
  reminderIdSchema,
  toggleReminderStatusSchema,
} from "./schemas";
import {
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
    throw new ReminderValidationError("Invalid alert schedule payload.");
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

async function saveAttachmentForReminder(params: {
  userId: string;
  reminderId: string;
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}): Promise<{ id: string; filename: string }> {
  const validated = validateAttachmentMetadata({
    filename: params.filename,
    contentType: params.contentType,
    sizeBytes: params.bytes.byteLength,
  });

  const attachmentId = crypto.randomUUID();
  const safeFilename = validated.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storageKey = `${params.userId}/${params.reminderId}/${attachmentId}-${safeFilename}`;

  await putAttachmentObject(storageKey, params.bytes, validated.contentType);

  await db.insert(reminderAttachment).values({
    id: attachmentId,
    reminderId: params.reminderId,
    userId: params.userId,
    storageKey,
    filename: validated.filename,
    contentType: validated.contentType,
    sizeBytes: validated.sizeBytes,
  });

  return { id: attachmentId, filename: validated.filename };
}

/** Creates a deadline or one-off reminder with scheduled alerts and optional initial attachment. */
export async function createReminderAction(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  try {
    const authResult = await requireActionSession("Sign in to create reminders.");
    if (!authResult.ok) {
      return authResult;
    }
    const userId = authResult.session.user.id;

    const plan = parseReminderFormData(formData);
    const reminderId = crypto.randomUUID();

    const attachmentFile = formData.get("attachment");
    let preparedAttachment: {
      id: string;
      storageKey: string;
      filename: string;
      contentType: string;
      sizeBytes: number;
      bytes: Uint8Array;
    } | null = null;

    if (attachmentFile instanceof File && attachmentFile.size > 0) {
      validateAttachmentMetadata({
        filename: attachmentFile.name,
        contentType: attachmentFile.type,
        sizeBytes: attachmentFile.size,
      });
      const bytes = new Uint8Array(await attachmentFile.arrayBuffer());
      const validated = validateAttachmentMetadata({
        filename: attachmentFile.name,
        contentType: attachmentFile.type,
        sizeBytes: bytes.byteLength,
      });
      const attachmentId = crypto.randomUUID();
      const safeFilename = validated.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
      preparedAttachment = {
        id: attachmentId,
        storageKey: `${userId}/${reminderId}/${attachmentId}-${safeFilename}`,
        filename: validated.filename,
        contentType: validated.contentType,
        sizeBytes: validated.sizeBytes,
        bytes,
      };
    }

    await db.insert(reminder).values({
      id: reminderId,
      userId,
      title: plan.title,
      notes: plan.notes,
      kind: plan.kind,
      dueAt: plan.dueAt,
      status: "active",
      notifyEmail: plan.notifyEmail,
      notifyPush: plan.notifyPush,
    });

    await Promise.all([
      db.insert(reminderAlert).values(
        plan.alerts.map((alert) => ({
          id: crypto.randomUUID(),
          reminderId,
          userId,
          offsetValue: alert.offsetValue,
          offsetUnit: alert.offsetUnit,
          label: alert.label,
          triggerAt: alert.triggerAt,
        })),
      ),
      preparedAttachment
        ? putAttachmentObject(
            preparedAttachment.storageKey,
            preparedAttachment.bytes,
            preparedAttachment.contentType,
          )
        : Promise.resolve(),
    ]);

    if (preparedAttachment) {
      await db.insert(reminderAttachment).values({
        id: preparedAttachment.id,
        reminderId,
        userId,
        storageKey: preparedAttachment.storageKey,
        filename: preparedAttachment.filename,
        contentType: preparedAttachment.contentType,
        sizeBytes: preparedAttachment.sizeBytes,
      });
    }

    revalidatePath("/reminders");
    return { ok: true, data: { id: reminderId } };
  } catch (error) {
    if (error instanceof ReminderValidationError) {
      return { ok: false, error: error.message };
    }
    logger.error("reminders.create_failed", { error });
    return { ok: false, error: "Could not save reminder." };
  }
}

/** Updates an existing reminder's metadata and replaces its scheduled alerts, keeping attachments intact. */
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
      return { ok: false, error: "Reminder not found." };
    }
    const reminderId = parsedId.data.id;

    const plan = parseReminderFormData(formData);

    const updated = await db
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
      .where(and(eq(reminder.id, reminderId), eq(reminder.userId, userId)))
      .returning({ id: reminder.id });

    if (!updated[0]) {
      return { ok: false, error: "Reminder not found." };
    }

    await db
      .delete(reminderAlert)
      .where(and(eq(reminderAlert.reminderId, reminderId), eq(reminderAlert.userId, userId)));

    await db.insert(reminderAlert).values(
      plan.alerts.map((alert) => ({
        id: crypto.randomUUID(),
        reminderId,
        userId,
        offsetValue: alert.offsetValue,
        offsetUnit: alert.offsetUnit,
        label: alert.label,
        triggerAt: alert.triggerAt,
      })),
    );

    revalidatePath("/reminders");
    return { ok: true, data: { id: reminderId } };
  } catch (error) {
    if (error instanceof ReminderValidationError) {
      return { ok: false, error: error.message };
    }
    logger.error("reminders.update_failed", { error });
    return { ok: false, error: "Could not update reminder." };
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
      return { ok: false, error: "Invalid reminder status update." };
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
    return { ok: false, error: "Could not update reminder status." };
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
      return { ok: false, error: "Invalid reminder ID." };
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

    await Promise.all(attachments.map((att) => deleteAttachmentObject(att.storageKey)));

    await db
      .delete(reminder)
      .where(and(eq(reminder.id, parsed.data.id), eq(reminder.userId, userId)));

    revalidatePath("/reminders");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("reminders.delete_failed", { error });
    return { ok: false, error: "Could not delete reminder." };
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
      return { ok: false, error: "Select an image or PDF file to attach." };
    }

    const userId = authResult.session.user.id;
    const reminderId = parsedId.data.id;

    const existing = await db
      .select({ id: reminder.id })
      .from(reminder)
      .where(and(eq(reminder.id, reminderId), eq(reminder.userId, userId)))
      .limit(1);

    if (!existing[0]) {
      return { ok: false, error: "Reminder not found." };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveAttachmentForReminder({
      userId,
      reminderId,
      filename: file.name,
      contentType: file.type,
      bytes,
    });

    revalidatePath("/reminders");
    return { ok: true, data: saved };
  } catch (error) {
    if (error instanceof ReminderValidationError) {
      return { ok: false, error: error.message };
    }
    logger.error("reminders.attachment_upload_failed", { error });
    return { ok: false, error: "Could not upload attachment." };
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
      return { ok: false, error: "Invalid attachment ID." };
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
      return { ok: false, error: "Attachment not found." };
    }

    await deleteAttachmentObject(record.storageKey);

    revalidatePath("/reminders");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("reminders.attachment_delete_failed", { error });
    return { ok: false, error: "Could not delete attachment." };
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
      return { ok: false, error: "Invalid push subscription details." };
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
    return { ok: false, error: "Could not save push subscription." };
  }
}

/** Dispatches any due alerts for the signed-in user immediately (local cron simulator). */
export async function dispatchDueRemindersAction(): Promise<
  ActionResult<{ processed: number; emailCount: number; pushCount: number }>
> {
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
    return { ok: false, error: "Could not dispatch due alerts." };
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
      return { ok: false, error: "Invalid reminder ID." };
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
    return { ok: false, error: "Could not send test alert." };
  }
}
