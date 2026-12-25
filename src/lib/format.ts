import { DEFAULT_CURRENCY, normalizeCurrency } from "@/lib/currency";
import { formatTimeParts, toLocalIsoDate } from "@/lib/date";
import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n";

const MONTH_NAMES: Record<AppLocale, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  it: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
};

function resolveIntlLocale(currency: string, locale: AppLocale): string {
  if (currency === "CHF") {
    return locale === "it" ? "it-CH" : "de-CH";
  }
  if (currency === "EUR") {
    return locale === "it" ? "it-IT" : "en-IE";
  }
  return locale === "it" ? "it-IT" : "en-US";
}

/** Formats integer minor units (for example 12450 cents) using a locale matching the currency. */
export function formatMoney(
  amountCents: number,
  currency = DEFAULT_CURRENCY,
  locale: AppLocale = DEFAULT_LOCALE,
): string {
  const safeCurrency = normalizeCurrency(currency);
  const amount = amountCents / 100;
  const intlLocale = resolveIntlLocale(safeCurrency, locale);
  try {
    return new Intl.NumberFormat(intlLocale, {
      style: "currency",
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${safeCurrency} ${amount.toFixed(2)}`;
  }
}

/** Formats integer minor units compactly for chart axes (for example EUR 1.4k). */
export function formatMoneyCompact(amountCents: number, currency = DEFAULT_CURRENCY): string {
  const safeCurrency = normalizeCurrency(currency);
  const amount = amountCents / 100;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";

  if (abs >= 1_000_000) {
    return `${safeCurrency} ${sign}${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${safeCurrency} ${sign}${(abs / 1_000).toFixed(1)}k`;
  }
  return `${safeCurrency} ${sign}${Math.round(abs)}`;
}

/** Formats a YYYY-MM-DD string into a concise Swiss/EU display date like "20 Feb 2027". */
export function formatIsoDate(isoDate: string, locale: AppLocale = DEFAULT_LOCALE): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return isoDate;
  }
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = MONTH_NAMES[locale][monthIdx];
  if (!monthName) {
    return isoDate;
  }
  return `${day} ${monthName} ${year}`;
}

/** Formats a YYYY-MM key into a readable month label like "Nov 2026" or "nov 2026". */
export function formatMonthLabel(monthKey: string, locale: AppLocale = DEFAULT_LOCALE): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) {
    return monthKey;
  }
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthName = MONTH_NAMES[locale][monthIdx];
  if (!monthName) {
    return monthKey;
  }
  return `${monthName} ${year}`;
}

/** Formats a Date or ISO timestamp into "20 Feb 2027" using UTC date parts for consistency. */
export function formatUtcDate(
  dateInput: Date | string,
  locale: AppLocale = DEFAULT_LOCALE,
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return locale === "it" ? "Data non valida" : "Invalid date";
  }
  const day = date.getUTCDate();
  const monthName = MONTH_NAMES[locale][date.getUTCMonth()] ?? MONTH_NAMES[locale][0] ?? "Jan";
  const year = date.getUTCFullYear();
  return `${day} ${monthName} ${year}`;
}

/** Formats a Date or ISO timestamp into local date ("20 Feb 2027") and 24-hour time ("09:00"). */
export function formatLocalDateTime(
  dateInput: Date | string,
  locale: AppLocale = DEFAULT_LOCALE,
): { dateLabel: string; timeLabel: string; shortDateLabel: string } {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    const fallback = locale === "it" ? "Data non valida" : "Invalid date";
    return { dateLabel: fallback, timeLabel: "", shortDateLabel: fallback };
  }
  const isoDate = toLocalIsoDate(date);
  const dateLabel = formatIsoDate(isoDate, locale);
  const monthName = MONTH_NAMES[locale][date.getMonth()] ?? MONTH_NAMES[locale][0] ?? "Jan";
  const shortDateLabel = `${date.getDate()} ${monthName}`;
  const timeLabel = formatTimeParts(date.getHours(), date.getMinutes());
  return { dateLabel, timeLabel, shortDateLabel };
}

/** Formats a human-readable countdown relative to a reference date. */
export function formatRelativeCountdown(
  target: Date,
  now: Date = new Date(),
  locale: AppLocale = DEFAULT_LOCALE,
): string {
  const diffMs = target.getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (locale === "it") {
    if (diffDays < 0) {
      const overdue = Math.abs(diffDays);
      return overdue === 1 ? "Scaduto da 1 giorno" : `Scaduto da ${overdue} giorni`;
    }
    if (diffDays === 0) {
      return "Scade oggi";
    }
    if (diffDays === 1) {
      return "Scade domani";
    }
    if (diffDays < 60) {
      return `Tra ${diffDays} giorni`;
    }
    const months = Math.round(diffDays / 30);
    return months === 1 ? "Tra 1 mese" : `Tra ${months} mesi`;
  }

  if (diffDays < 0) {
    const overdue = Math.abs(diffDays);
    return overdue === 1 ? "1 day overdue" : `${overdue} days overdue`;
  }
  if (diffDays === 0) {
    return "Due today";
  }
  if (diffDays === 1) {
    return "Due tomorrow";
  }
  if (diffDays < 60) {
    return `In ${diffDays} days`;
  }
  const months = Math.round(diffDays / 30);
  return months === 1 ? "In 1 month" : `In ${months} months`;
}
