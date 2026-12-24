"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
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
        cardSurfaceClass,
        "space-y-3 p-3.5 transition-opacity duration-150 sm:p-4",
        isPending && "opacity-75",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t.expenses.olderMonth}
            disabled={!olderMonth}
            onClick={() => updateParams({ month: olderMonth })}
            className="bg-background"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>

          <label htmlFor="expenses-month-select" className="sr-only">
            {t.expenses.selectMonth}
          </label>
          <Select
            id="expenses-month-select"
            shape="pill"
            value={activeMonth}
            onChange={(event) => updateParams({ month: event.target.value })}
            className="tabular-nums px-3.5 font-medium"
          >
            {availableMonths.map((monthKey) => (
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
            className="bg-background"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            ariaLabel={t.expenses.timeGrouping}
            value={groupBy}
            options={[
              { value: "week", label: t.expenses.week },
              { value: "month", label: t.expenses.month },
            ]}
            onChange={(next) => updateParams({ groupBy: next })}
          />

          <SegmentedControl
            ariaLabel={t.expenses.breakdownGrouping}
            value={breakdownBy}
            options={[
              { value: "category", label: t.expenses.categoryLabel },
              { value: "merchant", label: t.expenses.merchantLabel },
            ]}
            onChange={(next) => updateParams({ breakdownBy: next })}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <label htmlFor="expenses-category-filter" className="text-[13px] text-muted-foreground">
            {t.expenses.categoryLabel}
          </label>
          <Select
            id="expenses-category-filter"
            shape="pill"
            value={activeCategory ?? ""}
            onChange={(event) => updateParams({ category: event.target.value || undefined })}
            className="text-[13px]"
          >
            <option value="">{t.expenses.allCategories}</option>
            {categoriesPresent.map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabels[cat] ?? cat}
              </option>
            ))}
          </Select>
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
            <Input
              id="expenses-merchant-search"
              type="search"
              shape="pill"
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
              className="w-full pl-9 text-[13px]"
            />
          </div>
          <Button type="submit" variant="outline" className="shrink-0 bg-background text-[13px]">
            {t.expenses.apply}
          </Button>
        </form>

        {activeMerchant ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => updateParams({ merchant: undefined })}
            className="border border-border text-[13px]"
          >
            <span>
              {t.expenses.merchantLabel}: {activeMerchant}
            </span>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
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
