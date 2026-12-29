import { DEFAULT_CURRENCY, MAX_SAFE_INT32_CENTS, normalizeCurrency } from "@/lib/currency";
import { daysInMonth } from "@/lib/date";
import { formatMonthLabel } from "@/lib/format";
import { type AppLocale, DEFAULT_LOCALE, getDictionary } from "@/lib/i18n";

import { parseCsvExpenses } from "./lib/csv-parser";
import { assignOccurrenceHashes, type PreparedExpenseInsert } from "./lib/dedupe";
import { parsePdfExpenseStatement } from "./lib/pdf-parser";
import type { ParsedExpenseRow } from "./schemas";
import type {
  ActiveMonthResolution,
  BreakdownItem,
  CategoryCount,
  CurrencySummary,
  ExpenseBreakdownBy,
  ExpenseGroupBy,
  ExpenseImportRecord,
  ExpenseRecord,
  ExpenseSort,
  MonthDelta,
  PeriodBucket,
} from "./types";

export type {
  ActiveMonthResolution,
  BreakdownItem,
  CategoryCount,
  CurrencySummary,
  ExpenseImportRecord,
  ExpenseRecord,
  MonthDelta,
  PeriodBucket,
};

/** Resolves the active YYYY-MM month, picking the latest month with activity when unspecified. */
export function resolveActiveMonth(
  availableMonthsDesc: string[],
  requestedMonth: string | undefined,
  currentMonth: string,
): ActiveMonthResolution {
  if (requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)) {
    return {
      activeMonth: requestedMonth,
      isLatestActiveFallback: false,
    };
  }

  const latestActive = availableMonthsDesc[0];
  if (latestActive) {
    return {
      activeMonth: latestActive,
      isLatestActiveFallback: latestActive !== currentMonth,
    };
  }

  return {
    activeMonth: currentMonth,
    isLatestActiveFallback: false,
  };
}

/** Parses an uploaded CSV or PDF statement and attaches deterministic dedupe hashes. */
export async function prepareStatementImport(params: {
  userId: string;
  filename: string;
  bytes: Uint8Array;
  defaultCurrency?: string;
}): Promise<{
  fileType: "csv" | "pdf";
  rows: PreparedExpenseInsert[];
  /** Rows left out because the amount does not fit the database column. */
  oversizedRows: number;
}> {
  const lower = params.filename.toLowerCase();
  const isPdf = lower.endsWith(".pdf");
  const fileType: "csv" | "pdf" = isPdf ? "pdf" : "csv";

  let parsedRows: ParsedExpenseRow[];
  const defaultCurrency = normalizeCurrency(params.defaultCurrency ?? DEFAULT_CURRENCY);
  if (isPdf) {
    parsedRows = parsePdfExpenseStatement(params.bytes, defaultCurrency).rows;
  } else {
    const csvText = new TextDecoder("utf-8").decode(params.bytes);
    parsedRows = parseCsvExpenses(csvText, defaultCurrency);
  }

  const storable = parsedRows.filter((row) => row.amountCents <= MAX_SAFE_INT32_CENTS);
  const hashedRows = await assignOccurrenceHashes(params.userId, storable);
  return { fileType, rows: hashedRows, oversizedRows: parsedRows.length - storable.length };
}

/** Returns the expense amount in targetCurrency using the historical snapshot when available. */
export function getEffectiveAmount(item: ExpenseRecord, targetCurrency: string): number | null {
  const target = normalizeCurrency(targetCurrency);
  if (
    item.convertedCurrency &&
    normalizeCurrency(item.convertedCurrency) === target &&
    typeof item.convertedAmountCents === "number"
  ) {
    return item.convertedAmountCents;
  }
  if (normalizeCurrency(item.currency) === target) {
    return item.amountCents;
  }
  return null;
}

