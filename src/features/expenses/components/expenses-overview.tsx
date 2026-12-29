"use client";

import { ChevronLeft, ChevronRight, Plus, Upload } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { MobileFab } from "@/components/layout/mobile-fab";
import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Sheet, SheetBodySkeleton, SheetContent, SheetHeader } from "@/components/ui/sheet";
import { type UnderlineTabItem, UnderlineTabs } from "@/components/ui/underline-tabs";
import { resolveExpenseTab } from "@/features/expenses/lib/tabs";
import type { ExpensesPageData } from "@/features/expenses/queries";
import type { ExpenseRecord, ExpenseTab } from "@/features/expenses/types";
import { formatMonthLabel } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { useWorkspaceShortcuts } from "@/lib/use-workspace-shortcuts";
import { cn } from "@/lib/utils";

import { ExpenseLedger } from "./expense-ledger";
import { ExpensesAnalyticsPanel } from "./expenses-analytics-panel";
import { ExpensesFilters } from "./expenses-filters";
import { ExpensesImportDialog } from "./expenses-import-dialog";
import { ExpensesKpiRibbon } from "./expenses-kpi-ribbon";

const ExpenseSheet = dynamic(() => import("./expense-sheet").then((m) => m.ExpenseSheet), {
  ssr: false,
  loading: () => <SheetBodySkeleton />,
});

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

