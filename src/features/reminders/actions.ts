"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { pushSubscription, reminder, reminderAlert, reminderAttachment } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { deleteAttachmentObject, putAttachmentObject } from "@/server/storage/attachments";

import { dispatchPendingDueAlerts, dispatchTestNotificationForReminder } from "./dispatch";
import { buildScheduledAlerts } from "./lib/alert-schedule";
import {
  buildSampleDocumentCardPngBytes,
  buildSamplePaymentSlipPdfBytes,
} from "./lib/sample-reminders";
import { type AlertOffsetInput, pushSubscriptionInputSchema, type ReminderKind } from "./schemas";
import {
  prepareReminderPlan,
  ReminderValidationError,
  validateAttachmentMetadata,
} from "./service";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Sign in to create reminders." };
    }

    const alertsRaw = String(formData.get("alertsJson") ?? "[]");
    const parsedAlerts = JSON.parse(alertsRaw) as AlertOffsetInput[];

    const plan = prepareReminderPlan({
      title: String(formData.get("title") ?? ""),
      notes: String(formData.get("notes") ?? ""),
      kind: String(formData.get("kind") ?? "deadline") as ReminderKind,
      dueDate: String(formData.get("dueDate") ?? ""),
      dueTime: String(formData.get("dueTime") ?? "09:00"),
      alerts: parsedAlerts,
      notifyEmail: formData.get("notifyEmail") === "true",
      notifyPush: formData.get("notifyPush") === "true",
    });

    const attachmentFile = formData.get("attachment");
    if (attachmentFile instanceof File && attachmentFile.size > 0) {
      validateAttachmentMetadata({
        filename: attachmentFile.name,
        contentType: attachmentFile.type,
        sizeBytes: attachmentFile.size,
      });
    }

    const reminderId = crypto.randomUUID();
    await db.insert(reminder).values({
      id: reminderId,
      userId: session.user.id,
      title: plan.title,
      notes: plan.notes,
      kind: plan.kind,
      dueAt: plan.dueAt,
      status: "active",
      notifyEmail: plan.notifyEmail,
      notifyPush: plan.notifyPush,
    });

    await db.insert(reminderAlert).values(
      plan.alerts.map((alert) => ({
        id: crypto.randomUUID(),
        reminderId,
        userId: session.user.id,
        offsetValue: alert.offsetValue,
        offsetUnit: alert.offsetUnit,
        label: alert.label,
        triggerAt: alert.triggerAt,
      })),
    );

    if (attachmentFile instanceof File && attachmentFile.size > 0) {
      const bytes = new Uint8Array(await attachmentFile.arrayBuffer());
      await saveAttachmentForReminder({
        userId: session.user.id,
        reminderId,
        filename: attachmentFile.name,
        contentType: attachmentFile.type,
        bytes,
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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const reminderId = String(formData.get("id") ?? "").trim();
    if (!reminderId) {
      return { ok: false, error: "Reminder not found." };
    }

    const existing = await db
      .select({ id: reminder.id })
      .from(reminder)
      .where(and(eq(reminder.id, reminderId), eq(reminder.userId, session.user.id)))
      .limit(1);

    if (!existing[0]) {
      return { ok: false, error: "Reminder not found." };
    }

    const alertsRaw = String(formData.get("alertsJson") ?? "[]");
    const parsedAlerts = JSON.parse(alertsRaw) as AlertOffsetInput[];

    const plan = prepareReminderPlan({
      title: String(formData.get("title") ?? ""),
      notes: String(formData.get("notes") ?? ""),
      kind: String(formData.get("kind") ?? "deadline") as ReminderKind,
      dueDate: String(formData.get("dueDate") ?? ""),
      dueTime: String(formData.get("dueTime") ?? "09:00"),
      alerts: parsedAlerts,
      notifyEmail: formData.get("notifyEmail") === "true",
      notifyPush: formData.get("notifyPush") === "true",
    });

    await db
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
      .where(and(eq(reminder.id, reminderId), eq(reminder.userId, session.user.id)));

    await db
      .delete(reminderAlert)
      .where(
        and(eq(reminderAlert.reminderId, reminderId), eq(reminderAlert.userId, session.user.id)),
      );

    await db.insert(reminderAlert).values(
      plan.alerts.map((alert) => ({
        id: crypto.randomUUID(),
        reminderId,
        userId: session.user.id,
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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    await db
      .update(reminder)
      .set({
        status: input.status,
        completedAt: input.status === "completed" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(reminder.id, input.id), eq(reminder.userId, session.user.id)));

    revalidatePath("/reminders");
    return { ok: true, data: { id: input.id } };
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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const attachments = await db
      .select({ storageKey: reminderAttachment.storageKey })
      .from(reminderAttachment)
      .where(
        and(
          eq(reminderAttachment.reminderId, input.id),
          eq(reminderAttachment.userId, session.user.id),
        ),
      );

    await Promise.all(attachments.map((att) => deleteAttachmentObject(att.storageKey)));

    await db
      .delete(reminder)
      .where(and(eq(reminder.id, input.id), eq(reminder.userId, session.user.id)));

    revalidatePath("/reminders");
    return { ok: true, data: { id: input.id } };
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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const reminderId = String(formData.get("reminderId") ?? "");
    const file = formData.get("file");
    if (!reminderId || !(file instanceof File)) {
      return { ok: false, error: "Select an image or PDF file to attach." };
    }

    const existing = await db
      .select({ id: reminder.id })
      .from(reminder)
      .where(and(eq(reminder.id, reminderId), eq(reminder.userId, session.user.id)))
      .limit(1);

    if (!existing[0]) {
      return { ok: false, error: "Reminder not found." };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveAttachmentForReminder({
      userId: session.user.id,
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

/** Deletes a single attachment from storage and the database. */
export async function deleteAttachmentAction(input: {
  id: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const existing = await db
      .select({
        id: reminderAttachment.id,
        storageKey: reminderAttachment.storageKey,
      })
      .from(reminderAttachment)
      .where(
        and(eq(reminderAttachment.id, input.id), eq(reminderAttachment.userId, session.user.id)),
      )
      .limit(1);

    const record = existing[0];
    if (!record) {
      return { ok: false, error: "Attachment not found." };
    }

    await deleteAttachmentObject(record.storageKey);
    await db
      .delete(reminderAttachment)
      .where(
        and(eq(reminderAttachment.id, input.id), eq(reminderAttachment.userId, session.user.id)),
      );

    revalidatePath("/reminders");
    return { ok: true, data: { id: input.id } };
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
}): Promise<ActionResult<{ saved: true }>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const parsed = pushSubscriptionInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Invalid push subscription details." };
    }

    await db
      .insert(pushSubscription)
      .values({
        id: crypto.randomUUID(),
        userId: session.user.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.p256dh,
        auth: parsed.data.auth,
        userAgent: input.userAgent?.slice(0, 240) ?? null,
      })
      .onConflictDoNothing({
        target: [pushSubscription.userId, pushSubscription.endpoint],
      });

    revalidatePath("/reminders");
    return { ok: true, data: { saved: true } };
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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const summary = await dispatchPendingDueAlerts({ userId: session.user.id });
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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const outcome = await dispatchTestNotificationForReminder({
      userId: session.user.id,
      userEmail: session.user.email,
      reminderId: input.reminderId,
    });
    revalidatePath("/reminders");
    return { ok: true, data: outcome };
  } catch (error) {
    logger.error("reminders.test_notification_failed", { error });
    return { ok: false, error: "Could not send test alert." };
  }
}

/** Seeds realistic deadline and one-off reminders with attached PDF and PNG documents. */
export async function loadSampleRemindersAction(): Promise<ActionResult<{ created: number }>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const now = new Date();
    const billDue = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
    const insuranceDue = new Date(now.getTime() + 42 * 24 * 60 * 60 * 1000);

    const passportId = crypto.randomUUID();
    const passportDue = new Date("2027-02-20T09:00:00.000Z");
    const passportAlerts = buildScheduledAlerts(passportDue, [
      { offsetValue: 2, offsetUnit: "months" },
      { offsetValue: 1, offsetUnit: "months" },
      { offsetValue: 2, offsetUnit: "weeks" },
    ]);

    await db.insert(reminder).values({
      id: passportId,
      userId: session.user.id,
      title: "Passport expiry renewal",
      notes: "Book biometric appointment at Zurich Passburo before winter travel.",
      kind: "deadline",
      dueAt: passportDue,
      status: "active",
      notifyEmail: true,
      notifyPush: true,
    });

    await db.insert(reminderAlert).values(
      passportAlerts.map((alert) => ({
        id: crypto.randomUUID(),
        reminderId: passportId,
        userId: session.user.id,
        offsetValue: alert.offsetValue,
        offsetUnit: alert.offsetUnit,
        label: alert.label,
        triggerAt: alert.triggerAt,
      })),
    );

    await saveAttachmentForReminder({
      userId: session.user.id,
      reminderId: passportId,
      filename: "passport-cover-scan.png",
      contentType: "image/png",
      bytes: buildSampleDocumentCardPngBytes(),
    });

    const billId = crypto.randomUUID();
    const billAlerts = buildScheduledAlerts(billDue, [{ offsetValue: 2, offsetUnit: "days" }]);

    await db.insert(reminder).values({
      id: billId,
      userId: session.user.id,
      title: "Pay EWZ electricity bill",
      notes: "CHF 112.00 · Swiss QR-bill reference attached.",
      kind: "one_off",
      dueAt: billDue,
      status: "active",
      notifyEmail: true,
      notifyPush: true,
    });

    await db.insert(reminderAlert).values(
      billAlerts.map((alert) => ({
        id: crypto.randomUUID(),
        reminderId: billId,
        userId: session.user.id,
        offsetValue: alert.offsetValue,
        offsetUnit: alert.offsetUnit,
        label: alert.label,
        triggerAt: alert.triggerAt,
      })),
    );

    await saveAttachmentForReminder({
      userId: session.user.id,
      reminderId: billId,
      filename: "ewz-electricity-payment-slip.pdf",
      contentType: "application/pdf",
      bytes: buildSamplePaymentSlipPdfBytes(),
    });

    const insuranceId = crypto.randomUUID();
    const insuranceAlerts = buildScheduledAlerts(insuranceDue, [
      { offsetValue: 1, offsetUnit: "months" },
      { offsetValue: 1, offsetUnit: "weeks" },
    ]);

    await db.insert(reminder).values({
      id: insuranceId,
      userId: session.user.id,
      title: "Health insurance deductible review",
      notes: "Compare annual franchise tiers before renewal cut-off.",
      kind: "deadline",
      dueAt: insuranceDue,
      status: "active",
      notifyEmail: true,
      notifyPush: true,
    });

    await db.insert(reminderAlert).values(
      insuranceAlerts.map((alert) => ({
        id: crypto.randomUUID(),
        reminderId: insuranceId,
        userId: session.user.id,
        offsetValue: alert.offsetValue,
        offsetUnit: alert.offsetUnit,
        label: alert.label,
        triggerAt: alert.triggerAt,
      })),
    );

    revalidatePath("/reminders");
    return { ok: true, data: { created: 3 } };
  } catch (error) {
    logger.error("reminders.sample_seed_failed", { error });
    return { ok: false, error: "Could not load sample reminders." };
  }
}
