import { and, desc, eq, lte, sql } from "drizzle-orm";

import { normalizeCurrency } from "@/lib/currency";
import { db } from "@/server/db";
import { exchangeRate } from "@/server/db/schema";
import { logger } from "@/server/logger";

const FRANKFURTER_BASE_URL = "https://api.frankfurter.dev/v1";
const TWELVE_HOURS_SECONDS = 43_200;
const FETCH_TIMEOUT_MS = 8_000;
const RANGE_LOOKBACK_DAYS = 10;
const UPSERT_CHUNK_SIZE = 100;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface FxRateResult {
  rate: string;
  effectiveDate: string;
}

export interface FxCacheRow {
  rateDate: string;
  effectiveDate: string;
  baseCurrency: string;
  quoteCurrency: string;
  rate: string;
}

export interface FxDependencies {
  fetchImpl?: typeof fetch;
  findExactRate?: (
    rateDate: string,
    baseCurrency: string,
    quoteCurrency: string,
  ) => Promise<FxRateResult | null>;
  findClosestRate?: (
    rateDate: string,
    baseCurrency: string,
    quoteCurrency: string,
  ) => Promise<FxRateResult | null>;
  findLatestRatesByBase?: (baseCurrency: string) => Promise<Record<string, FxRateResult>>;
  upsertRates?: (rows: FxCacheRow[]) => Promise<void>;
  todayUtc?: () => string;
}

interface FrankfurterSingleResponse {
  base?: string;
  date?: string;
  rates?: Record<string, number>;
}

interface FrankfurterRangeResponse {
  base?: string;
  start_date?: string;
  end_date?: string;
  rates?: Record<string, Record<string, number>>;
}

function defaultTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function assertIsoDate(date: string): string {
  if (!ISO_DATE_RE.test(date)) {
    throw new Error(`Invalid ISO date for FX lookup: ${date}`);
  }
  return date;
}

function subtractDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

