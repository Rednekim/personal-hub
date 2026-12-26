"use client";

import { useState } from "react";

import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ExpenseBreakdownBy, ExpenseGroupBy } from "@/features/expenses/schemas";
import type { BreakdownItem, PeriodBucket } from "@/features/expenses/service";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface SpendingChartsProps {
  periodSeries: PeriodBucket[];
  breakdown: BreakdownItem[];
  groupBy: ExpenseGroupBy;
  breakdownBy: ExpenseBreakdownBy;
  primaryCurrency: string;
  activeMonth: string;
  activeCategory?: string;
  activeMerchant?: string;
  onUpdateParams: (updates: Record<string, string | undefined>) => void;
}

const TONAL_CHART_VARS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

/** Spending trend and category/merchant breakdown with local card header controls. */
export function SpendingCharts({
  periodSeries,
  breakdown,
  groupBy,
  breakdownBy,
  primaryCurrency,
  activeMonth,
  activeCategory,
  activeMerchant,
  onUpdateParams,
}: SpendingChartsProps) {
  const { locale, t } = useLocale();
  const categoryLabels = t.categories as Record<string, string>;

  const defaultSelectedKey =
    periodSeries.find((item) => item.isPeak)?.key ?? periodSeries[0]?.key ?? null;
  const [selectedKey, setSelectedKey] = useState<string | null>(defaultSelectedKey);
  const [showAllBreakdown, setShowAllBreakdown] = useState(false);

  const selectedBucket =
    periodSeries.find((item) => item.key === selectedKey) ??
    periodSeries.find((item) => item.isPeak) ??
    periodSeries[0] ??
    null;

  const maxCents = Math.max(1, ...periodSeries.map((bucket) => bucket.totalCents));
  const midCents = Math.round(maxCents / 2);

  const trendTitle = groupBy === "week" ? t.expenses.weeklySpending : t.expenses.monthlySpending;
  const breakdownTitle =
    breakdownBy === "category" ? t.expenses.whereMoneyGoes : t.expenses.topMerchants;

  function handleBucketSelect(bucket: PeriodBucket) {
    setSelectedKey(bucket.key);
    if (groupBy === "month" && /^\d{4}-\d{2}$/.test(bucket.key)) {
      onUpdateParams({ month: bucket.key });
    }
  }

  function handleBreakdownClick(label: string) {
    if (breakdownBy === "category") {
      if (activeCategory === label) {
        onUpdateParams({ category: undefined, tab: undefined });
      } else {
        onUpdateParams({ category: label, merchant: undefined, tab: undefined });
      }
    } else if (activeMerchant === label) {
      onUpdateParams({ merchant: undefined, tab: undefined });
    } else {
      onUpdateParams({ merchant: label, category: undefined, tab: undefined });
    }
  }

  const visibleBreakdown = showAllBreakdown ? breakdown : breakdown.slice(0, 7);

  return (
    <section aria-label={trendTitle} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <Card className="min-w-0 p-4 sm:p-5 lg:col-span-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3 xl:flex-nowrap">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">{trendTitle}</h2>
            <p className="text-[13px] text-muted-foreground">
              {groupBy === "week" ? t.expenses.weeklyHint : t.expenses.monthlyHint}
            </p>
          </div>

          <SegmentedControl
            ariaLabel={t.expenses.timeGrouping}
            size="responsive"
            className="shrink-0"
            value={groupBy}
            options={[
              { value: "week", label: t.expenses.week },
              { value: "month", label: t.expenses.month },
            ]}
            onChange={(next) => onUpdateParams({ groupBy: next === "week" ? undefined : next })}
          />
        </div>

        {selectedBucket ? (
          <div
            aria-live="polite"
            className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-[13px]"
          >
            <span className="font-medium text-foreground">{selectedBucket.label}</span>
            <span className="tabular-nums font-semibold text-foreground">
              {formatMoney(selectedBucket.totalCents, selectedBucket.currency, locale)}{" "}
              <span className="font-normal text-muted-foreground">
                ({selectedBucket.count}{" "}
                {selectedBucket.count === 1 ? t.expenses.txSingular : t.expenses.txPlural})
              </span>
            </span>
          </div>
        ) : null}

        {periodSeries.every((bucket) => bucket.totalCents === 0) ? (
          <div className="flex h-[180px] items-center justify-center text-[15px] text-muted-foreground">
            {primaryCurrency}: {t.expenses.noPeriodSpending}
          </div>
        ) : (
          <div className="mt-4 flex w-full min-w-0 items-stretch gap-3">
            <div
              aria-hidden="true"
              className="flex h-[168px] w-16 shrink-0 flex-col justify-between pb-4 text-right text-[13px] text-muted-foreground tabular-nums"
            >
              <span>{formatMoneyCompact(maxCents, primaryCurrency, locale)}</span>
              <span>{formatMoneyCompact(midCents, primaryCurrency, locale)}</span>
              <span>0</span>
            </div>

            <div className="min-w-0 flex-1">
              <ul
                aria-label={trendTitle}
                className="grid h-[168px] items-end gap-2 border-b border-border pb-2 sm:gap-3"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(periodSeries.length, 1)}, minmax(0, 1fr))`,
                }}
              >
                {periodSeries.map((bucket) => {
                  const pct = Math.max(
                    bucket.totalCents > 0 ? 8 : 2,
                    Math.round((bucket.totalCents / maxCents) * 100),
                  );
                  const isActiveMonthBar = groupBy === "month" && bucket.key === activeMonth;
                  const isSelected = selectedBucket?.key === bucket.key;

                  return (
                    <li
                      key={bucket.key}
                      className="flex h-full min-w-0 flex-col items-center justify-end"
                    >
                      <button
                        type="button"
                        aria-label={`${bucket.label}: ${formatMoney(bucket.totalCents, bucket.currency, locale)}`}
                        aria-pressed={isSelected}
                        onMouseEnter={() => setSelectedKey(bucket.key)}
                        onFocus={() => setSelectedKey(bucket.key)}
                        onClick={() => handleBucketSelect(bucket)}
                        className="group flex h-full w-full items-end justify-center px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          style={{ height: `${pct}%` }}
                          className={cn(
                            "block w-full max-w-[44px] rounded-t-md transition-[opacity,background-color] duration-150",
                            bucket.isPeak
                              ? "bg-accent-red"
                              : isActiveMonthBar
                                ? "bg-primary ring-2 ring-ring/40"
                                : "bg-[var(--chart-3)] group-hover:bg-primary",
                            isSelected && "ring-2 ring-ring ring-offset-1 ring-offset-card",
                            bucket.totalCents === 0 && "bg-border",
                          )}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div
                className="mt-2 grid gap-2 text-center text-[13px] text-muted-foreground tabular-nums sm:gap-3"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(periodSeries.length, 1)}, minmax(0, 1fr))`,
                }}
              >
                {periodSeries.map((bucket, idx) => {
                  const shouldThinOnMobile = periodSeries.length > 7 && idx % 2 === 1;
                  return (
                    <span
                      key={bucket.key}
                      className={cn(
                        "truncate",
                        shouldThinOnMobile && "hidden sm:inline",
                        selectedBucket?.key === bucket.key && "font-semibold text-foreground",
                      )}
                    >
                      {bucket.shortLabel}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Card>

      <Card className="min-w-0 p-4 sm:p-5 lg:col-span-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3 xl:flex-nowrap">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">
              {breakdownTitle}
            </h2>
            <p className="text-[13px] text-muted-foreground">{t.expenses.clickBarToFilter}</p>
          </div>

          <SegmentedControl
            ariaLabel={t.expenses.breakdownGrouping}
            size="responsive"
            className="shrink-0"
            value={breakdownBy}
            options={[
              { value: "category", label: t.expenses.categoryLabel },
              { value: "merchant", label: t.expenses.merchantLabel },
            ]}
            onChange={(next) =>
              onUpdateParams({ breakdownBy: next === "category" ? undefined : next })
            }
          />
        </div>

        {breakdown.length === 0 ? (
          <div className="flex h-[180px] items-center justify-center text-[15px] text-muted-foreground">
            {primaryCurrency}: {t.expenses.noBreakdownData}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <ul className="space-y-1.5">
              {visibleBreakdown.map((item, idx) => {
                const barColor =
                  TONAL_CHART_VARS[Math.min(idx, TONAL_CHART_VARS.length - 1)] ?? "var(--chart-2)";
                const isActive =
                  (breakdownBy === "category" && activeCategory === item.label) ||
                  (breakdownBy === "merchant" && activeMerchant === item.label);
                const displayLabel =
                  breakdownBy === "category"
                    ? (categoryLabels[item.label] ?? item.label)
                    : item.label;

                return (
                  <li key={item.label} className="min-w-0">
                    <button
                      type="button"
                      aria-label={`${displayLabel}: ${formatMoney(item.totalCents, item.currency, locale)} (${item.sharePercent}%)`}
                      onClick={() => handleBreakdownClick(item.label)}
                      aria-pressed={isActive}
                      className={cn(
                        "-mx-2 flex min-h-11 w-[calc(100%+1rem)] flex-col justify-center rounded-md px-2 py-1.5 text-left transition-colors duration-150 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-0",
                        isActive && "bg-muted/80",
                      )}
                    >
                      <div className="flex w-full items-baseline justify-between gap-3 text-[14px]">
                        <span className="min-w-0 truncate font-medium text-foreground">
                          {displayLabel}
                        </span>
                        <span className="tabular-nums shrink-0 whitespace-nowrap text-[13px] text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            {formatMoney(item.totalCents, item.currency, locale)}
                          </span>{" "}
                          · {item.sharePercent}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-1.5 rounded-full"
                          style={{
                            width: `${Math.max(item.sharePercent, 3)}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {breakdown.length > 7 ? (
              <button
                type="button"
                onClick={() => setShowAllBreakdown((prev) => !prev)}
                className="inline-flex min-h-11 items-center text-[13px] font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground md:min-h-8"
              >
                {showAllBreakdown
                  ? t.expenses.showTop7
                  : `${t.expenses.showAll} ${breakdown.length}`}
              </button>
            ) : null}
          </div>
        )}
      </Card>
    </section>
  );
}
