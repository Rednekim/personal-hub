"use client";

import * as CookieConsent from "vanilla-cookieconsent";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/context";

export function ManageCookiesButton() {
  const { t } = useLocale();

  return (
    <Button type="button" variant="outline" onClick={() => CookieConsent.showPreferences()}>
      {t.privacy.manageCookies}
    </Button>
  );
}
