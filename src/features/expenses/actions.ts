"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { env } from "@/lib/env";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { expense, expenseImport } from "@/server/db/schema";
import { logger } from "@/server/logger";

import {
  buildSampleStatementPdfBytes,
  SAMPLE_INITIAL_CSV,
  SAMPLE_OVERLAP_CSV,
} from "./lib/sample-statements";
import { deleteExpenseSchema, updateExpenseCategorySchema } from "./schemas";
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

async function persistStatementImport(
  userId: string,
  filename: string,
  bytes: Uint8Array,
): Promise<ActionResult<ImportOutcome>> {
  const { fileType, rows } = await prepareStatementImport({
    userId,
    filename,
    bytes,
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

  const importId = crypto.randomUUID();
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
    .values(
      rows.map((row) => ({
        id: crypto.randomUUID(),
        userId,
        importId,
        occurredDate: row.occurredDate,
        monthKey: row.monthKey,
        merchant: row.merchant,
        description: row.description,
        category: row.category,
        amountCents: row.amountCents,
        currency: row.currency,
        dedupeHash: row.dedupeHash,
        sourceLine: row.sourceLine ?? null,
      })),
    )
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
