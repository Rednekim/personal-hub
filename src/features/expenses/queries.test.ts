import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSelectResults, mockSelectCalls, mockSelectDistinctCalls } = vi.hoisted(() => ({
  mockSelectResults: [] as unknown[][],
  mockSelectCalls: [] as unknown[],
  mockSelectDistinctCalls: [] as unknown[],
}));

function makeQueryChain(rows: unknown[]) {
  const promise = Promise.resolve(rows);
  const chain = Object.assign(promise, {
    from: () => chain,
    leftJoin: () => chain,
    where: () => chain,
    groupBy: () => chain,
    orderBy: () => chain,
    limit: () => promise,
  });
  return chain;
}

vi.mock("@/server/db", () => ({
  db: {
    select: (fields?: unknown) => {
      mockSelectCalls.push(fields);
      return makeQueryChain(mockSelectResults.shift() ?? []);
    },
    selectDistinct: (fields?: unknown) => {
      mockSelectDistinctCalls.push(fields);
      return makeQueryChain(mockSelectResults.shift() ?? []);
    },
  },
}));

import { getExpensesPageData } from "./queries";

describe("getExpensesPageData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectResults.length = 0;
    mockSelectCalls.length = 0;
    mockSelectDistinctCalls.length = 0;
  });

  it("skips second-phase expense queries cleanly when the user has zero expenses", async () => {
    mockSelectResults.push(
      [{ defaultCurrency: "CHF" }], // user default currency
      [], // distinct months -> empty
      [], // recent imports
    );

    const data = await getExpensesPageData("user-1", {
      sort: "date_desc",
      groupBy: "week",
      breakdownBy: "category",
    });

    expect(data.defaultCurrency).toBe("CHF");
    expect(data.hasExpenses).toBe(false);
    expect(data.filteredExpenses).toEqual([]);
    expect(data.monthDelta).toBeNull();
    // Phase 1 only: user + recent imports via select(), distinct months via selectDistinct().
    expect(mockSelectCalls).toHaveLength(2);
    expect(mockSelectDistinctCalls).toHaveLength(1);
  });

  it("scopes week view to active and previous months and skips monthly SQL aggregation", async () => {
    const createdAt = new Date("2026-12-10T10:00:00.000Z");
    mockSelectResults.push(
      [{ defaultCurrency: "EUR" }], // user
      [{ monthKey: "2026-12" }, { monthKey: "2026-11" }, { monthKey: "2026-06" }], // distinct months
      [], // recent imports
      [
        // scoped expenses (only 2026-12 and 2026-11)
        {
          id: "exp-1",
          occurredDate: "2026-12-08",
          monthKey: "2026-12",
          merchant: "Migros",
          description: "Groceries",
          category: "Groceries",
          amountCents: 12_000,
          currency: "EUR",
          convertedAmountCents: 12_000,
          convertedCurrency: "EUR",
          fxRate: "1",
          fxRateDate: "2026-12-08",
          createdAt,
        },
        {
          id: "exp-prev",
          occurredDate: "2026-11-15",
          monthKey: "2026-11",
          merchant: "Coop",
          description: "Groceries",
          category: "Groceries",
          amountCents: 10_000,
          currency: "EUR",
          convertedAmountCents: 10_000,
          convertedCurrency: "EUR",
          fxRate: "1",
          fxRateDate: "2026-11-15",
          createdAt,
        },
      ],
    );

    const data = await getExpensesPageData("user-1", {
      month: "2026-12",
      sort: "date_desc",
      groupBy: "week",
      breakdownBy: "category",
    });

    // Phase 1 (2 select + 1 selectDistinct) + Phase 2 (scoped rows only, no monthly aggregate query).
    expect(mockSelectCalls).toHaveLength(3);
    expect(mockSelectDistinctCalls).toHaveLength(1);
    expect(data.activeMonth).toBe("2026-12");
    expect(data.availableMonths).toEqual(["2026-12", "2026-11", "2026-06"]);
    expect(data.hasExpenses).toBe(true);
    expect(data.filteredExpenses.map((e) => e.id)).toEqual(["exp-1"]);
    expect(data.monthDelta).toEqual({
      previousMonth: "2026-11",
      previousTotalCents: 10_000,
      deltaPercent: 20,
    });
    expect(data.periodSeries.map((b) => b.key)).toEqual(["w1", "w2", "w3", "w4", "w5"]);
    expect(data.periodSeries.find((b) => b.key === "w2")?.totalCents).toBe(12_000);
  });

  it("uses SQL monthly aggregates for groupBy: month without loading historical rows", async () => {
    const createdAt = new Date("2026-12-10T10:00:00.000Z");
    mockSelectResults.push(
      [{ defaultCurrency: "EUR" }], // user
      [{ monthKey: "2026-12" }, { monthKey: "2026-11" }, { monthKey: "2026-10" }], // distinct months
      [], // recent imports
      [
        {
          id: "exp-1",
          occurredDate: "2026-12-08",
          monthKey: "2026-12",
          merchant: "SBB",
          description: "Train ticket",
          category: "Transport",
          amountCents: 5_000,
          currency: "CHF",
          convertedAmountCents: 5_300,
          convertedCurrency: "EUR",
          fxRate: "1.06",
          fxRateDate: "2026-12-08",
          createdAt,
        },
      ],
      [
        // SQL monthly aggregates grouped by (month_key, currency, converted_currency)
        {
          monthKey: "2026-12",
          currency: "CHF",
          convertedCurrency: "EUR",
          amountCentsSum: 5_000,
          convertedAmountCentsSum: 5_300,
          convertedCount: 1,
          rowCount: 1,
        },
        {
          monthKey: "2026-11",
          currency: "EUR",
          convertedCurrency: null,
          amountCentsSum: 9_000,
          convertedAmountCentsSum: 0,
          convertedCount: 0,
          rowCount: 2,
        },
        {
          monthKey: "2026-10",
          currency: "EUR",
          convertedCurrency: "EUR",
          amountCentsSum: 4_000,
          convertedAmountCentsSum: 4_000,
          convertedCount: 1,
          rowCount: 1,
        },
      ],
    );

    const data = await getExpensesPageData(
      "user-1",
      {
        month: "2026-12",
        sort: "date_desc",
        groupBy: "month",
        breakdownBy: "category",
      },
      "en",
    );

    // Phase 1 (2 select + 1 selectDistinct) + Phase 2 (scoped rows + monthly aggregate).
    expect(mockSelectCalls).toHaveLength(4);
    expect(
      data.periodSeries.map((b) => ({ key: b.key, total: b.totalCents, count: b.count })),
    ).toEqual([
      { key: "2026-10", total: 4_000, count: 1 },
      { key: "2026-11", total: 9_000, count: 2 },
      { key: "2026-12", total: 5_300, count: 1 },
    ]);
    expect(data.periodSeries.find((b) => b.key === "2026-11")?.isPeak).toBe(true);
  });

  it.each([
    { q: "coop", matches: [{ monthKey: "2026-11", count: 2 }], queries: 4 },
    { q: "migros", matches: [], queries: 3 },
  ])("looks in other months only when $q has no match this month", async (scenario) => {
    mockSelectResults.push(
      [{ defaultCurrency: "EUR" }],
      [{ monthKey: "2026-12" }, { monthKey: "2026-11" }],
      [], // recent imports
      [
        {
          id: "exp-1",
          occurredDate: "2026-12-08",
          monthKey: "2026-12",
          merchant: "Migros",
          description: "Food",
          category: "Groceries",
          amountCents: 12_000,
          currency: "EUR",
          convertedAmountCents: null,
          convertedCurrency: null,
          fxRate: null,
          fxRateDate: null,
          createdAt: new Date("2026-12-10T10:00:00.000Z"),
        },
      ],
      scenario.matches,
    );

    const data = await getExpensesPageData("user-1", {
      month: "2026-12",
      sort: "date_desc",
      groupBy: "week",
      breakdownBy: "category",
      q: scenario.q,
    });

    expect(data.otherMonthMatches).toEqual(scenario.matches);
    expect(mockSelectCalls).toHaveLength(scenario.queries);
  });
});
