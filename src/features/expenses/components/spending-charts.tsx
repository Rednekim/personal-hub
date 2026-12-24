"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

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
}

const TONAL_CHART_VARS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

export function SpendingCharts({
  periodSeries,
  breakdown,
  groupBy,
  breakdownBy,
  primaryCurrency,
  activeMonth,
  activeCategory,
  activeMerchant,
}: SpendingChartsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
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

  function handleBucketSelect(bucket: PeriodBucket) {
    setSelectedKey(bucket.key);
    if (groupBy === "month" && /^\d{4}-\d{2}$/.test(bucket.key)) {
      const params = new URLSearchParams(searchParams.toString());
      params.set("month", bucket.key);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }
  }

  function handleBreakdownClick(label: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (breakdownBy === "category") {
      if (activeCategory === label) {
        params.delete("category");
      } else {
        params.set("category", label);
        params.delete("merchant");
      }
    } else if (activeMerchant === label) {
      params.delete("merchant");
    } else {
      params.set("merchant", label);
      params.delete("category");
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const visibleBreakdown = showAllBreakdown ? breakdown : breakdown.slice(0, 7);

  return (
    <section
      aria-label={t.expenses.weeklySpending}
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      <div className="min-w-0 rounded-[var(--radius)] border border-border bg-card p-4 sm:p-5 lg:col-span-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">
              {groupBy === "week" ? t.expenses.weeklySpending : t.expenses.monthlySpending}
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {groupBy === "week" ? t.expenses.weeklyHint : t.expenses.monthlyHint}
            </p>
          </div>
          {selectedBucket ? (
            <div className="text-right">
              <p className="text-[13px] font-medium text-foreground">{selectedBucket.label}</p>
              <p className="tabular-nums text-[15px] font-semibold text-foreground">
                {formatMoney(selectedBucket.totalCents, selectedBucket.currency, locale)}{" "}
                <span className="text-[13px] font-normal text-muted-foreground">
                  ({selectedBucket.count}{" "}
                  {selectedBucket.count === 1 ? t.expenses.txSingular : t.expenses.txPlural})
                </span>
              </p>
            </div>
          ) : null}
        </div>

        {periodSeries.every((bucket) => bucket.totalCents === 0) ? (
          <div className="flex h-[180px] items-center justify-center text-[15px] text-muted-foreground">
            {primaryCurrency}: {t.expenses.noPeriodSpending}
          </div>
        ) : (
          <div className="mt-4 flex w-full min-w-0 items-stretch gap-3">
            <div
              aria-hidden="true"
              className="flex h-[160px] w-16 shrink-0 flex-col justify-between pb-4 text-right text-[13px] text-muted-foreground tabular-nums"
            >
              <span>{formatMoneyCompact(maxCents, primaryCurrency)}</span>
              <span>{formatMoneyCompact(midCents, primaryCurrency)}</span>
              <span>0</span>
            </div>

            <div className="min-w-0 flex-1">
              <ul
                aria-label={t.expenses.weeklySpending}
                className="grid h-[160px] items-end gap-2 border-b border-border pb-2 sm:gap-3"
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
      </div>

      <div className="min-w-0 rounded-[var(--radius)] border border-border bg-card p-4 sm:p-5 lg:col-span-5">
        <div className="flex items-baseline justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">
              {breakdownBy === "category" ? t.expenses.whereMoneyGoes : t.expenses.topMerchants}
            </h2>
            <p className="text-[13px] text-muted-foreground">{t.expenses.clickBarToFilter}</p>
          </div>
          <span className="tabular-nums text-[13px] text-muted-foreground">
            {breakdown.length}{" "}
            {breakdown.length === 1 ? t.expenses.groupSingular : t.expenses.groupPlural}
          </span>
        </div>

        {breakdown.length === 0 ? (
          <div className="flex h-[180px] items-center justify-center text-[15px] text-muted-foreground">
            {primaryCurrency}: {t.expenses.noBreakdownData}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <ul className="space-y-2.5">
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
                        "w-full rounded-md text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive && "bg-muted/80 px-2 py-1.5 -mx-2",
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-3 text-[14px]">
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
                className="text-[13px] font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
              >
                {showAllBreakdown
                  ? t.expenses.showTop7
                  : `${t.expenses.showAll} ${breakdown.length}`}
              </button>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
