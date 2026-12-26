"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { DEFAULT_CURRENCY, normalizeCurrency } from "@/lib/currency";
import { env } from "@/lib/env";
import {
  type ActionResult,
  extractZodFieldErrors,
  requireActionSession,
} from "@/server/action-utils";
import { db } from "@/server/db";
import { expense, expenseImport, user } from "@/server/db/schema";
import {
  type FxSnapshot,
  MAX_SAFE_INT32_CENTS,
  resolveFxSnapshots,
  resolveSingleFxSnapshot,
} from "@/server/fx/frankfurter";
import { logger } from "@/server/logger";

import {
  type CreateManualExpenseInput,
  createManualExpenseSchema,
  deleteExpenseSchema,
  type UpdateExpenseInput,
  updateExpenseSchema,
} from "./schemas";
import { prepareStatementImport } from "./service";

export type { ActionResult };

export interface ImportOutcome {
  filename: string;
  fileType: "csv" | "pdf";
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  latestMonth: string | null;
}

const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
const INSERT_CHUNK_SIZE = 300;

/** Parses a single manual amount string strictly, rejecting ambiguous multi-separator inputs. */
function parseStrictAmountCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/['\u2019\s]/g, "");
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const normalized = cleaned.replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_SAFE_INT32_CENTS ? cents : null;
}

async function getUserDefaultCurrency(userId: string): Promise<string> {
  const rows = await db
    .select({ defaultCurrency: user.defaultCurrency })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return normalizeCurrency(rows[0]?.defaultCurrency ?? DEFAULT_CURRENCY);
}

