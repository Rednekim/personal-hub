import { and, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";

import { DEFAULT_CURRENCY, normalizeCurrency } from "@/lib/currency";
import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n";
import { db } from "@/server/db";
import { expense, expenseImport, user } from "@/server/db/schema";

import type { ExpenseBreakdownBy, ExpenseCategory, ExpenseGroupBy, ExpenseSort } from "./schemas";
import {
  buildBreakdown,
  buildMonthlyPeriodSeriesFromAggregates,
  buildWeeklyPeriodSeries,
  type CategoryCount,
  computeCategoryCounts,
  computeCurrencySummary,
  computeMonthOverMonthDelta,
  type ExpenseImportRecord,
  type ExpenseRecord,
  filterExpensesList,
  getPreviousMonthKey,
  type MonthDelta,
  type MonthlyExpenseAggregateRow,
  type PeriodBucket,
  resolveActiveMonth,
  sortExpensesList,
} from "./service";

export interface ExpensesPageData {
  defaultCurrency: string;
  activeMonth: string;
  isLatestActiveFallback: boolean;
  availableMonths: string[];
  sort: ExpenseSort;
  groupBy: ExpenseGroupBy;
  breakdownBy: ExpenseBreakdownBy;
  categoriesPresent: CategoryCount[];
  hasExpenses: boolean;
  filteredExpenses: ExpenseRecord[];
  /** Where else a search matches. Empty unless the active month has no match. */
  otherMonthMatches: { monthKey: string; count: number }[];
  monthSummary: ReturnType<typeof computeCurrencySummary>;
  summary: ReturnType<typeof computeCurrencySummary>;
  monthDelta: MonthDelta | null;
  periodSeries: PeriodBucket[];
  breakdown: ReturnType<typeof buildBreakdown>;
  filteredBreakdown: ReturnType<typeof buildBreakdown>;
  categoryBreakdown: ReturnType<typeof buildBreakdown>;
  recentImports: ExpenseImportRecord[];
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Queries and aggregates a user's expenses for the Expenses overview page. */
export async function getExpensesPageData(
  userId: string,
  filters: {
    month?: string;
    sort: ExpenseSort;
    groupBy: ExpenseGroupBy;
    breakdownBy: ExpenseBreakdownBy;
    category?: ExpenseCategory;
    merchant?: string;
    q?: string;
  },
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<ExpensesPageData> {
  const [userRows, distinctMonthRows, rawImports] = await Promise.all([
    db
      .select({ defaultCurrency: user.defaultCurrency })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    db
      .selectDistinct({ monthKey: expense.monthKey })
      .from(expense)
      .where(eq(expense.userId, userId))
      .orderBy(desc(expense.monthKey)),
    db
      .select({
        id: expenseImport.id,
        filename: expenseImport.filename,
        fileType: expenseImport.fileType,
        totalRows: expenseImport.totalRows,
        insertedRows: expenseImport.insertedRows,
        duplicateRows: expenseImport.duplicateRows,
        createdAt: expenseImport.createdAt,
        currentExpenses: count(expense.id),
      })
      .from(expenseImport)
      .leftJoin(expense, eq(expense.importId, expenseImport.id))
      .where(eq(expenseImport.userId, userId))
      .groupBy(expenseImport.id)
      .orderBy(desc(expenseImport.createdAt))
      .limit(6),
  ]);

  const defaultCurrency = normalizeCurrency(userRows[0]?.defaultCurrency ?? DEFAULT_CURRENCY);
  const monthsWithData = Array.from(new Set(distinctMonthRows.map((row) => row.monthKey))).toSorted(
    (a, b) => b.localeCompare(a),
  );

  const currentMonth = new Date().toISOString().slice(0, 7);
  const { activeMonth, isLatestActiveFallback } = resolveActiveMonth(
    monthsWithData,
    filters.month,
    currentMonth,
  );

  const availableMonths = Array.from(new Set([...monthsWithData, activeMonth])).toSorted((a, b) =>
    b.localeCompare(a),
  );

  const recentImports: ExpenseImportRecord[] = rawImports.map((imp) => ({
    ...imp,
    createdAt: imp.createdAt.toISOString(),
  }));

  if (monthsWithData.length === 0) {
    const emptySummary = computeCurrencySummary([], defaultCurrency);
    return {
      defaultCurrency,
      activeMonth,
      isLatestActiveFallback,
      availableMonths,
      sort: filters.sort,
      groupBy: filters.groupBy,
      breakdownBy: filters.breakdownBy,
      categoriesPresent: [],
      hasExpenses: false,
      filteredExpenses: [],
      otherMonthMatches: [],
      monthSummary: emptySummary,
      summary: emptySummary,
      monthDelta: null,
      periodSeries:
        filters.groupBy === "month"
          ? buildMonthlyPeriodSeriesFromAggregates({
              aggregates: [],
              activeMonth,
              primaryCurrency: emptySummary.primaryCurrency,
              locale,
            })
          : buildWeeklyPeriodSeries({
              allExpenses: [],
              activeMonth,
              primaryCurrency: emptySummary.primaryCurrency,
              locale,
            }),
      breakdown: [],
      filteredBreakdown: [],
      categoryBreakdown: [],
      recentImports,
    };
  }

  const previousMonth = getPreviousMonthKey(activeMonth);
  const targetMonths = previousMonth ? [activeMonth, previousMonth] : [activeMonth];

  const monthlyWhereClauses = [eq(expense.userId, userId)];
  if (filters.category) {
    monthlyWhereClauses.push(eq(expense.category, filters.category));
  }
  if (filters.merchant) {
    monthlyWhereClauses.push(eq(expense.merchant, filters.merchant));
  }
  const trimmedQ = filters.q?.trim();
  if (trimmedQ) {
    const pattern = `%${escapeIlikePattern(trimmedQ)}%`;
    const searchPredicate = or(
      ilike(expense.merchant, pattern),
      ilike(expense.description, pattern),
      ilike(expense.category, pattern),
    );
    if (searchPredicate) {
      monthlyWhereClauses.push(searchPredicate);
    }
  }

  const [rawScopedExpenses, monthlyAggregates] = await Promise.all([
    db
      .select({
        id: expense.id,
        occurredDate: expense.occurredDate,
        monthKey: expense.monthKey,
        merchant: expense.merchant,
        description: expense.description,
        category: expense.category,
        amountCents: expense.amountCents,
        currency: expense.currency,
        convertedAmountCents: expense.convertedAmountCents,
        convertedCurrency: expense.convertedCurrency,
        fxRate: expense.fxRate,
        fxRateDate: expense.fxRateDate,
        createdAt: expense.createdAt,
      })
      .from(expense)
      .where(and(eq(expense.userId, userId), inArray(expense.monthKey, targetMonths)))
      .orderBy(desc(expense.occurredDate), desc(expense.createdAt)),
    filters.groupBy === "month"
      ? db
          .select({
            monthKey: expense.monthKey,
            currency: expense.currency,
            convertedCurrency: expense.convertedCurrency,
            amountCentsSum: sql<number>`coalesce(sum(${expense.amountCents}), 0)::double precision`,
            convertedAmountCentsSum: sql<number>`coalesce(sum(${expense.convertedAmountCents}), 0)::double precision`,
            convertedCount: sql<number>`count(${expense.convertedAmountCents})::integer`,
            rowCount: count(),
          })
          .from(expense)
          .where(and(...monthlyWhereClauses))
          .groupBy(
            expense.monthKey,
            expense.currency,
            expense.convertedCurrency,
            sql`${expense.convertedAmountCents} is not null`,
          )
          .orderBy(desc(expense.monthKey))
      : Promise.resolve<MonthlyExpenseAggregateRow[]>([]),
  ]);

  const scopedExpenses: ExpenseRecord[] = rawScopedExpenses.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));

  const monthScopeUnfiltered = filterExpensesList(scopedExpenses, {
    monthKey: activeMonth,
  });

  const monthFilteredRaw = filterExpensesList(scopedExpenses, {
    monthKey: activeMonth,
    category: filters.category,
    merchant: filters.merchant,
    q: filters.q,
  });

  const monthSummary = computeCurrencySummary(monthScopeUnfiltered, defaultCurrency);
  const summary = computeCurrencySummary(monthFilteredRaw, defaultCurrency);
  const filteredExpenses = sortExpensesList(
    monthFilteredRaw,
    filters.sort,
    summary.primaryCurrency,
  );

  // `monthlyWhereClauses` carries the search and the filters but no month.
  const otherMonthMatches =
    trimmedQ && filteredExpenses.length === 0
      ? await db
          .select({ monthKey: expense.monthKey, count: count() })
          .from(expense)
          .where(and(...monthlyWhereClauses))
          .groupBy(expense.monthKey)
          .orderBy(desc(expense.monthKey))
      : [];

  const monthDelta = computeMonthOverMonthDelta(
    scopedExpenses,
    activeMonth,
    monthSummary.primaryTotalCents,
    monthSummary.primaryCurrency,
  );

  const periodSeries =
    filters.groupBy === "month"
      ? buildMonthlyPeriodSeriesFromAggregates({
          aggregates: monthlyAggregates,
          activeMonth,
          primaryCurrency: summary.primaryCurrency,
          locale,
        })
      : buildWeeklyPeriodSeries({
          allExpenses: monthFilteredRaw,
          activeMonth,
          primaryCurrency: summary.primaryCurrency,
          locale,
        });

  const breakdown = buildBreakdown(
    monthScopeUnfiltered,
    filters.breakdownBy,
    monthSummary.primaryCurrency,
  );

  const filteredBreakdown = buildBreakdown(
    filteredExpenses,
    filters.breakdownBy,
    summary.primaryCurrency,
  );

  const categoryBreakdown =
    filters.breakdownBy === "category"
      ? breakdown
      : buildBreakdown(monthScopeUnfiltered, "category", monthSummary.primaryCurrency);

  const categoriesPresent = computeCategoryCounts(monthScopeUnfiltered);

  return {
    defaultCurrency,
    activeMonth,
    isLatestActiveFallback,
    availableMonths,
    sort: filters.sort,
    groupBy: filters.groupBy,
    breakdownBy: filters.breakdownBy,
    categoriesPresent,
    hasExpenses: true,
    filteredExpenses,
    otherMonthMatches,
    monthSummary,
    summary,
    monthDelta,
    periodSeries,
    breakdown,
    filteredBreakdown,
    categoryBreakdown,
    recentImports,
  };
}
