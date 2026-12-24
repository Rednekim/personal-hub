"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { type AppLocale, SUPPORTED_LOCALES } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/context";

interface LocaleSwitcherProps {
  compact?: boolean;
  className?: string;
}

/** Segmented EN / IT toggle persisting the user's locale cookie and refreshing RSC routes. */
export function LocaleSwitcher({ compact = false, className }: LocaleSwitcherProps) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [isUpdating, setIsUpdating] = useState(false);
  const [isPending, startTransition] = useTransition();
  const busy = isUpdating || isPending;

  async function handleSelect(nextLocale: AppLocale) {
    if (nextLocale === locale || busy) {
      return;
    }

    setIsUpdating(true);
    try {
      const response = await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: nextLocale }),
      });

      if (!response.ok) {
        toast.error(t.nav.localeUpdateError);
        return;
      }

      if (typeof document !== "undefined") {
        document.documentElement.lang = nextLocale;
      }

      startTransition(() => {
        router.refresh();
      });
    } catch {
      toast.error(t.nav.localeUpdateError);
    } finally {
      setIsUpdating(false);
    }
  }

  return (
    <SegmentedControl
      ariaLabel={t.nav.language}
      value={locale}
      options={SUPPORTED_LOCALES.map((code) => ({ value: code, label: code }))}
      onChange={handleSelect}
      size={compact ? "compact" : "responsive"}
      disabled={busy}
      uppercase
      className={className}
    />
  );
}
