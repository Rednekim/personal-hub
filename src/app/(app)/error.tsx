"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { captureConsentedException } from "@/features/privacy/lib/sentry-consent";
import { useLocale } from "@/lib/i18n/context";

/** Keeps the app shell on screen when a signed-in page fails to render. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useLocale();

  useEffect(() => {
    void captureConsentedException(error);
  }, [error]);

  return (
    <article role="alert" className="mx-auto max-w-md space-y-4 py-10">
      <h1 className="text-2xl font-semibold tracking-[-0.02em]">{t.errorPage.title}</h1>
      <p className="text-[15px] text-muted-foreground">{t.errorPage.description}</p>
      <Button type="button" onClick={() => retry()}>
        {t.errorPage.retry}
      </Button>
    </article>
  );
}
