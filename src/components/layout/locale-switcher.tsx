"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { type AppLocale, SUPPORTED_LOCALES } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface LocaleSwitcherProps {
  inverted?: boolean;
  className?: string;
}

/** Segmented EN / IT toggle persisting the user's locale cookie and refreshing RSC routes. */
export function LocaleSwitcher({ inverted = false, className }: LocaleSwitcherProps) {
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
        "inline-flex rounded-md border p-0.5 transition-opacity duration-150",
        inverted ? "border-[#3A3A35] bg-[#2A2A27]" : "border-border bg-muted",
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
              "rounded-sm px-2.5 text-[13px] font-medium uppercase transition-colors duration-150",
              inverted ? "h-7" : "min-h-11 px-3.5 md:min-h-8 md:px-2.5",
              active
                ? inverted
                  ? "bg-background text-foreground"
                  : "bg-primary text-primary-foreground"
                : inverted
                  ? "text-[#B8B2A6] hover:text-primary-foreground"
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
