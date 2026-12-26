import { cookies, headers } from "next/headers";
import { cache } from "react";

import { type AppLocale, LOCALE_COOKIE_NAME, resolveLocaleFromRequest } from "@/lib/i18n";

/** Reads the active user locale on the server from the cookie and Accept-Language header. */
export const getServerLocale = cache(async (): Promise<AppLocale> => {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  return resolveLocaleFromRequest({
    cookieValue: cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    acceptLanguage: requestHeaders.get("accept-language"),
  });
});