/** Computes headline currency total and unconverted secondary currency totals. */
export function computeCurrencySummary(
  expenses: ExpenseRecord[],
  defaultCurrency: string = DEFAULT_CURRENCY,
): CurrencySummary {
  const primaryCurrency = normalizeCurrency(defaultCurrency);
  if (expenses.length === 0) {
    return {
      primaryCurrency,
      primaryTotalCents: 0,
      secondaryTotals: [],
      transactionCount: 0,
    };
  }

  let primaryTotalCents = 0;
  const secondaryByCurrency = new Map<string, number>();

  for (const item of expenses) {
    const effective = getEffectiveAmount(item, primaryCurrency);
    if (effective !== null) {
      primaryTotalCents += effective;
      continue;
    }
    const ccy = normalizeCurrency(item.currency);
    secondaryByCurrency.set(ccy, (secondaryByCurrency.get(ccy) ?? 0) + item.amountCents);
  }

  const secondaryTotals = Array.from(secondaryByCurrency.entries())
    .toSorted((a, b) => b[1] - a[1])
    .map(([currency, totalCents]) => ({ currency, totalCents }));

  return {
    primaryCurrency,
    primaryTotalCents,
    secondaryTotals,
    transactionCount: expenses.length,
  };
}

/** Filters expenses by month, category, merchant, and free-text query. */
export function filterExpensesList(
  expenses: ExpenseRecord[],
  filters: {
    monthKey?: string;
    category?: string;
    merchant?: string;
    q?: string;
  },
): ExpenseRecord[] {
  const query = filters.q?.trim().toLowerCase() ?? "";
  return expenses.filter((item) => {
    if (filters.monthKey && item.monthKey !== filters.monthKey) {
      return false;
    }
    if (filters.category && item.category !== filters.category) {
      return false;
    }
    if (filters.merchant && item.merchant !== filters.merchant) {
      return false;
    }
    if (query) {
      const match =
        item.merchant.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);
      if (!match) {
        return false;
      }
    }
    return true;
  });
}

/** Sorts an expense list by occurred date or effective primary-currency amount. */
export function sortExpensesList(
  expenses: ExpenseRecord[],
  sort: ExpenseSort,
  primaryCurrency: string,
): ExpenseRecord[] {
  return expenses.toSorted((a, b) => {
    if (sort === "date_asc") {
      return a.occurredDate.localeCompare(b.occurredDate) || a.createdAt.localeCompare(b.createdAt);
    }
    if (sort === "amount_desc") {
      const aAmt = getEffectiveAmount(a, primaryCurrency) ?? a.amountCents;
      const bAmt = getEffectiveAmount(b, primaryCurrency) ?? b.amountCents;
      return bAmt - aAmt || b.occurredDate.localeCompare(a.occurredDate);
    }
    if (sort === "amount_asc") {
      const aAmt = getEffectiveAmount(a, primaryCurrency) ?? a.amountCents;
      const bAmt = getEffectiveAmount(b, primaryCurrency) ?? b.amountCents;
      return aAmt - bAmt || b.occurredDate.localeCompare(a.occurredDate);
    }
    return b.occurredDate.localeCompare(a.occurredDate) || b.createdAt.localeCompare(a.createdAt);
  });
}

/** Returns the previous calendar YYYY-MM key (for example 2026-01 -> 2025-12). */
export function getPreviousMonthKey(monthKey: string): string | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  return `${String(prevYear).padStart(4, "0")}-${String(prevMonth).padStart(2, "0")}`;
}

/** Computes month-over-month spend percent change against the immediately preceding calendar month. */
export function computeMonthOverMonthDelta(
  allExpenses: ExpenseRecord[],
  activeMonth: string,
  activeTotalCents: number,
  primaryCurrency: string,
): MonthDelta | null {
  const previousMonth = getPreviousMonthKey(activeMonth);
  if (!previousMonth) {
    return null;
  }

  let previousTotalCents = 0;
  for (const item of allExpenses) {
    if (item.monthKey !== previousMonth) {
      continue;
    }
    const effective = getEffectiveAmount(item, primaryCurrency);
    if (effective !== null) {
      previousTotalCents += effective;
    }
  }

  if (previousTotalCents <= 0) {
    return null;
  }

  const deltaPercent = Math.round(
    ((activeTotalCents - previousTotalCents) / previousTotalCents) * 100,
  );
  return {
    previousMonth,
    previousTotalCents,
    deltaPercent,
  };
}

