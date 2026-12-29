"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDeleteBanner } from "@/components/ui/confirm-delete-banner";
import { DatePicker } from "@/components/ui/date-picker";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { useSheetGuard } from "@/components/ui/sheet";
import {
  createManualExpenseAction,
  deleteExpenseAction,
  updateExpenseAction,
} from "@/features/expenses/actions";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/features/expenses/constants";
import { getCategoryLabel } from "@/features/expenses/lib/display";
import type { ExpenseRecord } from "@/features/expenses/types";
import { normalizeCurrency, SUPPORTED_CURRENCIES } from "@/lib/currency";
import { getLocalIsoDateOffset } from "@/lib/date";
import { formatFxRateLabel, formatMoney } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";

interface ExpenseSheetProps {
  mode: "create" | "edit";
  expense: ExpenseRecord | null;
  defaultCurrency: string;
  onCancel: () => void;
  onSaved: (savedMonthKey: string) => void;
  onDeleted: () => void;
}

function isExpenseCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

/** Lazy-loaded form body rendered inside the Expenses slide-over Sheet for adding, editing, and deleting. */
export function ExpenseSheet({
  mode,
  expense,
  defaultCurrency,
  onCancel,
  onSaved,
  onDeleted,
}: ExpenseSheetProps) {
  const { locale, t } = useLocale();

  const initialCategory: ExpenseCategory =
    mode === "edit" && expense && isExpenseCategory(expense.category)
      ? expense.category
      : "Groceries";
  const initialDate = mode === "edit" && expense ? expense.occurredDate : getLocalIsoDateOffset(0);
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
  const inputSnapshot = JSON.stringify([
    amount,
    currency,
    merchant,
    category,
    occurredDate,
    description,
  ]);
  const [initialSnapshot] = useState(inputSnapshot);
  const requestClose = useSheetGuard(inputSnapshot !== initialSnapshot);
  const amountRef = useRef<HTMLInputElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (mode === "create") {
      amountRef.current?.focus();
    }
  }, [mode]);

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
        // An error under its field is not repeated at the foot of the form.
        const shownAtField = ["amount", "merchant", "occurredDate"].some(
          (field) => result.fieldErrors?.[field],
        );
        setError(shownAtField ? null : result.error);
        setFieldErrors(result.fieldErrors ?? {});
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
          <FormField
            id="expense-sheet-amount"
            label={t.expenses.fieldAmount}
            error={fieldErrors.amount}
            className="sm:col-span-2"
          >
            <Input
              ref={amountRef}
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
              placeholder={t.expenses.amountPlaceholder}
              className="tabular-nums w-full font-display text-lg font-semibold"
            />
          </FormField>

          <FormField id="expense-sheet-currency" label={t.expenses.fieldCurrency}>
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
          </FormField>
        </div>

        <FormField
          id="expense-sheet-merchant"
          label={t.expenses.fieldMerchant}
          error={fieldErrors.merchant}
        >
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
            className="w-full"
          />
        </FormField>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField id="expense-sheet-category" label={t.expenses.fieldCategory}>
            <Select
              id="expense-sheet-category"
              controlSize="lg"
              value={category}
              onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
              wrapperClassName="w-full"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {getCategoryLabel(cat, t.categories)}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            id="expense-sheet-date"
            label={t.expenses.fieldDate}
            error={fieldErrors.occurredDate}
          >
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
          </FormField>
        </div>

        <FormField id="expense-sheet-description" label={t.expenses.fieldDescription}>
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
        </FormField>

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

        <FormError message={error} />
      </div>

      <div className="border-t border-border bg-card px-5 py-4 sm:px-6">
        {mode === "edit" && expense && confirmDeleteArmed ? (
          <ConfirmDeleteBanner
            prompt={`${t.expenses.confirmDeletePrefix} "${expense.merchant}"?`}
            cancelLabel={t.expenses.cancel}
            confirmLabel={isDeleting ? t.expenses.deletingExpense : t.expenses.deleteExpense}
            ariaLabel={t.expenses.deleteExpense}
            busy={isDeleting}
            onCancel={() => setConfirmDeleteArmed(false)}
            onConfirm={handleConfirmDelete}
            returnFocusRef={deleteButtonRef}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {mode === "edit" && expense ? (
              <Button
                ref={deleteButtonRef}
                type="button"
                variant="destructiveOutline"
                touch
                disabled={isSubmitting}
                onClick={() => setConfirmDeleteArmed(true)}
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
                touch
                disabled={isSubmitting}
                onClick={() => requestClose(onCancel)}
              >
                {t.expenses.cancel}
              </Button>
              <Button type="submit" touch disabled={isSubmitting}>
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
