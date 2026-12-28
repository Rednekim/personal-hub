import { beforeEach, describe, expect, it, vi } from "vitest";

import { expense, user } from "@/server/db/schema";

const {
  mockGetSession,
  mockHeaders,
  mockRevalidatePath,
  mockPrepareStatementImport,
  mockResolveFxSnapshots,
  mockResolveSingleFxSnapshot,
  mockInsertChunks,
  mockInsertSingleValues,
  mockInsertReturnCounts,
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
  mockInsertChunks: [] as unknown[][],
  mockInsertSingleValues: vi.fn(),
  mockInsertReturnCounts: [] as number[],
  mockUpdateSet: vi.fn(),
  mockDeleteWhere: vi.fn(),
  mockSelectRowsByTable: new Map<unknown, unknown[]>(),
  mockLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("next/headers", () => ({ headers: mockHeaders }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/env", () => ({ env: { AI_PARSER_API_KEY: undefined } }));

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
    insert: () => ({
      values: (values: unknown) => {
        if (Array.isArray(values)) {
          mockInsertChunks.push(values);
          const insertedCount = mockInsertReturnCounts.shift() ?? values.length;
          return {
            onConflictDoNothing: () => ({
              returning: () =>
                Promise.resolve(
                  Array.from({ length: insertedCount }, (_, idx) => ({ id: `id-${idx}` })),
                ),
            }),
          };
        }
        mockInsertSingleValues(values);
        return Promise.resolve();
      },
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: () => {
          mockUpdateSet(values);
          return Promise.resolve();
        },
      }),
    }),
    delete: () => ({
      where: (clause: unknown) => {
        mockDeleteWhere(clause);
        return Promise.resolve();
      },
    }),
  },
}));

vi.mock("@/server/fx/frankfurter", () => ({
  MAX_SAFE_INT32_CENTS: 2_147_483_647,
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
  updateExpenseAction,
} from "./actions";

describe("expenses actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertChunks.length = 0;
    mockInsertReturnCounts.length = 0;
    mockSelectRowsByTable.clear();
    mockSelectRowsByTable.set(user, [{ defaultCurrency: "EUR" }]);
    mockHeaders.mockResolvedValue(new Headers());
  });

  it("chunks 650 imported rows into 300-row batches and sums inserted vs duplicate counts", async () => {
    mockHeaders.mockResolvedValue(new Headers());
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });

    const parsedRows = Array.from({ length: 650 }, (_, idx) => ({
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

    mockPrepareStatementImport.mockResolvedValue({
      fileType: "csv",
      rows: parsedRows,
    });
    mockResolveFxSnapshots.mockResolvedValue(
      parsedRows.map(() => ({
        convertedAmountCents: 500,
        convertedCurrency: "EUR",
        fxRate: "1",
        fxRateDate: "2026-12-10",
      })),
    );

    // Simulate 10 duplicates in batch 1, 0 in batch 2, 5 in batch 3 -> 635 inserted, 15 duplicates.
    mockInsertReturnCounts.push(290, 300, 45);

    const formData = new FormData();
    formData.set("file", new File(["date,desc,amount\n2026-12-10,x,5"], "statement.csv"));

    const result = await importStatementAction(formData);

    expect(result).toEqual({
      ok: true,
      data: {
        filename: "statement.csv",
        fileType: "csv",
        totalRows: 650,
        insertedRows: 635,
        duplicateRows: 15,
        latestMonth: "2026-12",
      },
    });
    expect(mockInsertChunks.map((c) => c.length)).toEqual([300, 300, 50]);
    expect(mockUpdateSet).toHaveBeenCalledWith({
      insertedRows: 635,
      duplicateRows: 15,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/expenses");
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

    for (const badAmount of ["0", "-5.00", "1,234.56", "21474837.00", "abc"]) {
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

  it("skips FX lookup on updateExpenseAction when amount/date/currency are unchanged and refreshes when changed", async () => {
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

    const sameFx = await updateExpenseAction({
      id: "exp-1",
      occurredDate: "2026-12-10",
      merchant: "Migros",
      category: "Groceries",
      amount: "25.00",
      currency: "CHF",
    });
    expect(sameFx).toEqual({ ok: true, data: { id: "exp-1", monthKey: "2026-12" } });
    expect(mockResolveSingleFxSnapshot).not.toHaveBeenCalled();

    mockResolveSingleFxSnapshot.mockResolvedValueOnce({
      convertedAmountCents: 5_250,
      convertedCurrency: "EUR",
      fxRate: "1.05",
      fxRateDate: "2026-12-10",
    });

    const refreshedFx = await updateExpenseAction({
      id: "exp-1",
      occurredDate: "2026-12-10",
      merchant: "Migros",
      category: "Groceries",
      amount: "50.00",
      currency: "CHF",
    });
    expect(refreshedFx).toEqual({ ok: true, data: { id: "exp-1", monthKey: "2026-12" } });
    expect(mockResolveSingleFxSnapshot).toHaveBeenCalledTimes(1);
    expect(mockUpdateSet).toHaveBeenLastCalledWith(
      expect.objectContaining({ amountCents: 5_000, convertedAmountCents: 5_250 }),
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
});