function formatDecimalRate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid FX rate value: ${value}`);
  }
  if (value < 0.001) {
    return value.toPrecision(6);
  }
  let fixed = value.toFixed(6);
  while (fixed.endsWith("0")) {
    fixed = fixed.slice(0, -1);
  }
  return fixed.endsWith(".") ? fixed.slice(0, -1) : fixed;
}

function invertRate(quoteRate: number): string {
  if (!Number.isFinite(quoteRate) || quoteRate <= 0) {
    throw new Error(`Cannot invert invalid FX rate: ${quoteRate}`);
  }
  return formatDecimalRate(1 / quoteRate);
}

function withTimeout(init: RequestInit): RequestInit {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) };
  }
  return init;
}

async function dbFindExactRate(
  rateDate: string,
  baseCurrency: string,
  quoteCurrency: string,
): Promise<FxRateResult | null> {
  const rows = await db
    .select({
      rate: exchangeRate.rate,
      effectiveDate: exchangeRate.effectiveDate,
    })
    .from(exchangeRate)
    .where(
      and(
        eq(exchangeRate.rateDate, rateDate),
        eq(exchangeRate.baseCurrency, baseCurrency),
        eq(exchangeRate.quoteCurrency, quoteCurrency),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function dbFindClosestRate(
  rateDate: string,
  baseCurrency: string,
  quoteCurrency: string,
): Promise<FxRateResult | null> {
  const onOrBefore = await db
    .select({
      rate: exchangeRate.rate,
      effectiveDate: exchangeRate.effectiveDate,
    })
    .from(exchangeRate)
    .where(
      and(
        eq(exchangeRate.baseCurrency, baseCurrency),
        eq(exchangeRate.quoteCurrency, quoteCurrency),
        lte(exchangeRate.rateDate, rateDate),
      ),
    )
    .orderBy(desc(exchangeRate.rateDate))
    .limit(1);

  if (onOrBefore[0]) {
    return onOrBefore[0];
  }

  const latestAny = await db
    .select({
      rate: exchangeRate.rate,
      effectiveDate: exchangeRate.effectiveDate,
    })
    .from(exchangeRate)
    .where(
      and(
        eq(exchangeRate.baseCurrency, baseCurrency),
        eq(exchangeRate.quoteCurrency, quoteCurrency),
      ),
    )
    .orderBy(desc(exchangeRate.rateDate))
    .limit(1);

  return latestAny[0] ?? null;
}

async function dbFindLatestRatesByBase(
  baseCurrency: string,
): Promise<Record<string, FxRateResult>> {
  const rows = await db
    .selectDistinctOn([exchangeRate.quoteCurrency], {
      quoteCurrency: exchangeRate.quoteCurrency,
      rate: exchangeRate.rate,
      effectiveDate: exchangeRate.effectiveDate,
      rateDate: exchangeRate.rateDate,
    })
    .from(exchangeRate)
    .where(eq(exchangeRate.baseCurrency, baseCurrency))
    .orderBy(exchangeRate.quoteCurrency, desc(exchangeRate.rateDate));

  const result: Record<string, FxRateResult> = {};
  for (const row of rows) {
    result[row.quoteCurrency] = {
      rate: row.rate,
      effectiveDate: row.effectiveDate,
    };
  }
  return result;
}

async function dbUpsertRates(rows: FxCacheRow[]): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  // Deduplicate by unique index key before chunked upsert.
  const deduped = new Map<string, FxCacheRow>();
  for (const row of rows) {
    deduped.set(`${row.rateDate}|${row.baseCurrency}|${row.quoteCurrency}`, row);
  }
  const uniqueRows = Array.from(deduped.values());
  const now = new Date();

  for (let i = 0; i < uniqueRows.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = uniqueRows.slice(i, i + UPSERT_CHUNK_SIZE);
    await db
      .insert(exchangeRate)
      .values(
        chunk.map((row) => ({
          id: crypto.randomUUID(),
          rateDate: row.rateDate,
          effectiveDate: row.effectiveDate,
          baseCurrency: row.baseCurrency,
          quoteCurrency: row.quoteCurrency,
          rate: row.rate,
          fetchedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [exchangeRate.rateDate, exchangeRate.baseCurrency, exchangeRate.quoteCurrency],
        set: {
          effectiveDate: sql`excluded.effective_date`,
          rate: sql`excluded.rate`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
  }
}

/** Converts integer minor units using a decimal FX rate string and rounds to nearest cent. */
export function convertMinorUnits(amountCents: number, rate: string): number {
  const numericRate = Number(rate);
  if (!Number.isFinite(numericRate) || numericRate <= 0) {
    throw new Error(`Invalid FX rate: ${rate}`);
  }
  return Math.round(amountCents * numericRate);
}

/** Fetches the latest FX rates for a base currency with 12-hour revalidation and DB fallback. */
export async function getLatestRates(
  baseCurrencyInput: string,
  deps: FxDependencies = {},
): Promise<{ date: string; rates: Record<string, FxRateResult> }> {
  const baseCurrency = normalizeCurrency(baseCurrencyInput);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const upsertRates = deps.upsertRates ?? dbUpsertRates;
  const findLatestRatesByBase = deps.findLatestRatesByBase ?? dbFindLatestRatesByBase;
  const today = (deps.todayUtc ?? defaultTodayUtc)();

  try {
    const response = await fetchImpl(
      `${FRANKFURTER_BASE_URL}/latest?base=${encodeURIComponent(baseCurrency)}`,
      withTimeout({
        next: { revalidate: TWELVE_HOURS_SECONDS },
      } as RequestInit),
    );

    if (!response.ok) {
      throw new Error(`Frankfurter latest returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as FrankfurterSingleResponse;
    const effectiveDate = payload.date ?? today;
    const ratesMap = payload.rates ?? {};

    const cacheRows: FxCacheRow[] = [];
    const result: Record<string, FxRateResult> = {};

    for (const [quoteRaw, rateValue] of Object.entries(ratesMap)) {
      if (typeof rateValue !== "number" || !Number.isFinite(rateValue) || rateValue <= 0) {
        continue;
      }
      const quoteCurrency = quoteRaw.toUpperCase();
      const rate = formatDecimalRate(rateValue);
      result[quoteCurrency] = { rate, effectiveDate };
      cacheRows.push({
        rateDate: effectiveDate,
        effectiveDate,
        baseCurrency,
        quoteCurrency,
        rate,
      });
    }

    await upsertRates(cacheRows);
    return { date: effectiveDate, rates: result };
  } catch (error) {
    logger.warn("fx.latest_fetch_failed", { baseCurrency, error });
    const cached = await findLatestRatesByBase(baseCurrency);
    const firstDate = Object.values(cached)[0]?.effectiveDate ?? today;
    return { date: firstDate, rates: cached };
  }
}

