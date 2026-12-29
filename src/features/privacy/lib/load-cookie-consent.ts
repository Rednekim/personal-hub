import type * as CookieConsentApi from "vanilla-cookieconsent";

import { cookieConsentConfig } from "@/features/privacy/config";
import { syncClientSentryWithConsent } from "@/features/privacy/lib/sentry-consent";
import type { AppLocale } from "@/lib/i18n";

type CookieConsentModule = typeof CookieConsentApi;

let initPromise: Promise<CookieConsentModule> | null = null;

/** Returns true after vanilla-cookieconsent has started loading in the current session. */
export function isCookieConsentLoaded(): boolean {
  return initPromise !== null;
}

/** Dynamically loads vanilla-cookieconsent JS and CSS once, then initializes it for the locale. */
export function loadAndInitCookieConsent(locale: AppLocale): Promise<CookieConsentModule> {
  if (!initPromise) {
    initPromise = Promise.all([
      import("vanilla-cookieconsent"),
      import("vanilla-cookieconsent/dist/cookieconsent.css"),
    ])
      .then(async ([CookieConsent]) => {
        await CookieConsent.run({
          ...cookieConsentConfig,
          language: {
            ...cookieConsentConfig.language,
            default: locale,
          },
          onConsent: () => {
            void syncClientSentryWithConsent();
          },
          onChange: () => {
            void syncClientSentryWithConsent();
          },
        });
        await CookieConsent.setLanguage(locale, true);
        return CookieConsent;
      })
      .catch((error: unknown) => {
        initPromise = null;
        throw error;
      });
  }

  return initPromise;
}

/** Updates the active language if vanilla-cookieconsent is already loaded in this session. */
export async function setLoadedCookieConsentLanguage(locale: AppLocale): Promise<void> {
  if (!initPromise) {
    return;
  }
  const CookieConsent = await initPromise;
  await CookieConsent.setLanguage(locale, true);
}

/** Ensures vanilla-cookieconsent is loaded and opens the themed preferences modal. */
export async function openCookiePreferences(locale: AppLocale): Promise<void> {
  const CookieConsent = await loadAndInitCookieConsent(locale);
  await CookieConsent.setLanguage(locale, true);
  CookieConsent.showPreferences();
}
