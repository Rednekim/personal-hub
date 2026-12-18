"use client";

import "vanilla-cookieconsent/dist/cookieconsent.css";
import { useEffect } from "react";
import * as CookieConsent from "vanilla-cookieconsent";

import { cookieConsentConfig } from "@/features/privacy/config";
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
    void CookieConsent.run({
      ...cookieConsentConfig,
      language: {
        ...cookieConsentConfig.language,
        default: locale,
      },
    }).then(() => {
      void CookieConsent.setLanguage(locale, true);
    });
  }, [enabled, locale]);

  return null;
}
