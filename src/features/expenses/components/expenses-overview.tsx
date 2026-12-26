"use client";

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, Upload, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import type { ExpensesPageData } from "@/features/expenses/queries";
import type { ExpenseTab } from "@/features/expenses/schemas";
import type { ExpenseRecord } from "@/features/expenses/service";
import { formatMoney, formatMonthLabel, formatUtcDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { ExpenseLedger } from "./expense-ledger";
import { ExpenseSheet } from "./expense-sheet";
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

type SheetState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; expense: ExpenseRecord };

const EXPENSE_TABS: readonly ExpenseTab[] = ["transactions", "analytics"];
const PROPORTIONAL_BAR_VARS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

/** Expenses workspace with header month scope, synced KPI ribbon, underline tabs, and slide-over Sheet. */
export function ExpensesOverview({ data, activeFilters }: ExpensesOverviewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { locale, t } = useLocale();
  const [isPending, startTransition] = useTransition();

  const [importOpen, setImportOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetState>({ kind: "closed" });
  const [importsExpanded, setImportsExpanded] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef<Partial<Record<ExpenseTab, HTMLButtonElement | null>>>({});
  const pendingParamsRef = useRef<URLSearchParams>(new URLSearchParams(searchParams.toString()));
  const pendingSearchFocusRef = useRef(false);

  const categoryLabels = t.categories as Record<string, string>;
  const isZeroExpenses = data.allExpensesCount === 0;
  const isFiltered = Boolean(activeFilters.category || activeFilters.merchant || activeFilters.q);

  useEffect(() => {
    pendingParamsRef.current = new URLSearchParams(searchParams.toString());
  }, [searchParams]);

  useEffect(() => {
    if (data.activeTab === "transactions" && pendingSearchFocusRef.current) {
      pendingSearchFocusRef.current = false;
      searchInputRef.current?.focus();
    }
  }, [data.activeTab]);

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(pendingParamsRef.current.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (!value) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    pendingParamsRef.current = params;
    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  }

  useEffect(() => {
    function handleGlobalShortcut(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (importOpen || sheet.kind !== "closed") {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "/" && !isZeroExpenses) {
        event.preventDefault();
        if (data.activeTab !== "transactions") {
          pendingSearchFocusRef.current = true;
          const params = new URLSearchParams(pendingParamsRef.current.toString());
          params.delete("tab");
          pendingParamsRef.current = params;
          const qs = params.toString();
          router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        } else {
          searchInputRef.current?.focus();
        }
      } else if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setSheet({ kind: "create" });
      }
    }

    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, [data.activeTab, importOpen, isZeroExpenses, pathname, router, sheet.kind]);

  const currentIdx = data.availableMonths.indexOf(data.activeMonth);
  const newerMonth = currentIdx > 0 ? data.availableMonths[currentIdx - 1] : undefined;
  const olderMonth =
    currentIdx >= 0 && currentIdx < data.availableMonths.length - 1
      ? data.availableMonths[currentIdx + 1]
      : undefined;

  const activeSummary = isFiltered ? data.summary : data.monthSummary;
  const avgCents =
    activeSummary.transactionCount > 0
      ? Math.round(activeSummary.primaryTotalCents / activeSummary.transactionCount)
      : 0;

  const activeTopDriver = isFiltered ? data.filteredBreakdown[0] : data.breakdown[0];
  const activeTopLabel = activeTopDriver
    ? data.breakdownBy === "category"
      ? (categoryLabels[activeTopDriver.label] ?? activeTopDriver.label)
      : activeTopDriver.label
    : t.expenses.noActivity;

  const filteredShareOfMonth =
    isFiltered && data.monthSummary.primaryTotalCents > 0
      ? Math.round((data.summary.primaryTotalCents / data.monthSummary.primaryTotalCents) * 100)
      : null;

  const deltaLabel =
    !isFiltered && data.monthDelta
      ? `${data.monthDelta.deltaPercent > 0 ? "+" : ""}${data.monthDelta.deltaPercent}% ${t.expenses.vsPrefix} ${formatMonthLabel(data.monthDelta.previousMonth, locale)}`
      : null;

  function selectTab(nextTab: ExpenseTab) {
    updateParams({ tab: nextTab === "transactions" ? undefined : nextTab });
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % EXPENSE_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + EXPENSE_TABS.length) % EXPENSE_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = EXPENSE_TABS.length - 1;
    }

    if (nextIndex !== null) {
      const targetTab = EXPENSE_TABS[nextIndex];
      if (!targetTab) {
        return;
      }
      event.preventDefault();
      selectTab(targetTab);
      tabRefs.current[targetTab]?.focus();
    }
  }

  function handleSheetSaved(savedMonthKey: string) {
    setSheet({ kind: "closed" });
    if (savedMonthKey !== data.activeMonth) {
      updateParams({
        month: savedMonthKey,
        tab: undefined,
        category: undefined,
        merchant: undefined,
        q: undefined,
      });
      return;
    }
    startTransition(() => {
      router.refresh();
    });
  }

  function handleSheetDeleted() {
    setSheet({ kind: "closed" });
    startTransition(() => {
      router.refresh();
    });
  }

  const latestImport = data.recentImports[0];
  const ledgerKey = [
    data.activeMonth,
    data.sort,
    activeFilters.category ?? "",
    activeFilters.merchant ?? "",
    activeFilters.q ?? "",
  ].join("|");

  return (
    <div className={cn("space-y-5", !isZeroExpenses && "pb-16 lg:pb-0")}>
      {/* Header with inline month switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{t.expenses.title}</h1>

          {!isZeroExpenses ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t.expenses.olderMonth}
                disabled={!olderMonth}
                onClick={() => updateParams({ month: olderMonth })}
                className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>

              <label htmlFor="expenses-month-select" className="sr-only">
                {t.expenses.selectMonth}
              </label>
              <Select
                id="expenses-month-select"
                shape="pill"
                value={data.activeMonth}
                onChange={(event) => updateParams({ month: event.target.value })}
                className="tabular-nums min-h-11 bg-card px-3.5 font-medium sm:min-h-9"
              >
                {data.availableMonths.map((monthKey) => (
                  <option key={monthKey} value={monthKey}>
                    {formatMonthLabel(monthKey, locale)}
                  </option>
                ))}
              </Select>

              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t.expenses.newerMonth}
                disabled={!newerMonth}
                onClick={() => updateParams({ month: newerMonth })}
                className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>

              {data.isLatestActiveFallback ? (
                <span className="hidden rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground sm:inline-flex">
                  {t.expenses.latestActiveBadge}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Desktop primary/secondary actions */}
        <div className="hidden items-center gap-2 lg:flex">
          <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.importStatement}</span>
          </Button>
          <Button type="button" onClick={() => setSheet({ kind: "create" })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.addExpense}</span>
          </Button>
        </div>

        {/* Mobile header Import trigger (Add lives in thumb-zone FAB below) */}
        {!isZeroExpenses ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setImportOpen(true)}
            className="min-h-11 px-3.5 lg:hidden"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.importShort}</span>
          </Button>
        ) : null}
      </div>

      {isZeroExpenses ? (
        <section
          aria-label={t.expenses.emptyExpensesTitle}
          className={cn(
            cardSurfaceClass,
            "flex flex-col items-center justify-center gap-4 px-6 py-12 text-center",
          )}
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
            <Button
              type="button"
              onClick={() => setImportOpen(true)}
              className="min-h-11 sm:min-h-9"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{t.expenses.importStatement}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSheet({ kind: "create" })}
              className="min-h-11 sm:min-h-9"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.expenses.addExpense}</span>
            </Button>
          </div>
        </section>
      ) : (
        <>
          {/* Persistent synced KPI ribbon */}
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
                  {formatMoney(
                    activeSummary.primaryTotalCents,
                    activeSummary.primaryCurrency,
                    locale,
                  )}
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
                        {t.expenses.ofEntries} {data.monthSummary.transactionCount}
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
                    : data.breakdownBy === "category"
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
                  {formatMoney(
                    activeSummary.primaryTotalCents,
                    activeSummary.primaryCurrency,
                    locale,
                  )}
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
                  {isFiltered
                    ? ` ${t.expenses.ofEntries} ${data.monthSummary.transactionCount}`
                    : ""}{" "}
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
            {!isFiltered && data.categoryBreakdown.length > 0 ? (
              <div aria-hidden="true" className="flex h-1 w-full overflow-hidden bg-muted">
                {data.categoryBreakdown.slice(0, 6).map((item, idx) => (
                  <span
                    key={item.label}
                    style={{
                      width: `${Math.max(item.sharePercent, 2)}%`,
                      backgroundColor:
                        PROPORTIONAL_BAR_VARS[Math.min(idx, PROPORTIONAL_BAR_VARS.length - 1)] ??
                        "var(--chart-2)",
                    }}
                  />
                ))}
              </div>
            ) : null}
          </section>

          {/* Underline tabs matching /account */}
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label={t.expenses.tabsAriaLabel}
              className="flex gap-6 overflow-x-auto border-b border-border"
            >
              <button
                ref={(el) => {
                  tabRefs.current.transactions = el;
                }}
                id="expenses-tab-transactions"
                type="button"
                role="tab"
                aria-selected={data.activeTab === "transactions"}
                aria-controls="expenses-panel-transactions"
                tabIndex={data.activeTab === "transactions" ? 0 : -1}
                onClick={() => selectTab("transactions")}
                onKeyDown={(event) => handleTabKeyDown(event, 0)}
                className={cn(
                  "relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-[14.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  data.activeTab === "transactions"
                    ? "border-foreground font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{t.expenses.tabTransactions}</span>
                <span className="tabular-nums rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground">
                  {data.filteredExpenses.length}
                </span>
              </button>

              <button
                ref={(el) => {
                  tabRefs.current.analytics = el;
                }}
                id="expenses-tab-analytics"
                type="button"
                role="tab"
                aria-selected={data.activeTab === "analytics"}
                aria-controls="expenses-panel-analytics"
                tabIndex={data.activeTab === "analytics" ? 0 : -1}
                onClick={() => selectTab("analytics")}
                onKeyDown={(event) => handleTabKeyDown(event, 1)}
                className={cn(
                  "relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-[14.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  data.activeTab === "analytics"
                    ? "border-foreground font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{t.expenses.tabAnalytics}</span>
              </button>
            </div>

            <div
              id="expenses-panel-transactions"
              role="tabpanel"
              aria-labelledby="expenses-tab-transactions"
              hidden={data.activeTab !== "transactions"}
              className="space-y-3"
            >
              <ExpensesFilters
                categoriesPresent={data.categoriesPresent}
                activeCategory={activeFilters.category}
                activeMerchant={activeFilters.merchant}
                activeQuery={activeFilters.q}
                sort={data.sort}
                searchInputRef={searchInputRef}
                isPending={isPending}
                onUpdateParams={updateParams}
              />

              <ExpenseLedger
                key={ledgerKey}
                expenses={data.filteredExpenses}
                defaultCurrency={data.defaultCurrency}
                onSelectExpense={(item) => setSheet({ kind: "edit", expense: item })}
              />
            </div>

            <div
              id="expenses-panel-analytics"
              role="tabpanel"
              aria-labelledby="expenses-tab-analytics"
              hidden={data.activeTab !== "analytics"}
              className="space-y-4"
            >
              {isFiltered ? (
                <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-border bg-card px-4 py-2.5 text-[13px]">
                  <span className="font-medium text-muted-foreground">
                    {t.expenses.filterExpenses}:
                  </span>
                  {activeFilters.category ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => updateParams({ category: undefined })}
                      className="min-h-9 border border-border px-3 text-[13px] md:min-h-8"
                    >
                      <span>
                        {t.expenses.categoryLabel}:{" "}
                        {categoryLabels[activeFilters.category] ?? activeFilters.category}
                      </span>
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                  {activeFilters.merchant ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => updateParams({ merchant: undefined })}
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
                      onClick={() => updateParams({ q: undefined })}
                      className="min-h-9 border border-border px-3 text-[13px] md:min-h-8"
                    >
                      <span>&quot;{activeFilters.q}&quot;</span>
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      updateParams({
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
                key={`${data.activeMonth}-${data.groupBy}-${activeFilters.category ?? ""}-${activeFilters.merchant ?? ""}-${activeFilters.q ?? ""}`}
                periodSeries={data.periodSeries}
                breakdown={data.breakdown}
                groupBy={data.groupBy}
                breakdownBy={data.breakdownBy}
                primaryCurrency={data.monthSummary.primaryCurrency}
                activeMonth={data.activeMonth}
                activeCategory={activeFilters.category}
                activeMerchant={activeFilters.merchant}
                onUpdateParams={updateParams}
              />

              {data.recentImports.length > 0 && latestImport ? (
                <div className={cn(cardSurfaceClass, "overflow-hidden")}>
                  <button
                    type="button"
                    aria-expanded={importsExpanded}
                    aria-label={t.expenses.toggleRecentImports}
                    onClick={() => setImportsExpanded((prev) => !prev)}
                    className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted/50"
                  >
                    <span className="tabular-nums min-w-0 truncate">
                      <strong className="font-medium text-foreground">
                        {data.recentImports.length}{" "}
                        {data.recentImports.length === 1
                          ? t.expenses.recentImportSingular
                          : t.expenses.recentImportsSummary}
                      </strong>{" "}
                      · {t.expenses.lastImportLabel}: {latestImport.filename}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground">
                      <span>{t.expenses.recentImports}</span>
                      {importsExpanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {importsExpanded ? (
                    <div className="border-t border-border px-4 py-2">
                      <ul className="divide-y divide-border text-[13px]">
                        {data.recentImports.slice(0, 6).map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                          >
                            <span className="min-w-0 truncate font-medium text-foreground">
                              {item.filename} ({item.fileType.toUpperCase()})
                            </span>
                            <span className="tabular-nums text-muted-foreground">
                              +{item.insertedRows} {t.expenses.added}, {item.duplicateRows}{" "}
                              {t.expenses.skipped} · {formatUtcDate(item.createdAt, locale)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Mobile thumb-zone floating Add button */}
          <Button
            type="button"
            onClick={() => setSheet({ kind: "create" })}
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 min-h-11 px-4 shadow-md lg:hidden"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.addExpense}</span>
          </Button>
        </>
      )}

      {/* Slide-over Create / Edit / Safe Delete Sheet */}
      <ExpenseSheet
        open={sheet.kind !== "closed"}
        mode={sheet.kind === "edit" ? "edit" : "create"}
        expense={sheet.kind === "edit" ? sheet.expense : null}
        activeMonth={data.activeMonth}
        defaultCurrency={data.defaultCurrency}
        onOpenChange={(open) => {
          if (!open) {
            setSheet({ kind: "closed" });
          }
        }}
        onSaved={handleSheetSaved}
        onDeleted={handleSheetDeleted}
      />

      {/* Import statement Dialog */}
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
            <ImportStatementPanel
              recentImports={data.recentImports}
              embedded
              onImportDone={(latestMonth) => {
                if (latestMonth && latestMonth !== data.activeMonth) {
                  updateParams({ month: latestMonth, tab: undefined });
                }
              }}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
