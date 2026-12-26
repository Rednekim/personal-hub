"use client";

import { cardSurfaceClass } from "@/components/ui/card";
import { CHART_TONAL_VARS, getCategoryLabel } from "@/features/expenses/lib/display";
import type {
  BreakdownItem,
  CurrencySummary,
  ExpenseBreakdownBy,
  MonthDelta,
} from "@/features/expenses/types";
import { formatMoney, formatMonthLabel } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ExpensesKpiRibbonProps {
  isFiltered: boolean;
  isPending: boolean;
  summary: CurrencySummary;
  monthSummary: CurrencySummary;
  breakdownBy: ExpenseBreakdownBy;
  breakdown: BreakdownItem[];
  filteredBreakdown: BreakdownItem[];
  categoryBreakdown: BreakdownItem[];
  monthDelta: MonthDelta | null;
}

/** Synced 3-cell desktop KPI ribbon, overflow-safe mobile summary, and 4px category proportion bar. */
export function ExpensesKpiRibbon({
  isFiltered,
  isPending,
  summary,
  monthSummary,
  breakdownBy,
  breakdown,
  filteredBreakdown,
  categoryBreakdown,
  monthDelta,
}: ExpensesKpiRibbonProps) {
  const { locale, t } = useLocale();

  const activeSummary = isFiltered ? summary : monthSummary;
  const avgCents =
    activeSummary.transactionCount > 0
      ? Math.round(activeSummary.primaryTotalCents / activeSummary.transactionCount)
      : 0;

  const activeTopDriver = isFiltered ? filteredBreakdown[0] : breakdown[0];
  const activeTopLabel = activeTopDriver
    ? breakdownBy === "category"
      ? getCategoryLabel(activeTopDriver.label, t.categories)
      : activeTopDriver.label
    : t.expenses.noActivity;

  const filteredShareOfMonth =
    isFiltered && monthSummary.primaryTotalCents > 0
      ? Math.round((summary.primaryTotalCents / monthSummary.primaryTotalCents) * 100)
      : null;

  const deltaLabel =
    !isFiltered && monthDelta
      ? `${monthDelta.deltaPercent > 0 ? "+" : ""}${monthDelta.deltaPercent}% ${t.expenses.vsPrefix} ${formatMonthLabel(monthDelta.previousMonth, locale)}`
      : null;

  return (
    <section
      aria-label={isFiltered ? t.expenses.filteredTotal : t.expenses.totalSpent}
      className={cn(
        cardSurfaceClass,
        "overflow-hidden transition-opacity duration-150",
        isPending && "opacity-75",
      )}
    >
      {/* Desktop 3-cell hairline ribbon */}
      <div className="hidden grid-cols-3 divide-x divide-border sm:grid">
        <div className="min-w-0 px-5 py-3.5">
          <p className="text-[13px] text-muted-foreground">
            {isFiltered ? t.expenses.filteredTotal : t.expenses.totalSpent}
          </p>
          <p className="tabular-nums mt-0.5 font-display text-2xl font-bold tracking-[-0.03em]">
            {formatMoney(activeSummary.primaryTotalCents, activeSummary.primaryCurrency, locale)}
          </p>
          {activeSummary.secondaryTotals.length > 0 ? (
            <p className="tabular-nums mt-0.5 truncate text-[12.5px] text-muted-foreground">
              {t.expenses.otherCurrencies}:{" "}
              {activeSummary.secondaryTotals
                .map((s) => formatMoney(s.totalCents, s.currency, locale))
                .join(", ")}
            </p>
          ) : deltaLabel ? (
            <p className="tabular-nums mt-0.5 truncate text-[12.5px] text-muted-foreground">
              {deltaLabel}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 px-5 py-3.5">
          <p className="text-[13px] text-muted-foreground">{t.expenses.transactions}</p>
          <p className="tabular-nums mt-0.5 font-display text-2xl font-bold tracking-[-0.03em]">
            {activeSummary.transactionCount}
            {isFiltered ? (
              <>
                {" "}
                <span className="ml-1 font-sans text-[13px] font-normal text-muted-foreground">
                  {t.expenses.ofEntries} {monthSummary.transactionCount}
                </span>
              </>
            ) : null}
          </p>
          <p className="tabular-nums mt-0.5 truncate text-[12.5px] text-muted-foreground">
            {activeSummary.transactionCount > 0
              ? `${t.expenses.avgPerEntry} ${formatMoney(avgCents, activeSummary.primaryCurrency, locale)}`
              : t.expenses.noActivity}
          </p>
        </div>

        <div className="min-w-0 px-5 py-3.5">
          <p className="text-[13px] text-muted-foreground">
            {isFiltered
              ? t.expenses.filteredShare
              : breakdownBy === "category"
                ? t.expenses.topCategory
                : t.expenses.topMerchant}
          </p>
          {isFiltered ? (
            <>
              <p className="tabular-nums mt-0.5 font-display text-2xl font-bold tracking-[-0.03em]">
                {filteredShareOfMonth !== null ? `${filteredShareOfMonth}%` : "0%"}
              </p>
              <p className="tabular-nums mt-0.5 truncate text-[12.5px] text-muted-foreground">
                {activeTopDriver
                  ? `${activeTopLabel} · ${formatMoney(activeTopDriver.totalCents, activeTopDriver.currency, locale)}`
                  : t.expenses.noActivity}
              </p>
            </>
          ) : (
            <>
              <p className="mt-0.5 truncate font-display text-2xl font-bold tracking-[-0.03em]">
                {activeTopLabel}
              </p>
              <p className="tabular-nums mt-0.5 truncate text-[12.5px] text-muted-foreground">
                {activeTopDriver
                  ? `${formatMoney(activeTopDriver.totalCents, activeTopDriver.currency, locale)} (${activeTopDriver.sharePercent}%)`
                  : t.expenses.importHint}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Mobile compact 2-column summary */}
      <div className="flex items-baseline justify-between gap-3 px-4 py-3 sm:hidden">
        <div className="shrink-0">
          <p className="text-[12.5px] text-muted-foreground">
            {isFiltered ? t.expenses.filteredTotal : t.expenses.totalSpent}
          </p>
          <p className="tabular-nums whitespace-nowrap font-display text-2xl font-bold tracking-[-0.03em]">
            {formatMoney(activeSummary.primaryTotalCents, activeSummary.primaryCurrency, locale)}
          </p>
          {deltaLabel ? (
            <p className="tabular-nums whitespace-nowrap text-[12px] text-muted-foreground">
              {deltaLabel}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 flex-1 text-right">
          <p className="tabular-nums truncate text-[13px] font-medium text-foreground">
            {activeSummary.transactionCount}
            {isFiltered ? ` ${t.expenses.ofEntries} ${monthSummary.transactionCount}` : ""}{" "}
            {activeSummary.transactionCount === 1
              ? t.expenses.entrySingular
              : t.expenses.entryPlural}
          </p>
          {isFiltered && filteredShareOfMonth !== null ? (
            <p className="tabular-nums truncate text-[12.5px] text-muted-foreground">
              {`${filteredShareOfMonth}% ${t.expenses.filteredShare.toLowerCase()}`}
            </p>
          ) : activeTopDriver ? (
            <p
              className="tabular-nums flex items-baseline justify-end gap-1 text-[12.5px] text-muted-foreground"
              title={`${activeTopLabel} · ${activeTopDriver.sharePercent}%`}
            >
              <span className="min-w-0 truncate">{activeTopLabel}</span>
              <span className="shrink-0">· {activeTopDriver.sharePercent}%</span>
            </p>
          ) : (
            <p className="tabular-nums truncate text-[12.5px] text-muted-foreground">
              {t.expenses.noActivity}
            </p>
          )}
        </div>
      </div>

      {/* Thin 4px stacked category proportion bar */}
      {!isFiltered && categoryBreakdown.length > 0 ? (
        <div aria-hidden="true" className="flex h-1 w-full overflow-hidden bg-muted">
          {categoryBreakdown.slice(0, 6).map((item, idx) => (
            <span
              key={item.label}
              style={{
                width: `${Math.max(item.sharePercent, 2)}%`,
                backgroundColor:
                  CHART_TONAL_VARS[Math.min(idx, CHART_TONAL_VARS.length - 1)] ?? "var(--chart-2)",
              }}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
