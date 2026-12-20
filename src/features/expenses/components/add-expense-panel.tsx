"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { createManualExpenseAction } from "@/features/expenses/actions";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/features/expenses/schemas";
import { SUPPORTED_CURRENCIES } from "@/lib/currency";
import { useLocale } from "@/lib/i18n/context";

interface AddExpensePanelProps {
  defaultCurrency: string;
  onSaved?: () => void;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Collapsible inline form for creating a single manual expense with historical FX conversion. */
export function AddExpensePanel({ defaultCurrency, onSaved }: AddExpensePanelProps) {
  const router = useRouter();
  const { t } = useLocale();
  const categoryLabels = t.categories as Record<string, string>;

  const [occurredDate, setOccurredDate] = useState(getTodayIsoDate);
  const [merchant, setMerchant] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("Groceries");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency.toUpperCase());
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [, startTransition] = useTransition();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      const result = await createManualExpenseAction({
        occurredDate,
        merchant,
        description: description || undefined,
        category,
        amount,
        currency,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setMerchant("");
      setDescription("");
      setAmount("");
      setSuccess(t.expenses.expenseSaved);

      startTransition(() => {
        router.refresh();
      });
      onSaved?.();
    } catch {
      setError("Could not save the expense.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-label={t.expenses.addExpenseTitle}
      className="rounded-md border border-border bg-card p-5"
    >
      <div className="mb-4 space-y-1">
        <h2 className="text-xl font-semibold tracking-[-0.02em]">{t.expenses.addExpenseTitle}</h2>
        <p className="text-[14px] text-muted-foreground">{t.expenses.addExpenseDesc}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <label className="space-y-1.5 text-[13px] font-medium text-foreground">
          <span>{t.expenses.fieldDate}</span>
          <input
            type="date"
            required
            value={occurredDate}
            onChange={(event) => setOccurredDate(event.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-[14px] text-foreground"
          />
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground lg:col-span-2">
          <span>{t.expenses.fieldMerchant}</span>
          <input
            type="text"
            required
            maxLength={160}
            value={merchant}
            onChange={(event) => setMerchant(event.target.value)}
            placeholder={t.expenses.fieldMerchantPlaceholder}
            className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-[14px] text-foreground"
          />
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground">
          <span>{t.expenses.fieldCategory}</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
            className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-[14px] text-foreground"
          >
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabels[cat] ?? cat}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground">
          <span>{t.expenses.fieldAmount}</span>
          <input
            type="text"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            className="tabular-nums h-9 w-full rounded-md border border-input bg-background px-2.5 text-[14px] text-foreground"
          />
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground">
          <span>{t.expenses.fieldCurrency}</span>
          <select
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-[14px] text-foreground"
          >
            {SUPPORTED_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground sm:col-span-2 lg:col-span-5">
          <span>{t.expenses.fieldDescription}</span>
          <input
            type="text"
            maxLength={300}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t.expenses.fieldDescriptionPlaceholder}
            className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-[14px] text-foreground"
          />
        </label>

        <div className="flex items-end">
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? t.expenses.savingExpense : t.expenses.saveExpense}
          </Button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
      {success ? <p className="mt-3 text-[13px] text-muted-foreground">{success}</p> : null}
    </section>
  );
}
