import { desc, eq } from "drizzle-orm";

import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n";
import { db } from "@/server/db";
import { expense, expenseImport } from "@/server/db/schema";

import type { ExpenseBreakdownBy, ExpenseGroupBy } from "./schemas";
import {
  buildBreakdown,
  buildPeriodSeries,
  computeCurrencySummary,
  type ExpenseImportRecord,
  type ExpenseRecord,
  filterExpensesList,
  resolveActiveMonth,
} from "./service";

export interface ExpensesPageData {
  activeMonth: string;
  isLatestActiveFallback: boolean;
  availableMonths: string[];
  groupBy: ExpenseGroupBy;
  breakdownBy: ExpenseBreakdownBy;
  categoriesPresent: string[];
  allExpensesCount: number;
  filteredExpenses: ExpenseRecord[];
  summary: ReturnType<typeof computeCurrencySummary>;
  periodSeries: ReturnType<typeof buildPeriodSeries>;
  breakdown: ReturnType<typeof buildBreakdown>;
  recentImports: ExpenseImportRecord[];
}

/** Queries and aggregates a user's expenses for the Expenses overview page. */
export async function getExpensesPageData(
  userId: string,
  filters: {
    month?: string;
    groupBy: ExpenseGroupBy;
    breakdownBy: ExpenseBreakdownBy;
    category?: string;
    merchant?: string;
    q?: string;
  },
  locale: AppLocale = DEFAULT_LOCALE,
): Promise<ExpensesPageData> {
  const [rawExpenses, rawImports] = await Promise.all([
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

  const availableMonths = Array.from(new Set(allExpenses.map((row) => row.monthKey))).toSorted(
    (a, b) => b.localeCompare(a),
  );

  const currentMonth = new Date().toISOString().slice(0, 7);
  const { activeMonth, isLatestActiveFallback } = resolveActiveMonth(
    availableMonths,
    filters.month,
    currentMonth,
  );

  const monthFiltered = filterExpensesList(allExpenses, {
    monthKey: activeMonth,
    category: filters.category,
    merchant: filters.merchant,
    q: filters.q,
  });

  const monthScopeUnfiltered = filterExpensesList(allExpenses, {
    monthKey: activeMonth,
  });

  const summary = computeCurrencySummary(monthFiltered);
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
    summary.primaryCurrency,
  );
  const categoriesPresent = Array.from(new Set(allExpenses.map((row) => row.category))).toSorted(
    (a, b) => a.localeCompare(b),
  );

  return {
    activeMonth,
    isLatestActiveFallback,
    availableMonths: availableMonths.length > 0 ? availableMonths : [currentMonth],
    groupBy: filters.groupBy,
    breakdownBy: filters.breakdownBy,
    categoriesPresent,
    allExpensesCount: allExpenses.length,
    filteredExpenses: monthFiltered,
    summary,
    periodSeries,
    breakdown,
    recentImports: rawImports.map((imp) => ({
      ...imp,
      createdAt: imp.createdAt.toISOString(),
    })),
  };
}
