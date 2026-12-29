"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { convertCents, DEFAULT_CURRENCY, normalizeCurrency } from "@/lib/currency";
import { getDictionary } from "@/lib/i18n";
import {
  type ActionResult,
  extractZodFieldErrors,
  errorText,
  requireActionSession,
} from "@/server/action-utils";
import { db } from "@/server/db";
import { expense, expenseImport, user } from "@/server/db/schema";
import {
  type FxSnapshot,
  resolveFxSnapshots,
  resolveSingleFxSnapshot,
} from "@/server/fx/frankfurter";
import { getServerLocale } from "@/server/i18n";
import { logger } from "@/server/logger";

import { MAX_STATEMENT_BYTES } from "./constants";
import { parseAmountCents } from "./lib/amount";
import {
  type CreateManualExpenseInput,
  createManualExpenseSchema,
  deleteExpenseSchema,
  importIdSchema,
  type UpdateExpenseInput,
  updateExpenseSchema,
} from "./schemas";
import { prepareStatementImport } from "./service";

export type { ActionResult };

export interface ImportOutcome {
  /** Lets the user undo this import. */
  importId: string;
  filename: string;
  fileType: "csv" | "pdf";
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  /** Left out because the amount is too large to store. */
  oversizedRows: number;
  latestMonth: string | null;
}

const INSERT_CHUNK_SIZE = 300;

async function getUserDefaultCurrency(userId: string): Promise<string> {
  const rows = await db
    .select({ defaultCurrency: user.defaultCurrency })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return normalizeCurrency(rows[0]?.defaultCurrency ?? DEFAULT_CURRENCY);
}

/** The schema's messages are error keys. Zod's own messages get the general one. */
async function translateFieldErrors(error: z.ZodError): Promise<Record<string, string>> {
  const { errors } = getDictionary(await getServerLocale());
  const messages: Partial<Record<string, string>> = errors;
  return Object.fromEntries(
    Object.entries(extractZodFieldErrors(error)).map(([field, key]) => [
      field,
      messages[key] ?? errors.checkExpense,
    ]),
  );
}

async function persistStatementImport(
  userId: string,
  filename: string,
  bytes: Uint8Array,
): Promise<ActionResult<ImportOutcome>> {
  const userDefaultCurrency = await getUserDefaultCurrency(userId);
  const { fileType, rows, oversizedRows } = await prepareStatementImport({
    userId,
    filename,
    bytes,
    defaultCurrency: userDefaultCurrency,
  });

  if (rows.length === 0) {
    logger.warn("expenses.import_empty", {
      userId,
      filename,
      fileType,
      oversizedRows,
    });
    return {
      ok: false,
      error: await errorText(oversizedRows > 0 ? "amountsTooLarge" : "noTransactions"),
    };
  }

  const snapshots = await resolveFxSnapshots(rows, userDefaultCurrency);
  const importId = crypto.randomUUID();

  const importValues = rows.map((row, index) => {
    const snapshot = snapshots[index];
    return {
      id: crypto.randomUUID(),
      userId,
      importId,
      occurredDate: row.occurredDate,
      monthKey: row.monthKey,
      merchant: row.merchant,
      description: row.description,
      category: row.category,
      amountCents: row.amountCents,
      currency: normalizeCurrency(row.currency),
      convertedAmountCents: snapshot?.convertedAmountCents ?? null,
      convertedCurrency: snapshot?.convertedCurrency ?? null,
      fxRate: snapshot?.fxRate ?? null,
      fxRateDate: snapshot?.fxRateDate ?? null,
      dedupeHash: row.dedupeHash,
      sourceLine: row.sourceLine ?? null,
    };
  });

  const rowChunks = Array.from(
    { length: Math.ceil(importValues.length / INSERT_CHUNK_SIZE) },
    (_, index) => importValues.slice(index * INSERT_CHUNK_SIZE, (index + 1) * INSERT_CHUNK_SIZE),
  );
  const ownsImport = and(eq(expenseImport.id, importId), eq(expenseImport.userId, userId));
  const linkedRows = sql`(select count(*)::int from ${expense} where ${expense.importId} = ${importId})`;

  // One batch is one Neon transaction, so a failed block leaves nothing behind.
  const results = await db.batch([
    db.insert(expenseImport).values({
      id: importId,
      userId,
      filename,
      fileType,
      totalRows: rows.length,
      insertedRows: 0,
      duplicateRows: 0,
    }),
    ...rowChunks.map((chunk) =>
      db
        .insert(expense)
        .values(chunk)
        .onConflictDoNothing({ target: [expense.userId, expense.dedupeHash] }),
    ),
    db
      .update(expenseImport)
      .set({ insertedRows: linkedRows, duplicateRows: sql`${rows.length}::int - ${linkedRows}` })
      .where(ownsImport)
      .returning({
        insertedRows: expenseImport.insertedRows,
        duplicateRows: expenseImport.duplicateRows,
      }),
  ]);
  // The counts come from the last statement; the batch type does not keep its position.
  const [counts] = results.at(-1) as { insertedRows: number; duplicateRows: number }[];
  if (!counts) {
    throw new Error("The import record was not saved.");
  }
  const { insertedRows, duplicateRows } = counts;

  const latestMonth =
    rows.map((row) => row.monthKey).toSorted((a, b) => b.localeCompare(a))[0] ?? null;

  logger.info("expenses.statement_imported", {
    userId,
    filename,
    fileType,
    totalRows: rows.length,
    insertedRows,
    duplicateRows,
    oversizedRows,
  });

  revalidatePath("/expenses");
  return {
    ok: true,
    data: {
      importId,
      filename,
      fileType,
      totalRows: rows.length,
      insertedRows,
      duplicateRows,
      oversizedRows,
      latestMonth,
    },
  };
}

