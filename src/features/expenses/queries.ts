import { desc, eq } from "drizzle-orm";

import { DEFAULT_CURRENCY, normalizeCurrency } from "@/lib/currency";
import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n";
import { db } from "@/server/db";
import { expense, expenseImport, user } from "@/server/db/schema";

import type { ExpenseBreakdownBy, ExpenseGroupBy, ExpenseSort, ExpenseTab } from "./schemas";
import {
  buildBreakdown,
  buildPeriodSeries,
  type CategoryCount,
  computeCategoryCounts,
  computeCurrencySummary,
  computeMonthOverMonthDelta,
  type ExpenseImportRecord,
  type ExpenseRecord,
  filterExpensesList,
  type MonthDelta,
  resolveActiveMonth,
  sortExpensesList,
} from "./service";

export interface ExpensesPageData {
  defaultCurrency: string;
  activeMonth: string;
  isLatestActiveFallback: boolean;
  availableMonths: string[];
  activeTab: ExpenseTab;
  sort: ExpenseSort;
  groupBy: ExpenseGroupBy;
  breakdownBy: ExpenseBreakdownBy;
  categoriesPresent: CategoryCount[];
  allExpensesCount: number;
  filteredExpenses: ExpenseRecord[];
  monthSummary: ReturnType<typeof computeCurrencySummary>;
  summary: ReturnType<typeof computeCurrencySummary>;
  monthDelta: MonthDelta | null;
  periodSeries: ReturnType<typeof buildPeriodSeries>;
  breakdown: ReturnType<typeof buildBreakdown>;
  filteredBreakdown: ReturnType<typeof buildBreakdown>;
  categoryBreakdown: ReturnType<typeof buildBreakdown>;
  recentImports: ExpenseImportRecord[];
}

/** Queries and aggregates a user's expenses for the Expenses overview page. */
export async function getExpensesPageData(
  userId: string,
  filters: {
    month?: string;
    tab: ExpenseTab;
    sort: ExpenseSort;
    groupBy: ExpenseGroupBy;
    breakdownBy: ExpenseBreakdownBy;
    category?: string;
    merchant?: string;
    q?: string;
  },
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<ExpensesPageData> {
  const [userRows, rawExpenses, rawImports] = await Promise.all([
    db
      .select({ defaultCurrency: user.defaultCurrency })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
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
      .where(eq(expense.userId, userId))
      .orderBy(desc(expense.occurredDate), desc(expense.createdAt)),
    db
      .select({
        id: expenseImport.id,
        filename: expenseImport.filename,
        fileType: expenseImport.fileType,
        totalRows: expenseImport.totalRows,
        insertedRows: expenseImport.insertedRows,
        duplicateRows: expenseImport.duplicateRows,
        createdAt: expenseImport.createdAt,
      })
      .from(expenseImport)
      .where(eq(expenseImport.userId, userId))
      .orderBy(desc(expenseImport.createdAt))
      .limit(8),
  ]);

  const allExpenses: ExpenseRecord[] = rawExpenses.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));

  const monthsWithData = Array.from(new Set(allExpenses.map((row) => row.monthKey))).toSorted(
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

  const monthScopeUnfiltered = filterExpensesList(allExpenses, {
    monthKey: activeMonth,
  });

  const monthFilteredRaw = filterExpensesList(allExpenses, {
    monthKey: activeMonth,
    category: filters.category,
    merchant: filters.merchant,
    q: filters.q,
  });

  const defaultCurrency = normalizeCurrency(userRows[0]?.defaultCurrency ?? DEFAULT_CURRENCY);

  const monthSummary = computeCurrencySummary(monthScopeUnfiltered, defaultCurrency);
  const summary = computeCurrencySummary(monthFilteredRaw, defaultCurrency);
  const filteredExpenses = sortExpensesList(
    monthFilteredRaw,
    filters.sort,
    summary.primaryCurrency,
  );

  const monthDelta = computeMonthOverMonthDelta(
    allExpenses,
    activeMonth,
    monthSummary.primaryTotalCents,
    monthSummary.primaryCurrency,
  );

  const periodSeries = buildPeriodSeries({
    allExpenses:
      filters.category || filters.merchant || filters.q
        ? filterExpensesList(allExpenses, {
            category: filters.category,
            merchant: filters.merchant,
            q: filters.q,
          })
        : allExpenses,
    activeMonth,
    groupBy: filters.groupBy,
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
    activeTab: filters.tab,
    sort: filters.sort,
    groupBy: filters.groupBy,
    breakdownBy: filters.breakdownBy,
    categoriesPresent,
    allExpensesCount: allExpenses.length,
    filteredExpenses,
    monthSummary,
    summary,
    monthDelta,
    periodSeries,
    breakdown,
    filteredBreakdown,
    categoryBreakdown,
    recentImports: rawImports.map((imp) => ({
      ...imp,
      createdAt: imp.createdAt.toISOString(),
    })),
  };
}
