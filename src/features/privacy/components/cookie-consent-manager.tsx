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
  /**
   * Set to false when the app runs only strictly necessary cookies (Better Auth, CSRF)
   * and zero optional third-party scripts.
   */
  enabled?: boolean;
  locale?: AppLocale;
}

export function CookieConsentManager({
  enabled = true,
  locale = DEFAULT_LOCALE,
}: CookieConsentManagerProps) {
  useEffect(() => {
    if (!enabled) {
      return;
    }

    if (isCookieConsentLoaded()) {
      void setLoadedCookieConsentLanguage(locale).catch(() => undefined);
      return;
    }

    if (hasConsentCookie()) {
      return;
    }

    void loadAndInitCookieConsent(locale).catch(() => undefined);
  }, [enabled, locale]);

  return null;
}
