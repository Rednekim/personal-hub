import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";

import { MAX_SAFE_INT32_CENTS, normalizeCurrency } from "@/lib/currency";
import { db } from "@/server/db";
import { exchangeRate } from "@/server/db/schema";
import { logger } from "@/server/logger";

const FRANKFURTER_BASE_URL = "https://api.frankfurter.dev/v1";
const TWELVE_HOURS_SECONDS = 43_200;
const FETCH_TIMEOUT_MS = 8_000;
const RANGE_LOOKBACK_DAYS = 10;
const UPSERT_CHUNK_SIZE = 100;
const FALLBACK_CONCURRENCY = 4;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Maximum positive integer value accepted by PostgreSQL signed 32-bit INTEGER columns. */
export { MAX_SAFE_INT32_CENTS };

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

export interface FxDependencies {
  fetchImpl?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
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
  findRatesRange?: (
    startDate: string,
    endDate: string,
    baseCurrencies: string[],
    quoteCurrency: string,
  ) => Promise<FxCacheRow[]>;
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

const sortedDatesCache = new WeakMap<
  Map<string, FxRateResult>,
  { size: number; dates: string[] }
>();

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

function daysBetweenIso(startIso: string, endIso: string): number {
  const startMs = Date.parse(`${startIso}T00:00:00.000Z`);
  const endMs = Date.parse(`${endIso}T00:00:00.000Z`);
  return Math.round((endMs - startMs) / 86_400_000);
}

function lastWeekdayOnOrBefore(isoDate: string): string {
  const dt = new Date(`${isoDate}T00:00:00.000Z`);
  const day = dt.getUTCDay();
  if (day === 0) {
    dt.setUTCDate(dt.getUTCDate() - 2);
  } else if (day === 6) {
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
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

function getSortedDatesForMap(dateMap: Map<string, FxRateResult>): string[] {
  const cached = sortedDatesCache.get(dateMap);
  if (cached && cached.size === dateMap.size) {
    return cached.dates;
  }
  const dates = Array.from(dateMap.keys()).toSorted((a, b) => a.localeCompare(b));
  sortedDatesCache.set(dateMap, { size: dateMap.size, dates });
  return dates;
}

function findNearestDateBinarySearch(
  sortedDates: readonly string[],
  requestedDate: string,
): string | null {
  let lo = 0;
  let hi = sortedDates.length - 1;
  let bestIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const candidate = sortedDates[mid];
    if (candidate !== undefined && candidate <= requestedDate) {
      bestIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return bestIdx >= 0 ? (sortedDates[bestIdx] ?? null) : null;
}

function findNearestRateInMap(
  dateMap: Map<string, FxRateResult>,
  requestedDate: string,
): FxRateResult | null {
  const exact = dateMap.get(requestedDate);
  if (exact) {
    return exact;
  }
  if (dateMap.size === 0) {
    return null;
  }
  const sortedDates = getSortedDatesForMap(dateMap);
  const nearestDate = findNearestDateBinarySearch(sortedDates, requestedDate);
  if (!nearestDate || daysBetweenIso(nearestDate, requestedDate) > RANGE_LOOKBACK_DAYS) {
    return null;
  }
  return dateMap.get(nearestDate) ?? null;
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

async function dbFindRatesRange(
  startDate: string,
  endDate: string,
  baseCurrencies: string[],
  quoteCurrency: string,
): Promise<FxCacheRow[]> {
  if (baseCurrencies.length === 0) {
    return [];
  }
  return db
    .select({
      rateDate: exchangeRate.rateDate,
      effectiveDate: exchangeRate.effectiveDate,
      baseCurrency: exchangeRate.baseCurrency,
      quoteCurrency: exchangeRate.quoteCurrency,
      rate: exchangeRate.rate,
    })
    .from(exchangeRate)
    .where(
      and(
        inArray(exchangeRate.baseCurrency, baseCurrencies),
        eq(exchangeRate.quoteCurrency, quoteCurrency),
        gte(exchangeRate.rateDate, startDate),
        lte(exchangeRate.rateDate, endDate),
      ),
    );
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

    let existingByQuote: Record<string, FxRateResult> = {};
    try {
      existingByQuote = await findLatestRatesByBase(baseCurrency);
    } catch (cacheReadError) {
      logger.warn("fx.latest_cache_read_failed", { baseCurrency, error: cacheReadError });
    }

    const rowsToUpsert = cacheRows.filter((row) => {
      const cached = existingByQuote[row.quoteCurrency];
      return !cached || cached.effectiveDate !== row.effectiveDate || cached.rate !== row.rate;
    });

    if (rowsToUpsert.length > 0) {
      await upsertRates(rowsToUpsert);
    }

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

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function isWeekdayIso(isoDate: string): boolean {
  const day = new Date(`${isoDate}T00:00:00.000Z`).getUTCDay();
  return day !== 0 && day !== 6;
}

function assessCachedRangeCoverage(
  dateMap: Map<string, FxRateResult>,
  paddedStartDate: string,
  rawStartDate: string,
  safeEndDate: string,
  requestedDates?: readonly string[],
): { covered: boolean; fetchStartDate: string } {
  if (dateMap.size === 0) {
    return { covered: false, fetchStartDate: paddedStartDate };
  }

  if (requestedDates && requestedDates.length > 0) {
    let earliestMissing: string | null = null;
    for (const date of requestedDates) {
      const clamped = date > safeEndDate ? safeEndDate : date;
      const expectedWeekday = lastWeekdayOnOrBefore(clamped);
      if (dateMap.has(clamped) || dateMap.has(expectedWeekday)) {
        continue;
      }
      if (earliestMissing === null || clamped < earliestMissing) {
        earliestMissing = clamped;
      }
    }

    if (earliestMissing === null) {
      return { covered: true, fetchStartDate: paddedStartDate };
    }

    const lookbackStart = subtractDays(earliestMissing, RANGE_LOOKBACK_DAYS);
    return {
      covered: false,
      fetchStartDate: lookbackStart < paddedStartDate ? paddedStartDate : lookbackStart,
    };
  }

  const sortedDates = getSortedDatesForMap(dateMap);
  const earliest = sortedDates[0];
  if (!earliest || earliest > rawStartDate) {
    return { covered: false, fetchStartDate: paddedStartDate };
  }

  let cursor = lastWeekdayOnOrBefore(rawStartDate);
  while (cursor <= safeEndDate) {
    if (isWeekdayIso(cursor) && !dateMap.has(cursor)) {
      const lookbackStart = subtractDays(cursor, RANGE_LOOKBACK_DAYS);
      return {
        covered: false,
        fetchStartDate: lookbackStart < paddedStartDate ? paddedStartDate : lookbackStart,
      };
    }
    cursor = addDays(cursor, 1);
  }

  return { covered: true, fetchStartDate: paddedStartDate };
}

/**
 * Fetches historical FX rates for a date range, checking Postgres exchange_rate first and
 * calling Frankfurter only for missing currencies or uncovered date spans.
 * Pads startDate backward to cover weekends/holidays at the range boundary.
 */
export async function getHistoricalRatesRange(
  startDateInput: string,
  endDateInput: string,
  fromCurrenciesInput: string[],
  toCurrencyInput: string,
  deps: FxDependencies = {},
  requestedDatesByCurrency?: ReadonlyMap<string, readonly string[]>,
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
  const findRatesRange = deps.findRatesRange ?? dbFindRatesRange;
  const upsertRates = deps.upsertRates ?? dbUpsertRates;
  const today = (deps.todayUtc ?? defaultTodayUtc)();
  const safeEndDate = endDate > today ? today : endDate;
  const rawStartDate = startDate > safeEndDate ? safeEndDate : startDate;
  const paddedStartDate = subtractDays(rawStartDate, RANGE_LOOKBACK_DAYS);

  try {
    const cachedRows = await findRatesRange(
      paddedStartDate,
      safeEndDate,
      fromCurrencies,
      toCurrency,
    );
    for (const row of cachedRows) {
      const ccy = normalizeCurrency(row.baseCurrency);
      result.get(ccy)?.set(row.rateDate, {
        rate: row.rate,
        effectiveDate: row.effectiveDate,
      });
    }
  } catch (cacheError) {
    logger.warn("fx.range_cache_read_failed", {
      startDate: paddedStartDate,
      endDate: safeEndDate,
      fromCurrencies,
      toCurrency,
      error: cacheError,
    });
  }

  const missingCurrencies: string[] = [];
  let fetchStartDate = safeEndDate;

  for (const ccy of fromCurrencies) {
    const currencyMap = result.get(ccy);
    if (!currencyMap) {
      continue;
    }
    const coverage = assessCachedRangeCoverage(
      currencyMap,
      paddedStartDate,
      rawStartDate,
      safeEndDate,
      requestedDatesByCurrency?.get(ccy),
    );
    if (!coverage.covered) {
      missingCurrencies.push(ccy);
      if (coverage.fetchStartDate < fetchStartDate) {
        fetchStartDate = coverage.fetchStartDate;
      }
    }
  }

  if (missingCurrencies.length === 0) {
    return result;
  }

  const mergeFetchedEntries = (
    entries: Array<[string, string, FxRateResult]>,
    rows: FxCacheRow[],
  ): FxCacheRow[] => {
    const newlyFetched: FxCacheRow[] = [];
    for (const [index, entry] of entries.entries()) {
      const [ccy, dateKey, rateResult] = entry;
      const currencyMap = result.get(ccy);
      const existing = currencyMap?.get(dateKey);
      if (
        !existing ||
        existing.rate !== rateResult.rate ||
        existing.effectiveDate !== rateResult.effectiveDate
      ) {
        currencyMap?.set(dateKey, rateResult);
        const row = rows[index];
        if (row) {
          newlyFetched.push(row);
        }
      }
    }
    return newlyFetched;
  };

  try {
    const batch = await fetchRangeForSymbols(
      fetchStartDate,
      safeEndDate,
      missingCurrencies,
      toCurrency,
      fetchImpl,
    );

    if (batch.status === 200) {
      const newlyFetched = mergeFetchedEntries(batch.entries, batch.rows);
      if (newlyFetched.length > 0) {
        await upsertRates(newlyFetched);
      }
      return result;
    }

    // If a combined multi-symbol call returned 404 (e.g. one unsupported currency),
    // retry each currency individually so supported pairs still succeed.
    if (batch.status === 404 && missingCurrencies.length > 1) {
      const allNewRows: FxCacheRow[] = [];
      for (const symbol of missingCurrencies) {
        const single = await fetchRangeForSymbols(
          fetchStartDate,
          safeEndDate,
          [symbol],
          toCurrency,
          fetchImpl,
        );
        if (single.status === 200) {
          allNewRows.push(...mergeFetchedEntries(single.entries, single.rows));
        } else {
          result.get(symbol)?.clear();
        }
      }
      if (allNewRows.length > 0) {
        await upsertRates(allNewRows);
      }
      return result;
    }

    throw new Error(`Frankfurter range returned HTTP ${batch.status}`);
  } catch (error) {
    logger.warn("fx.range_fetch_failed", {
      startDate: fetchStartDate,
      endDate: safeEndDate,
      fromCurrencies: missingCurrencies,
      toCurrency,
      error,
    });
    // Clear incomplete maps for failed currencies so callers fall back to getHistoricalRate
    // instead of matching a stale partial DB row.
    for (const ccy of missingCurrencies) {
      result.get(ccy)?.clear();
    }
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

function toFxSnapshot(
  amountCents: number,
  resolved: FxRateResult | null,
  targetCurrency: string,
): FxSnapshot {
  if (resolved) {
    const converted = convertMinorUnits(amountCents, resolved.rate);
    if (Number.isSafeInteger(converted) && Math.abs(converted) <= MAX_SAFE_INT32_CENTS) {
      return {
        convertedAmountCents: converted,
        convertedCurrency: targetCurrency,
        fxRate: resolved.rate,
        fxRateDate: resolved.effectiveDate,
      };
    }
  }

  return {
    convertedAmountCents: null,
    convertedCurrency: null,
    fxRate: null,
    fxRateDate: null,
  };
}

/** Resolves a historical FX conversion snapshot for a single expense item. */
export async function resolveSingleFxSnapshot(
  item: FxSnapshotItem,
  targetCurrencyInput: string,
  deps: FxDependencies = {},
): Promise<FxSnapshot> {
  const targetCurrency = normalizeCurrency(targetCurrencyInput);
  const itemCurrency = normalizeCurrency(item.currency);

  if (itemCurrency === targetCurrency) {
    return {
      convertedAmountCents: item.amountCents,
      convertedCurrency: targetCurrency,
      fxRate: "1",
      fxRateDate: item.occurredDate,
    };
  }

  const resolved = await getHistoricalRate(item.occurredDate, itemCurrency, targetCurrency, deps);
  return toFxSnapshot(item.amountCents, resolved, targetCurrency);
}

/**
 * Resolves historical FX snapshots for a batch of items using DB-first range lookup,
 * binary search on pre-sorted dates, and deduplicated bounded-concurrency fallbacks.
 */
export async function resolveFxSnapshots(
  items: readonly FxSnapshotItem[],
  targetCurrencyInput: string,
  deps: FxDependencies = {},
): Promise<FxSnapshot[]> {
  if (items.length === 0) {
    return [];
  }

  const targetCurrency = normalizeCurrency(targetCurrencyInput);
  const requestedDatesByCurrency = new Map<string, Set<string>>();
  let minDate: string | null = null;
  let maxDate: string | null = null;

  for (const item of items) {
    const ccy = normalizeCurrency(item.currency);
    if (ccy === targetCurrency) {
      continue;
    }
    let datesForCcy = requestedDatesByCurrency.get(ccy);
    if (!datesForCcy) {
      datesForCcy = new Set<string>();
      requestedDatesByCurrency.set(ccy, datesForCcy);
    }
    datesForCcy.add(item.occurredDate);
    if (minDate === null || item.occurredDate < minDate) {
      minDate = item.occurredDate;
    }
    if (maxDate === null || item.occurredDate > maxDate) {
      maxDate = item.occurredDate;
    }
  }

  const requestedDatesLists = new Map<string, string[]>();
  for (const [ccy, dateSet] of requestedDatesByCurrency) {
    requestedDatesLists.set(ccy, Array.from(dateSet));
  }

  const rangeMap =
    requestedDatesLists.size > 0 && minDate !== null && maxDate !== null
      ? await getHistoricalRatesRange(
          minDate,
          maxDate,
          Array.from(requestedDatesLists.keys()),
          targetCurrency,
          deps,
          requestedDatesLists,
        )
      : new Map<string, Map<string, FxRateResult>>();

  const snapshots: Array<FxSnapshot | null> = Array.from({ length: items.length }, () => null);
  const missedIndices: Array<{ index: number; key: string; amountCents: number }> = [];
  const uniqueMisses = new Map<string, { occurredDate: string; currency: string }>();

  for (const [i, item] of items.entries()) {
    const itemCurrency = normalizeCurrency(item.currency);

    if (itemCurrency === targetCurrency) {
      snapshots[i] = {
        convertedAmountCents: item.amountCents,
        convertedCurrency: targetCurrency,
        fxRate: "1",
        fxRateDate: item.occurredDate,
      };
      continue;
    }

    const currencyMap = rangeMap.get(itemCurrency);
    const nearest = currencyMap ? findNearestRateInMap(currencyMap, item.occurredDate) : null;
    if (nearest) {
      snapshots[i] = toFxSnapshot(item.amountCents, nearest, targetCurrency);
      continue;
    }

    const missKey = `${item.occurredDate}|${itemCurrency}`;
    missedIndices.push({ index: i, key: missKey, amountCents: item.amountCents });
    if (!uniqueMisses.has(missKey)) {
      uniqueMisses.set(missKey, { occurredDate: item.occurredDate, currency: itemCurrency });
    }
  }

  if (uniqueMisses.size > 0) {
    const missEntries = Array.from(uniqueMisses.entries());
    const fallbackResults = new Map<string, FxRateResult | null>();
    let cursor = 0;

    const workerCount = Math.min(FALLBACK_CONCURRENCY, missEntries.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < missEntries.length) {
          const currentIdx = cursor;
          cursor += 1;
          const entry = missEntries[currentIdx];
          if (!entry) {
            break;
          }
          const [key, pair] = entry;
          const resolved = await getHistoricalRate(
            pair.occurredDate,
            pair.currency,
            targetCurrency,
            deps,
          );
          fallbackResults.set(key, resolved);
        }
      }),
    );

    for (const miss of missedIndices) {
      const resolved = fallbackResults.get(miss.key) ?? null;
      snapshots[miss.index] = toFxSnapshot(miss.amountCents, resolved, targetCurrency);
    }
  }

  return snapshots.map(
    (snapshot) =>
      snapshot ?? {
        convertedAmountCents: null,
        convertedCurrency: null,
        fxRate: null,
        fxRateDate: null,
      },
  );
}
