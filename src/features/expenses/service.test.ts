import { describe, expect, it } from "vitest";

import { parseCsvExpenses } from "./lib/csv-parser";
import { assignOccurrenceHashes } from "./lib/dedupe";
import { parsePdfExpenseStatement } from "./lib/pdf-parser";
import { createManualExpenseSchema, updateExpenseSchema } from "./schemas";
import {
  buildBreakdown,
  buildMonthlyPeriodSeriesFromAggregates,
  buildWeeklyPeriodSeries,
  computeCategoryCounts,
  computeCurrencySummary,
  computeMonthOverMonthDelta,
  type ExpenseRecord,
  filterExpensesList,
  getEffectiveAmount,
  getPreviousMonthKey,
  prepareStatementImport,
  resolveActiveMonth,
  sortExpensesList,
} from "./service";

describe("expenses domain service", () => {
  it("leaves out rows too large for the amount column and counts them", async () => {
    const csv = [
      "Date,Description,Amount",
      "2026-12-01,Coffee,4.50",
      "2026-12-02,Typo,30000000.00",
    ];

    const { rows, oversizedRows } = await prepareStatementImport({
      userId: "user-1",
      filename: "statement.csv",
      bytes: new TextEncoder().encode(csv.join("\n")),
    });

    expect(rows.map((row) => row.amountCents)).toEqual([450]);
    expect(oversizedRows).toBe(1);
  });

  it("parses Swiss semicolon CSV statements, skips credits, and handles Swiss apostrophe amounts", () => {
    const csv = [
      "Account: CH93 0000 0000 1111 2222 3",
      "Datum;Buchungstext;Belastung;Gutschrift;Waehrung",
      "03.11.2026;Wincasa Immobilien Rent;1'680.00;;CHF",
      "12.11.2026;Payroll Deposit;;5'800.00;CHF",
      "14.11.2026;Coop Supermarkt Basel;42,90;;CHF",
    ].join("\n");

    const rows = parseCsvExpenses(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      occurredDate: "2026-11-03",
      monthKey: "2026-11",
      amountCents: 168000,
      category: "Housing",
      currency: "CHF",
    });
    expect(rows[1]).toMatchObject({
      occurredDate: "2026-11-14",
      amountCents: 4290,
      category: "Groceries",
    });
  });

  it("preserves explicit valid CSV categories case-insensitively", () => {
    const csv = [
      "Date,Merchant,Description,Category,Amount,Currency",
      "2026-11-20,Corner Shop,Lunch sandwich,dining,14.50,EUR",
      "2026-11-21,Unknown Store,Misc purchase,unlisted,9.99,EUR",
    ].join("\n");

    const rows = parseCsvExpenses(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.category).toBe("Dining");
    expect(rows[1]?.category).toBe("Other");
  });

  it("assigns deterministic hashes that keep genuine same-day repeats while deduplicating overlapping uploads", async () => {
    const initialCsv = [
      "Booking date;Description;Debit;Credit;Currency",
      "2026-10-03;Wincasa Immobilien Rent October;1680.00;;CHF",
      "2026-11-08;Netflix Subscription;24.90;;CHF",
      "2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF",
      "2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF",
      "2026-11-15;SBB CFF FFS Bern Return;68.00;;CHF",
      "2026-11-17;Esselunga Milano Groceries;52.40;;EUR",
      "2026-11-19;Apotheke Bellevue;44.50;;CHF",
    ].join("\n");
    const overlapCsv = [
      "Booking date;Description;Debit;Credit;Currency",
      "2026-11-08;Netflix Subscription;24.90;;CHF",
      "2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF",
      "2026-11-12;Kaffee Zuerich Espresso;5.50;;CHF",
      "2026-11-15;SBB CFF FFS Bern Return;68.00;;CHF",
      "2026-11-17;Esselunga Milano Groceries;52.40;;EUR",
      "2026-11-19;Apotheke Bellevue;44.50;;CHF",
      "2026-11-22;Migros City Groceries;78.90;;CHF",
      "2026-11-25;Swisscom Mobile & Fiber;89.00;;CHF",
      "2026-11-28;Bistro Enge Dinner;64.20;;CHF",
    ].join("\n");

    const initialRows = parseCsvExpenses(initialCsv);
    const overlapRows = parseCsvExpenses(overlapCsv);

    const hashedInitial = await assignOccurrenceHashes("user-1", initialRows);
    const hashedOverlap = await assignOccurrenceHashes("user-1", overlapRows);

    const coffees = hashedInitial.filter((row) => row.merchant === "Kaffee Zuerich Espresso");
    expect(coffees).toHaveLength(2);
    expect(coffees[0]?.dedupeHash).not.toBe(coffees[1]?.dedupeHash);

    const initialHashSet = new Set(hashedInitial.map((row) => row.dedupeHash));
    const skipped = hashedOverlap.filter((row) => initialHashSet.has(row.dedupeHash));
    const inserted = hashedOverlap.filter((row) => !initialHashSet.has(row.dedupeHash));

    expect(skipped).toHaveLength(6);
    expect(inserted).toHaveLength(3);
  });

  it("extracts transactions from binary PDF statements", () => {
    const lines = [
      "Viseca Card Statement November 2026",
      "2026-11-26 Coop Supermarkt Basel CHF 54.80",
      "2026-11-27 Spotify Premium Family CHF 22.90",
      "2026-11-29 SBB Mobile App Ticket CHF 19.40",
      "2026-11-30 Hotel Krone Chur CHF 185.00",
    ];
    const stream = [
      "BT",
      "/F1 10 Tf",
      "48 760 Td",
      "14 TL",
      ...lines.map((line, i) => (i === 0 ? `(${line}) Tj` : `T* (${line}) Tj`)),
      "ET",
    ].join("\n");
    const pdfBytes = new TextEncoder().encode(
      `%PDF-1.4\n1 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n%%EOF\n`,
    );
    const result = parsePdfExpenseStatement(pdfBytes);

    expect(result.rows).toHaveLength(4);
    expect(result.rows[0]).toMatchObject({
      occurredDate: "2026-11-26",
      category: "Groceries",
      amountCents: 5480,
      currency: "CHF",
    });
    expect(result.rows[3]).toMatchObject({
      occurredDate: "2026-11-30",
      category: "Travel",
      amountCents: 18500,
    });
  });

  it("resolves the latest active month when unspecified and keeps weekly/category summaries accurate", () => {
    const resolved = resolveActiveMonth(["2026-11", "2026-10"], undefined, "2026-12");
    expect(resolved).toEqual({
      activeMonth: "2026-11",
      isLatestActiveFallback: true,
    });

    const records: ExpenseRecord[] = [
      {
        id: "1",
        occurredDate: "2026-11-02",
        monthKey: "2026-11",
        merchant: "Wincasa",
        description: "Rent",
        category: "Housing",
        amountCents: 168000,
        currency: "CHF",
        createdAt: "2026-11-02T10:00:00.000Z",
      },
      {
        id: "2",
        occurredDate: "2026-11-16",
        monthKey: "2026-11",
        merchant: "Coop",
        description: "Food",
        category: "Groceries",
        amountCents: 8400,
        currency: "CHF",
        createdAt: "2026-11-16T10:00:00.000Z",
      },
      {
        id: "3",
        occurredDate: "2026-11-18",
        monthKey: "2026-11",
        merchant: "Lidl",
        description: "Groceries",
        category: "Groceries",
        amountCents: 1600,
        currency: "EUR",
        createdAt: "2026-11-18T10:00:00.000Z",
      },
    ];

    const summary = computeCurrencySummary(records, "CHF");
    expect(summary.primaryCurrency).toBe("CHF");
    expect(summary.primaryTotalCents).toBe(176400);
    expect(summary.secondaryTotals).toEqual([{ currency: "EUR", totalCents: 1600 }]);

    const weekly = buildWeeklyPeriodSeries({
      allExpenses: records,
      activeMonth: "2026-11",
      primaryCurrency: "CHF",
    });
    expect(weekly).toHaveLength(5);
    expect(weekly[0]?.isPeak).toBe(true);
    expect(weekly[0]?.totalCents).toBe(168000);

    const breakdown = buildBreakdown(records, "category", "CHF");
    expect(breakdown[0]).toMatchObject({ label: "Housing", isTop: true, sharePercent: 95 });
    expect(breakdown[1]).toMatchObject({ label: "Groceries", isTop: false, sharePercent: 5 });
  });

  it("sums converted historical snapshots across currencies and preserves per-day rates", () => {
    const records: ExpenseRecord[] = [
      {
        id: "day-1",
        occurredDate: "2026-11-01",
        monthKey: "2026-11",
        merchant: "Coop",
        description: "Day 1",
        category: "Groceries",
        amountCents: 10000,
        currency: "CHF",
        convertedAmountCents: 9800,
        convertedCurrency: "EUR",
        fxRate: "0.98",
        fxRateDate: "2026-11-01",
        createdAt: "2026-11-01T10:00:00.000Z",
      },
      {
        id: "day-2",
        occurredDate: "2026-11-02",
        monthKey: "2026-11",
        merchant: "Migros",
        description: "Day 2",
        category: "Groceries",
        amountCents: 10000,
        currency: "CHF",
        convertedAmountCents: 9700,
        convertedCurrency: "EUR",
        fxRate: "0.97",
        fxRateDate: "2026-11-02",
        createdAt: "2026-11-02T10:00:00.000Z",
      },
      {
        id: "eur-native",
        occurredDate: "2026-11-03",
        monthKey: "2026-11",
        merchant: "Esselunga",
        description: "Native EUR",
        category: "Groceries",
        amountCents: 5000,
        currency: "EUR",
        convertedAmountCents: 5000,
        convertedCurrency: "EUR",
        fxRate: "1",
        fxRateDate: "2026-11-03",
        createdAt: "2026-11-03T10:00:00.000Z",
      },
      {
        id: "unconverted-jpy",
        occurredDate: "2026-11-04",
        monthKey: "2026-11",
        merchant: "Tokyo Cafe",
        description: "No rate",
        category: "Dining",
        amountCents: 1200,
        currency: "JPY",
        createdAt: "2026-11-04T10:00:00.000Z",
      },
    ];

    const summary = computeCurrencySummary(records, "EUR");
    expect(summary.primaryCurrency).toBe("EUR");
    expect(summary.primaryTotalCents).toBe(24500);
    expect(summary.secondaryTotals).toEqual([{ currency: "JPY", totalCents: 1200 }]);

    const breakdown = buildBreakdown(records, "category", "EUR");
    expect(breakdown).toEqual([
      {
        label: "Groceries",
        totalCents: 24500,
        count: 3,
        sharePercent: 100,
        currency: "EUR",
        isTop: true,
      },
    ]);

    expect(computeCurrencySummary([], "EUR")).toEqual({
      primaryCurrency: "EUR",
      primaryTotalCents: 0,
      secondaryTotals: [],
      transactionCount: 0,
    });
    const [day1, , eurNative, unconvertedJpy] = records;
    if (day1 && eurNative && unconvertedJpy) {
      expect(getEffectiveAmount(day1, "EUR")).toBe(9800);
      expect(getEffectiveAmount(eurNative, "EUR")).toBe(5000);
      expect(getEffectiveAmount(unconvertedJpy, "EUR")).toBeNull();
    }

    expect(filterExpensesList(records, { q: "coop" })).toHaveLength(1);
    expect(filterExpensesList(records, { merchant: "Migros" })).toHaveLength(1);
    expect(filterExpensesList(records, { category: "Dining" })).toHaveLength(1);
  });

  it("sums monthly aggregates in the default currency and keeps an empty active month", () => {
    const monthly = buildMonthlyPeriodSeriesFromAggregates({
      aggregates: [
        {
          monthKey: "2026-11",
          currency: "CHF",
          convertedCurrency: "EUR",
          amountCentsSum: "20000",
          convertedAmountCentsSum: "19500",
          convertedCount: "2",
          rowCount: "2",
        },
        {
          monthKey: "2026-11",
          currency: "EUR",
          convertedCurrency: null,
          amountCentsSum: "5000",
          convertedAmountCentsSum: "0",
          convertedCount: "0",
          rowCount: "1",
        },
        {
          monthKey: "2026-11",
          currency: "JPY",
          convertedCurrency: null,
          amountCentsSum: "1200",
          convertedAmountCentsSum: "0",
          convertedCount: "0",
          rowCount: "1",
        },
      ],
      activeMonth: "2026-12",
      primaryCurrency: "EUR",
      locale: "it",
    });

    expect(monthly).toMatchObject([
      { key: "2026-11", totalCents: 24_500, count: 3, isPeak: true },
      { key: "2026-12", totalCents: 0, count: 0, isPeak: false },
    ]);
  });

  it("validates calendar dates and inputs in createManualExpenseSchema", () => {
    expect(
      createManualExpenseSchema.safeParse({
        occurredDate: "2026-12-20",
        merchant: "Coop",
        category: "Groceries",
        amount: "42.50",
        currency: "chf",
      }).success,
    ).toBe(true);

    expect(
      createManualExpenseSchema.safeParse({
        occurredDate: "2026-02-31",
        merchant: "Coop",
        category: "Groceries",
        amount: "42.50",
        currency: "EUR",
      }).success,
    ).toBe(false);

    expect(
      createManualExpenseSchema.safeParse({
        occurredDate: "2026-12-20",
        merchant: "",
        category: "Groceries",
        amount: "10",
        currency: "EUR",
      }).success,
    ).toBe(false);

    expect(
      updateExpenseSchema.safeParse({
        id: "exp-1",
        occurredDate: "2026-12-20",
        merchant: "Coop",
        description: "Weekly shop",
        category: "Groceries",
        amount: "42.50",
        currency: "CHF",
      }).success,
    ).toBe(true);
  });

  it("sorts expenses, computes month-over-month delta, resolves default dates, and counts active-month categories", () => {
    const records: ExpenseRecord[] = [
      {
        id: "oct-1",
        occurredDate: "2026-10-10",
        monthKey: "2026-10",
        merchant: "Rent Oct",
        description: "Rent",
        category: "Housing",
        amountCents: 200000,
        currency: "CHF",
        createdAt: "2026-10-10T10:00:00.000Z",
      },
      {
        id: "nov-1",
        occurredDate: "2026-11-05",
        monthKey: "2026-11",
        merchant: "Coop",
        description: "Groceries",
        category: "Groceries",
        amountCents: 10000,
        currency: "CHF",
        createdAt: "2026-11-05T10:00:00.000Z",
      },
      {
        id: "nov-2",
        occurredDate: "2026-11-12",
        monthKey: "2026-11",
        merchant: "Rent Nov",
        description: "Rent",
        category: "Housing",
        amountCents: 170000,
        currency: "CHF",
        createdAt: "2026-11-12T10:00:00.000Z",
      },
      {
        id: "nov-3",
        occurredDate: "2026-11-18",
        monthKey: "2026-11",
        merchant: "Esselunga",
        description: "Groceries",
        category: "Groceries",
        amountCents: 9000,
        currency: "EUR",
        convertedAmountCents: 8400,
        convertedCurrency: "CHF",
        createdAt: "2026-11-18T10:00:00.000Z",
      },
    ];

    const novRecords = filterExpensesList(records, { monthKey: "2026-11" });
    expect(sortExpensesList(novRecords, "date_desc", "CHF").map((r) => r.id)).toEqual([
      "nov-3",
      "nov-2",
      "nov-1",
    ]);
    expect(sortExpensesList(novRecords, "date_asc", "CHF").map((r) => r.id)).toEqual([
      "nov-1",
      "nov-2",
      "nov-3",
    ]);
    expect(sortExpensesList(novRecords, "amount_desc", "CHF").map((r) => r.id)).toEqual([
      "nov-2",
      "nov-1",
      "nov-3",
    ]);
    expect(sortExpensesList(novRecords, "amount_asc", "CHF").map((r) => r.id)).toEqual([
      "nov-3",
      "nov-1",
      "nov-2",
    ]);

    expect(getPreviousMonthKey("2026-01")).toBe("2025-12");
    expect(getPreviousMonthKey("2026-11")).toBe("2026-10");

    const delta = computeMonthOverMonthDelta(records, "2026-11", 188400, "CHF");
    expect(delta).toEqual({
      previousMonth: "2026-10",
      previousTotalCents: 200000,
      deltaPercent: -6,
    });
    expect(computeMonthOverMonthDelta(records, "2026-10", 200000, "CHF")).toBeNull();

    expect(computeCategoryCounts(novRecords)).toEqual([
      { category: "Groceries", count: 2 },
      { category: "Housing", count: 1 },
    ]);
  });
});
