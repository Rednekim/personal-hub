"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { updateDefaultCurrencyAction } from "@/features/account/actions";
import {
  DEFAULT_CURRENCY,
  isSupportedCurrency,
  SUPPORTED_CURRENCIES,
  type SupportedCurrency,
} from "@/lib/currency";
import { useLocale } from "@/lib/i18n/context";

interface CurrencySwitcherProps {
  initialCurrency: string;
}

function toSupportedCurrency(value: string): SupportedCurrency {
  const upper = value.toUpperCase();
  return isSupportedCurrency(upper) ? upper : DEFAULT_CURRENCY;
}

/** Segmented currency selector persisting the user's default currency and recalculating snapshots. */
export function CurrencySwitcher({ initialCurrency }: CurrencySwitcherProps) {
  const router = useRouter();
  const { t } = useLocale();
  const [selected, setSelected] = useState<SupportedCurrency>(() =>
    toSupportedCurrency(initialCurrency),
  );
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

      setSelected(toSupportedCurrency(result.data.defaultCurrency));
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
        <SegmentedControl
          ariaLabel={t.account.currencyTitle}
          value={selected}
          options={SUPPORTED_CURRENCIES.map((code) => ({ value: code, label: code }))}
          onChange={handleSelect}
          size="responsive"
          disabled={busy}
          uppercase
        />

        {busy ? (
          <span className="text-[13px] text-muted-foreground">{t.account.currencyUpdating}</span>
        ) : null}
      </div>
    </div>
  );
}