async function persistStatementImport(
  userId: string,
  filename: string,
  bytes: Uint8Array,
): Promise<ActionResult<ImportOutcome>> {
  const userDefaultCurrency = await getUserDefaultCurrency(userId);
  const { fileType, rows } = await prepareStatementImport({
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
      aiParserConfigured: Boolean(env.AI_PARSER_API_KEY),
    });
    return {
      ok: false,
      error:
        "No transaction rows were detected in this file. Check that it contains date, description, and amount columns.",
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

  await db.insert(expenseImport).values({
    id: importId,
    userId,
    filename,
    fileType,
    totalRows: rows.length,
    insertedRows: 0,
    duplicateRows: 0,
  });

  let insertedRows = 0;
  for (let i = 0; i < importValues.length; i += INSERT_CHUNK_SIZE) {
    const chunk = importValues.slice(i, i + INSERT_CHUNK_SIZE);
    const inserted = await db
      .insert(expense)
      .values(chunk)
      .onConflictDoNothing({
        target: [expense.userId, expense.dedupeHash],
      })
      .returning({ id: expense.id });
    insertedRows += inserted.length;
  }

  const duplicateRows = rows.length - insertedRows;
  const latestMonth =
    rows.map((row) => row.monthKey).toSorted((a, b) => b.localeCompare(a))[0] ?? null;

  await db
    .update(expenseImport)
    .set({
      insertedRows,
      duplicateRows,
    })
    .where(and(eq(expenseImport.id, importId), eq(expenseImport.userId, userId)));

  logger.info("expenses.statement_imported", {
    userId,
    filename,
    fileType,
    totalRows: rows.length,
    insertedRows,
    duplicateRows,
  });

  revalidatePath("/expenses");
  return {
    ok: true,
    data: {
      filename,
      fileType,
      totalRows: rows.length,
      insertedRows,
      duplicateRows,
      latestMonth,
    },
  };
}

/** Imports an uploaded CSV or PDF bank/card statement with duplicate protection. */
export async function importStatementAction(
  formData: FormData,
): Promise<ActionResult<ImportOutcome>> {
  try {
    const authResult = await requireActionSession("Sign in to import statements.");
    if (!authResult.ok) {
      return authResult;
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { ok: false, error: "Choose a CSV or PDF file to upload." };
    }

    if (file.size === 0 || file.size > MAX_STATEMENT_BYTES) {
      return { ok: false, error: "Statement file must be between 1 byte and 10 MB." };
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".csv") && !lowerName.endsWith(".pdf") && !lowerName.endsWith(".txt")) {
      return { ok: false, error: "Only .csv and .pdf statement files are supported." };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    return await persistStatementImport(authResult.session.user.id, file.name, bytes);
  } catch (error) {
    logger.error("expenses.import_failed", { error });
    return { ok: false, error: "Could not process the uploaded statement." };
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
      const fieldErrors = extractZodFieldErrors(parsed.error);
      const firstMessage =
        Object.values(fieldErrors)[0] ?? "Check the expense details and try again.";
      return { ok: false, error: firstMessage, fieldErrors };
    }

    const parsedCents =
      typeof parsed.data.amount === "number"
        ? parseStrictAmountCents(parsed.data.amount.toFixed(2))
        : parseStrictAmountCents(parsed.data.amount);
    if (parsedCents === null) {
      const msg = "Enter a valid positive amount (max 2 decimals).";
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
    return { ok: false, error: "Could not save the expense." };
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
      const fieldErrors = extractZodFieldErrors(parsed.error);
      const firstMessage =
        Object.values(fieldErrors)[0] ?? "Check the expense details and try again.";
      return { ok: false, error: firstMessage, fieldErrors };
    }

    const parsedCents =
      typeof parsed.data.amount === "number"
        ? parseStrictAmountCents(parsed.data.amount.toFixed(2))
        : parseStrictAmountCents(parsed.data.amount);
    if (parsedCents === null) {
      const msg = "Enter a valid positive amount (max 2 decimals).";
      return { ok: false, error: msg, fieldErrors: { amount: msg } };
    }

    const userId = authResult.session.user.id;
    const existingRows = await db
      .select({
        id: expense.id,
        occurredDate: expense.occurredDate,
        amountCents: expense.amountCents,
        currency: expense.currency,
        convertedAmountCents: expense.convertedAmountCents,
        convertedCurrency: expense.convertedCurrency,
        fxRate: expense.fxRate,
        fxRateDate: expense.fxRateDate,
      })
      .from(expense)
      .where(and(eq(expense.id, parsed.data.id), eq(expense.userId, userId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      return { ok: false, error: "Expense not found." };
    }

    const userDefaultCurrency = await getUserDefaultCurrency(userId);
    const expenseCurrency = normalizeCurrency(parsed.data.currency);
    const occurredDate = parsed.data.occurredDate;
    const monthKey = occurredDate.slice(0, 7);
    const merchant = parsed.data.merchant.trim();
    const description = parsed.data.description?.trim() || merchant;

    const needsFxRefresh =
      existing.occurredDate !== occurredDate ||
      existing.amountCents !== parsedCents ||
      normalizeCurrency(existing.currency) !== expenseCurrency ||
      existing.convertedCurrency !== userDefaultCurrency ||
      existing.convertedAmountCents === null;

    const fx: FxSnapshot = needsFxRefresh
      ? await resolveSingleFxSnapshot(
          { occurredDate, amountCents: parsedCents, currency: expenseCurrency },
          userDefaultCurrency,
        )
      : {
          convertedAmountCents: existing.convertedAmountCents,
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
      fxRefreshed: needsFxRefresh,
    });

    revalidatePath("/expenses");
    return { ok: true, data: { id: parsed.data.id, monthKey } };
  } catch (error) {
    logger.error("expenses.update_failed", { error });
    return { ok: false, error: "Could not update the expense." };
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
      return { ok: false, error: "Invalid expense ID." };
    }

    await db
      .delete(expense)
      .where(and(eq(expense.id, parsed.data.id), eq(expense.userId, authResult.session.user.id)));

    revalidatePath("/expenses");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("expenses.delete_failed", { error });
    return { ok: false, error: "Could not delete expense." };
  }
}