/** Imports an uploaded CSV or PDF bank/card statement with duplicate protection. */
export async function importStatementAction(
  formData: FormData,
): Promise<ActionResult<ImportOutcome>> {
  try {
    const authResult = await requireActionSession("signInToImport");
    if (!authResult.ok) {
      return authResult;
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { ok: false, error: await errorText("chooseStatement") };
    }

    if (file.size === 0 || file.size > MAX_STATEMENT_BYTES) {
      return { ok: false, error: await errorText("statementSize") };
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".csv") && !lowerName.endsWith(".pdf") && !lowerName.endsWith(".txt")) {
      return { ok: false, error: await errorText("statementType") };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    return await persistStatementImport(authResult.session.user.id, file.name, bytes);
  } catch (error) {
    logger.error("expenses.import_failed", { error });
    return { ok: false, error: await errorText("importFailed") };
  }
}

/** Deletes a statement import and the expenses it added that are still there. */
export async function undoImportAction(input: {
  id: string;
}): Promise<ActionResult<{ deletedExpenses: number }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = importIdSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await errorText("importNotFound") };
    }
    const userId = authResult.session.user.id;
    const importId = parsed.data.id;

    // Expenses first: deleting the import record clears their `importId`.
    const [removedExpenses, removedImports] = await db.batch([
      db
        .delete(expense)
        .where(and(eq(expense.importId, importId), eq(expense.userId, userId)))
        .returning({ id: expense.id }),
      db
        .delete(expenseImport)
        .where(and(eq(expenseImport.id, importId), eq(expenseImport.userId, userId)))
        .returning({ id: expenseImport.id }),
    ]);
    if (removedImports.length === 0) {
      return { ok: false, error: await errorText("importNotFound") };
    }

    logger.info("expenses.import_undone", {
      userId,
      importId,
      deletedExpenses: removedExpenses.length,
    });
    revalidatePath("/expenses");
    return { ok: true, data: { deletedExpenses: removedExpenses.length } };
  } catch (error) {
    logger.error("expenses.import_undo_failed", { error });
    return { ok: false, error: await errorText("undoImportFailed") };
  }
}

/** Adds a single manual expense and stores its historical FX snapshot in the user's default currency. */
export async function createManualExpenseAction(
  input: CreateManualExpenseInput,
): Promise<ActionResult<{ id: string; monthKey: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = createManualExpenseSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors = await translateFieldErrors(parsed.error);
      const firstMessage = Object.values(fieldErrors)[0] ?? (await errorText("checkExpense"));
      return { ok: false, error: firstMessage, fieldErrors };
    }

    const parsedCents = parseAmountCents(parsed.data.amount);
    if (parsedCents === null) {
      const msg = await errorText("unclearAmount");
      return { ok: false, error: msg, fieldErrors: { amount: msg } };
    }

    const userId = authResult.session.user.id;
    const userDefaultCurrency = await getUserDefaultCurrency(userId);
    const expenseCurrency = normalizeCurrency(parsed.data.currency);
    const occurredDate = parsed.data.occurredDate;
    const monthKey = occurredDate.slice(0, 7);
    const merchant = parsed.data.merchant.trim();
    const description = parsed.data.description?.trim() || merchant;

    const fx = await resolveSingleFxSnapshot(
      { occurredDate, amountCents: parsedCents, currency: expenseCurrency },
      userDefaultCurrency,
    );

    const id = crypto.randomUUID();
    await db.insert(expense).values({
      id,
      userId,
      importId: null,
      occurredDate,
      monthKey,
      merchant,
      description,
      category: parsed.data.category,
      amountCents: parsedCents,
      currency: expenseCurrency,
      convertedAmountCents: fx.convertedAmountCents,
      convertedCurrency: fx.convertedCurrency,
      fxRate: fx.fxRate,
      fxRateDate: fx.fxRateDate,
      dedupeHash: `manual:${crypto.randomUUID()}`,
      sourceLine: null,
    });

    logger.info("expenses.manual_created", {
      userId,
      expenseId: id,
      currency: expenseCurrency,
      defaultCurrency: userDefaultCurrency,
    });

    revalidatePath("/expenses");
    return { ok: true, data: { id, monthKey } };
  } catch (error) {
    logger.error("expenses.manual_create_failed", { error });
    return { ok: false, error: await errorText("saveExpenseFailed") };
  }
}

