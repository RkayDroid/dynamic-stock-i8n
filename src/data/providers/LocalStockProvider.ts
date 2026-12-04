import axios, { isAxiosError } from 'axios';
import type { StockInsights } from '../../types/insights.ts';
import type { PerformancePeriod } from '../../types/performance.ts';
import type { PriceSeries, StockDetails } from '../../types/stock.ts';
import { InvalidPayloadError } from '../payload.ts';
import { parsePriceSeries } from '../priceSeries.ts';
import { parseStockDetails } from '../stockDetails.ts';
import { parseStockInsights } from '../stockInsights.ts';
import { generateSyntheticHistoric } from '../synthetic/syntheticHistoric.ts';
import { SymbolNotFoundError, type StockProvider } from './StockProvider.ts';

export const LOCAL_SOURCE_LABEL = 'the offline data';

/** Directory (relative to the Vite base URL) holding the offline JSON fixtures. */
export const LOCAL_DATA_DIR = 'data';

/**
 * Symbols with fixtures under `public/data/`. Static hosting cannot list a directory,
 * so this is maintained by hand and checked against the folder by `localFixtures.test.ts`.
 */
export const OFFLINE_SYMBOLS: readonly string[] = ['AAPL', 'BRK.A', 'GOOG', 'META', 'NFLX', 'RBLX', 'TSLA'];

/* Fixture paths, relative to the Vite base URL. Names mirror the live endpoints. */

/** `data/detail-{SYMBOL}.json` — the `/stock/{symbol}` payload. */
export function localDetailsPath(symbol: string): string {
  return `${LOCAL_DATA_DIR}/detail-${encodeURIComponent(symbol)}.json`;
}

/**
 * `data/insights-{SYMBOL}.json` — the `/stock/{symbol}/insights` payload. Optional: a symbol
 * without the file has no insights offline (the lookup itself is unaffected).
 */
export function localInsightsPath(symbol: string): string {
  return `${LOCAL_DATA_DIR}/insights-${encodeURIComponent(symbol)}.json`;
}

/**
 * Reference dates the offline data was captured for, and the fixture suffix holding each.
 * Any other reference date is served as clearly marked synthetic data (see `getPriceSeries`).
 */
export const OFFLINE_REFERENCE_DATES: Readonly<Record<string, number>> = {
  '2025-10-10': 1,
  '2026-02-02': 2,
};

/** True when a capture exists for the reference date (so it is served as is, not synthesised). */
export function hasOfflineCapture(referenceDate: string): boolean {
  return referenceDate in OFFLINE_REFERENCE_DATES;
}

/**
 * `data/historic-{SYMBOL}-{PERIOD}.json` — the `/stock/{symbol}/historic?period=` payload.
 * With a captured reference date: `…-{PERIOD}-1.json` for 2025-10-10, `…-2.json` for 2026-02-02.
 * Other reference dates have no file (they are synthesised), so they are rejected here.
 */
export function localHistoricPath(symbol: string, period: PerformancePeriod, referenceDate?: string): string {
  const base = `${LOCAL_DATA_DIR}/historic-${encodeURIComponent(symbol)}-${period}`;
  if (!referenceDate) return `${base}.json`;
  if (!hasOfflineCapture(referenceDate)) {
    throw new Error(`No offline capture for reference date ${referenceDate}; it is served synthetically.`);
  }
  return `${base}-${OFFLINE_REFERENCE_DATES[referenceDate]}.json`;
}

/** Level to synthesise around when a details fixture carries no `fulldayPrice`. */
export const DEFAULT_SYNTHETIC_BASE_PRICE = 100;

/** Loads the raw JSON at a fixture path, or `null` when the offline source has no such file. */
export type JsonLoader = (path: string) => Promise<unknown | null>;

/**
 * Fetches fixtures from `public/` via HTTP. "No file" is signalled either by a 404 or —
 * on hosts with an SPA rewrite that answer every path with `index.html` — by a non-JSON
 * response, so both resolve to `null`.
 */
export function createHttpJsonLoader(baseUrl: string): JsonLoader {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return async (path) => {
    try {
      const response = await axios.get<unknown>(`${base}${path}`, { headers: { Accept: 'application/json' } });
      const contentType = String(response.headers?.['content-type'] ?? '');
      return contentType.includes('json') ? response.data : null;
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 404) return null;
      throw err;
    }
  };
}

export interface LocalStockProviderOptions {
  /** Symbols offered as suggestions when a lookup misses; defaults to {@link OFFLINE_SYMBOLS}. */
  availableSymbols?: readonly string[];
}

/**
 * Offline {@link StockProvider} over `public/data/*.json` — copies of responses captured
 * from the live API, parsed with the same parsers the live provider uses. Historic data for a
 * reference date that was never captured is generated (`data/synthetic/`), anchored on the
 * symbol's captured full-day price and flagged `synthetic` on the series.
 */
export function createLocalStockProvider(
  loadJson: JsonLoader,
  { availableSymbols = OFFLINE_SYMBOLS }: LocalStockProviderOptions = {},
): StockProvider {
  async function load<T>(path: string, symbol: string, parse: (payload: unknown) => T): Promise<T> {
    const payload = await loadJson(path);
    if (payload === null) {
      throw new SymbolNotFoundError(symbol, { source: LOCAL_SOURCE_LABEL, availableSymbols });
    }
    try {
      return parse(payload);
    } catch (err) {
      if (err instanceof InvalidPayloadError) {
        throw new Error(`The offline file ${path} is malformed: ${err.reason}.`, { cause: err });
      }
      throw err;
    }
  }

  return {
    getDetails(symbol): Promise<StockDetails> {
      return load(localDetailsPath(symbol), symbol, parseStockDetails);
    },
    async getPriceSeries(symbol, period, referenceDate): Promise<PriceSeries> {
      if (referenceDate && !hasOfflineCapture(referenceDate)) {
        // Synthetic stand-in: a symbol is "known" offline when its details fixture exists; the
        // generated window is checked against the request like any live response.
        const details = await load(localDetailsPath(symbol), symbol, parseStockDetails);
        const payload = generateSyntheticHistoric(symbol, period, referenceDate, {
          basePrice: details.fulldayPrice ?? DEFAULT_SYNTHETIC_BASE_PRICE,
        });
        return parsePriceSeries(payload, { symbol, period, referenceDate });
      }
      return load(localHistoricPath(symbol, period, referenceDate), symbol, (payload) =>
        parsePriceSeries(payload, { symbol, period, referenceDate }),
      );
    },
    getInsights(symbol): Promise<StockInsights> {
      return load(localInsightsPath(symbol), symbol, parseStockInsights);
    },
  };
}

/** Default offline provider wired to `public/data/`. */
export function createDefaultLocalStockProvider(baseUrl: string = import.meta.env.BASE_URL): StockProvider {
  return createLocalStockProvider(createHttpJsonLoader(baseUrl));
}
