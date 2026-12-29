"use client";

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

import { FilterPill } from "./filter-pill";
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
            <FilterPill
              onRemove={() => onUpdateParams({ category: undefined })}
              className="min-h-9"
            >
              {t.expenses.categoryLabel}: {getCategoryLabel(activeFilters.category, t.categories)}
            </FilterPill>
          ) : null}
          {activeFilters.merchant ? (
            <FilterPill
              onRemove={() => onUpdateParams({ merchant: undefined })}
              className="min-h-9"
            >
              {t.expenses.merchantLabel}: {activeFilters.merchant}
            </FilterPill>
          ) : null}
          {activeFilters.q ? (
            <FilterPill onRemove={() => onUpdateParams({ q: undefined })} className="min-h-9">
              &quot;{activeFilters.q}&quot;
            </FilterPill>
          ) : null}
          <Button
            type="button"
            variant="linkMuted"
            size="inline"
            onClick={() =>
              onUpdateParams({
                category: undefined,
                merchant: undefined,
                q: undefined,
              })
            }
            className="ml-auto min-h-9 px-2 underline md:min-h-8"
          >
            {t.expenses.resetFilters}
          </Button>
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