/** Counts categories present in a scoped list of expenses, ordered by frequency then name. */
export function computeCategoryCounts(expenses: ExpenseRecord[]): CategoryCount[] {
  const counts = new Map<string, number>();
  for (const item of expenses) {
    counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([category, count]) => ({ category, count }));
}

/** Groups expenses into weekly buckets within the active month or monthly buckets across time. */
export function buildPeriodSeries(params: {
  allExpenses: ExpenseRecord[];
  activeMonth: string;
  groupBy: ExpenseGroupBy;
  primaryCurrency: string;
  locale?: AppLocale;
}): PeriodBucket[] {
  const { allExpenses, activeMonth, groupBy, primaryCurrency, locale = DEFAULT_LOCALE } = params;

  if (groupBy === "week") {
    const totalDays = daysInMonth(activeMonth);
    const { daysRangePrefix: dayPrefix, weekShortPrefix: weekPrefix } =
      getDictionary(locale).expenses;
    const definitions = [
      { key: "w1", label: `${dayPrefix} 1-7`, shortLabel: `${weekPrefix}1`, start: 1, end: 7 },
      { key: "w2", label: `${dayPrefix} 8-14`, shortLabel: `${weekPrefix}2`, start: 8, end: 14 },
      { key: "w3", label: `${dayPrefix} 15-21`, shortLabel: `${weekPrefix}3`, start: 15, end: 21 },
      { key: "w4", label: `${dayPrefix} 22-28`, shortLabel: `${weekPrefix}4`, start: 22, end: 28 },
      ...(totalDays > 28
        ? [
            {
              key: "w5",
              label: `${dayPrefix} 29-${totalDays}`,
              shortLabel: `${weekPrefix}5`,
              start: 29,
              end: totalDays,
            },
          ]
        : []),
    ];

    const monthExpenses = allExpenses.filter(
      (item) => item.monthKey === activeMonth && getEffectiveAmount(item, primaryCurrency) !== null,
    );

    const buckets = definitions.map((def) => {
      const matching = monthExpenses.filter((item) => {
        const day = Number(item.occurredDate.slice(8, 10));
        return day >= def.start && day <= def.end;
      });
      return {
        key: def.key,
        label: def.label,
        shortLabel: def.shortLabel,
        totalCents: matching.reduce(
          (acc, row) => acc + (getEffectiveAmount(row, primaryCurrency) ?? 0),
          0,
        ),
        count: matching.length,
        currency: primaryCurrency,
        isPeak: false,
      };
    });

    return markPeakBucket(buckets);
  }

  const totalsByMonth = new Map<string, { totalCents: number; count: number }>();
  for (const item of allExpenses) {
    const effective = getEffectiveAmount(item, primaryCurrency);
    if (effective === null) {
      continue;
    }
    const existing = totalsByMonth.get(item.monthKey) ?? { totalCents: 0, count: 0 };
    existing.totalCents += effective;
    existing.count += 1;
    totalsByMonth.set(item.monthKey, existing);
  }

  if (!totalsByMonth.has(activeMonth)) {
    totalsByMonth.set(activeMonth, { totalCents: 0, count: 0 });
  }

  const sortedKeys = Array.from(totalsByMonth.keys()).toSorted((a, b) => a.localeCompare(b));
  const visibleKeys = sortedKeys.slice(-6);

  const buckets = visibleKeys.map((monthKey) => {
    const entry = totalsByMonth.get(monthKey) ?? { totalCents: 0, count: 0 };
    const fullLabel = formatMonthLabel(monthKey, locale);
    const shortLabel = fullLabel.split(" ")[0] ?? monthKey;
    return {
      key: monthKey,
      label: fullLabel,
      shortLabel,
      totalCents: entry.totalCents,
      count: entry.count,
      currency: primaryCurrency,
      isPeak: false,
    };
  });

  return markPeakBucket(buckets);
}

export interface MonthlyExpenseAggregateRow {
  monthKey: string;
  currency: string;
  convertedCurrency: string | null;
  amountCentsSum: number | string;
  convertedAmountCentsSum: number | string;
  convertedCount: number | string;
  rowCount: number | string;
}

