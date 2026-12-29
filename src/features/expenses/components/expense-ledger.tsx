"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { getCategoryLabel } from "@/features/expenses/lib/display";
import type { ExpenseRecord } from "@/features/expenses/types";
import { normalizeCurrency } from "@/lib/currency";
import { formatFxRateLabel, formatIsoDate, formatMoney, formatMonthLabel } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ExpenseLedgerProps {
  expenses: ExpenseRecord[];
  defaultCurrency: string;
  onSelectExpense: (item: ExpenseRecord) => void;
  otherMonthMatches: ReadonlyArray<{ monthKey: string; count: number }>;
  onSelectMonth: (monthKey: string) => void;
  /** Absent when no filter is active, which hides the button. */
  onResetFilters?: () => void;
}

const INITIAL_VISIBLE_ROWS = 50;

function hasConvertedSnapshot(item: ExpenseRecord, defaultCurrency: string): boolean {
  if (typeof item.convertedAmountCents !== "number" || !item.convertedCurrency) {
    return false;
  }
  const orig = normalizeCurrency(item.currency);
  const conv = normalizeCurrency(item.convertedCurrency);
  return orig !== conv && conv === normalizeCurrency(defaultCurrency);
}

/** Calm scannable expense ledger whose rows open the slide-over Edit Sheet on click or Enter. */
export function ExpenseLedger({
  expenses,
  defaultCurrency,
  onSelectExpense,
  otherMonthMatches,
  onSelectMonth,
  onResetFilters,
}: ExpenseLedgerProps) {
  const { locale, t } = useLocale();
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_ROWS);

  const visibleExpenses = expenses.slice(0, visibleLimit);
  const remainingCount = Math.max(0, expenses.length - visibleExpenses.length);

  return (
    <section
      aria-label={t.expenses.ledgerTitle}
      className={cn(cardSurfaceClass, "overflow-hidden")}
    >
      {expenses.length === 0 ? (
        <div className="space-y-3 px-5 py-10 text-center text-[15px] text-muted-foreground">
          <p>{t.expenses.emptyLedger}</p>
          {otherMonthMatches.length > 0 ? <p>{t.expenses.otherMonthMatches}</p> : null}
          {otherMonthMatches.length > 0 || onResetFilters ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {otherMonthMatches.map(({ monthKey, count }) => (
                <Button
                  key={monthKey}
                  type="button"
                  variant="outline"
                  size="sm"
                  touch
                  onClick={() => onSelectMonth(monthKey)}
                >
                  {formatMonthLabel(monthKey, locale)} ({count})
                </Button>
              ))}
              {onResetFilters ? (
                <Button type="button" variant="ghost" size="sm" touch onClick={onResetFilters}>
                  {t.expenses.resetFilters}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="hidden grid-cols-[116px_minmax(0,1fr)_140px_170px_24px] items-center gap-3 border-b border-border px-5 py-2.5 text-[13px] font-medium text-muted-foreground md:grid"
          >
            <span>{t.expenses.colDate}</span>
            <span>{t.expenses.colMerchant}</span>
            <span>{t.expenses.colCategory}</span>
            <span className="text-right">{t.expenses.colAmount}</span>
            <span />
          </div>

          <ul className="divide-y divide-border">
            {visibleExpenses.map((item) => {
              const convertedCents =
                hasConvertedSnapshot(item, defaultCurrency) &&
                typeof item.convertedAmountCents === "number" &&
                item.convertedCurrency
                  ? item.convertedAmountCents
                  : null;
              const convertedCurrency =
                convertedCents !== null && item.convertedCurrency ? item.convertedCurrency : null;
              const categoryLabel = getCategoryLabel(item.category, t.categories);
              const formattedDate = formatIsoDate(item.occurredDate, locale);
              const primaryAmountText =
                convertedCents !== null && convertedCurrency
                  ? formatMoney(convertedCents, convertedCurrency, locale)
                  : formatMoney(item.amountCents, item.currency, locale);
              const originalAmountText = convertedCurrency
                ? formatMoney(item.amountCents, item.currency, locale)
                : null;
              const fxRateSuffix =
                convertedCurrency && item.fxRate
                  ? ` · 1 ${normalizeCurrency(item.currency)} = ${formatFxRateLabel(item.fxRate)} ${normalizeCurrency(convertedCurrency)}`
                  : null;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectExpense(item)}
                    aria-label={`${t.expenses.editRowHint}: ${item.merchant}, ${primaryAmountText}, ${formattedDate}`}
                    className="group w-full text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 px-4 py-3.5 md:grid-cols-[116px_minmax(0,1fr)_140px_170px_24px] md:items-center md:gap-3 md:px-5 md:py-3">
                      <div className="col-start-1 row-start-1 min-w-0 md:col-auto md:row-auto md:order-2">
                        <p className="truncate text-[15px] font-medium text-foreground">
                          {item.merchant}
                        </p>
                        {item.description !== item.merchant ? (
                          <p className="truncate text-[13px] text-muted-foreground">
                            {item.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="col-start-1 row-start-2 flex flex-wrap items-center gap-2 pt-0.5 md:contents">
                        <div className="min-w-0 md:order-3">
                          <Badge
                            variant="neutral"
                            size="sm"
                            className="max-w-full truncate md:px-2.5 md:py-0.5 md:text-[13px]"
                          >
                            {categoryLabel}
                          </Badge>
                        </div>
                        <span className="tabular-nums whitespace-nowrap text-[12.5px] text-muted-foreground md:order-1 md:text-[13px]">
                          {formattedDate}
                        </span>
                      </div>

                      <div className="col-start-2 row-span-2 flex shrink-0 items-center gap-1.5 pt-0.5 md:contents">
                        <div className="tabular-nums whitespace-nowrap text-right md:order-4">
                          <p className="text-[15px] font-semibold text-foreground">
                            {primaryAmountText}
                          </p>
                          {originalAmountText ? (
                            <p className="text-[12px] font-normal text-muted-foreground">
                              {originalAmountText}
                              {fxRateSuffix ? (
                                <span className="hidden md:inline">{fxRateSuffix}</span>
                              ) : null}
                            </p>
                          ) : null}
                        </div>

                        <span className="flex shrink-0 justify-end text-muted-foreground/70 transition-colors group-hover:text-foreground md:order-5">
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {remainingCount > 0 ? (
            <div className="border-t border-border px-4 py-3 text-center">
              <Button
                type="button"
                variant="outline"
                touch
                onClick={() => setVisibleLimit((prev) => prev + INITIAL_VISIBLE_ROWS)}
              >
                {t.expenses.showMore} ({remainingCount} {t.expenses.remainingSuffix})
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
