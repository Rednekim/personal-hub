"use server";

import { APIError } from "better-auth/api";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { normalizeCurrency } from "@/lib/currency";
import { type ActionResult, errorText, requireActionSession } from "@/server/action-utils";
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
import { resolveFxSnapshots } from "@/server/fx/frankfurter";
import { logger } from "@/server/logger";
import { deleteAttachmentObject } from "@/server/storage/attachments";

import {
  type DeleteAccountInput,
  type UpdateDefaultCurrencyInput,
  updateDefaultCurrencySchema,
  type UserDataExport,
} from "./schemas";
import { AccountError, buildUserDataExport, deleteUserAccount } from "./service";

export type { ActionResult };

const BULK_UPDATE_CHUNK_SIZE = 200;

/** Exports the signed-in user's profile, expenses, reminders, and notification metadata as JSON. */
export async function exportUserData(): Promise<ActionResult<UserDataExport>> {
  try {
    const authResult = await requireActionSession({
      disableCookieCache: true,
      unauthenticatedError: "signInToExport",
    });
    if (!authResult.ok) {
      return authResult;
    }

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
              defaultCurrency: user.defaultCurrency,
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
              convertedAmountCents: expense.convertedAmountCents,
              convertedCurrency: expense.convertedCurrency,
              fxRate: expense.fxRate,
              fxRateDate: expense.fxRateDate,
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
      authResult.session.user.id,
    );

    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccountError) {
      const key = error.code === "NOT_FOUND" ? "accountNotFound" : "signInToExport";
      return { ok: false, error: await errorText(key) };
    }
    logger.error("account.data_export_failed", { error });
    return { ok: false, error: await errorText("exportFailed") };
  }
}

/** Updates the user's default currency and recalculates historical snapshots for all expenses. */
export async function updateDefaultCurrencyAction(
  input: UpdateDefaultCurrencyInput,
): Promise<ActionResult<{ defaultCurrency: string; updatedExpenses: number }>> {
  try {
    const authResult = await requireActionSession({ disableCookieCache: true });
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = updateDefaultCurrencySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await errorText("invalidCurrency") };
    }

    const targetCurrency = normalizeCurrency(parsed.data.currency);
    const userId = authResult.session.user.id;

    const rows = await db
      .select({
        id: expense.id,
        occurredDate: expense.occurredDate,
        amountCents: expense.amountCents,
        currency: expense.currency,
      })
      .from(expense)
      .where(eq(expense.userId, userId));

    // Stop before any write when rates could not be loaded. Otherwise one outage would empty
    // every conversion and still save the new currency.
    const failedCurrencies: string[] = [];
    const snapshots = await resolveFxSnapshots(rows, targetCurrency, {
      onRequestFailed: (currency) => failedCurrencies.push(currency),
    });
    if (failedCurrencies.length > 0) {
      return { ok: false, error: await errorText("currencyRatesUnavailable") };
    }

    const pendingUpdates = rows.map((row, index) => {
      const snapshot = snapshots[index];
      return {
        id: row.id,
        convertedAmountCents: snapshot?.convertedAmountCents ?? null,
        convertedCurrency: snapshot?.convertedCurrency ?? null,
        fxRate: snapshot?.fxRate ?? null,
        fxRateDate: snapshot?.fxRateDate ?? null,
      };
    });

    const snapshotUpdates = Array.from(
      { length: Math.ceil(pendingUpdates.length / BULK_UPDATE_CHUNK_SIZE) },
      (_, index) => {
        const chunk = pendingUpdates.slice(
          index * BULK_UPDATE_CHUNK_SIZE,
          (index + 1) * BULK_UPDATE_CHUNK_SIZE,
        );
        const valuesSql = sql.join(
          chunk.map(
            (item) =>
              sql`(${item.id}::text, ${item.convertedAmountCents}::integer, ${item.convertedCurrency}::text, ${item.fxRate}::text, ${item.fxRateDate}::text)`,
          ),
          sql`, `,
        );

        return db.execute(sql`
          UPDATE expense AS e
          SET
            converted_amount_cents = v.converted_amount_cents,
            converted_currency = v.converted_currency,
            fx_rate = v.fx_rate,
            fx_rate_date = v.fx_rate_date
          FROM (VALUES ${valuesSql})
            AS v(id, converted_amount_cents, converted_currency, fx_rate, fx_rate_date)
          WHERE e.id = v.id AND e.user_id = ${userId}
        `);
      },
    );

    // One batch is one Neon transaction, so the currency and the amounts change together.
    // The `user` update is first because the batch type needs a fixed first item.
    await db.batch([
      db
        .update(user)
        .set({ defaultCurrency: targetCurrency, updatedAt: new Date() })
        .where(eq(user.id, userId)),
      ...snapshotUpdates,
    ]);

    // Refresh Better Auth's signed session cookie cache so subsequent requests see the new currency.
    try {
      await auth.api.getSession({
        headers: authResult.headers,
        query: { disableCookieCache: true },
      });
    } catch (refreshError) {
      logger.warn("account.session_cache_refresh_failed", { userId, error: refreshError });
    }

    const updatedExpenses = pendingUpdates.length;

    logger.info("account.currency_updated", {
      userId,
      defaultCurrency: targetCurrency,
      updatedExpenses,
    });

    revalidatePath("/account");
    revalidatePath("/expenses");
    return { ok: true, data: { defaultCurrency: targetCurrency, updatedExpenses } };
  } catch (error) {
    logger.error("account.currency_update_failed", { error });
    return { ok: false, error: await errorText("currencyFailed") };
  }
}

/** Permanently deletes the signed-in user's account, attachment files, and cascading records. */
export async function deleteAccount(
  input: DeleteAccountInput,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const authResult = await requireActionSession({
      disableCookieCache: true,
      unauthenticatedError: "signInToDelete",
    });
    if (!authResult.ok) {
      return authResult;
    }

    const data = await deleteUserAccount(
      {
        performDelete: async (userId) => {
          const attachments = await db
            .select({ storageKey: reminderAttachment.storageKey })
            .from(reminderAttachment)
            .where(eq(reminderAttachment.userId, userId));

          await auth.api.deleteUser({
            body: {},
            headers: authResult.headers,
          });

          await Promise.all(attachments.map((att) => deleteAttachmentObject(att.storageKey)));
        },
        logAudit: (event, context) => logger.info(event, context),
      },
      authResult.session.user.id,
      input,
    );

    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccountError) {
      const key = error.code === "INVALID_CONFIRMATION" ? "confirmationMismatch" : "signInToDelete";
      return { ok: false, error: await errorText(key) };
    }
    // Better Auth deletes a passwordless request only from a session younger than a day.
    if (error instanceof APIError && error.body?.code === "SESSION_EXPIRED") {
      return {
        ok: false,
        error: await errorText("deleteNeedsSignIn"),
        code: "SESSION_NOT_FRESH",
      };
    }
    logger.error("account.delete_failed", { error });
    return { ok: false, error: await errorText("deleteAccountFailed") };
  }
}
