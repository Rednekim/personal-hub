"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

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
  const [isPending, startTransition] = useTransition();

  async function handleSelect(nextLocale: AppLocale) {
    if (nextLocale === locale) {
      return;
    }

    await fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: nextLocale }),
    });

    if (typeof document !== "undefined") {
      document.documentElement.lang = nextLocale;
    }

    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <fieldset
      aria-label={t.nav.language}
      className={cn(
        "inline-flex rounded-md border p-0.5 transition-opacity duration-150",
        inverted ? "border-[#3A3A35] bg-[#2A2A27]" : "border-border bg-muted",
        isPending && "opacity-70",
        className,
      )}
    >
      {SUPPORTED_LOCALES.map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            disabled={isPending}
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
