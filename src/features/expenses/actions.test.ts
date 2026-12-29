import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { expense, user } from "@/server/db/schema";

const {
  mockGetSession,
  mockHeaders,
  mockRevalidatePath,
  mockPrepareStatementImport,
  mockResolveFxSnapshots,
  mockResolveSingleFxSnapshot,
  mockInsert,
  mockBatch,
  mockInsertSingleValues,
  mockUpdateSet,
  mockDeleteWhere,
  mockSelectRowsByTable,
  mockLogger,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockHeaders: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockPrepareStatementImport: vi.fn(),
  mockResolveFxSnapshots: vi.fn(),
  mockResolveSingleFxSnapshot: vi.fn(),
  mockInsert: vi.fn(),
  mockBatch: vi.fn(),
  mockInsertSingleValues: vi.fn(),
  mockUpdateSet: vi.fn(),
  mockDeleteWhere: vi.fn(),
  mockSelectRowsByTable: new Map<unknown, unknown[]>(),
  mockLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const { getLocaleMock } = vi.hoisted(() => ({ getLocaleMock: vi.fn(async () => "en") }));

vi.mock("next/headers", () => ({ headers: mockHeaders }));
vi.mock("@/server/i18n", () => ({ getServerLocale: getLocaleMock }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/env", () => ({ env: {} }));

vi.mock("@/server/auth", () => ({
  auth: { api: { getSession: mockGetSession } },
  getServerSession: mockGetSession,
}));

vi.mock("@/server/db", () => ({
  db: {
    select: () => ({
      from: (table: unknown) => ({
        where: () => ({
          limit: () => Promise.resolve(mockSelectRowsByTable.get(table) ?? []),
        }),
      }),
    }),
    // A write is a statement object, so the test can see which ones went into the batch.
    batch: mockBatch,
    insert: () => ({
      values: (values: unknown) => {
        if (!Array.isArray(values)) {
          mockInsertSingleValues(values);
        }
        const statement = { values, onConflictDoNothing: () => statement };
        mockInsert(statement);
        return statement;
      },
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: () => {
          mockUpdateSet(values);
          const statement = { values, returning: () => statement };
          return statement;
        },
      }),
    }),
    delete: () => ({
      where: (where: unknown) => {
        mockDeleteWhere(where);
        const statement = { where, returning: () => statement };
        return statement;
      },
    }),
  },
}));

vi.mock("@/server/fx/frankfurter", () => ({
  resolveFxSnapshots: mockResolveFxSnapshots,
  resolveSingleFxSnapshot: mockResolveSingleFxSnapshot,
}));

vi.mock("@/server/logger", () => ({ logger: mockLogger }));

vi.mock("./service", () => ({
  prepareStatementImport: mockPrepareStatementImport,
}));

import {
  createManualExpenseAction,
  deleteExpenseAction,
  importStatementAction,
  undoImportAction,
  updateExpenseAction,
} from "./actions";

/** A statement of `count` rows, ready for `importStatementAction`. */
function stubStatement(count: number, oversizedRows = 0) {
  const rows = Array.from({ length: count }, (_, idx) => ({
    occurredDate: "2026-12-10",
    monthKey: "2026-12",
    merchant: `Merchant ${idx}`,
    description: `Expense ${idx}`,
    category: "Groceries",
    amountCents: 500,
    currency: "EUR",
    dedupeHash: `hash-${idx}`,
    sourceLine: `line-${idx}`,
  }));
  mockPrepareStatementImport.mockResolvedValue({ fileType: "csv", rows, oversizedRows });
  mockResolveFxSnapshots.mockResolvedValue(
    rows.map(() => ({
      convertedAmountCents: 500,
      convertedCurrency: "EUR",
      fxRate: "1",
      fxRateDate: "2026-12-10",
    })),
  );
  const formData = new FormData();
  formData.set("file", new File(["date,desc,amount\n2026-12-10,x,5"], "statement.csv"));
  return formData;
}

describe("expenses actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectRowsByTable.clear();
    mockSelectRowsByTable.set(user, [{ defaultCurrency: "EUR" }]);
    mockHeaders.mockResolvedValue(new Headers());
  });

  it("saves the import record, every 300-row block and the counts in one batch", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    const formData = stubStatement(650, 2);
    mockBatch.mockResolvedValue([[], [], [], [], [{ insertedRows: 635, duplicateRows: 15 }]]);

    const result = await importStatementAction(formData);

    expect(result).toEqual({
      ok: true,
      data: {
        importId: expect.any(String),
        filename: "statement.csv",
        fileType: "csv",
        totalRows: 650,
        insertedRows: 635,
        duplicateRows: 15,
        oversizedRows: 2,
        latestMonth: "2026-12",
      },
    });
    expect(mockBatch).toHaveBeenCalledTimes(1);
    const statements = mockBatch.mock.calls[0]?.[0] as { values: unknown }[];
    expect(statements).toHaveLength(5);
    expect(statements.slice(1, 4).map((s) => (s.values as unknown[]).length)).toEqual([
      300, 300, 50,
    ]);
    // No write is left outside the batch.
    expect(mockInsert).toHaveBeenCalledTimes(4);
    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/expenses");
  });

  it("says the amounts are too large when that is why nothing is left", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    const formData = stubStatement(0, 3);

    expect(await importStatementAction(formData)).toEqual({
      ok: false,
      error: "Every amount in this file is too large to import.",
    });
    expect(mockBatch).not.toHaveBeenCalled();
  });

  it("reports an import whose transaction fails", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    const formData = stubStatement(1);
    mockBatch.mockRejectedValue(new Error("integer out of range"));

    expect(await importStatementAction(formData)).toEqual({
      ok: false,
      error: "Could not process the uploaded statement.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects unsupported file extensions and files exceeding 10 MB in importStatementAction", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });

    const wrongType = new FormData();
    wrongType.set("file", new File(["hello"], "statement.exe"));
    expect(await importStatementAction(wrongType)).toEqual({
      ok: false,
      error: "Only .csv and .pdf statement files are supported.",
    });

    const oversized = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "huge.csv");
    const bigForm = new FormData();
    bigForm.set("file", oversized);
    expect(await importStatementAction(bigForm)).toEqual({
      ok: false,
      error: "Statement file must be between 1 byte and 10 MB.",
    });
  });

  it("validates auth, strict amount formats (comma, dot, Swiss apostrophe, overflow), and stores FX snapshot on createManualExpenseAction", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const unauth = await createManualExpenseAction({
      occurredDate: "2026-12-10",
      merchant: "Coop",
      category: "Groceries",
      amount: "12.50",
      currency: "CHF",
    });
    expect(unauth).toEqual({ ok: false, error: "Authentication required." });

    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });

    for (const badAmount of ["0", "-5.00", "1.234", "21474837.00", "abc"]) {
      const res = await createManualExpenseAction({
        occurredDate: "2026-12-10",
        merchant: "Coop",
        category: "Groceries",
        amount: badAmount,
        currency: "CHF",
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.fieldErrors?.amount).toBeDefined();
      }
    }

    mockResolveSingleFxSnapshot.mockResolvedValue({
      convertedAmountCents: 131_305,
      convertedCurrency: "EUR",
      fxRate: "1.05",
      fxRateDate: "2026-12-10",
    });

    const okRes = await createManualExpenseAction({
      occurredDate: "2026-12-10",
      merchant: "Coop",
      category: "Groceries",
      amount: "1'250,50",
      currency: "CHF",
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.data.monthKey).toBe("2026-12");
    }
    expect(mockResolveSingleFxSnapshot).toHaveBeenCalledWith(
      { occurredDate: "2026-12-10", amountCents: 125_050, currency: "CHF" },
      "EUR",
    );
    expect(mockInsertSingleValues).toHaveBeenCalledWith(
      expect.objectContaining({
        amountCents: 125_050,
        convertedAmountCents: 131_305,
        convertedCurrency: "EUR",
      }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/expenses");
  });

  it("answers in the request's language", async () => {
    getLocaleMock.mockResolvedValue("it");
    try {
      const res = await createManualExpenseAction({
        occurredDate: "2026-02-30",
        merchant: " ",
        category: "Other",
        amount: "12",
        currency: "CHF",
      });
      expect(res).toEqual({
        ok: false,
        error: "Inserisci una data esistente nel calendario.",
        fieldErrors: {
          occurredDate: "Inserisci una data esistente nel calendario.",
          merchant: "Inserisci il nome dell'esercente.",
        },
      });
    } finally {
      getLocaleMock.mockResolvedValue("en");
    }
  });

  it("keeps the stored rate when only the amount changes and looks it up for a new date", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    mockSelectRowsByTable.set(expense, [
      {
        id: "exp-1",
        occurredDate: "2026-12-10",
        amountCents: 2_500,
        currency: "CHF",
        convertedAmountCents: 2_625,
        convertedCurrency: "EUR",
        fxRate: "1.05",
        fxRateDate: "2026-12-10",
      },
    ]);

    const edit = {
      id: "exp-1",
      occurredDate: "2026-12-10",
      merchant: "Migros",
      category: "Groceries",
      amount: "50.00",
      currency: "CHF",
    } as const;

    expect(await updateExpenseAction(edit)).toMatchObject({ ok: true });
    expect(mockResolveSingleFxSnapshot).not.toHaveBeenCalled();
    expect(mockUpdateSet).toHaveBeenLastCalledWith(
      expect.objectContaining({
        amountCents: 5_000,
        convertedAmountCents: 5_250,
        convertedCurrency: "EUR",
        fxRate: "1.05",
        fxRateDate: "2026-12-10",
      }),
    );

    mockResolveSingleFxSnapshot.mockResolvedValueOnce({
      convertedAmountCents: 5_300,
      convertedCurrency: "EUR",
      fxRate: "1.06",
      fxRateDate: "2026-12-11",
    });
    expect(await updateExpenseAction({ ...edit, occurredDate: "2026-12-11" })).toMatchObject({
      ok: true,
    });
    expect(mockResolveSingleFxSnapshot).toHaveBeenCalledOnce();
    expect(mockUpdateSet).toHaveBeenLastCalledWith(
      expect.objectContaining({ convertedAmountCents: 5_300, fxRateDate: "2026-12-11" }),
    );
  });

  it("deletes an expense owned by the signed-in user and rejects invalid IDs", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });

    expect(await deleteExpenseAction({ id: "" })).toEqual({
      ok: false,
      error: "Invalid expense ID.",
    });

    const deleted = await deleteExpenseAction({ id: "exp-1" });
    expect(deleted).toEqual({ ok: true, data: { id: "exp-1" } });
    expect(mockDeleteWhere).toHaveBeenCalledTimes(1);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/expenses");
  });

  it("undoes only the signed-in user's import, expenses before the record", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    mockBatch.mockResolvedValue([[{ id: "exp-1" }, { id: "exp-2" }], [{ id: "imp-1" }]]);

    expect(await undoImportAction({ id: "imp-1" })).toEqual({
      ok: true,
      data: { deletedExpenses: 2 },
    });
    const filters = mockDeleteWhere.mock.calls.map(([where]) =>
      new PgDialect().sqlToQuery(where as SQL),
    );
    expect(filters.map((filter) => filter.params)).toEqual([
      ["imp-1", "user-1"],
      ["imp-1", "user-1"],
    ]);
    expect(filters[0]?.sql).toContain('"expense"."import_id"');
    expect(filters[1]?.sql).toContain('"expense_import"."user_id"');
    expect(mockBatch).toHaveBeenCalledTimes(1);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/expenses");
  });

  it("reports an import that belongs to someone else as not found", async () => {
    mockGetSession.mockResolvedValue({ user: { id: "user-2" } });
    mockBatch.mockResolvedValue([[], []]);

    expect(await undoImportAction({ id: "imp-1" })).toEqual({
      ok: false,
      error: "Import not found.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
