import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetSession,
  mockHeaders,
  mockRevalidatePath,
  mockPrepareStatementImport,
  mockResolveFxSnapshots,
  mockInsertChunks,
  mockInsertReturnCounts,
  mockUpdateSet,
  mockLogger,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockHeaders: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockPrepareStatementImport: vi.fn(),
  mockResolveFxSnapshots: vi.fn(),
  mockInsertChunks: [] as unknown[][],
  mockInsertReturnCounts: [] as number[],
  mockUpdateSet: vi.fn(),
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
      from: () => ({
        where: () => ({
          limit: () => Promise.resolve([{ defaultCurrency: "EUR" }]),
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
  },
}));

vi.mock("@/server/fx/frankfurter", () => ({
  MAX_SAFE_INT32_CENTS: 2_147_483_647,
  resolveFxSnapshots: mockResolveFxSnapshots,
  resolveSingleFxSnapshot: vi.fn(),
}));

vi.mock("@/server/logger", () => ({ logger: mockLogger }));

vi.mock("./service", () => ({
  prepareStatementImport: mockPrepareStatementImport,
}));

import { importStatementAction } from "./actions";

describe("importStatementAction chunked persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInsertChunks.length = 0;
    mockInsertReturnCounts.length = 0;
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
});
