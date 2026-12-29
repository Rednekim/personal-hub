import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockLogger } = vi.hoisted(() => ({ mockLogger: { warn: vi.fn() } }));
vi.mock("@/server/logger", () => ({ logger: mockLogger }));

import { type FxOptions, resolveFxSnapshots, resolveSingleFxSnapshot } from "./frankfurter";

const EMPTY = {
  convertedAmountCents: null,
  convertedCurrency: null,
  fxRate: null,
  fxRateDate: null,
};

/** Friday 18, Monday 21 to Thursday 24 December 2026. The 25th is a holiday without a rate. */
const CHF_TO_EUR = {
  "2026-12-18": { EUR: 1.05 },
  "2026-12-21": { EUR: 1.06 },
  "2026-12-24": { EUR: 1.08 },
};

const fetchImpl = vi.fn<NonNullable<FxOptions["fetchImpl"]>>();
const onRequestFailed = vi.fn();
const options: FxOptions = { fetchImpl, onRequestFailed, todayUtc: () => "2026-12-28" };

function chf(occurredDate: string, amountCents = 10_000) {
  return { occurredDate, amountCents, currency: "CHF" };
}

describe("resolveFxSnapshots", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchImpl.mockImplementation(async () => Response.json({ rates: CHF_TO_EUR }));
  });

  it.each([
    ["a weekday", "2026-12-21", "2026-12-21", 10_600],
    ["a weekend", "2026-12-20", "2026-12-18", 10_500],
    ["a holiday", "2026-12-25", "2026-12-24", 10_800],
    ["a future date", "2027-02-01", "2026-12-24", 10_800],
  ])("uses the last rate on or before %s", async (_label, date, rateDate, cents) => {
    expect(await resolveSingleFxSnapshot(chf(date), "EUR", options)).toEqual({
      convertedAmountCents: cents,
      convertedCurrency: "EUR",
      fxRate: String(cents / 10_000),
      fxRateDate: rateDate,
    });
  });

  it("makes one request per currency for 90 dates and ends it today", async () => {
    const items = Array.from({ length: 90 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 9, 5 + index)).toISOString().slice(0, 10);
      return [chf(date), { ...chf(date), currency: "USD" }];
    }).flat();

    const snapshots = await resolveFxSnapshots(items, "EUR", options);

    expect(snapshots).toHaveLength(180);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      "https://api.frankfurter.dev/v1/2026-09-25..2026-12-28?base=CHF&symbols=EUR",
      "https://api.frankfurter.dev/v1/2026-09-25..2026-12-28?base=USD&symbols=EUR",
    ]);
  });

  it("asks for a valid range when every date is in the future", async () => {
    await resolveFxSnapshots([chf("2027-02-01"), chf("2027-03-01")], "EUR", options);

    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("/2026-12-18..2026-12-28?"),
      expect.anything(),
    );
  });

  it("copies the amount without a request when the currency is the same", async () => {
    expect(await resolveSingleFxSnapshot(chf("2027-02-01"), "CHF", options)).toEqual({
      convertedAmountCents: 10_000,
      convertedCurrency: "CHF",
      fxRate: "1",
      fxRateDate: "2027-02-01",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("leaves an unsupported currency unconverted without reporting a failed request", async () => {
    fetchImpl.mockImplementation(async (url) =>
      url.includes("base=XAU")
        ? new Response(null, { status: 404 })
        : Response.json({ rates: CHF_TO_EUR }),
    );

    const snapshots = await resolveFxSnapshots(
      [{ ...chf("2026-12-21"), currency: "XAU" }, chf("2026-12-21")],
      "EUR",
      options,
    );

    expect(snapshots[0]).toEqual(EMPTY);
    expect(snapshots[1]?.convertedAmountCents).toBe(10_600);
    expect(onRequestFailed).not.toHaveBeenCalled();
  });

  it.each([
    ["an HTTP error", async () => new Response(null, { status: 503 })],
    ["a network error", async () => Promise.reject(new Error("network down"))],
    ["an unreadable body", async () => new Response("<html>")],
  ])("reports %s once per currency and leaves its expenses unconverted", async (_label, reply) => {
    fetchImpl.mockImplementation(reply);

    const snapshots = await resolveFxSnapshots(
      [chf("2026-12-21"), chf("2026-12-22"), chf("2026-12-23")],
      "EUR",
      options,
    );

    expect(snapshots).toEqual([EMPTY, EMPTY, EMPTY]);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(onRequestFailed).toHaveBeenCalledExactlyOnceWith("CHF");
    expect(mockLogger.warn).toHaveBeenCalledOnce();
  });

  it("ignores a rate more than ten days older than the expense", async () => {
    fetchImpl.mockResolvedValue(Response.json({ rates: { "2026-12-01": { EUR: 1.02 } } }));

    const snapshots = await resolveFxSnapshots(
      [chf("2026-12-11"), chf("2026-12-12")],
      "EUR",
      options,
    );

    expect(snapshots.map((snapshot) => snapshot.fxRateDate)).toEqual(["2026-12-01", null]);
  });

  it("leaves an amount above the 32-bit column limit unconverted", async () => {
    const snapshot = await resolveSingleFxSnapshot(
      chf("2026-12-21", 2_147_000_000),
      "EUR",
      options,
    );

    expect(snapshot).toEqual(EMPTY);
  });
});
