import { DEFAULT_CURRENCY, normalizeCurrency } from "@/lib/currency";
import { formatTimeParts, toLocalIsoDate } from "@/lib/date";
import { type AppLocale, DEFAULT_LOCALE } from "@/lib/i18n";

export const MONTH_NAMES: Record<AppLocale, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  it: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
};

const moneyFormatterCache = new Map<string, Intl.NumberFormat>();

export function resolveIntlLocale(locale: AppLocale): string {
  return locale === "it" ? "it-IT" : "en-GB";
}

function getMoneyFormatter(
  intlLocale: string,
  currency: string,
  compact: boolean,
): Intl.NumberFormat {
  const key = `${intlLocale}:${currency}:${compact ? "compact" : "standard"}`;
  const cached = moneyFormatterCache.get(key);
  if (cached) {
    return cached;
  }

  const formatter = new Intl.NumberFormat(
    intlLocale,
    compact
      ? {
          style: "currency",
          currency,
          currencyDisplay: "narrowSymbol",
          notation: "compact",
          maximumFractionDigits: 1,
        }
      : {
          style: "currency",
          currency,
          currencyDisplay: "narrowSymbol",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        },
  );
  if (moneyFormatterCache.size >= 64) {
    moneyFormatterCache.clear();
  }
  moneyFormatterCache.set(key, formatter);
  return formatter;
}

/** Formats integer minor units (for example 12450 cents) using a consistent locale per UI language. */
export function formatMoney(
  amountCents: number,
  currency = DEFAULT_CURRENCY,
  locale: AppLocale = DEFAULT_LOCALE,
): string {
  const safeCurrency = normalizeCurrency(currency);
  const amount = amountCents / 100;
  const intlLocale = resolveIntlLocale(locale);
  try {
    return getMoneyFormatter(intlLocale, safeCurrency, false).format(amount);
  } catch {
    return `${safeCurrency} ${amount.toFixed(2)}`;
  }
}

/** Formats integer minor units compactly for chart axes using the same locale and currency display as formatMoney. */
export function formatMoneyCompact(
  amountCents: number,
  currency = DEFAULT_CURRENCY,
  locale: AppLocale = DEFAULT_LOCALE,
): string {
  const safeCurrency = normalizeCurrency(currency);
  const amount = amountCents / 100;
  const displayAmount = Math.abs(amount) < 1_000 ? Math.round(amount) : amount;
  const intlLocale = resolveIntlLocale(locale);
  try {
    return getMoneyFormatter(intlLocale, safeCurrency, true).format(displayAmount);
  } catch {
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

/** Formats a decimal FX exchange rate string with up to 4 trimmed decimal places. */
export function formatFxRateLabel(rate: string): string {
  const num = Number(rate);
  if (!Number.isFinite(num)) {
    return rate;
  }
  if (num > 0 && num < 0.001) {
    return num.toPrecision(4);
  }
  let fixed = num.toFixed(4);
  while (fixed.endsWith("0")) {
    fixed = fixed.slice(0, -1);
  }
  return fixed.endsWith(".") ? fixed.slice(0, -1) : fixed;
}
