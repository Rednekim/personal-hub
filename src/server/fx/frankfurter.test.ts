import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({
  db: {},
}));

import {
  convertMinorUnits,
  type FxCacheRow,
  getHistoricalRate,
  getHistoricalRatesRange,
  getLatestRates,
  MAX_SAFE_INT32_CENTS,
  resolveFxSnapshots,
  resolveRateFromRange,
  resolveSingleFxSnapshot,
} from "./frankfurter";

describe("frankfurter FX service", () => {
  it("converts minor units accurately with integer rounding", () => {
    expect(convertMinorUnits(10_000, "1.020408")).toBe(10_204);
    expect(convertMinorUnits(10_000, "0.97")).toBe(9_700);
    expect(convertMinorUnits(555, "1")).toBe(555);
    expect(() => convertMinorUnits(100, "0")).toThrow();
  });

  it("returns identity rate without calling fetch or DB when currencies match", async () => {
    const fetchImpl = vi.fn();
    const findExactRate = vi.fn();

    const result = await getHistoricalRate("2026-12-10", "eur", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findExactRate,
    });

    expect(result).toEqual({ rate: "1", effectiveDate: "2026-12-10" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(findExactRate).not.toHaveBeenCalled();
  });

  it("returns cached rate from DB on cache hit without calling Frankfurter", async () => {
    const fetchImpl = vi.fn();
    const findExactRate = vi.fn(async () => ({ rate: "1.0625", effectiveDate: "2026-12-12" }));

    const result = await getHistoricalRate("2026-12-14", "CHF", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findExactRate,
    });

    expect(result).toEqual({ rate: "1.0625", effectiveDate: "2026-12-12" });
    expect(findExactRate).toHaveBeenCalledWith("2026-12-14", "CHF", "EUR");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fetches historical rate on cache miss and stores requested + effective date", async () => {
    const stored: FxCacheRow[] = [];
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "CHF",
            date: "2026-12-11",
            rates: { EUR: 1.071429 },
          }),
          { status: 200 },
        ),
    );

    const result = await getHistoricalRate("2026-12-13", "CHF", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findExactRate: async () => null,
      findClosestRate: async () => null,
      upsertRates: async (rows) => {
        stored.push(...rows);
      },
      todayUtc: () => "2026-12-20",
    });

    expect(result).toEqual({ rate: "1.071429", effectiveDate: "2026-12-11" });
    expect(stored).toEqual([
      {
        rateDate: "2026-12-13",
        effectiveDate: "2026-12-11",
        baseCurrency: "CHF",
        quoteCurrency: "EUR",
        rate: "1.071429",
      },
    ]);
  });

  it("falls back to closest cached rate when Frankfurter request fails", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("Network down");
    });

    const result = await getHistoricalRate("2026-12-18", "CHF", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findExactRate: async () => null,
      findClosestRate: async () => ({ rate: "1.05", effectiveDate: "2026-12-17" }),
      todayUtc: () => "2026-12-20",
    });

    expect(result).toEqual({ rate: "1.05", effectiveDate: "2026-12-17" });
  });

  it("delegates future dates to getLatestRates", async () => {
    const fetchImpl = vi.fn(
      async (_input: string | URL | Request) =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "CHF",
            date: "2026-12-18",
            rates: { EUR: 1.08, USD: 1.12 },
          }),
          { status: 200 },
        ),
    );

    const result = await getHistoricalRate("2026-12-25", "CHF", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findExactRate: async () => null,
      findLatestRatesByBase: async () => ({}),
      upsertRates: async () => {},
      todayUtc: () => "2026-12-20",
    });

    expect(result).toEqual({ rate: "1.08", effectiveDate: "2026-12-18" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("/latest?base=CHF");
  });

  it("fetches and inverts a historical date range in a single request", async () => {
    const stored: FxCacheRow[] = [];
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "EUR",
            start_date: "2026-12-01",
            end_date: "2026-12-02",
            rates: {
              "2026-12-01": { CHF: 0.95 },
              "2026-12-02": { CHF: 0.94 },
            },
          }),
          { status: 200 },
        ),
    );

    const range = await getHistoricalRatesRange("2026-12-01", "2026-12-02", ["CHF"], "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findRatesRange: async () => [],
      upsertRates: async (rows) => {
        stored.push(...rows);
      },
      todayUtc: () => "2026-12-20",
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(stored).toHaveLength(2);
    expect(range.get("CHF")?.get("2026-12-01")?.rate).toBe("1.052632");
    expect(range.get("CHF")?.get("2026-12-02")?.rate).toBe("1.06383");

    const weekendRate = await resolveRateFromRange(range, "2026-12-06", "CHF", "EUR");
    expect(weekendRate).toEqual({ rate: "1.06383", effectiveDate: "2026-12-02" });
  });

  it("falls back to DB latest rates when latest endpoint fails", async () => {
    const result = await getLatestRates("EUR", {
      fetchImpl: vi.fn(async () => {
        throw new Error("timeout");
      }) as unknown as typeof fetch,
      findLatestRatesByBase: async () => ({
        CHF: { rate: "0.94", effectiveDate: "2026-12-18" },
      }),
      todayUtc: () => "2026-12-20",
    });

    expect(result.date).toBe("2026-12-18");
    expect(result.rates.CHF).toEqual({ rate: "0.94", effectiveDate: "2026-12-18" });
  });

  it("skips redundant Postgres upserts in getLatestRates when today's rates are already cached", async () => {
    const upsertRates = vi.fn();
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "EUR",
            date: "2026-12-18",
            rates: { CHF: 0.94 },
          }),
          { status: 200 },
        ),
    );

    const result = await getLatestRates("EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findLatestRatesByBase: async () => ({
        CHF: { rate: "0.94", effectiveDate: "2026-12-18" },
      }),
      upsertRates,
      todayUtc: () => "2026-12-20",
    });

    expect(result.rates.CHF).toEqual({ rate: "0.94", effectiveDate: "2026-12-18" });
    expect(upsertRates).not.toHaveBeenCalled();
  });

  it("pads startDate back for weekend boundaries and never falls forward to future rates", async () => {
    const fetchImpl = vi.fn(
      async (_input: string | URL | Request) =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "EUR",
            start_date: "2026-09-23",
            end_date: "2026-10-05",
            rates: {
              "2026-10-02": { CHF: 0.95 },
              "2026-10-05": { CHF: 0.96 },
            },
          }),
          { status: 200 },
        ),
    );

    const range = await getHistoricalRatesRange("2026-10-03", "2026-10-05", ["CHF"], "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findRatesRange: async () => [],
      upsertRates: async () => {},
      todayUtc: () => "2026-12-20",
    });

    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("/2026-09-23..2026-10-05");
    const satRate = await resolveRateFromRange(range, "2026-10-03", "CHF", "EUR");
    expect(satRate).toEqual({ rate: "1.052632", effectiveDate: "2026-10-02" });

    // Date strictly before earliest available rate must fall back to getHistoricalRate instead of future rate.
    const fallbackFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "CHF",
            date: "2026-09-18",
            rates: { EUR: 1.04 },
          }),
          { status: 200 },
        ),
    );
    const beforeRange = await resolveRateFromRange(range, "2026-09-20", "CHF", "EUR", {
      fetchImpl: fallbackFetch as unknown as typeof fetch,
      findExactRate: async () => null,
      upsertRates: async () => {},
      todayUtc: () => "2026-12-20",
    });
    expect(beforeRange).toEqual({ rate: "1.04", effectiveDate: "2026-09-18" });
    expect(fallbackFetch).toHaveBeenCalledTimes(1);
  });

  it("retries valid symbols individually when a multi-symbol range returns 404", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("CHF,ZZZ")) {
        return new Response("Not Found", { status: 404 });
      }
      if (url.includes("symbols=CHF")) {
        return new Response(
          JSON.stringify({
            amount: 1,
            base: "EUR",
            start_date: "2026-12-01",
            end_date: "2026-12-02",
            rates: { "2026-12-01": { CHF: 0.95 } },
          }),
          { status: 200 },
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const range = await getHistoricalRatesRange("2026-12-01", "2026-12-02", ["CHF", "ZZZ"], "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findRatesRange: async () => [],
      upsertRates: async () => {},
      todayUtc: () => "2026-12-20",
    });

    expect(range.get("CHF")?.get("2026-12-01")?.rate).toBe("1.052632");
    expect(range.get("ZZZ")?.size).toBe(0);
  });

  it("revalidates today's date when cached DB row has an earlier effectiveDate", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "CHF",
            date: "2026-12-20",
            rates: { EUR: 1.09 },
          }),
          { status: 200 },
        ),
    );

    const result = await getHistoricalRate("2026-12-20", "CHF", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findExactRate: async () => ({ rate: "1.07", effectiveDate: "2026-12-18" }),
      upsertRates: async () => {},
      todayUtc: () => "2026-12-20",
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ rate: "1.09", effectiveDate: "2026-12-20" });
  });

  it("returns empty map when no foreign currencies are requested and leaves map empty on non-404 range failure", async () => {
    const fetchImpl = vi.fn();
    const empty = await getHistoricalRatesRange("2026-12-01", "2026-12-05", ["EUR"], "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findRatesRange: async () => [],
    });
    expect(empty.size).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();

    const failingFetch = vi.fn(async () => new Response("Server Error", { status: 500 }));
    const failed = await getHistoricalRatesRange("2026-12-01", "2026-12-05", ["CHF"], "EUR", {
      fetchImpl: failingFetch as unknown as typeof fetch,
      findRatesRange: async () => [],
      todayUtc: () => "2026-12-20",
    });
    expect(failed.get("CHF")?.size).toBe(0);
  });

  it("rejects invalid ISO dates and formats very small positive rates cleanly", async () => {
    await expect(getHistoricalRate("2026/12/01", "CHF", "EUR")).rejects.toThrow("Invalid ISO date");

    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "IDR",
            date: "2026-12-10",
            rates: { EUR: 0.0000581234 },
          }),
          { status: 200 },
        ),
    );
    const result = await getHistoricalRate("2026-12-10", "IDR", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      findExactRate: async () => null,
      upsertRates: async () => {},
      todayUtc: () => "2026-12-20",
    });
    expect(result).toEqual({ rate: "0.0000581234", effectiveDate: "2026-12-10" });
  });

  it("caches valid latest rates, ignores invalid entries, and handles historical non-200 responses", async () => {
    const stored: FxCacheRow[] = [];
    const latestFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            amount: 1,
            base: "EUR",
            date: "2026-12-18",
            rates: { CHF: 0.94, BAD: -1, ZERO: 0 },
          }),
          { status: 200 },
        ),
    );

    const latest = await getLatestRates("eur", {
      fetchImpl: latestFetch as unknown as typeof fetch,
      findLatestRatesByBase: async () => ({}),
      upsertRates: async (rows) => {
        stored.push(...rows);
      },
      todayUtc: () => "2026-12-20",
    });
    expect(latest.rates).toEqual({ CHF: { rate: "0.94", effectiveDate: "2026-12-18" } });
    expect(stored).toHaveLength(1);

    const notFound = vi.fn(async () => new Response("Not Found", { status: 404 }));
    const fallback = await getHistoricalRate("2026-12-10", "CHF", "EUR", {
      fetchImpl: notFound as unknown as typeof fetch,
      findExactRate: async () => null,
      findClosestRate: async () => ({ rate: "1.06", effectiveDate: "2026-12-09" }),
      todayUtc: () => "2026-12-20",
    });
    expect(fallback).toEqual({ rate: "1.06", effectiveDate: "2026-12-09" });

    // Non-positive or missing rate payload in 200 response falls back to closest cached rate.
    const emptyRates = vi.fn(
      async () =>
        new Response(JSON.stringify({ amount: 1, base: "CHF", date: "2026-12-10", rates: {} }), {
          status: 200,
        }),
    );
    const missingFallback = await getHistoricalRate("2026-12-10", "CHF", "EUR", {
      fetchImpl: emptyRates as unknown as typeof fetch,
      findExactRate: async () => null,
      findClosestRate: async () => ({ rate: "1.05", effectiveDate: "2026-12-08" }),
      todayUtc: () => "2026-12-20",
    });
    expect(missingFallback).toEqual({ rate: "1.05", effectiveDate: "2026-12-08" });

    expect(await resolveRateFromRange(new Map(), "2026-12-10", "EUR", "eur")).toEqual({
      rate: "1",
      effectiveDate: "2026-12-10",
    });
  });

  describe("resolveFxSnapshots and resolveSingleFxSnapshot", () => {
    it("serves full ranges directly from Postgres cache without calling Frankfurter", async () => {
      const fetchImpl = vi.fn();
      const upsertRates = vi.fn();
      const cachedRows: FxCacheRow[] = [
        {
          rateDate: "2026-12-04",
          effectiveDate: "2026-12-04",
          baseCurrency: "CHF",
          quoteCurrency: "EUR",
          rate: "1.05",
        },
        {
          rateDate: "2026-12-07",
          effectiveDate: "2026-12-07",
          baseCurrency: "CHF",
          quoteCurrency: "EUR",
          rate: "1.06",
        },
        {
          rateDate: "2026-12-08",
          effectiveDate: "2026-12-08",
          baseCurrency: "CHF",
          quoteCurrency: "EUR",
          rate: "1.065",
        },
        {
          rateDate: "2026-12-09",
          effectiveDate: "2026-12-09",
          baseCurrency: "CHF",
          quoteCurrency: "EUR",
          rate: "1.07",
        },
      ];

      const snapshots = await resolveFxSnapshots(
        [
          { occurredDate: "2026-12-06", amountCents: 10_000, currency: "CHF" }, // Sunday -> binary search finds Fri 2026-12-04
          { occurredDate: "2026-12-08", amountCents: 20_000, currency: "CHF" }, // Tuesday -> exact hit 2026-12-08
          { occurredDate: "2026-12-09", amountCents: 5_000, currency: "EUR" }, // Native currency
        ],
        "EUR",
        {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          findRatesRange: async () => cachedRows,
          upsertRates,
          todayUtc: () => "2026-12-20",
        },
      );

      expect(fetchImpl).not.toHaveBeenCalled();
      expect(upsertRates).not.toHaveBeenCalled();
      expect(snapshots).toEqual([
        {
          convertedAmountCents: 10_500,
          convertedCurrency: "EUR",
          fxRate: "1.05",
          fxRateDate: "2026-12-04",
        },
        {
          convertedAmountCents: 21_300,
          convertedCurrency: "EUR",
          fxRate: "1.065",
          fxRateDate: "2026-12-08",
        },
        {
          convertedAmountCents: 5_000,
          convertedCurrency: "EUR",
          fxRate: "1",
          fxRateDate: "2026-12-09",
        },
      ]);
    });

    it("fetches from Frankfurter when mid-week trading days are missing from a sparse DB cache", async () => {
      const fetchImpl = vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              amount: 1,
              base: "EUR",
              start_date: "2026-11-28",
              end_date: "2026-12-11",
              rates: {
                "2026-12-07": { CHF: 0.95 },
                "2026-12-08": { CHF: 0.92 },
                "2026-12-11": { CHF: 0.94 },
              },
            }),
            { status: 200 },
          ),
      );

      // Only Monday Dec 7 and Friday Dec 11 exist in DB; Tuesday Dec 8 is missing.
      const snapshots = await resolveFxSnapshots(
        [
          { occurredDate: "2026-12-07", amountCents: 10_000, currency: "CHF" },
          { occurredDate: "2026-12-08", amountCents: 10_000, currency: "CHF" },
          { occurredDate: "2026-12-11", amountCents: 10_000, currency: "CHF" },
        ],
        "EUR",
        {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          findRatesRange: async () => [
            {
              rateDate: "2026-12-07",
              effectiveDate: "2026-12-07",
              baseCurrency: "CHF",
              quoteCurrency: "EUR",
              rate: "1.052632",
            },
            {
              rateDate: "2026-12-11",
              effectiveDate: "2026-12-11",
              baseCurrency: "CHF",
              quoteCurrency: "EUR",
              rate: "1.06383",
            },
          ],
          upsertRates: async () => {},
          todayUtc: () => "2026-12-20",
        },
      );

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(snapshots[1]?.fxRateDate).toBe("2026-12-08");
      expect(snapshots[1]?.fxRate).toBe("1.086957");
    });

    it("falls back to getHistoricalRate instead of applying stale partial DB rows on range fetch failure", async () => {
      const fetchImpl = vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("..")) {
          return new Response("Service Unavailable", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            amount: 1,
            base: "CHF",
            date: "2026-12-18",
            rates: { EUR: 1.09 },
          }),
          { status: 200 },
        );
      });

      const snapshots = await resolveFxSnapshots(
        [{ occurredDate: "2026-12-18", amountCents: 10_000, currency: "CHF" }],
        "EUR",
        {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          findRatesRange: async () => [
            {
              rateDate: "2026-01-05",
              effectiveDate: "2026-01-05",
              baseCurrency: "CHF",
              quoteCurrency: "EUR",
              rate: "0.95",
            },
          ],
          findExactRate: async () => null,
          upsertRates: async () => {},
          todayUtc: () => "2026-12-20",
        },
      );

      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(snapshots[0]).toEqual({
        convertedAmountCents: 10_900,
        convertedCurrency: "EUR",
        fxRate: "1.09",
        fxRateDate: "2026-12-18",
      });
    });

    it("only calls Frankfurter for currencies missing from DB cache", async () => {
      const stored: FxCacheRow[] = [];
      const fetchImpl = vi.fn(
        async (_input: string | URL | Request) =>
          new Response(
            JSON.stringify({
              amount: 1,
              base: "EUR",
              start_date: "2026-11-24",
              end_date: "2026-12-04",
              rates: {
                "2026-12-04": { USD: 1.08 },
              },
            }),
            { status: 200 },
          ),
      );

      const snapshots = await resolveFxSnapshots(
        [
          { occurredDate: "2026-12-04", amountCents: 10_000, currency: "CHF" },
          { occurredDate: "2026-12-04", amountCents: 10_000, currency: "USD" },
        ],
        "EUR",
        {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          findRatesRange: async () => [
            {
              rateDate: "2026-12-04",
              effectiveDate: "2026-12-04",
              baseCurrency: "CHF",
              quoteCurrency: "EUR",
              rate: "1.05",
            },
          ],
          upsertRates: async (rows) => {
            stored.push(...rows);
          },
          todayUtc: () => "2026-12-20",
        },
      );

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("symbols=USD");
      expect(String(fetchImpl.mock.calls[0]?.[0])).not.toContain("CHF");
      expect(stored).toHaveLength(1);
      expect(stored[0]?.baseCurrency).toBe("USD");
      expect(snapshots[0]?.fxRate).toBe("1.05");
      expect(snapshots[1]?.convertedCurrency).toBe("EUR");
    });

    it("deduplicates fallback fetches when multiple items share the same missing date and currency", async () => {
      const findExactRate = vi.fn(async () => null);
      const fetchImpl = vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("..")) {
          // Simulate range fetch failure so every row falls back.
          return new Response("Service Unavailable", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            amount: 1,
            base: "CHF",
            date: "2026-12-04",
            rates: { EUR: 1.05 },
          }),
          { status: 200 },
        );
      });

      const snapshots = await resolveFxSnapshots(
        [
          { occurredDate: "2026-12-05", amountCents: 1_000, currency: "CHF" },
          { occurredDate: "2026-12-05", amountCents: 2_000, currency: "CHF" },
          { occurredDate: "2026-12-05", amountCents: 3_000, currency: "CHF" },
        ],
        "EUR",
        {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          findRatesRange: async () => [],
          findExactRate,
          upsertRates: async () => {},
          todayUtc: () => "2026-12-20",
        },
      );

      // 1 failed range call + 1 deduplicated single-date fallback call (not 3!).
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(findExactRate).toHaveBeenCalledTimes(1);
      expect(snapshots.map((s) => s.convertedAmountCents)).toEqual([1_050, 2_100, 3_150]);
    });

    it("returns null snapshot fields when converted amount exceeds int32 bounds", async () => {
      const snapshot = await resolveSingleFxSnapshot(
        {
          occurredDate: "2026-12-04",
          amountCents: MAX_SAFE_INT32_CENTS,
          currency: "CHF",
        },
        "EUR",
        {
          findExactRate: async () => ({ rate: "2", effectiveDate: "2026-12-04" }),
          todayUtc: () => "2026-12-20",
        },
      );

      expect(snapshot).toEqual({
        convertedAmountCents: null,
        convertedCurrency: null,
        fxRate: null,
        fxRateDate: null,
      });
    });
  });
});
