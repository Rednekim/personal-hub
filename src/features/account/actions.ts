"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";

import { auth } from "@/server/auth";
import { db } from "@/server/db";
import {
  account,
  expense,
  notificationLog,
  reminder,
  reminderAttachment,
  session,
  user,
} from "@/server/db/schema";
import { logger } from "@/server/logger";
import { deleteAttachmentObject } from "@/server/storage/attachments";

import type { DeleteAccountInput, UserDataExport } from "./schemas";
import { AccountError, buildUserDataExport, deleteUserAccount } from "./service";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Exports the signed-in user's profile, expenses, reminders, and notification metadata as JSON. */
export async function exportUserData(): Promise<ActionResult<UserDataExport>> {
  try {
    const requestHeaders = await headers();
    const currentSession = await auth.api.getSession({ headers: requestHeaders });

    const data = await buildUserDataExport(
      {
        findUserById: async (userId) => {
          const rows = await db
            .select({
              id: user.id,
              name: user.name,
              email: user.email,
              emailVerified: user.emailVerified,
              image: user.image,
              createdAt: user.createdAt,
              updatedAt: user.updatedAt,
            })
            .from(user)
            .where(eq(user.id, userId))
            .limit(1);
          return rows[0] ?? null;
        },
        findAccountsByUserId: async (userId) =>
          db
            .select({
              providerId: account.providerId,
              accountId: account.accountId,
              createdAt: account.createdAt,
            })
            .from(account)
            .where(eq(account.userId, userId)),
        findSessionsByUserId: async (userId) =>
          db
            .select({
              id: session.id,
              createdAt: session.createdAt,
              expiresAt: session.expiresAt,
              userAgent: session.userAgent,
            })
            .from(session)
            .where(eq(session.userId, userId)),
        findExpensesByUserId: async (userId) =>
          db
            .select({
              id: expense.id,
              occurredDate: expense.occurredDate,
              merchant: expense.merchant,
              description: expense.description,
              category: expense.category,
              amountCents: expense.amountCents,
              currency: expense.currency,
              createdAt: expense.createdAt,
            })
            .from(expense)
            .where(eq(expense.userId, userId)),
        findRemindersByUserId: async (userId) =>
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
              createdAt: reminder.createdAt,
            })
            .from(reminder)
            .where(eq(reminder.userId, userId)),
        findNotificationLogsByUserId: async (userId) =>
          db
            .select({
              id: notificationLog.id,
              channel: notificationLog.channel,
              mode: notificationLog.mode,
              status: notificationLog.status,
              subject: notificationLog.subject,
              createdAt: notificationLog.createdAt,
            })
            .from(notificationLog)
            .where(eq(notificationLog.userId, userId)),
        logAudit: (event, context) => logger.info(event, context),
      },
      currentSession?.user.id,
    );

    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccountError) {
      return { ok: false, error: error.message };
    }
    logger.error("account.data_export_failed", { error });
    return { ok: false, error: "Could not export account data." };
  }
}

/** Permanently deletes the signed-in user's account, attachment files, and cascading records. */
export async function deleteAccount(
  input: DeleteAccountInput,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const requestHeaders = await headers();
    const currentSession = await auth.api.getSession({ headers: await headers() });

    const data = await deleteUserAccount(
      {
        performDelete: async (userId) => {
          const attachments = await db
            .select({ storageKey: reminderAttachment.storageKey })
            .from(reminderAttachment)
            .where(eq(reminderAttachment.userId, userId));

          await Promise.all(attachments.map((att) => deleteAttachmentObject(att.storageKey)));

          await auth.api.deleteUser({
            body: {},
            headers: requestHeaders,
          });
        },
        logAudit: (event, context) => logger.info(event, context),
      },
      currentSession?.user.id,
      input,
    );

    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccountError) {
      return { ok: false, error: error.message };
    }
    logger.error("account.delete_failed", { error });
    return { ok: false, error: "Could not delete account." };
  }
}
