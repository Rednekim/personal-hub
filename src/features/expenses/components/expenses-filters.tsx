"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import type { ExpenseBreakdownBy, ExpenseGroupBy } from "@/features/expenses/schemas";
import { formatMonthLabel } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ExpensesFiltersProps {
  activeMonth: string;
  availableMonths: string[];
  groupBy: ExpenseGroupBy;
  breakdownBy: ExpenseBreakdownBy;
  categoriesPresent: string[];
  activeCategory?: string;
  activeMerchant?: string;
  activeQuery?: string;
}

export function ExpensesFilters({
  activeMonth,
  availableMonths,
  groupBy,
  breakdownBy,
  categoriesPresent,
  activeCategory,
  activeMerchant,
  activeQuery,
}: ExpensesFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { locale, t } = useLocale();
  const [isPending, startTransition] = useTransition();

  const normalizedQuery = activeQuery ?? "";
  const [prevActiveQuery, setPrevActiveQuery] = useState(normalizedQuery);
  const [searchValue, setSearchValue] = useState(normalizedQuery);
  const [pendingClear, setPendingClear] = useState(false);

  if (prevActiveQuery !== normalizedQuery) {
    setPrevActiveQuery(normalizedQuery);
    if (!pendingClear || normalizedQuery !== "") {
      setSearchValue(normalizedQuery);
    }
    setPendingClear(false);
  }

  const categoryLabels = t.categories as Record<string, string>;

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (!value) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  }

  const currentIdx = availableMonths.indexOf(activeMonth);
  const newerMonth = currentIdx > 0 ? availableMonths[currentIdx - 1] : undefined;
  const olderMonth =
    currentIdx >= 0 && currentIdx < availableMonths.length - 1
      ? availableMonths[currentIdx + 1]
      : undefined;

  const hasFilters = Boolean(activeCategory || activeMerchant || activeQuery);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingClear(false);
    updateParams({ q: searchValue.trim() || undefined });
  }

  return (
    <section
      aria-label={t.expenses.timeGrouping}
      className={cn(
        "space-y-3 rounded-[var(--radius)] border border-border bg-card p-3.5 sm:p-4 transition-opacity duration-150",
        isPending && "opacity-75",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={t.expenses.olderMonth}
            disabled={!olderMonth}
            onClick={() => updateParams({ month: olderMonth })}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input bg-background text-foreground transition-colors hover:bg-muted disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <label htmlFor="expenses-month-select" className="sr-only">
            {t.expenses.selectMonth}
          </label>
          <select
            id="expenses-month-select"
            value={activeMonth}
            onChange={(event) => updateParams({ month: event.target.value })}
            className="tabular-nums h-9 rounded-full border border-input bg-background px-3.5 text-[14px] font-medium text-foreground"
          >
            {availableMonths.map((monthKey) => (
              <option key={monthKey} value={monthKey}>
                {formatMonthLabel(monthKey, locale)}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label={t.expenses.newerMonth}
            disabled={!newerMonth}
            onClick={() => updateParams({ month: newerMonth })}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input bg-background text-foreground transition-colors hover:bg-muted disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <fieldset
            aria-label={t.expenses.timeGrouping}
            className="inline-flex rounded-full border border-border bg-muted p-0.5"
          >
            <button
              type="button"
              aria-pressed={groupBy === "week"}
              onClick={() => updateParams({ groupBy: "week" })}
              className={cn(
                "h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-150",
                groupBy === "week"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.expenses.week}
            </button>
            <button
              type="button"
              aria-pressed={groupBy === "month"}
              onClick={() => updateParams({ groupBy: "month" })}
              className={cn(
                "h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-150",
                groupBy === "month"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.expenses.month}
            </button>
          </fieldset>

          <fieldset
            aria-label={t.expenses.breakdownGrouping}
            className="inline-flex rounded-full border border-border bg-muted p-0.5"
          >
            <button
              type="button"
              aria-pressed={breakdownBy === "category"}
              onClick={() => updateParams({ breakdownBy: "category" })}
              className={cn(
                "h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-150",
                breakdownBy === "category"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.expenses.categoryLabel}
            </button>
            <button
              type="button"
              aria-pressed={breakdownBy === "merchant"}
              onClick={() => updateParams({ breakdownBy: "merchant" })}
              className={cn(
                "h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-150",
                breakdownBy === "merchant"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.expenses.merchantLabel}
            </button>
          </fieldset>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <label htmlFor="expenses-category-filter" className="text-[13px] text-muted-foreground">
            {t.expenses.categoryLabel}
          </label>
          <select
            id="expenses-category-filter"
            value={activeCategory ?? ""}
            onChange={(event) => updateParams({ category: event.target.value || undefined })}
            className="h-9 rounded-full border border-input bg-background px-3 text-[13px] text-foreground"
          >
            <option value="">{t.expenses.allCategories}</option>
            {categoriesPresent.map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabels[cat] ?? cat}
              </option>
            ))}
          </select>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs"
        >
          <label htmlFor="expenses-merchant-search" className="sr-only">
            {t.expenses.searchPlaceholder}
          </label>
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id="expenses-merchant-search"
              type="search"
              value={searchValue}
              onChange={(event) => {
                const nextVal = event.target.value;
                setSearchValue(nextVal);
                if (nextVal === "" && activeQuery) {
                  setPendingClear(true);
                  updateParams({ q: undefined });
                }
              }}
              placeholder={t.expenses.searchPlaceholder}
              className="h-9 w-full rounded-full border border-input bg-background pl-9 pr-3 text-[13px] text-foreground"
            />
          </div>
          <button
            type="submit"
            className="h-9 shrink-0 rounded-full border border-input bg-background px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            {t.expenses.apply}
          </button>
        </form>

        {activeMerchant ? (
          <button
            type="button"
            onClick={() => updateParams({ merchant: undefined })}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-muted px-3 text-[13px] font-medium text-foreground hover:bg-background"
          >
            <span>
              {t.expenses.merchantLabel}: {activeMerchant}
            </span>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}

        {hasFilters ? (
          <button
            type="button"
            onClick={() => {
              setPendingClear(Boolean(activeQuery));
              setSearchValue("");
              updateParams({
                category: undefined,
                merchant: undefined,
                q: undefined,
              });
            }}
            className="text-[13px] font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
          >
            {t.expenses.resetFilters}
          </button>
        ) : null}
      </div>
    </section>
  );
}
