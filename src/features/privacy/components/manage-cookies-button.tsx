"use client";

import { Button } from "@/components/ui/button";
import { openCookiePreferences } from "@/features/privacy/lib/load-cookie-consent";
import { useLocale } from "@/lib/i18n/context";

export function ManageCookiesButton() {
  const { locale, t } = useLocale();

  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        void openCookiePreferences(locale).catch(() => undefined);
      }}
    >
      {t.privacy.manageCookies}
    </Button>
  );
}
