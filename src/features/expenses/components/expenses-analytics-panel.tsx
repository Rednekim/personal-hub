"use client";

import { X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CollapsibleStrip } from "@/components/ui/collapsible-strip";
import { getCategoryLabel } from "@/features/expenses/lib/display";
import type {
  BreakdownItem,
  ExpenseBreakdownBy,
  ExpenseGroupBy,
  ExpenseImportRecord,
  PeriodBucket,
} from "@/features/expenses/types";
import { useLocale } from "@/lib/i18n/context";

import { RecentImportsList } from "./recent-imports-list";
import { SpendingCharts } from "./spending-charts";

interface ExpensesAnalyticsPanelProps {
  activeMonth: string;
  groupBy: ExpenseGroupBy;
  breakdownBy: ExpenseBreakdownBy;
  primaryCurrency: string;
  periodSeries: PeriodBucket[];
  breakdown: BreakdownItem[];
  recentImports: ExpenseImportRecord[];
  activeFilters: {
    category?: string;
    merchant?: string;
    q?: string;
  };
  onUpdateParams: (updates: Record<string, string | undefined>) => void;
}

/** Analytics tab body combining active filter pills, SpendingCharts, and the recent-imports strip. */
export function ExpensesAnalyticsPanel({
  activeMonth,
  groupBy,
  breakdownBy,
  primaryCurrency,
  periodSeries,
  breakdown,
  recentImports,
  activeFilters,
  onUpdateParams,
}: ExpensesAnalyticsPanelProps) {
  const { t } = useLocale();
  const [importsExpanded, setImportsExpanded] = useState(false);

  const isFiltered = Boolean(activeFilters.category || activeFilters.merchant || activeFilters.q);
  const latestImport = recentImports[0];

  return (
    <>
      {isFiltered ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-border bg-card px-4 py-2.5 text-[13px]">
          <span className="font-medium text-muted-foreground">{t.expenses.filterExpenses}:</span>
          {activeFilters.category ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onUpdateParams({ category: undefined })}
              className="min-h-9 border border-border px-3 text-[13px] md:min-h-8"
            >
              <span>
                {t.expenses.categoryLabel}: {getCategoryLabel(activeFilters.category, t.categories)}
              </span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
          {activeFilters.merchant ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onUpdateParams({ merchant: undefined })}
              className="min-h-9 border border-border px-3 text-[13px] md:min-h-8"
            >
              <span>
                {t.expenses.merchantLabel}: {activeFilters.merchant}
              </span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
          {activeFilters.q ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onUpdateParams({ q: undefined })}
              className="min-h-9 border border-border px-3 text-[13px] md:min-h-8"
            >
              <span>&quot;{activeFilters.q}&quot;</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
          <button
            type="button"
            onClick={() =>
              onUpdateParams({
                category: undefined,
                merchant: undefined,
                q: undefined,
              })
            }
            className="ml-auto inline-flex min-h-9 items-center px-2 font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground md:min-h-8"
          >
            {t.expenses.resetFilters}
          </button>
        </div>
      ) : null}

      <SpendingCharts
        key={`${activeMonth}-${groupBy}-${activeFilters.category ?? ""}-${activeFilters.merchant ?? ""}-${activeFilters.q ?? ""}`}
        periodSeries={periodSeries}
        breakdown={breakdown}
        groupBy={groupBy}
        breakdownBy={breakdownBy}
        primaryCurrency={primaryCurrency}
        activeMonth={activeMonth}
        activeCategory={activeFilters.category}
        activeMerchant={activeFilters.merchant}
        onUpdateParams={onUpdateParams}
      />

      {recentImports.length > 0 && latestImport ? (
        <CollapsibleStrip
          open={importsExpanded}
          onOpenChange={setImportsExpanded}
          ariaLabel={t.expenses.toggleRecentImports}
          toggleLabel={t.expenses.recentImports}
          summary={
            <>
              <strong className="font-medium text-foreground">
                {recentImports.length}{" "}
                {recentImports.length === 1
                  ? t.expenses.recentImportSingular
                  : t.expenses.recentImportsSummary}
              </strong>{" "}
              · {t.expenses.lastImportLabel}: {latestImport.filename}
            </>
          }
        >
          <div className="border-t border-border px-4 py-2">
            <RecentImportsList imports={recentImports} limit={6} />
          </div>
        </CollapsibleStrip>
      ) : null}
    </>
  );
}
