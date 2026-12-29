"use client";

import { useEffect, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { captureConsentedException } from "@/features/privacy/lib/sentry-consent";
import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

const EMPTY_SUBSCRIBE = () => () => {};

function readDocumentLocale(): AppLocale {
  const docLang = document.documentElement.lang?.toLowerCase();
  return docLang === "en" || docLang === "it" ? docLang : DEFAULT_LOCALE;
}

const ERROR_COPY: Record<AppLocale, { title: string; body: string; retry: string }> = {
  it: {
    title: "Qualcosa è andato storto",
    body: "Si è verificato un errore imprevisto. Se il monitoraggio errori è attivo, l'incidente è stato registrato.",
    retry: "Riprova",
  },
  en: {
    title: "Something went wrong",
    body: "An unexpected error occurred. The incident has been recorded if error reporting is enabled.",
    retry: "Try again",
  },
};

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const locale = useSyncExternalStore(EMPTY_SUBSCRIBE, readDocumentLocale, () => DEFAULT_LOCALE);

  useEffect(() => {
    void captureConsentedException(error);
  }, [error]);

  const copy = ERROR_COPY[locale];

  return (
    <html lang={locale}>
      <body className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <main className={cn(cardSurfaceClass, "w-full max-w-md space-y-4 p-6")}>
          <h1 className="text-xl font-semibold">{copy.title}</h1>
          <p className="text-sm text-muted-foreground">{copy.body}</p>
          <Button type="button" onClick={reset}>
            {copy.retry}
          </Button>
        </main>
      </body>
    </html>
  );
}