/** Resolves a historical FX rate for converting 1 unit of fromCurrency into toCurrency on a date. */
export async function getHistoricalRate(
  dateInput: string,
  fromCurrencyInput: string,
  toCurrencyInput: string,
  deps: FxDependencies = {},
): Promise<FxRateResult | null> {
  const date = assertIsoDate(dateInput);
  const fromCurrency = normalizeCurrency(fromCurrencyInput);
  const toCurrency = normalizeCurrency(toCurrencyInput);

  if (fromCurrency === toCurrency) {
    return { rate: "1", effectiveDate: date };
  }

  const findExactRate = deps.findExactRate ?? dbFindExactRate;
  const findClosestRate = deps.findClosestRate ?? dbFindClosestRate;
  const upsertRates = deps.upsertRates ?? dbUpsertRates;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const today = (deps.todayUtc ?? defaultTodayUtc)();

  // Only treat past dates (or today's already-published effective rate) as immutable DB cache hits.
  if (date < today) {
    const cachedExact = await findExactRate(date, fromCurrency, toCurrency);
    if (cachedExact) {
      return cachedExact;
    }
  } else if (date === today) {
    const cachedToday = await findExactRate(date, fromCurrency, toCurrency);
    if (cachedToday && cachedToday.effectiveDate === today) {
      return cachedToday;
    }
  }

  if (date > today) {
    const latest = await getLatestRates(fromCurrency, deps);
    return latest.rates[toCurrency] ?? null;
  }

  try {
    const url = `${FRANKFURTER_BASE_URL}/${encodeURIComponent(date)}?base=${encodeURIComponent(fromCurrency)}&symbols=${encodeURIComponent(toCurrency)}`;
    const init =
      date === today
        ? ({ next: { revalidate: TWELVE_HOURS_SECONDS } } as RequestInit)
        : ({ cache: "force-cache" } as RequestInit);

    const response = await fetchImpl(url, withTimeout(init));
    if (!response.ok) {
      throw new Error(`Frankfurter historical returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as FrankfurterSingleResponse;
    const rateValue = payload.rates?.[toCurrency];
    if (typeof rateValue !== "number" || !Number.isFinite(rateValue) || rateValue <= 0) {
      return await findClosestRate(date, fromCurrency, toCurrency);
    }

    const effectiveDate = payload.date ?? date;
    const rate = formatDecimalRate(rateValue);

    // When querying today before ECB publishes, store under effectiveDate so tomorrow's
    // immutable historical lookup still fetches the final published rate for that date.
    await upsertRates([
      {
        rateDate: date === today ? effectiveDate : date,
        effectiveDate,
        baseCurrency: fromCurrency,
        quoteCurrency: toCurrency,
        rate,
      },
    ]);

    return { rate, effectiveDate };
  } catch (error) {
    logger.warn("fx.historical_fetch_failed", { date, fromCurrency, toCurrency, error });
    return await findClosestRate(date, fromCurrency, toCurrency);
  }
}

function findNearestRateInMap(
  dateMap: Map<string, FxRateResult>,
  requestedDate: string,
): FxRateResult | null {
  const exact = dateMap.get(requestedDate);
  if (exact) {
    return exact;
  }

  const dates = Array.from(dateMap.keys()).toSorted((a, b) => a.localeCompare(b));
  let bestBefore: FxRateResult | null = null;
  for (const d of dates) {
    if (d <= requestedDate) {
      bestBefore = dateMap.get(d) ?? null;
    } else {
      break;
    }
  }
  return bestBefore;
}

async function fetchRangeForSymbols(
  startDate: string,
  endDate: string,
  symbols: string[],
  toCurrency: string,
  fetchImpl: typeof fetch,
): Promise<{ status: number; rows: FxCacheRow[]; entries: Array<[string, string, FxRateResult]> }> {
  const url = `${FRANKFURTER_BASE_URL}/${encodeURIComponent(startDate)}..${encodeURIComponent(endDate)}?base=${encodeURIComponent(toCurrency)}&symbols=${encodeURIComponent(symbols.join(","))}`;
  const response = await fetchImpl(
    url,
    withTimeout({
      next: { revalidate: TWELVE_HOURS_SECONDS },
    } as RequestInit),
  );

  if (!response.ok) {
    return { status: response.status, rows: [], entries: [] };
  }

  const payload = (await response.json()) as FrankfurterRangeResponse;
  const series = payload.rates ?? {};
  const rows: FxCacheRow[] = [];
  const entries: Array<[string, string, FxRateResult]> = [];

  for (const [dateKey, dayRates] of Object.entries(series)) {
    for (const fromCurrency of symbols) {
      const quoteRate = dayRates[fromCurrency];
      if (typeof quoteRate !== "number" || !Number.isFinite(quoteRate) || quoteRate <= 0) {
        continue;
      }
      const inverted = invertRate(quoteRate);
      entries.push([fromCurrency, dateKey, { rate: inverted, effectiveDate: dateKey }]);
      rows.push({
        rateDate: dateKey,
        effectiveDate: dateKey,
        baseCurrency: fromCurrency,
        quoteCurrency: toCurrency,
        rate: inverted,
      });
    }
  }

  return { status: response.status, rows, entries };
}

/**
 * Fetches historical FX rates for a date range in a single Frankfurter call.
 * Pads startDate backward to cover weekends/holidays at the range boundary.
 * Returns a nested map keyed by `fromCurrency` then `YYYY-MM-DD`.
 */
export async function getHistoricalRatesRange(
  startDateInput: string,
  endDateInput: string,
  fromCurrenciesInput: string[],
  toCurrencyInput: string,
  deps: FxDependencies = {},
): Promise<Map<string, Map<string, FxRateResult>>> {
  const startDate = assertIsoDate(startDateInput);
  const endDate = assertIsoDate(endDateInput);
  const toCurrency = normalizeCurrency(toCurrencyInput);
  const fromCurrencies = Array.from(
    new Set(fromCurrenciesInput.map((c) => normalizeCurrency(c)).filter((c) => c !== toCurrency)),
  );

  const result = new Map<string, Map<string, FxRateResult>>();
  for (const c of fromCurrencies) {
    result.set(c, new Map());
  }

  if (fromCurrencies.length === 0) {
    return result;
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const upsertRates = deps.upsertRates ?? dbUpsertRates;
  const today = (deps.todayUtc ?? defaultTodayUtc)();
  const safeEndDate = endDate > today ? today : endDate;
  const rawStartDate = startDate > safeEndDate ? safeEndDate : startDate;
  const paddedStartDate = subtractDays(rawStartDate, RANGE_LOOKBACK_DAYS);

  try {
    const batch = await fetchRangeForSymbols(
      paddedStartDate,
      safeEndDate,
      fromCurrencies,
      toCurrency,
      fetchImpl,
    );

    if (batch.status === 200) {
      for (const [ccy, dateKey, rateResult] of batch.entries) {
        result.get(ccy)?.set(dateKey, rateResult);
      }
      await upsertRates(batch.rows);
      return result;
    }

    // If a combined multi-symbol call returned 404 (e.g. one unsupported currency),
    // retry each currency individually so supported pairs still succeed.
    if (batch.status === 404 && fromCurrencies.length > 1) {
      const allRows: FxCacheRow[] = [];
      for (const symbol of fromCurrencies) {
        const single = await fetchRangeForSymbols(
          paddedStartDate,
          safeEndDate,
          [symbol],
          toCurrency,
          fetchImpl,
        );
        if (single.status === 200) {
          for (const [ccy, dateKey, rateResult] of single.entries) {
            result.get(ccy)?.set(dateKey, rateResult);
          }
          allRows.push(...single.rows);
        }
      }
      await upsertRates(allRows);
      return result;
    }

    throw new Error(`Frankfurter range returned HTTP ${batch.status}`);
  } catch (error) {
    logger.warn("fx.range_fetch_failed", {
      startDate: paddedStartDate,
      endDate: safeEndDate,
      fromCurrencies,
      toCurrency,
      error,
    });
    // Leave result entries empty on failure so resolveRateFromRange falls back per date.
    return result;
  }
}

/** Resolves a rate for a specific date from a prefetched range map, falling back to DB/API lookup. */
export async function resolveRateFromRange(
  rangeMap: Map<string, Map<string, FxRateResult>>,
  date: string,
  fromCurrencyInput: string,
  toCurrencyInput: string,
  deps: FxDependencies = {},
): Promise<FxRateResult | null> {
  const fromCurrency = normalizeCurrency(fromCurrencyInput);
  const toCurrency = normalizeCurrency(toCurrencyInput);
  if (fromCurrency === toCurrency) {
    return { rate: "1", effectiveDate: date };
  }

  const currencyMap = rangeMap.get(fromCurrency);
  if (currencyMap && currencyMap.size > 0) {
    const nearest = findNearestRateInMap(currencyMap, date);
    if (nearest) {
      return nearest;
    }
  }

  return await getHistoricalRate(date, fromCurrency, toCurrency, deps);
}
