import { MAX_SAFE_INT32_CENTS, normalizeCurrency } from "@/lib/currency";
import { logger } from "@/server/logger";

const FRANKFURTER_BASE_URL = "https://api.frankfurter.dev/v1";
const REVALIDATE_SECONDS = 43_200;
const FETCH_TIMEOUT_MS = 8_000;
/** Covers weekends and holidays before the first date, and limits how old a used rate can be. */
const LOOKBACK_DAYS = 10;

export interface FxSnapshot {
  convertedAmountCents: number | null;
  convertedCurrency: string | null;
  fxRate: string | null;
  fxRateDate: string | null;
}

export interface FxSnapshotItem {
  occurredDate: string;
  amountCents: number;
  currency: string;
}

export interface FxOptions {
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  todayUtc?: () => string;
  /** Called once per currency whose rates could not be loaded. Not called for unsupported ones. */
  onRequestFailed?: (currency: string) => void;
}

interface DailyRate {
  date: string;
  rate: number;
}

const EMPTY_SNAPSHOT: FxSnapshot = {
  convertedAmountCents: null,
  convertedCurrency: null,
  fxRate: null,
  fxRateDate: null,
};

function subtractDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function earlier(a: string, b: string): string {
  return a < b ? a : b;
}

/** Formats a rate for storage: six decimals, or six significant digits for very small rates. */
function formatRate(rate: number): string {
  return rate < 0.001 ? rate.toPrecision(6) : String(Number(rate.toFixed(6)));
}

/**
 * Loads the daily rates of one currency, oldest first. An unsupported currency gives an empty list.
 * Throws when the request itself fails.
 */
async function fetchDailyRates(
  from: string,
  to: string,
  startDate: string,
  endDate: string,
  fetchImpl: NonNullable<FxOptions["fetchImpl"]>,
): Promise<DailyRate[]> {
  const response = await fetchImpl(
    `${FRANKFURTER_BASE_URL}/${startDate}..${endDate}?base=${from}&symbols=${to}`,
    { next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
  );
  if (response.status === 404) {
    logger.warn("fx.currency_unsupported", { from, to });
    return [];
  }
  if (!response.ok) {
    throw new Error(`Frankfurter returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as { rates: Record<string, Record<string, number>> };
  return Object.entries(payload.rates)
    .flatMap(([date, rates]) => {
      const rate = rates[to];
      return rate !== undefined && rate > 0 ? [{ date, rate }] : [];
    })
    .toSorted((a, b) => a.date.localeCompare(b.date));
}

function toSnapshot(item: FxSnapshotItem, rates: DailyRate[], targetCurrency: string): FxSnapshot {
  const match = rates.findLast((entry) => entry.date <= item.occurredDate);
  if (!match || match.date < subtractDays(item.occurredDate, LOOKBACK_DAYS)) {
    return EMPTY_SNAPSHOT;
  }
  const fxRate = formatRate(match.rate);
  const converted = Math.round(item.amountCents * Number(fxRate));
  if (Math.abs(converted) > MAX_SAFE_INT32_CENTS) {
    return EMPTY_SNAPSHOT;
  }
  return {
    convertedAmountCents: converted,
    convertedCurrency: targetCurrency,
    fxRate,
    fxRateDate: match.date,
  };
}

/**
 * Converts expenses into the target currency with the last published rate on or before each date.
 * Makes one request per foreign currency. Expenses without a usable rate get an empty snapshot.
 */
export async function resolveFxSnapshots(
  items: readonly FxSnapshotItem[],
  targetCurrencyInput: string,
  options: FxOptions = {},
): Promise<FxSnapshot[]> {
  const targetCurrency = normalizeCurrency(targetCurrencyInput);
  const today = options.todayUtc?.() ?? new Date().toISOString().slice(0, 10);

  // A future expense uses today's rate, so every lookup date is today or earlier.
  const lookups = items.map((item) => ({
    ...item,
    currency: normalizeCurrency(item.currency),
    occurredDate: earlier(item.occurredDate, today),
  }));

  const ranges = new Map<string, { first: string; last: string }>();
  for (const { currency, occurredDate } of lookups) {
    if (currency === targetCurrency) {
      continue;
    }
    const range = ranges.get(currency);
    ranges.set(currency, {
      first: range ? earlier(range.first, occurredDate) : occurredDate,
      last: range && range.last > occurredDate ? range.last : occurredDate,
    });
  }

  const ratesByCurrency = new Map(
    await Promise.all(
      Array.from(ranges, async ([currency, { first, last }]): Promise<[string, DailyRate[]]> => {
        try {
          const start = subtractDays(first, LOOKBACK_DAYS);
          const fetchImpl = options.fetchImpl ?? fetch;
          return [
            currency,
            await fetchDailyRates(currency, targetCurrency, start, last, fetchImpl),
          ];
        } catch (error) {
          logger.warn("fx.request_failed", { from: currency, to: targetCurrency, error });
          options.onRequestFailed?.(currency);
          return [currency, []];
        }
      }),
    ),
  );

  return lookups.map((lookup, index) =>
    lookup.currency === targetCurrency
      ? {
          convertedAmountCents: lookup.amountCents,
          convertedCurrency: targetCurrency,
          fxRate: "1",
          fxRateDate: items[index]?.occurredDate ?? lookup.occurredDate,
        }
      : toSnapshot(lookup, ratesByCurrency.get(lookup.currency) ?? [], targetCurrency),
  );
}

/** Converts a single expense. See `resolveFxSnapshots`. */
export async function resolveSingleFxSnapshot(
  item: FxSnapshotItem,
  targetCurrency: string,
  options?: FxOptions,
): Promise<FxSnapshot> {
  const [snapshot] = await resolveFxSnapshots([item], targetCurrency, options);
  return snapshot ?? EMPTY_SNAPSHOT;
}
