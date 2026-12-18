import { type Dictionary, enDictionary } from "./en";
import { itDictionary } from "./it";
import type { AppLocale } from "./types";

export { normalizeLocale, resolveLocaleFromRequest } from "./resolve";
export { type AppLocale, DEFAULT_LOCALE, LOCALE_COOKIE_NAME, SUPPORTED_LOCALES } from "./types";
export type { Dictionary } from "./en";

/** Returns the typed translation dictionary for the given locale. */
export function getDictionary(locale: AppLocale): Dictionary {
  return locale === "it" ? itDictionary : enDictionary;
}
