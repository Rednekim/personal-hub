"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { normalizeCurrency } from "@/lib/currency";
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
import {
  convertMinorUnits,
  getHistoricalRatesRange,
  resolveRateFromRange,
} from "@/server/fx/frankfurter";
import { logger } from "@/server/logger";
import { deleteAttachmentObject } from "@/server/storage/attachments";

import {
  type DeleteAccountInput,
  type UpdateDefaultCurrencyInput,
  updateDefaultCurrencySchema,
  type UserDataExport,
} from "./schemas";
import { AccountError, buildUserDataExport, deleteUserAccount } from "./service";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Exports the signed-in user's profile, expenses, reminders, and notification metadata as JSON. */
export async function exportUserData(): Promise<ActionResult<UserDataExport>> {
  try {
    const requestHeaders = await headers();
    const currentSession = await auth.api.getSession({
      headers: requestHeaders,
      query: { disableCookieCache: true },
    });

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

/** Updates the user's default currency and recalculates historical snapshots for all expenses. */
export async function updateDefaultCurrencyAction(
  input: UpdateDefaultCurrencyInput,
): Promise<ActionResult<{ defaultCurrency: string; updatedExpenses: number }>> {
  try {
    const requestHeaders = await headers();
    const currentSession = await auth.api.getSession({
      headers: requestHeaders,
      query: { disableCookieCache: true },
    });
    if (!currentSession) {
      return { ok: false, error: "Authentication required." };
    }

    const parsed = updateDefaultCurrencySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Invalid currency code." };
    }

    const targetCurrency = normalizeCurrency(parsed.data.currency);
    const userId = currentSession.user.id;

    const rows = await db
      .select({
        id: expense.id,
        occurredDate: expense.occurredDate,
        amountCents: expense.amountCents,
        currency: expense.currency,
      })
      .from(expense)
      .where(eq(expense.userId, userId));

    const foreignRows = rows.filter((row) => normalizeCurrency(row.currency) !== targetCurrency);
    const foreignCurrencies = Array.from(
      new Set(foreignRows.map((row) => normalizeCurrency(row.currency))),
    );

    const rangeMap =
      foreignRows.length > 0
        ? await (() => {
            const dates = foreignRows
              .map((row) => row.occurredDate)
              .toSorted((a, b) => a.localeCompare(b));
            const minDate = dates[0] ?? new Date().toISOString().slice(0, 10);
            const maxDate = dates[dates.length - 1] ?? minDate;
            return getHistoricalRatesRange(minDate, maxDate, foreignCurrencies, targetCurrency);
          })()
        : new Map();

    // Resolve all snapshots before mutating the database so a partial fetch failure never
    // leaves user.defaultCurrency out of sync with stored expense snapshots.
    const pendingUpdates: Array<{
      id: string;
      convertedAmountCents: number | null;
      convertedCurrency: string | null;
      fxRate: string | null;
      fxRateDate: string | null;
    }> = [];

    for (const row of rows) {
      const rowCurrency = normalizeCurrency(row.currency);
      if (rowCurrency === targetCurrency) {
        pendingUpdates.push({
          id: row.id,
          convertedAmountCents: row.amountCents,
          convertedCurrency: targetCurrency,
          fxRate: "1",
          fxRateDate: row.occurredDate,
        });
        continue;
      }

      const resolved = await resolveRateFromRange(
        rangeMap,
        row.occurredDate,
        rowCurrency,
        targetCurrency,
      );

      if (resolved) {
        const converted = convertMinorUnits(row.amountCents, resolved.rate);
        if (Number.isSafeInteger(converted) && converted <= 2_147_483_647) {
          pendingUpdates.push({
            id: row.id,
            convertedAmountCents: converted,
            convertedCurrency: targetCurrency,
            fxRate: resolved.rate,
            fxRateDate: resolved.effectiveDate,
          });
          continue;
        }
      }

      pendingUpdates.push({
        id: row.id,
        convertedAmountCents: null,
        convertedCurrency: null,
        fxRate: null,
        fxRateDate: null,
      });
    }

    const UPDATE_CONCURRENCY = 10;
    for (let i = 0; i < pendingUpdates.length; i += UPDATE_CONCURRENCY) {
      const chunk = pendingUpdates.slice(i, i + UPDATE_CONCURRENCY);
      await Promise.all(
        chunk.map((item) =>
          db
            .update(expense)
            .set({
              convertedAmountCents: item.convertedAmountCents,
              convertedCurrency: item.convertedCurrency,
              fxRate: item.fxRate,
              fxRateDate: item.fxRateDate,
            })
            .where(and(eq(expense.id, item.id), eq(expense.userId, userId))),
        ),
      );
    }

    // Update user.defaultCurrency last so it reflects completed recalculation.
    await db
      .update(user)
      .set({ defaultCurrency: targetCurrency, updatedAt: new Date() })
      .where(eq(user.id, userId));

    // Refresh Better Auth's signed session cookie cache so subsequent requests see the new currency.
    try {
      await auth.api.getSession({
        headers: requestHeaders,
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
    return { ok: false, error: "Could not update default currency." };
  }
}

/** Permanently deletes the signed-in user's account, attachment files, and cascading records. */
export async function deleteAccount(
  input: DeleteAccountInput,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const requestHeaders = await headers();
    const currentSession = await auth.api.getSession({
      headers: requestHeaders,
      query: { disableCookieCache: true },
    });

    const data = await deleteUserAccount(
      {
        performDelete: async (userId) => {
          const attachments = await db
            .select({ storageKey: reminderAttachment.storageKey })
            .from(reminderAttachment)
            .where(eq(reminderAttachment.userId, userId));

          await auth.api.deleteUser({
            body: {},
            headers: requestHeaders,
          });

          await Promise.all(attachments.map((att) => deleteAttachmentObject(att.storageKey)));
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
