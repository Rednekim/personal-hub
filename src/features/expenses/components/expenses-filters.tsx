"use client";

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { inputVariants, Select } from "@/components/ui/input";
import type { ExpenseSort } from "@/features/expenses/schemas";
import type { CategoryCount } from "@/features/expenses/service";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ExpensesFiltersProps {
  categoriesPresent: CategoryCount[];
  activeCategory?: string;
  activeMerchant?: string;
  activeQuery?: string;
  sort: ExpenseSort;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  isPending: boolean;
  onUpdateParams: (updates: Record<string, string | undefined>) => void;
}

const SEARCH_DEBOUNCE_MS = 250;

/** Ledger toolbar with debounced live search, sort control, and scrollable category filter chips. */
export function ExpensesFilters({
  categoriesPresent,
  activeCategory,
  activeMerchant,
  activeQuery,
  sort,
  searchInputRef,
  isPending,
  onUpdateParams,
}: ExpensesFiltersProps) {
  const { t } = useLocale();
  const categoryLabels = t.categories as Record<string, string>;

  const normalizedQuery = activeQuery ?? "";
  const [prevActiveQuery, setPrevActiveQuery] = useState(normalizedQuery);
  const [searchValue, setSearchValue] = useState(normalizedQuery);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUpdateParamsRef = useRef(onUpdateParams);

  if (prevActiveQuery !== normalizedQuery) {
    setPrevActiveQuery(normalizedQuery);
    setSearchValue(normalizedQuery);
  }

  useEffect(() => {
    onUpdateParamsRef.current = onUpdateParams;
  });

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  function scheduleQueryUpdate(nextValue: string) {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    const trimmed = nextValue.trim();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      onUpdateParamsRef.current({ q: trimmed || undefined });
    }, SEARCH_DEBOUNCE_MS);
  }

  function applySiblingUpdate(updates: Record<string, string | undefined>) {
    const hadPendingSearch = debounceTimerRef.current !== null;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (hadPendingSearch && !("q" in updates)) {
      onUpdateParamsRef.current({ ...updates, q: searchValue.trim() || undefined });
      return;
    }
    onUpdateParamsRef.current(updates);
  }

  function clearSearch() {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setSearchValue("");
    if (activeQuery) {
      onUpdateParamsRef.current({ q: undefined });
    }
    searchInputRef.current?.focus();
  }

  const hasFilters = Boolean(activeCategory || activeMerchant || activeQuery);
  const chipCategories: CategoryCount[] =
    activeCategory && !categoriesPresent.some((item) => item.category === activeCategory)
      ? [{ category: activeCategory, count: 0 }, ...categoriesPresent]
      : categoriesPresent;

  return (
    <section
      aria-label={t.expenses.filterExpenses}
      className={cn("space-y-2.5 transition-opacity duration-150", isPending && "opacity-75")}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="expenses-merchant-search" className="sr-only">
            {t.expenses.searchPlaceholder}
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            id="expenses-merchant-search"
            type="text"
            value={searchValue}
            onChange={(event) => {
              const nextVal = event.target.value;
              setSearchValue(nextVal);
              scheduleQueryUpdate(nextVal);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && searchValue) {
                event.preventDefault();
                clearSearch();
              }
            }}
            placeholder={t.expenses.searchPlaceholder}
            className={cn(
              inputVariants({ shape: "pill" }),
              "min-h-11 w-full bg-card pl-10 pr-10 text-[14px] md:min-h-9",
            )}
          />
          {searchValue ? (
            <button
              type="button"
              aria-label={t.expenses.clearSearch}
              onClick={clearSearch}
              className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2 sm:shrink-0">
          <label htmlFor="expenses-sort-select" className="sr-only">
            {t.expenses.sortLabel}
          </label>
          <Select
            id="expenses-sort-select"
            shape="pill"
            value={sort}
            onChange={(event) =>
              applySiblingUpdate({
                sort: event.target.value === "date_desc" ? undefined : event.target.value,
              })
            }
            wrapperClassName="w-full sm:w-auto"
            className="min-h-11 bg-card px-3.5 text-[13px] font-medium md:min-h-9"
          >
            <option value="date_desc">{t.expenses.sortDateDesc}</option>
            <option value="date_asc">{t.expenses.sortDateAsc}</option>
            <option value="amount_desc">{t.expenses.sortAmountDesc}</option>
            <option value="amount_asc">{t.expenses.sortAmountAsc}</option>
          </Select>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          aria-pressed={!activeCategory}
          onClick={() => applySiblingUpdate({ category: undefined })}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:px-3",
            !activeCategory
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {t.expenses.allLabel}
        </button>

        {chipCategories.map(({ category, count }) => {
          const isActive = activeCategory === category;
          const label = categoryLabels[category] ?? category;
          return (
            <button
              key={category}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                applySiblingUpdate({
                  category: isActive ? undefined : category,
                  merchant: undefined,
                })
              }
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8 md:px-3",
                isActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span>{label}</span>
              <span className="tabular-nums text-[11.5px] opacity-75">{count}</span>
            </button>
          );
        })}

        {activeMerchant ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => applySiblingUpdate({ merchant: undefined })}
            className="min-h-11 shrink-0 border border-border px-3 text-[13px] md:min-h-8"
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
              setSearchValue("");
              applySiblingUpdate({
                category: undefined,
                merchant: undefined,
                q: undefined,
              });
            }}
            className="inline-flex min-h-11 shrink-0 items-center px-2.5 text-[13px] font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground md:min-h-8"
          >
            {t.expenses.resetFilters}
          </button>
        ) : null}
      </div>
    </section>
  );
}
