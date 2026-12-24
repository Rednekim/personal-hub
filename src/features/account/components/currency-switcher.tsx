"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { updateDefaultCurrencyAction } from "@/features/account/actions";
import { SUPPORTED_CURRENCIES, type SupportedCurrency } from "@/lib/currency";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface CurrencySwitcherProps {
  initialCurrency: string;
}

/** Segmented currency selector persisting the user's default currency and recalculating snapshots. */
export function CurrencySwitcher({ initialCurrency }: CurrencySwitcherProps) {
  const router = useRouter();
  const { t } = useLocale();
  const [selected, setSelected] = useState(initialCurrency.toUpperCase());
  const [isUpdating, setIsUpdating] = useState(false);
  const [isPending, startTransition] = useTransition();

  const busy = isUpdating || isPending;

  async function handleSelect(nextCurrency: SupportedCurrency) {
    if (nextCurrency === selected || busy) {
      return;
    }

    setIsUpdating(true);

    try {
      const result = await updateDefaultCurrencyAction({ currency: nextCurrency });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setSelected(result.data.defaultCurrency);
      toast.success(t.account.currencyUpdated);
      startTransition(() => {
        router.refresh();
      });
    } catch {
      toast.error(t.account.currencyUpdateError);
    } finally {
      setIsUpdating(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <fieldset
          aria-label={t.account.currencyTitle}
          className={cn(
            "inline-flex rounded-full border border-border bg-muted p-0.5 transition-opacity duration-150",
            busy && "opacity-70",
          )}
        >
          {SUPPORTED_CURRENCIES.map((code) => {
            const active = selected === code;
            return (
              <button
                key={code}
                type="button"
                disabled={busy}
                aria-pressed={active}
                onClick={() => handleSelect(code)}
                className={cn(
                  "min-h-11 rounded-full px-3.5 text-[13px] font-medium uppercase transition-colors duration-150 md:min-h-8 md:px-3",
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {code}
              </button>
            );
          })}
        </fieldset>

        {busy ? (
          <span className="text-[13px] text-muted-foreground">{t.account.currencyUpdating}</span>
        ) : null}
      </div>
    </div>
  );
}
