"use client";

import { Plus, Upload, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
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
  const [importOpen, setImportOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const topDriver = data.breakdown[0];
  const categoryLabels = t.categories as Record<string, string>;

  const topDriverLabel = topDriver
    ? data.breakdownBy === "category"
      ? (categoryLabels[topDriver.label] ?? topDriver.label)
      : topDriver.label
    : t.expenses.noActivity;

  const isZeroExpenses = data.allExpensesCount === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{t.expenses.title}</h1>
          <p className="text-[14.5px] text-muted-foreground">
            {formatMonthLabel(data.activeMonth, locale)}
            {data.isLatestActiveFallback
              ? ` · ${data.activeMonth}, ${t.expenses.latestActiveSuffix}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setAddOpen(false);
              setImportOpen(true);
            }}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.importStatement}</span>
          </Button>

          <Button
            type="button"
            variant={addOpen ? "outline" : "default"}
            onClick={() => setAddOpen((open) => !open)}
            aria-expanded={addOpen}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.addExpense}</span>
          </Button>
        </div>
      </div>

      {addOpen ? (
        <AddExpensePanel defaultCurrency={data.defaultCurrency} onSaved={() => setAddOpen(false)} />
      ) : null}

      <section aria-label={t.expenses.totalSpent} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-[var(--radius)] border border-border bg-card p-4 sm:p-5">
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

        <div className="rounded-[var(--radius)] border border-border bg-card p-4 sm:p-5">
          <p className="text-[13px] text-muted-foreground">{t.expenses.transactions}</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-bold tracking-[-0.03em]">
            {data.summary.transactionCount}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">{t.expenses.deduplicatedNote}</p>
        </div>

        <div className="rounded-[var(--radius)] border border-border bg-card p-4 sm:p-5">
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

      {isZeroExpenses ? (
        <section
          aria-label={t.expenses.emptyExpensesTitle}
          className="flex flex-col items-center justify-center gap-4 rounded-[var(--radius)] border border-border bg-card px-6 py-12 text-center"
        >
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">
              {t.expenses.emptyExpensesTitle}
            </h2>
            <p className="max-w-md text-[15px] text-muted-foreground">
              {t.expenses.emptyExpensesBody}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{t.expenses.importStatement}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.expenses.addExpense}</span>
            </Button>
          </div>
        </section>
      ) : (
        <>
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

          <ExpenseLedger expenses={data.filteredExpenses} defaultCurrency={data.defaultCurrency} />
        </>
      )}

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="p-0">
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
            <div className="space-y-1">
              <DialogTitle className="font-display text-xl font-semibold tracking-[-0.02em]">
                {t.expenses.importPanelTitle}
              </DialogTitle>
              <DialogDescription className="text-[14px] text-muted-foreground">
                {t.expenses.importPanelDesc}
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t.expenses.closeImportModal}
              onClick={() => setImportOpen(false)}
              className="shrink-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="p-5 sm:p-6">
            <ImportStatementPanel recentImports={data.recentImports} embedded />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
