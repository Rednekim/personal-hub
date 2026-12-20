"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { DEFAULT_CURRENCY, normalizeCurrency } from "@/lib/currency";
import { env } from "@/lib/env";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { expense, expenseImport, user } from "@/server/db/schema";
import {
  convertMinorUnits,
  getHistoricalRate,
  getHistoricalRatesRange,
  resolveRateFromRange,
} from "@/server/fx/frankfurter";
import { logger } from "@/server/logger";

import {
  buildSampleStatementPdfBytes,
  SAMPLE_INITIAL_CSV,
  SAMPLE_OVERLAP_CSV,
} from "./lib/sample-statements";
import {
  type CreateManualExpenseInput,
  createManualExpenseSchema,
  deleteExpenseSchema,
  updateExpenseCategorySchema,
} from "./schemas";
import { prepareStatementImport } from "./service";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ImportOutcome {
  filename: string;
  fileType: "csv" | "pdf";
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  latestMonth: string | null;
}

const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
const MAX_AMOUNT_CENTS = 2_147_483_647;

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
  return Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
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

  const foreignRows = rows.filter((row) => normalizeCurrency(row.currency) !== userDefaultCurrency);
  const foreignCurrencies = Array.from(
    new Set(foreignRows.map((row) => normalizeCurrency(row.currency))),
  );

  const rangeMap =
    foreignRows.length > 0
      ? await (() => {
          const sortedDates = foreignRows
            .map((row) => row.occurredDate)
            .toSorted((a, b) => a.localeCompare(b));
          const minDate = sortedDates[0] ?? new Date().toISOString().slice(0, 10);
          const maxDate = sortedDates[sortedDates.length - 1] ?? minDate;
          return getHistoricalRatesRange(minDate, maxDate, foreignCurrencies, userDefaultCurrency);
        })()
      : new Map();

  const importValues = [];
  const importId = crypto.randomUUID();
  for (const row of rows) {
    const rowCurrency = normalizeCurrency(row.currency);
    let convertedAmountCents: number | null = null;
    let convertedCurrency: string | null = null;
    let fxRate: string | null = null;
    let fxRateDate: string | null = null;

    if (rowCurrency === userDefaultCurrency) {
      convertedAmountCents = row.amountCents;
      convertedCurrency = userDefaultCurrency;
      fxRate = "1";
      fxRateDate = row.occurredDate;
    } else {
      const resolved = await resolveRateFromRange(
        rangeMap,
        row.occurredDate,
        rowCurrency,
        userDefaultCurrency,
      );
      if (resolved) {
        const converted = convertMinorUnits(row.amountCents, resolved.rate);
        if (Number.isSafeInteger(converted) && converted <= MAX_AMOUNT_CENTS) {
          convertedAmountCents = converted;
          convertedCurrency = userDefaultCurrency;
          fxRate = resolved.rate;
          fxRateDate = resolved.effectiveDate;
        }
      }
    }

    importValues.push({
      id: crypto.randomUUID(),
      userId,
      importId,
      occurredDate: row.occurredDate,
      monthKey: row.monthKey,
      merchant: row.merchant,
      description: row.description,
      category: row.category,
      amountCents: row.amountCents,
      currency: rowCurrency,
      convertedAmountCents,
      convertedCurrency,
      fxRate,
      fxRateDate,
      dedupeHash: row.dedupeHash,
      sourceLine: row.sourceLine ?? null,
    });
  }

  await db.insert(expenseImport).values({
    id: importId,
    userId,
    filename,
    fileType,
    totalRows: rows.length,
    insertedRows: 0,
    duplicateRows: 0,
  });

  const inserted = await db
    .insert(expense)
    .values(importValues)
    .onConflictDoNothing({
      target: [expense.userId, expense.dedupeHash],
    })
    .returning({ id: expense.id });

  const insertedRows = inserted.length;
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
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Sign in to import statements." };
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
    return await persistStatementImport(session.user.id, file.name, bytes);
  } catch (error) {
    logger.error("expenses.import_failed", { error });
    return { ok: false, error: "Could not process the uploaded statement." };
  }
}

