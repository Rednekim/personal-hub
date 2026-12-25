"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import type { ExpenseRecord } from "@/features/expenses/service";
import { normalizeCurrency } from "@/lib/currency";
import { formatIsoDate, formatMoney } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ExpenseLedgerProps {
  expenses: ExpenseRecord[];
  defaultCurrency: string;
  onSelectExpense: (item: ExpenseRecord) => void;
}

const INITIAL_VISIBLE_ROWS = 50;

function formatFxRateLabel(rate: string): string {
  const num = Number(rate);
  if (!Number.isFinite(num)) {
    return rate;
  }
  if (num > 0 && num < 0.001) {
    return num.toPrecision(4);
  }
  let fixed = num.toFixed(4);
  while (fixed.endsWith("0")) {
    fixed = fixed.slice(0, -1);
  }
  return fixed.endsWith(".") ? fixed.slice(0, -1) : fixed;
}

function hasConvertedSnapshot(item: ExpenseRecord, defaultCurrency: string): boolean {
  if (typeof item.convertedAmountCents !== "number" || !item.convertedCurrency) {
    return false;
  }
  const orig = normalizeCurrency(item.currency);
  const conv = normalizeCurrency(item.convertedCurrency);
  return orig !== conv && conv === normalizeCurrency(defaultCurrency);
}

/** Calm scannable expense ledger whose rows open the slide-over Edit Sheet on click or Enter. */
export function ExpenseLedger({ expenses, defaultCurrency, onSelectExpense }: ExpenseLedgerProps) {
  const { locale, t } = useLocale();
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_ROWS);
  const categoryLabels = t.categories as Record<string, string>;

  const visibleExpenses = expenses.slice(0, visibleLimit);
  const remainingCount = Math.max(0, expenses.length - visibleExpenses.length);

  return (
    <section
      aria-label={t.expenses.ledgerTitle}
      className={cn(cardSurfaceClass, "overflow-hidden")}
    >
      {expenses.length === 0 ? (
        <div className="px-5 py-10 text-center text-[15px] text-muted-foreground">
          {t.expenses.emptyLedger}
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
              const categoryLabel = categoryLabels[item.category] ?? item.category;
              const primaryAmountText =
                convertedCents !== null && convertedCurrency
                  ? formatMoney(convertedCents, convertedCurrency, locale)
                  : formatMoney(item.amountCents, item.currency, locale);

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectExpense(item)}
                    aria-label={`${t.expenses.editRowHint}: ${item.merchant}, ${primaryAmountText}, ${formatIsoDate(item.occurredDate, locale)}`}
                    className="group w-full text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {/* Desktop row */}
                    <div className="hidden grid-cols-[116px_minmax(0,1fr)_140px_170px_24px] items-center gap-3 px-5 py-3 md:grid">
                      <span className="tabular-nums whitespace-nowrap text-[13px] text-muted-foreground">
                        {formatIsoDate(item.occurredDate, locale)}
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-medium text-foreground">
                          {item.merchant}
                        </p>
                        {item.description !== item.merchant ? (
                          <p className="truncate text-[13px] text-muted-foreground">
                            {item.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="min-w-0">
                        <span className="inline-flex max-w-full items-center truncate rounded-full bg-muted px-2.5 py-0.5 text-[12.5px] font-medium text-foreground">
                          {categoryLabel}
                        </span>
                      </div>

                      <div className="tabular-nums whitespace-nowrap text-right">
                        <p className="text-[15px] font-semibold text-foreground">
                          {primaryAmountText}
                        </p>
                        {convertedCurrency ? (
                          <p className="text-[12px] font-normal text-muted-foreground">
                            {formatMoney(item.amountCents, item.currency, locale)}
                            {item.fxRate
                              ? ` · 1 ${normalizeCurrency(item.currency)} = ${formatFxRateLabel(item.fxRate)} ${normalizeCurrency(convertedCurrency)}`
                              : ""}
                          </p>
                        ) : null}
                      </div>

                      <span className="flex justify-end text-muted-foreground/70 transition-colors group-hover:text-foreground">
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>

                    {/* Mobile row */}
                    <div className="flex items-start justify-between gap-3 px-4 py-3.5 md:hidden">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-[15px] font-medium text-foreground">
                          {item.merchant}
                        </p>
                        {item.description !== item.merchant ? (
                          <p className="truncate text-[13px] text-muted-foreground">
                            {item.description}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-medium text-foreground">
                            {categoryLabel}
                          </span>
                          <span className="tabular-nums text-[12.5px] text-muted-foreground">
                            {formatIsoDate(item.occurredDate, locale)}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                        <div className="tabular-nums text-right">
                          <p className="text-[15px] font-semibold text-foreground">
                            {primaryAmountText}
                          </p>
                          {convertedCurrency ? (
                            <p className="text-[12px] text-muted-foreground">
                              {formatMoney(item.amountCents, item.currency, locale)}
                            </p>
                          ) : null}
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-muted-foreground/70"
                          aria-hidden="true"
                        />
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
                onClick={() => setVisibleLimit((prev) => prev + INITIAL_VISIBLE_ROWS)}
                className="min-h-11 sm:min-h-9"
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
