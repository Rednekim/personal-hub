"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { getCategoryLabel } from "@/features/expenses/lib/display";
import type { CategoryCount, ExpenseSort } from "@/features/expenses/types";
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
        <SearchField
          ref={searchInputRef}
          value={searchValue}
          onValueChange={(nextValue) => {
            setSearchValue(nextValue);
            scheduleQueryUpdate(nextValue);
          }}
          onClear={clearSearch}
          label={t.expenses.searchPlaceholder}
          clearLabel={t.expenses.clearSearch}
          className="min-w-0 flex-1"
          inputClassName="min-h-11 bg-card text-[14px] md:min-h-9"
        />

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
        <ToggleChip
          size="responsive"
          active={!activeCategory}
          onClick={() => applySiblingUpdate({ category: undefined })}
          className={!activeCategory ? undefined : "border-border bg-card text-muted-foreground"}
        >
          {t.expenses.allLabel}
        </ToggleChip>

        {chipCategories.map(({ category, count }) => {
          const isActive = activeCategory === category;
          const label = getCategoryLabel(category, t.categories);
          return (
            <ToggleChip
              key={category}
              size="responsive"
              active={isActive}
              onClick={() =>
                applySiblingUpdate({
                  category: isActive ? undefined : category,
                  merchant: undefined,
                })
              }
              className={isActive ? undefined : "border-border bg-card text-muted-foreground"}
            >
              <span>{label}</span>
              <span className="tabular-nums text-[11.5px]">{count}</span>
            </ToggleChip>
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
          <Button
            type="button"
            variant="linkMuted"
            size="inline"
            onClick={() => {
              setSearchValue("");
              applySiblingUpdate({
                category: undefined,
                merchant: undefined,
                q: undefined,
              });
            }}
            className="min-h-11 shrink-0 px-2.5 underline md:min-h-8"
          >
            {t.expenses.resetFilters}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
