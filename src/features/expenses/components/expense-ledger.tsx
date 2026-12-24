"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteExpenseAction, updateExpenseCategoryAction } from "@/features/expenses/actions";
import { EXPENSE_CATEGORIES } from "@/features/expenses/schemas";
import type { ExpenseRecord } from "@/features/expenses/service";
import { normalizeCurrency } from "@/lib/currency";
import { formatIsoDate, formatMoney } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";

interface ExpenseLedgerProps {
  expenses: ExpenseRecord[];
  defaultCurrency: string;
}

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

export function ExpenseLedger({ expenses, defaultCurrency }: ExpenseLedgerProps) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const categoryLabels = t.categories as Record<string, string>;

  async function handleCategoryChange(id: string, category: string) {
    if (pendingId !== null || isPending) {
      return;
    }
    setPendingId(id);
    try {
      const result = await updateExpenseCategoryAction({ id, category });
      if (!result.ok) {
        toast.error(result.error || t.expenses.categoryUpdateError);
        return;
      }

      startTransition(() => {
        router.refresh();
      });
    } catch {
      toast.error(t.expenses.categoryUpdateError);
    } finally {
      setPendingId(null);
    }
  }

  async function handleDelete(id: string) {
    if (pendingId !== null || isPending) {
      return;
    }
    setPendingId(id);
    try {
      const result = await deleteExpenseAction({ id });
      if (!result.ok) {
        toast.error(result.error || t.expenses.expenseDeleteError);
        return;
      }

      toast.success(t.expenses.expenseDeleted);
      startTransition(() => {
        router.refresh();
      });
    } catch {
      toast.error(t.expenses.expenseDeleteError);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section
      aria-label={t.expenses.ledgerTitle}
      className="overflow-hidden rounded-[var(--radius)] border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <h2 className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">
          {t.expenses.ledgerTitle}
        </h2>
        <span className="tabular-nums text-[13px] text-muted-foreground">
          {expenses.length}{" "}
          {expenses.length === 1 ? t.expenses.entrySingular : t.expenses.entryPlural}
        </span>
      </div>

      {expenses.length === 0 ? (
        <div className="px-5 py-10 text-center text-[15px] text-muted-foreground">
          {t.expenses.emptyLedger}
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-[13px] font-medium text-muted-foreground">
                  <th className="px-5 py-3">{t.expenses.colDate}</th>
                  <th className="px-3 py-3">{t.expenses.colMerchant}</th>
                  <th className="px-3 py-3">{t.expenses.colCategory}</th>
                  <th className="px-3 py-3 text-right">{t.expenses.colAmount}</th>
                  <th className="px-5 py-3 text-right">{t.expenses.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-[15px]">
                {expenses.map((item) => {
                  const busy = pendingId === item.id || isPending;
                  return (
                    <tr key={item.id} className="transition-colors duration-150 hover:bg-muted/40">
                      <td className="tabular-nums whitespace-nowrap px-5 py-3 text-[13px] text-muted-foreground">
                        {formatIsoDate(item.occurredDate, locale)}
                      </td>
                      <td className="max-w-xs px-3 py-3">
                        <p className="truncate font-medium text-foreground">{item.merchant}</p>
                        {item.description !== item.merchant ? (
                          <p className="truncate text-[13px] text-muted-foreground">
                            {item.description}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <select
                          aria-label={`${t.expenses.colCategory}: ${item.merchant}`}
                          value={item.category}
                          disabled={busy}
                          onChange={(event) => handleCategoryChange(item.id, event.target.value)}
                          className="h-8 rounded-full border border-input bg-background px-2.5 text-[13px] text-foreground disabled:opacity-50"
                        >
                          {EXPENSE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {categoryLabels[cat] ?? cat}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-3 text-right font-medium text-foreground">
                        {hasConvertedSnapshot(item, defaultCurrency) &&
                        typeof item.convertedAmountCents === "number" &&
                        item.convertedCurrency ? (
                          <div className="space-y-0.5">
                            <p className="font-semibold text-foreground">
                              {formatMoney(
                                item.convertedAmountCents,
                                item.convertedCurrency,
                                locale,
                              )}
                            </p>
                            <p className="text-[12px] font-normal text-muted-foreground">
                              {formatMoney(item.amountCents, item.currency, locale)}
                              {item.fxRate
                                ? ` · 1 ${normalizeCurrency(item.currency)} = ${formatFxRateLabel(item.fxRate)} ${normalizeCurrency(item.convertedCurrency)}`
                                : ""}
                            </p>
                          </div>
                        ) : (
                          formatMoney(item.amountCents, item.currency, locale)
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          aria-label={`${t.expenses.remove} ${item.merchant}`}
                          disabled={busy}
                          onClick={() => handleDelete(item.id)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-danger-soft hover:text-destructive disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border md:hidden">
            {expenses.map((item) => {
              const busy = pendingId === item.id;
              return (
                <li key={item.id} className="space-y-2.5 px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium text-foreground">
                        {item.merchant}
                      </p>
                      <p className="tabular-nums text-[13px] text-muted-foreground">
                        {formatIsoDate(item.occurredDate, locale)}
                      </p>
                    </div>
                    <div className="tabular-nums shrink-0 text-right">
                      {hasConvertedSnapshot(item, defaultCurrency) &&
                      typeof item.convertedAmountCents === "number" &&
                      item.convertedCurrency ? (
                        <div className="space-y-0.5">
                          <span className="block text-[15px] font-semibold text-foreground">
                            {formatMoney(item.convertedAmountCents, item.convertedCurrency, locale)}
                          </span>
                          <span className="block text-[12px] text-muted-foreground">
                            {formatMoney(item.amountCents, item.currency, locale)}
                            {item.fxRate
                              ? ` · 1 ${normalizeCurrency(item.currency)} = ${formatFxRateLabel(item.fxRate)} ${normalizeCurrency(item.convertedCurrency)}`
                              : ""}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[15px] font-semibold text-foreground">
                          {formatMoney(item.amountCents, item.currency, locale)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <select
                      aria-label={`${t.expenses.colCategory}: ${item.merchant}`}
                      value={item.category}
                      disabled={busy}
                      onChange={(event) => handleCategoryChange(item.id, event.target.value)}
                      className="h-9 rounded-full border border-input bg-background px-3 text-[13px] text-foreground disabled:opacity-50"
                    >
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {categoryLabels[cat] ?? cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`${t.expenses.remove} ${item.merchant}`}
                      disabled={busy}
                      onClick={() => handleDelete(item.id)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-danger-soft hover:text-destructive disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>{t.expenses.remove}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
