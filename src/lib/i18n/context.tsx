"use client";

import { createContext, useContext } from "react";

import { type AppLocale, DEFAULT_LOCALE, type Dictionary, getDictionary } from "./index";

interface LocaleContextValue {
  locale: AppLocale;
  t: Dictionary;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  t: getDictionary(DEFAULT_LOCALE),
});

export function LocaleProvider({
  locale,
  children,
}: {
  locale: AppLocale;
  children: React.ReactNode;
}) {
  return (
    <LocaleContext.Provider value={{ locale, t: getDictionary(locale) }}>
      {children}
    </LocaleContext.Provider>
  );
}

/** Reads the active app locale and dictionary inside client components. */
export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