/** Loads built-in sample CSV, overlapping CSV, or sample PDF statements for instant testing. */
export async function loadSampleStatementAction(
  mode: "initial" | "overlap" | "pdf",
): Promise<ActionResult<ImportOutcome>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Sign in to import statements." };
    }

    if (mode === "pdf") {
      return await persistStatementImport(
        session.user.id,
        "viseca-nov-2026.pdf",
        buildSampleStatementPdfBytes(),
      );
    }

    if (mode === "overlap") {
      return await persistStatementImport(
        session.user.id,
        "ubs-nov-overlap-2026.csv",
        new TextEncoder().encode(SAMPLE_OVERLAP_CSV),
      );
    }

    return await persistStatementImport(
      session.user.id,
      "ubs-oct-nov-2026.csv",
      new TextEncoder().encode(SAMPLE_INITIAL_CSV),
    );
  } catch (error) {
    logger.error("expenses.sample_import_failed", { error, mode });
    return { ok: false, error: "Could not import sample statement." };
  }
}

/** Adds a single manual expense and stores its historical FX snapshot in the user's default currency. */
export async function createManualExpenseAction(
  input: CreateManualExpenseInput,
): Promise<ActionResult<{ id: string; monthKey: string }>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const parsed = createManualExpenseSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Check the expense details and try again." };
    }

    const parsedCents =
      typeof parsed.data.amount === "number"
        ? parseStrictAmountCents(parsed.data.amount.toFixed(2))
        : parseStrictAmountCents(parsed.data.amount);
    if (parsedCents === null) {
      return { ok: false, error: "Enter a valid positive amount (max 2 decimals)." };
    }

    const userDefaultCurrency = await getUserDefaultCurrency(session.user.id);
    const expenseCurrency = normalizeCurrency(parsed.data.currency);
    const occurredDate = parsed.data.occurredDate;
    const monthKey = occurredDate.slice(0, 7);
    const merchant = parsed.data.merchant.trim();
    const description = parsed.data.description?.trim() || merchant;

    let convertedAmountCents: number | null = null;
    let convertedCurrency: string | null = null;
    let fxRate: string | null = null;
    let fxRateDate: string | null = null;

    if (expenseCurrency === userDefaultCurrency) {
      convertedAmountCents = parsedCents;
      convertedCurrency = userDefaultCurrency;
      fxRate = "1";
      fxRateDate = occurredDate;
    } else {
      const resolved = await getHistoricalRate(occurredDate, expenseCurrency, userDefaultCurrency);
      if (resolved) {
        const converted = convertMinorUnits(parsedCents, resolved.rate);
        if (Number.isSafeInteger(converted) && converted <= MAX_AMOUNT_CENTS) {
          convertedAmountCents = converted;
          convertedCurrency = userDefaultCurrency;
          fxRate = resolved.rate;
          fxRateDate = resolved.effectiveDate;
        }
      }
    }

    const id = crypto.randomUUID();
    await db.insert(expense).values({
      id,
      userId: session.user.id,
      importId: null,
      occurredDate,
      monthKey,
      merchant,
      description,
      category: parsed.data.category,
      amountCents: parsedCents,
      currency: expenseCurrency,
      convertedAmountCents,
      convertedCurrency,
      fxRate,
      fxRateDate,
      dedupeHash: `manual:${crypto.randomUUID()}`,
      sourceLine: null,
    });

    logger.info("expenses.manual_created", {
      userId: session.user.id,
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

/** Updates an expense category inline. */
export async function updateExpenseCategoryAction(input: {
  id: string;
  category: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const parsed = updateExpenseCategorySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Invalid category selection." };
    }

    await db
      .update(expense)
      .set({ category: parsed.data.category })
      .where(and(eq(expense.id, parsed.data.id), eq(expense.userId, session.user.id)));

    revalidatePath("/expenses");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("expenses.category_update_failed", { error });
    return { ok: false, error: "Could not update category." };
  }
}

/** Deletes a single expense transaction owned by the signed-in user. */
export async function deleteExpenseAction(input: {
  id: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return { ok: false, error: "Authentication required." };
    }

    const parsed = deleteExpenseSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Invalid expense ID." };
    }

    await db
      .delete(expense)
      .where(and(eq(expense.id, parsed.data.id), eq(expense.userId, session.user.id)));

    revalidatePath("/expenses");
    return { ok: true, data: { id: parsed.data.id } };
  } catch (error) {
    logger.error("expenses.delete_failed", { error });
    return { ok: false, error: "Could not delete expense." };
  }
}