/** Updates all editable fields of an existing expense and refreshes FX conversion when needed. */
export async function updateExpenseAction(
  input: UpdateExpenseInput,
): Promise<ActionResult<{ id: string; monthKey: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = updateExpenseSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors = await translateFieldErrors(parsed.error);
      const firstMessage = Object.values(fieldErrors)[0] ?? (await errorText("checkExpense"));
      return { ok: false, error: firstMessage, fieldErrors };
    }

    const parsedCents = parseAmountCents(parsed.data.amount);
    if (parsedCents === null) {
      const msg = await errorText("unclearAmount");
      return { ok: false, error: msg, fieldErrors: { amount: msg } };
    }

    const userId = authResult.session.user.id;
    const existingRows = await db
      .select({
        id: expense.id,
        occurredDate: expense.occurredDate,
        currency: expense.currency,
        convertedCurrency: expense.convertedCurrency,
        fxRate: expense.fxRate,
        fxRateDate: expense.fxRateDate,
      })
      .from(expense)
      .where(and(eq(expense.id, parsed.data.id), eq(expense.userId, userId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      return { ok: false, error: await errorText("expenseNotFound") };
    }

    const userDefaultCurrency = await getUserDefaultCurrency(userId);
    const expenseCurrency = normalizeCurrency(parsed.data.currency);
    const occurredDate = parsed.data.occurredDate;
    const monthKey = occurredDate.slice(0, 7);
    const merchant = parsed.data.merchant.trim();
    const description = parsed.data.description?.trim() || merchant;

    // The rate depends on the date and the currencies only. Keeping it when they stay the same
    // means that a rate outage cannot empty the conversion of an edited expense.
    const keepsRate =
      existing.occurredDate === occurredDate &&
      normalizeCurrency(existing.currency) === expenseCurrency &&
      existing.convertedCurrency === userDefaultCurrency;
    const reconvertedCents =
      keepsRate && existing.fxRate ? convertCents(parsedCents, existing.fxRate) : null;

    const fx: FxSnapshot =
      reconvertedCents === null
        ? await resolveSingleFxSnapshot(
            { occurredDate, amountCents: parsedCents, currency: expenseCurrency },
            userDefaultCurrency,
          )
        : {
            convertedAmountCents: reconvertedCents,
            convertedCurrency: existing.convertedCurrency,
            fxRate: existing.fxRate,
            fxRateDate: existing.fxRateDate,
          };

    await db
      .update(expense)
      .set({
        occurredDate,
        monthKey,
        merchant,
        description,
        category: parsed.data.category,
        amountCents: parsedCents,
        currency: expenseCurrency,
        convertedAmountCents: fx.convertedAmountCents,
        convertedCurrency: fx.convertedCurrency,
        fxRate: fx.fxRate,
        fxRateDate: fx.fxRateDate,
      })
      .where(and(eq(expense.id, parsed.data.id), eq(expense.userId, userId)));

    logger.info("expenses.updated", {
      userId,
      expenseId: parsed.data.id,
      currency: expenseCurrency,
      fxRefreshed: reconvertedCents === null,
    });

    revalidatePath("/expenses");
    return { ok: true, data: { id: parsed.data.id, monthKey } };
  } catch (error) {
    logger.error("expenses.update_failed", { error });
    return { ok: false, error: await errorText("updateExpenseFailed") };
  }
}

/** Deletes a single expense transaction owned by the signed-in user. */
export async function deleteExpenseAction(input: {
  id: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const authResult = await requireActionSession();
    if (!authResult.ok) {
      return authResult;
    }

    const parsed = deleteExpenseSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: await errorText("invalidExpenseId") };
    }

    await db
      .delete(expense)
      .where(and(eq(expense.id, parsed.data.id), eq(expense.userId, authResult.session.user.id)));

    revalidatePath("/expenses");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("expenses.delete_failed", { error });
    return { ok: false, error: await errorText("deleteExpenseFailed") };
  }
}
