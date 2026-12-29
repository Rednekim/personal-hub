export const DEFAULT_CURRENCY = "EUR";

export const SUPPORTED_CURRENCIES = ["EUR", "CHF", "USD", "GBP"] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

/** Normalizes an ISO currency code to uppercase, falling back to DEFAULT_CURRENCY. */
export function normalizeCurrency(value: string | null | undefined): string {
  const trimmed = value?.trim().toUpperCase() ?? "";
  if (/^[A-Z]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_CURRENCY;
}

/** Checks whether a currency code is in the primary supported list. */
export function isSupportedCurrency(value: string): value is SupportedCurrency {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value.toUpperCase());
}

/** Largest cent amount that fits the integer database columns. */
export const MAX_SAFE_INT32_CENTS = 2_147_483_647;

/** Converts cents with a stored rate. Returns null when the result does not fit the column. */
export function convertCents(amountCents: number, rate: string): number | null {
  const converted = Math.round(amountCents * Number(rate));
  return Math.abs(converted) <= MAX_SAFE_INT32_CENTS ? converted : null;
}
