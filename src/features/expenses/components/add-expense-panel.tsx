"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Input, Select } from "@/components/ui/input";
import { createManualExpenseAction } from "@/features/expenses/actions";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/features/expenses/schemas";
import { SUPPORTED_CURRENCIES } from "@/lib/currency";
import { getLocalIsoDateOffset } from "@/lib/date";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface AddExpensePanelProps {
  defaultCurrency: string;
  onSaved?: () => void;
}

function getTodayLocalIsoDate(): string {
  return getLocalIsoDateOffset(0);
}

/** Collapsible inline form for creating a single manual expense with historical FX conversion. */
export function AddExpensePanel({ defaultCurrency, onSaved }: AddExpensePanelProps) {
  const router = useRouter();
  const { t } = useLocale();
  const categoryLabels = t.categories as Record<string, string>;

  const [occurredDate, setOccurredDate] = useState(getTodayLocalIsoDate);
  const [merchant, setMerchant] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("Groceries");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency.toUpperCase());
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [, startTransition] = useTransition();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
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
      toast.success(t.expenses.expenseSaved);

      startTransition(() => {
        router.refresh();
      });
      onSaved?.();
    } catch {
      setError(t.expenses.expenseSaveError);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section aria-label={t.expenses.addExpenseTitle} className={cn(cardSurfaceClass, "p-5")}>
      <div className="mb-4 space-y-1">
        <h2 className="text-xl font-semibold tracking-[-0.02em]">{t.expenses.addExpenseTitle}</h2>
        <p className="text-[14px] text-muted-foreground">{t.expenses.addExpenseDesc}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="space-y-1.5 text-[13px] font-medium text-foreground">
          <label htmlFor="expense-occurred-date" className="block">
            {t.expenses.fieldDate}
          </label>
          <DatePicker
            id="expense-occurred-date"
            required
            value={occurredDate}
            onChange={setOccurredDate}
            presets={[
              { label: t.datePicker.presetToday, value: getLocalIsoDateOffset(0) },
              { label: t.datePicker.presetYesterday, value: getLocalIsoDateOffset(-1) },
            ]}
            className="w-full"
          />
        </div>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground lg:col-span-2">
          <span>{t.expenses.fieldMerchant}</span>
          <Input
            type="text"
            required
            maxLength={160}
            value={merchant}
            onChange={(event) => setMerchant(event.target.value)}
            placeholder={t.expenses.fieldMerchantPlaceholder}
            className="w-full"
          />
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground">
          <span>{t.expenses.fieldCategory}</span>
          <Select
            value={category}
            onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
            className="w-full"
          >
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabels[cat] ?? cat}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground">
          <span>{t.expenses.fieldAmount}</span>
          <Input
            type="text"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            className="tabular-nums w-full"
          />
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground">
          <span>{t.expenses.fieldCurrency}</span>
          <Select
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
            className="w-full"
          >
            {SUPPORTED_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1.5 text-[13px] font-medium text-foreground sm:col-span-2 lg:col-span-5">
          <span>{t.expenses.fieldDescription}</span>
          <Input
            type="text"
            maxLength={300}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t.expenses.fieldDescriptionPlaceholder}
            className="w-full"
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
    </section>
  );
}
