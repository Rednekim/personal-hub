"use client";

import { useEffect } from "react";

import { hasConsentCookie } from "@/features/privacy/lib/consent-storage";
import {
  isCookieConsentLoaded,
  loadAndInitCookieConsent,
  setLoadedCookieConsentLanguage,
} from "@/features/privacy/lib/load-cookie-consent";
import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n";

interface CookieConsentManagerProps {
  locale?: AppLocale;
}

export function CookieConsentManager({ locale = DEFAULT_LOCALE }: CookieConsentManagerProps) {
  useEffect(() => {
    if (isCookieConsentLoaded()) {
      void setLoadedCookieConsentLanguage(locale).catch(() => undefined);
      return;
    }

    if (hasConsentCookie()) {
      return;
    }

    void loadAndInitCookieConsent(locale).catch(() => undefined);
  }, [locale]);

  return null;
}
