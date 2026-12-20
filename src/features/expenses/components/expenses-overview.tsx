"use client";

import { ChevronDown, ChevronUp, Plus, Upload } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { ExpensesPageData } from "@/features/expenses/queries";
import { formatMoney, formatMonthLabel } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";

import { AddExpensePanel } from "./add-expense-panel";
import { ExpenseLedger } from "./expense-ledger";
import { ExpensesFilters } from "./expenses-filters";
import { ImportStatementPanel } from "./import-statement-panel";
import { SpendingCharts } from "./spending-charts";

interface ExpensesOverviewProps {
  data: ExpensesPageData;
  activeFilters: {
    category?: string;
    merchant?: string;
    q?: string;
  };
}

export function ExpensesOverview({ data, activeFilters }: ExpensesOverviewProps) {
  const { locale, t } = useLocale();
  const [importOpen, setImportOpen] = useState(data.allExpensesCount === 0);
  const [addOpen, setAddOpen] = useState(false);
  const topDriver = data.breakdown[0];
  const categoryLabels = t.categories as Record<string, string>;

  const topDriverLabel = topDriver
    ? data.breakdownBy === "category"
      ? (categoryLabels[topDriver.label] ?? topDriver.label)
      : topDriver.label
    : t.expenses.noActivity;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{t.expenses.title}</h1>
          <p className="text-[15px] text-muted-foreground">
            {formatMonthLabel(data.activeMonth, locale)}
            {data.isLatestActiveFallback
              ? ` · ${data.activeMonth}, ${t.expenses.latestActiveSuffix}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={addOpen ? "outline" : "default"}
            onClick={() => {
              setAddOpen((open) => !open);
              if (!addOpen) {
                setImportOpen(false);
              }
            }}
            aria-expanded={addOpen}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.addExpense}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setImportOpen((open) => !open);
              if (!importOpen) {
                setAddOpen(false);
              }
            }}
            aria-expanded={importOpen}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.importStatement}</span>
            {importOpen ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {addOpen ? <AddExpensePanel defaultCurrency={data.defaultCurrency} /> : null}
      {importOpen ? <ImportStatementPanel recentImports={data.recentImports} /> : null}

      <section aria-label={t.expenses.totalSpent} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-md border border-border bg-card p-5">
          <p className="text-[13px] text-muted-foreground">{t.expenses.totalSpent}</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-bold tracking-[-0.03em]">
            {formatMoney(data.summary.primaryTotalCents, data.summary.primaryCurrency, locale)}
          </p>
          {data.summary.secondaryTotals.length > 0 ? (
            <p className="tabular-nums mt-1 text-[13px] text-muted-foreground">
              {t.expenses.otherCurrencies}:{" "}
              {data.summary.secondaryTotals
                .map((s) => formatMoney(s.totalCents, s.currency, locale))
                .join(", ")}
            </p>
          ) : null}
        </div>

        <div className="rounded-md border border-border bg-card p-5">
          <p className="text-[13px] text-muted-foreground">{t.expenses.transactions}</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-bold tracking-[-0.03em]">
            {data.summary.transactionCount}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">{t.expenses.deduplicatedNote}</p>
        </div>

        <div className="rounded-md border border-border bg-card p-5">
          <p className="text-[13px] text-muted-foreground">
            {data.breakdownBy === "category" ? t.expenses.topCategory : t.expenses.topMerchant}
          </p>
          <p className="mt-1 truncate font-display text-2xl font-bold tracking-[-0.03em]">
            {topDriverLabel}
          </p>
          <p className="tabular-nums mt-1 text-[13px] text-muted-foreground">
            {topDriver
              ? `${formatMoney(topDriver.totalCents, topDriver.currency, locale)} (${topDriver.sharePercent}%)`
              : t.expenses.importHint}
          </p>
        </div>
      </section>

      <ExpensesFilters
        activeMonth={data.activeMonth}
        availableMonths={data.availableMonths}
        groupBy={data.groupBy}
        breakdownBy={data.breakdownBy}
        categoriesPresent={data.categoriesPresent}
        activeCategory={activeFilters.category}
        activeMerchant={activeFilters.merchant}
        activeQuery={activeFilters.q}
      />

      <SpendingCharts
        periodSeries={data.periodSeries}
        breakdown={data.breakdown}
        groupBy={data.groupBy}
        breakdownBy={data.breakdownBy}
        primaryCurrency={data.summary.primaryCurrency}
        activeMonth={data.activeMonth}
        activeCategory={activeFilters.category}
        activeMerchant={activeFilters.merchant}
      />

      <ExpenseLedger expenses={data.filteredExpenses} defaultCurrency={data.defaultCurrency} />
    </div>
  );
}
