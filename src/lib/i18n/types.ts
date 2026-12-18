export const SUPPORTED_LOCALES = ["en", "it"] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "it";

export const LOCALE_COOKIE_NAME = "personalhub_locale";

export type DeepWidenStrings<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly DeepWidenStrings<U>[]
    : T extends object
      ? { [K in keyof T]: DeepWidenStrings<T[K]> }
      : T;
