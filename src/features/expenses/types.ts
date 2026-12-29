import type {
  EXPENSE_BREAKDOWN_BY,
  EXPENSE_GROUP_BY,
  EXPENSE_SORTS,
  EXPENSE_TABS,
} from "./constants";

export type ExpenseGroupBy = (typeof EXPENSE_GROUP_BY)[number];
export type ExpenseBreakdownBy = (typeof EXPENSE_BREAKDOWN_BY)[number];
export type ExpenseTab = (typeof EXPENSE_TABS)[number];
export type ExpenseSort = (typeof EXPENSE_SORTS)[number];

export interface ExpenseRecord {
  id: string;
  occurredDate: string;
  monthKey: string;
  merchant: string;
  description: string;
  category: string;
  amountCents: number;
  currency: string;
  convertedAmountCents?: number | null;
  convertedCurrency?: string | null;
  fxRate?: string | null;
  fxRateDate?: string | null;
  createdAt: string;
}

export interface ExpenseImportRecord {
  id: string;
  filename: string;
  fileType: string;
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  /** Expenses from this import that still exist, which is what undoing it deletes. */
  currentExpenses: number;
  createdAt: string;
}

export interface PeriodBucket {
  key: string;
  label: string;
  shortLabel: string;
  totalCents: number;
  count: number;
  currency: string;
  isPeak: boolean;
}

export interface BreakdownItem {
  label: string;
  totalCents: number;
  count: number;
  sharePercent: number;
  currency: string;
  isTop: boolean;
}

export interface CurrencySummary {
  primaryCurrency: string;
  primaryTotalCents: number;
  secondaryTotals: Array<{ currency: string; totalCents: number }>;
  transactionCount: number;
}

export interface MonthDelta {
  previousMonth: string;
  previousTotalCents: number;
  deltaPercent: number;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface ActiveMonthResolution {
  activeMonth: string;
  isLatestActiveFallback: boolean;
}