/** Builds the 6-month trend series from pre-aggregated SQL rows without loading raw expenses. */
export function buildMonthlyPeriodSeriesFromAggregates(params: {
  aggregates: readonly MonthlyExpenseAggregateRow[];
  activeMonth: string;
  primaryCurrency: string;
  locale?: AppLocale;
}): PeriodBucket[] {
  const { aggregates, activeMonth, primaryCurrency, locale = DEFAULT_LOCALE } = params;
  const target = normalizeCurrency(primaryCurrency);
  const totalsByMonth = new Map<string, { totalCents: number; count: number }>();

  for (const row of aggregates) {
    let effectiveCents: number | null = null;
    let effectiveCount = 0;

    if (row.convertedCurrency && normalizeCurrency(row.convertedCurrency) === target) {
      const convertedCount = Number(row.convertedCount);
      if (convertedCount > 0) {
        effectiveCents = Math.round(Number(row.convertedAmountCentsSum));
        effectiveCount = convertedCount;
      }
    }

    if (effectiveCents === null && normalizeCurrency(row.currency) === target) {
      const rowCount = Number(row.rowCount);
      if (rowCount > 0) {
        effectiveCents = Math.round(Number(row.amountCentsSum));
        effectiveCount = rowCount;
      }
    }

    if (effectiveCents === null || effectiveCount <= 0) {
      continue;
    }

    const existing = totalsByMonth.get(row.monthKey) ?? { totalCents: 0, count: 0 };
    existing.totalCents += effectiveCents;
    existing.count += effectiveCount;
    totalsByMonth.set(row.monthKey, existing);
  }

  if (!totalsByMonth.has(activeMonth)) {
    totalsByMonth.set(activeMonth, { totalCents: 0, count: 0 });
  }

  const sortedKeys = Array.from(totalsByMonth.keys()).toSorted((a, b) => a.localeCompare(b));
  const visibleKeys = sortedKeys.slice(-6);

  const buckets = visibleKeys.map((monthKey) => {
    const entry = totalsByMonth.get(monthKey) ?? { totalCents: 0, count: 0 };
    const fullLabel = formatMonthLabel(monthKey, locale);
    const shortLabel = fullLabel.split(" ")[0] ?? monthKey;
    return {
      key: monthKey,
      label: fullLabel,
      shortLabel,
      totalCents: entry.totalCents,
      count: entry.count,
      currency: target,
      isPeak: false,
    };
  });

  return markPeakBucket(buckets);
}

function markPeakBucket(buckets: PeriodBucket[]): PeriodBucket[] {
  const maxCents = buckets.reduce((max, item) => Math.max(max, item.totalCents), 0);
  if (maxCents <= 0) {
    return buckets;
  }
  let marked = false;
  return buckets.map((bucket) => {
    if (!marked && bucket.totalCents === maxCents) {
      marked = true;
      return { ...bucket, isPeak: true };
    }
    return bucket;
  });
}

/** Builds a category or merchant spending breakdown for the selected expense scope. */
export function buildBreakdown(
  expenses: ExpenseRecord[],
  breakdownBy: ExpenseBreakdownBy,
  primaryCurrency: string,
): BreakdownItem[] {
  const scoped: Array<{ item: ExpenseRecord; effectiveCents: number }> = [];
  for (const item of expenses) {
    const effective = getEffectiveAmount(item, primaryCurrency);
    if (effective !== null) {
      scoped.push({ item, effectiveCents: effective });
    }
  }

  const grandTotal = scoped.reduce((sum, entry) => sum + entry.effectiveCents, 0);
  if (grandTotal <= 0) {
    return [];
  }

  const groups = new Map<string, { totalCents: number; count: number }>();
  for (const { item, effectiveCents } of scoped) {
    const key = breakdownBy === "category" ? item.category : item.merchant;
    const current = groups.get(key) ?? { totalCents: 0, count: 0 };
    current.totalCents += effectiveCents;
    current.count += 1;
    groups.set(key, current);
  }

  return Array.from(groups.entries())
    .toSorted((a, b) => b[1].totalCents - a[1].totalCents)
    .map(([label, stats], idx) => ({
      label,
      totalCents: stats.totalCents,
      count: stats.count,
      sharePercent: Math.round((stats.totalCents / grandTotal) * 100),
      currency: primaryCurrency,
      isTop: idx === 0,
    }));
}
