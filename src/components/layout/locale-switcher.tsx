"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { type AppLocale, SUPPORTED_LOCALES } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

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
    <fieldset
      aria-label={t.nav.language}
      className={cn(
        "inline-flex rounded-full border border-border bg-muted p-0.5 transition-opacity duration-150",
        busy && "opacity-70",
        className,
      )}
    >
      {SUPPORTED_LOCALES.map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            disabled={busy}
            aria-pressed={active}
            onClick={() => handleSelect(code)}
            className={cn(
              "rounded-full text-[13px] font-medium uppercase transition-colors duration-150",
              compact ? "h-7 px-2.5" : "min-h-11 px-3.5 md:min-h-7 md:px-2.5",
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
  );
}
