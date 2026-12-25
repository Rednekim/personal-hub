"use client";

import { ArrowLeft, Trash2, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input, Select } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  createManualExpenseAction,
  deleteExpenseAction,
  updateExpenseAction,
} from "@/features/expenses/actions";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/features/expenses/schemas";
import { type ExpenseRecord, resolveDefaultExpenseDate } from "@/features/expenses/service";
import { normalizeCurrency, SUPPORTED_CURRENCIES } from "@/lib/currency";
import { getLocalIsoDateOffset } from "@/lib/date";
import { formatMoney } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";

interface ExpenseSheetProps {
  open: boolean;
  mode: "create" | "edit";
  expense: ExpenseRecord | null;
  activeMonth: string;
  defaultCurrency: string;
  onOpenChange: (open: boolean) => void;
  onSaved: (savedMonthKey: string) => void;
  onDeleted: () => void;
}

function getTodayLocalIsoDate(): string {
  return getLocalIsoDateOffset(0);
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

function isExpenseCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

interface ExpenseSheetFormProps {
  mode: "create" | "edit";
  expense: ExpenseRecord | null;
  activeMonth: string;
  defaultCurrency: string;
  onCancel: () => void;
  onSaved: (savedMonthKey: string) => void;
  onDeleted: () => void;
}

function ExpenseSheetForm({
  mode,
  expense,
  activeMonth,
  defaultCurrency,
  onCancel,
  onSaved,
  onDeleted,
}: ExpenseSheetFormProps) {
  const { locale, t } = useLocale();
  const categoryLabels = t.categories as Record<string, string>;

  const initialCategory: ExpenseCategory =
    mode === "edit" && expense && isExpenseCategory(expense.category)
      ? expense.category
      : "Groceries";
  const initialDate =
    mode === "edit" && expense
      ? expense.occurredDate
      : resolveDefaultExpenseDate(activeMonth, getTodayLocalIsoDate());
  const initialDescription =
    mode === "edit" && expense && expense.description !== expense.merchant
      ? expense.description
      : "";

  const [amount, setAmount] = useState(
    mode === "edit" && expense ? (expense.amountCents / 100).toFixed(2) : "",
  );
  const [currency, setCurrency] = useState(
    mode === "edit" && expense
      ? normalizeCurrency(expense.currency)
      : normalizeCurrency(defaultCurrency),
  );
  const [merchant, setMerchant] = useState(mode === "edit" && expense ? expense.merchant : "");
  const [category, setCategory] = useState<ExpenseCategory>(initialCategory);
  const [occurredDate, setOccurredDate] = useState(initialDate);
  const [description, setDescription] = useState(initialDescription);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDeleteArmed, setConfirmDeleteArmed] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const currencyOptions = Array.from(
    new Set([
      ...SUPPORTED_CURRENCIES,
      normalizeCurrency(defaultCurrency),
      ...(mode === "edit" && expense ? [normalizeCurrency(expense.currency)] : []),
    ]),
  );

  const hasFxSnapshot =
    mode === "edit" &&
    expense !== null &&
    typeof expense.convertedAmountCents === "number" &&
    Boolean(expense.convertedCurrency) &&
    normalizeCurrency(expense.currency) !== normalizeCurrency(expense.convertedCurrency ?? "");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const payload = {
        occurredDate,
        merchant,
        description: description || undefined,
        category,
        amount,
        currency,
      };

      const result =
        mode === "edit" && expense
          ? await updateExpenseAction({ id: expense.id, ...payload })
          : await createManualExpenseAction(payload);

      if (!result.ok) {
        setError(result.error);
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        return;
      }

      toast.success(mode === "edit" ? t.expenses.expenseUpdated : t.expenses.expenseSaved);
      onSaved(result.data.monthKey);
    } catch {
      setError(mode === "edit" ? t.expenses.expenseUpdateError : t.expenses.expenseSaveError);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!expense || isDeleting) {
      return;
    }
    setIsDeleting(true);
    setError(null);
    try {
      const result = await deleteExpenseAction({ id: expense.id });
      if (!result.ok) {
        setError(result.error || t.expenses.expenseDeleteError);
        setConfirmDeleteArmed(false);
        return;
      }
      toast.success(t.expenses.expenseDeleted);
      onDeleted();
    } catch {
      setError(t.expenses.expenseDeleteError);
      setConfirmDeleteArmed(false);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto">
      <div className="flex-1 space-y-4 px-5 py-5 sm:px-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="expense-sheet-amount"
              className="block text-[13px] font-medium text-foreground"
            >
              {t.expenses.fieldAmount}
            </label>
            <Input
              id="expense-sheet-amount"
              type="text"
              inputMode="decimal"
              required
              controlSize="lg"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                if (fieldErrors.amount) {
                  setFieldErrors((prev) => ({ ...prev, amount: "" }));
                }
              }}
              placeholder="0.00"
              aria-invalid={Boolean(fieldErrors.amount)}
              className="tabular-nums w-full font-display text-lg font-semibold"
            />
            {fieldErrors.amount ? (
              <p className="text-[12.5px] text-destructive">{fieldErrors.amount}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="expense-sheet-currency"
              className="block text-[13px] font-medium text-foreground"
            >
              {t.expenses.fieldCurrency}
            </label>
            <Select
              id="expense-sheet-currency"
              controlSize="lg"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              wrapperClassName="w-full"
              className="font-medium"
            >
              {currencyOptions.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="expense-sheet-merchant"
            className="block text-[13px] font-medium text-foreground"
          >
            {t.expenses.fieldMerchant}
          </label>
          <Input
            id="expense-sheet-merchant"
            type="text"
            required
            maxLength={160}
            controlSize="lg"
            value={merchant}
            onChange={(event) => {
              setMerchant(event.target.value);
              if (fieldErrors.merchant) {
                setFieldErrors((prev) => ({ ...prev, merchant: "" }));
              }
            }}
            placeholder={t.expenses.fieldMerchantPlaceholder}
            aria-invalid={Boolean(fieldErrors.merchant)}
            className="w-full"
          />
          {fieldErrors.merchant ? (
            <p className="text-[12.5px] text-destructive">{fieldErrors.merchant}</p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="expense-sheet-category"
              className="block text-[13px] font-medium text-foreground"
            >
              {t.expenses.fieldCategory}
            </label>
            <Select
              id="expense-sheet-category"
              controlSize="lg"
              value={category}
              onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
              wrapperClassName="w-full"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {categoryLabels[cat] ?? cat}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="expense-sheet-date"
              className="block text-[13px] font-medium text-foreground"
            >
              {t.expenses.fieldDate}
            </label>
            <DatePicker
              id="expense-sheet-date"
              controlSize="lg"
              required
              modal
              value={occurredDate}
              onChange={(nextDate) => {
                setOccurredDate(nextDate);
                if (fieldErrors.occurredDate) {
                  setFieldErrors((prev) => ({ ...prev, occurredDate: "" }));
                }
              }}
              presets={[
                { label: t.datePicker.presetToday, value: getLocalIsoDateOffset(0) },
                { label: t.datePicker.presetYesterday, value: getLocalIsoDateOffset(-1) },
              ]}
              className="w-full"
            />
            {fieldErrors.occurredDate ? (
              <p className="text-[12.5px] text-destructive">{fieldErrors.occurredDate}</p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="expense-sheet-description"
            className="block text-[13px] font-medium text-foreground"
          >
            {t.expenses.fieldDescription}
          </label>
          <Input
            id="expense-sheet-description"
            type="text"
            maxLength={300}
            controlSize="lg"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t.expenses.fieldDescriptionPlaceholder}
            className="w-full"
          />
        </div>

        {hasFxSnapshot &&
        expense &&
        typeof expense.convertedAmountCents === "number" &&
        expense.convertedCurrency ? (
          <div className="rounded-[var(--radius-sm)] border border-border bg-background px-3.5 py-2.5 text-[13px]">
            <p className="font-medium text-foreground">{t.expenses.fxRateApplied}</p>
            <p className="tabular-nums mt-0.5 text-muted-foreground">
              {formatMoney(expense.convertedAmountCents, expense.convertedCurrency, locale)} (
              {formatMoney(expense.amountCents, expense.currency, locale)}
              {expense.fxRate
                ? ` · 1 ${normalizeCurrency(expense.currency)} = ${formatFxRateLabel(expense.fxRate)} ${normalizeCurrency(expense.convertedCurrency)}`
                : ""}
              )
            </p>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-[13px] font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      <div className="border-t border-border bg-card px-5 py-4 sm:px-6">
        {mode === "edit" && expense && confirmDeleteArmed ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-destructive">
              {t.expenses.confirmDeletePrefix} &quot;{expense.merchant}&quot;?
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteArmed(false)}
                className="min-h-11 sm:min-h-9"
              >
                {t.expenses.cancel}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-11 sm:min-h-9"
              >
                {isDeleting ? t.expenses.deletingExpense : t.expenses.deleteExpense}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {mode === "edit" && expense ? (
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setConfirmDeleteArmed(true)}
                className="min-h-11 border-destructive/40 text-destructive hover:bg-danger-soft hover:text-destructive sm:min-h-9"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{t.expenses.deleteExpense}</span>
              </Button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={onCancel}
                className="min-h-11 sm:min-h-9"
              >
                {t.expenses.cancel}
              </Button>
              <Button type="submit" disabled={isSubmitting} className="min-h-11 sm:min-h-9">
                {isSubmitting
                  ? t.expenses.savingExpense
                  : mode === "edit"
                    ? t.expenses.saveChanges
                    : t.expenses.saveExpense}
              </Button>
            </div>
          </div>
        )}
      </div>
    </form>
  );
}

/** Accessible slide-over Sheet for adding, editing, and safely deleting a single expense. */
export function ExpenseSheet({
  open,
  mode,
  expense,
  activeMonth,
  defaultCurrency,
  onOpenChange,
  onSaved,
  onDeleted,
}: ExpenseSheetProps) {
  const { t } = useLocale();
  const formKey =
    mode === "edit" && expense ? `edit-${expense.id}` : `create-${activeMonth}-${open ? "1" : "0"}`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-muted-foreground hover:text-foreground sm:hidden"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t.expenses.backToExpenses}</span>
          </button>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <SheetTitle className="font-display text-base font-semibold tracking-[-0.02em] sm:text-lg">
              {mode === "edit" ? t.expenses.editExpenseTitle : t.expenses.addExpenseTitle}
            </SheetTitle>
            <SheetDescription className="sr-only sm:not-sr-only sm:text-[13px] sm:text-muted-foreground">
              {mode === "edit" ? t.expenses.editExpenseDesc : t.expenses.addExpenseDesc}
            </SheetDescription>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t.expenses.closeSheet}
            onClick={() => onOpenChange(false)}
            className="hidden sm:inline-flex"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <ExpenseSheetForm
          key={formKey}
          mode={mode}
          expense={expense}
          activeMonth={activeMonth}
          defaultCurrency={defaultCurrency}
          onCancel={() => onOpenChange(false)}
          onSaved={onSaved}
          onDeleted={onDeleted}
        />
      </SheetContent>
    </Sheet>
  );
}