/** Expenses workspace with header month scope, synced KPI ribbon, underline tabs, and lazy overlays. */
export function ExpensesOverview({ data, activeFilters }: ExpensesOverviewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { locale, t } = useLocale();
  const [isPending, startTransition] = useTransition();

  const [importOpen, setImportOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetState>({ kind: "closed" });

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  /** Where the last navigation is heading. Only meaningful while `isPending`. */
  const pendingParamsRef = useRef(new URLSearchParams());
  const pendingSearchFocusRef = useRef(false);

  const activeTab = resolveExpenseTab(searchParams.get("tab"));
  const isZeroExpenses = !data.hasExpenses;
  const isFiltered = Boolean(activeFilters.category || activeFilters.merchant || activeFilters.q);

  useEffect(() => {
    if (activeTab === "transactions" && pendingSearchFocusRef.current) {
      pendingSearchFocusRef.current = false;
      searchInputRef.current?.focus();
    }
  }, [activeTab]);

  /** The params in the address bar, or the ones a pending navigation is heading to. */
  function currentParams(): URLSearchParams {
    return new URLSearchParams(isPending ? pendingParamsRef.current : window.location.search);
  }

  function nextParams(updates: Record<string, string | undefined>): URLSearchParams {
    const params = currentParams();
    for (const [key, value] of Object.entries(updates)) {
      if (!value) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    pendingParamsRef.current = params;
    return params;
  }

  function toUrl(params: URLSearchParams): string {
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }

  /**
   * Loads the page for `params`. A new month or tab gets its own history entry, so Back returns
   * to the previous one. The comparison is with the address bar, which a pending navigation has
   * not changed yet, so a filter picked while a month loads still pushes that month.
   */
  function load(params: URLSearchParams) {
    const committed = new URLSearchParams(window.location.search);
    const push = ["month", "tab"].some((key) => params.get(key) !== committed.get(key));
    startTransition(() => {
      router[push ? "push" : "replace"](toUrl(params), { scroll: false });
    });
  }

  function updateParams(updates: Record<string, string | undefined>) {
    load(nextParams(updates));
  }

  /**
   * Switching tab only changes what the client shows, so it skips the server. A history change
   * would drop a page that has not arrived yet, after a navigation or a Back, and leave old data
   * under the new URL, so in that case the router loads the tab.
   */
  function selectTab(nextTab: ExpenseTab) {
    if (nextTab === resolveExpenseTab(currentParams().get("tab"))) {
      return;
    }
    const isBehind =
      isPending ||
      new URLSearchParams(window.location.search).toString() !== searchParams.toString();
    const params = nextParams({ tab: nextTab === "transactions" ? undefined : nextTab });
    if (isBehind) {
      load(params);
    } else {
      window.history.pushState(null, "", toUrl(params));
    }
  }

  useWorkspaceShortcuts({
    disabled: importOpen || sheet.kind !== "closed",
    canSearch: !isZeroExpenses,
    onSearch: () => {
      if (activeTab !== "transactions") {
        pendingSearchFocusRef.current = true;
        selectTab("transactions");
      } else {
        searchInputRef.current?.focus();
      }
    },
    onCreate: () => setSheet({ kind: "create" }),
  });

  const currentIdx = data.availableMonths.indexOf(data.activeMonth);
  const newerMonth = currentIdx > 0 ? data.availableMonths[currentIdx - 1] : undefined;
  const olderMonth =
    currentIdx >= 0 && currentIdx < data.availableMonths.length - 1
      ? data.availableMonths[currentIdx + 1]
      : undefined;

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
    }
  }

  function handleSheetDeleted() {
    setSheet({ kind: "closed" });
  }

  const ledgerKey = [
    data.activeMonth,
    data.sort,
    activeFilters.category ?? "",
    activeFilters.merchant ?? "",
    activeFilters.q ?? "",
  ].join("|");

  const tabItems: ReadonlyArray<UnderlineTabItem<ExpenseTab>> = [
    {
      id: "transactions",
      label: t.expenses.tabTransactions,
      badge: data.filteredExpenses.length,
    },
    { id: "analytics", label: t.expenses.tabAnalytics },
  ];

  const sheetMode = sheet.kind === "edit" ? "edit" : "create";
  // No month in the key: Back can change the month under an open form, which must keep its input.
  const sheetKey = sheet.kind === "edit" ? `edit-${sheet.expense.id}` : "create";

  return (
    <div className={cn("space-y-5", !isZeroExpenses && "pb-16 lg:pb-0")}>
      {/* Header with inline month switcher */}
      {/* The title group shrinks, so the month switcher wraps under the title on phones and
          Import stays beside it instead of taking a row of its own. */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:items-center">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-[-0.03em] sm:text-3xl">{t.expenses.title}</h1>

          {!isZeroExpenses ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="iconTouch"
                aria-label={t.expenses.olderMonth}
                disabled={!olderMonth}
                onClick={() => updateParams({ month: olderMonth })}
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
                size="iconTouch"
                aria-label={t.expenses.newerMonth}
                disabled={!newerMonth}
                onClick={() => updateParams({ month: newerMonth })}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>

              {data.isLatestActiveFallback ? (
                <span className="hidden text-[13px] text-muted-foreground sm:inline">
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
          <Button
            type="button"
            title={`${t.expenses.addExpense} (N)`}
            onClick={() => setSheet({ kind: "create" })}
          >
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
            {/* On narrow phones the label would leave the month switcher no room. */}
            <span className={locale === "it" ? "max-[399px]:sr-only" : "max-[359px]:sr-only"}>
              {t.expenses.importShort}
            </span>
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
            <Button type="button" touch onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{t.expenses.importStatement}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              touch
              onClick={() => setSheet({ kind: "create" })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.expenses.addExpense}</span>
            </Button>
          </div>
        </section>
      ) : (
        <>
          <ExpensesKpiRibbon
            isFiltered={isFiltered}
            isPending={isPending}
            summary={data.summary}
            monthSummary={data.monthSummary}
            breakdownBy={data.breakdownBy}
            breakdown={data.breakdown}
            filteredBreakdown={data.filteredBreakdown}
            categoryBreakdown={data.categoryBreakdown}
            monthDelta={data.monthDelta}
          />

          <div className="space-y-4">
            <UnderlineTabs
              idPrefix="expenses"
              ariaLabel={t.expenses.tabsAriaLabel}
              activeTab={activeTab}
              items={tabItems}
              onSelect={selectTab}
            />

            <div
              id="expenses-panel-transactions"
              role="tabpanel"
              aria-labelledby="expenses-tab-transactions"
              hidden={activeTab !== "transactions"}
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
                otherMonthMatches={data.otherMonthMatches}
                onSelectMonth={(month) => updateParams({ month })}
                onResetFilters={
                  isFiltered
                    ? () => updateParams({ category: undefined, merchant: undefined, q: undefined })
                    : undefined
                }
              />
            </div>

            <div
              id="expenses-panel-analytics"
              role="tabpanel"
              aria-labelledby="expenses-tab-analytics"
              hidden={activeTab !== "analytics"}
              className="space-y-4"
            >
              {activeTab === "analytics" ? (
                <ExpensesAnalyticsPanel
                  activeMonth={data.activeMonth}
                  groupBy={data.groupBy}
                  breakdownBy={data.breakdownBy}
                  primaryCurrency={data.monthSummary.primaryCurrency}
                  periodSeries={data.periodSeries}
                  breakdown={data.breakdown}
                  recentImports={data.recentImports}
                  activeFilters={activeFilters}
                  onUpdateParams={updateParams}
                />
              ) : null}
            </div>
          </div>

          <MobileFab
            label={t.expenses.addExpense}
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setSheet({ kind: "create" })}
          />
        </>
      )}

      {/* Slide-over Create / Edit / Safe Delete Sheet */}
      <Sheet
        open={sheet.kind !== "closed"}
        onOpenChange={(open) => {
          if (!open) {
            setSheet({ kind: "closed" });
          }
        }}
      >
        <SheetContent>
          <SheetHeader
            title={sheetMode === "edit" ? t.expenses.editExpenseTitle : t.expenses.addExpenseTitle}
            description={
              sheetMode === "edit" ? t.expenses.editExpenseDesc : t.expenses.addExpenseDesc
            }
            backLabel={t.expenses.backToExpenses}
            closeLabel={t.expenses.closeSheet}
            onClose={() => setSheet({ kind: "closed" })}
            titleFocusKey={sheet.kind === "edit" ? sheet.expense.id : undefined}
          />

          {sheet.kind !== "closed" ? (
            <ExpenseSheet
              key={sheetKey}
              mode={sheetMode}
              expense={sheet.kind === "edit" ? sheet.expense : null}
              defaultCurrency={data.defaultCurrency}
              onCancel={() => setSheet({ kind: "closed" })}
              onSaved={handleSheetSaved}
              onDeleted={handleSheetDeleted}
            />
          ) : null}
        </SheetContent>
      </Sheet>

      <ExpensesImportDialog
        open={importOpen}
        recentImports={data.recentImports}
        onOpenChange={setImportOpen}
        onImportDone={(latestMonth) => {
          if (latestMonth && latestMonth !== data.activeMonth) {
            updateParams({ month: latestMonth, tab: undefined });
          }
        }}
      />
    </div>
  );
}
