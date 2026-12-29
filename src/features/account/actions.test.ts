import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetSession,
  mockHeaders,
  mockRevalidatePath,
  mockSelectRows,
  mockExecute,
  mockBatch,
  mockUpdateSet,
  mockResolveFxSnapshots,
  mockLogger,
  mockDeleteUser,
  mockDeleteAttachment,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockHeaders: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSelectRows: [] as unknown[][],
  mockExecute: vi.fn(),
  mockBatch: vi.fn(),
  mockUpdateSet: vi.fn(),
  mockResolveFxSnapshots: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockDeleteAttachment: vi.fn(),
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

vi.mock("@/server/auth", () => ({
  auth: {
    api: {
      getSession: mockGetSession,
      deleteUser: mockDeleteUser,
    },
  },
  getServerSession: mockGetSession,
}));

vi.mock("@/server/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => Promise.resolve(mockSelectRows.shift() ?? []),
      }),
    }),
    execute: mockExecute,
    batch: mockBatch,
    update: () => ({
      set: (values: unknown) => ({
        where: () => {
          mockUpdateSet(values);
          return "user-update";
        },
      }),
    }),
  },
}));

vi.mock("@/server/fx/frankfurter", () => ({
  resolveFxSnapshots: mockResolveFxSnapshots,
}));

vi.mock("@/server/logger", () => ({ logger: mockLogger }));
vi.mock("@/server/storage/attachments", () => ({ deleteAttachmentObject: mockDeleteAttachment }));

import { deleteAccount, updateDefaultCurrencyAction } from "./actions";

describe("updateDefaultCurrencyAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectRows.length = 0;
  });

  it("chunks 450 expense updates into 3 bulk SQL statements and refreshes session cookie cache", async () => {
    const reqHeaders = new Headers({ cookie: "session=tok" });
    mockHeaders.mockResolvedValue(reqHeaders);
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });

    const rows = Array.from({ length: 450 }, (_, idx) => ({
      id: `exp-${idx}`,
      occurredDate: "2026-12-10",
      amountCents: 1_000,
      currency: "CHF",
    }));
    mockSelectRows.push(rows);
    mockResolveFxSnapshots.mockResolvedValue(
      rows.map(() => ({
        convertedAmountCents: 1_050,
        convertedCurrency: "EUR",
        fxRate: "1.05",
        fxRateDate: "2026-12-10",
      })),
    );
    mockExecute.mockReturnValue("snapshot-update");

    const result = await updateDefaultCurrencyAction({ currency: "EUR" });

    expect(result).toEqual({
      ok: true,
      data: { defaultCurrency: "EUR", updatedExpenses: 450 },
    });
    // ceil(450 / 200) = 3 bulk UPDATE statements instead of 450 individual UPDATEs.
    expect(mockExecute).toHaveBeenCalledTimes(3);
    // One transaction: the currency and all three blocks of amounts.
    expect(mockBatch).toHaveBeenCalledExactlyOnceWith([
      "user-update",
      "snapshot-update",
      "snapshot-update",
      "snapshot-update",
    ]);
    expect(mockUpdateSet).toHaveBeenCalledWith(expect.objectContaining({ defaultCurrency: "EUR" }));
    // 1st call: disableCookieCache auth check; 2nd call: post-update cookie cache refresh.
    expect(mockGetSession).toHaveBeenCalledTimes(2);
    expect(mockGetSession).toHaveBeenNthCalledWith(2, {
      headers: reqHeaders,
      query: { disableCookieCache: true },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/account");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/expenses");
  });

  it("reports a failed transaction and leaves the pages as they were", async () => {
    mockHeaders.mockResolvedValue(new Headers());
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    mockSelectRows.push([]);
    mockResolveFxSnapshots.mockResolvedValueOnce([]);
    mockBatch.mockRejectedValueOnce(new Error("database unavailable"));

    expect(await updateDefaultCurrencyAction({ currency: "USD" })).toEqual({
      ok: false,
      error: "Could not update default currency.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("writes nothing when exchange rates cannot be loaded", async () => {
    mockHeaders.mockResolvedValue(new Headers());
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    mockSelectRows.push([
      { id: "exp-1", occurredDate: "2026-12-10", amountCents: 1_000, currency: "CHF" },
    ]);
    mockResolveFxSnapshots.mockImplementationOnce(
      async (
        _rows: unknown,
        _currency: string,
        options: { onRequestFailed: (currency: string) => void },
      ) => {
        options.onRequestFailed("CHF");
        return [
          { convertedAmountCents: null, convertedCurrency: null, fxRate: null, fxRateDate: null },
        ];
      },
    );

    expect(await updateDefaultCurrencyAction({ currency: "USD" })).toEqual({
      ok: false,
      error: expect.stringContaining("Your currency was not changed"),
    });
    expect(mockBatch).not.toHaveBeenCalled();
    expect(mockUpdateSet).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests and unsupported currency codes", async () => {
    mockHeaders.mockResolvedValue(new Headers());
    mockGetSession.mockResolvedValueOnce(null);
    expect(await updateDefaultCurrencyAction({ currency: "EUR" })).toEqual({
      ok: false,
      error: "Authentication required.",
    });

    mockGetSession.mockResolvedValueOnce({ user: { id: "user-1" } });
    expect(await updateDefaultCurrencyAction({ currency: "XYZ" as "EUR" })).toEqual({
      ok: false,
      error: "Invalid currency code.",
    });
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it("clears converted snapshots to null when FX resolution returns null (such as int32 overflow)", async () => {
    mockHeaders.mockResolvedValue(new Headers());
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
    mockSelectRows.push([
      {
        id: "exp-overflow",
        occurredDate: "2026-12-10",
        amountCents: 2_000_000_000,
        currency: "CHF",
      },
    ]);
    mockResolveFxSnapshots.mockResolvedValueOnce([
      {
        convertedAmountCents: null,
        convertedCurrency: null,
        fxRate: null,
        fxRateDate: null,
      },
    ]);
    mockExecute.mockReturnValue("snapshot-update");

    const result = await updateDefaultCurrencyAction({ currency: "USD" });
    expect(result).toEqual({
      ok: true,
      data: { defaultCurrency: "USD", updatedExpenses: 1 },
    });
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockUpdateSet).toHaveBeenCalledWith(expect.objectContaining({ defaultCurrency: "USD" }));
  });
});

describe("deleteAccount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectRows.length = 0;
    mockSelectRows.push([{ storageKey: "user-1/receipt.pdf" }]);
    mockHeaders.mockResolvedValue(new Headers());
    mockGetSession.mockResolvedValue({ user: { id: "user-1" } });
  });

  it("asks for a new sign-in on an old session and keeps the files", async () => {
    mockDeleteUser.mockRejectedValueOnce(
      new APIError("BAD_REQUEST", { code: "SESSION_EXPIRED", message: "Session expired." }),
    );

    const result = await deleteAccount({ confirmation: "DELETE" });

    expect(result).toMatchObject({ ok: false, code: "SESSION_NOT_FRESH" });
    expect(mockDeleteAttachment).not.toHaveBeenCalled();
    expect(mockLogger.error).not.toHaveBeenCalled();
  });

  it("returns the general message for any other failure", async () => {
    mockDeleteUser.mockRejectedValueOnce(new Error("database down"));

    expect(await deleteAccount({ confirmation: "DELETE" })).toEqual({
      ok: false,
      error: "Could not delete account.",
    });
    expect(mockDeleteAttachment).not.toHaveBeenCalled();
  });
});
