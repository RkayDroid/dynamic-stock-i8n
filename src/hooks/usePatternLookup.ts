import { useCallback, useState } from 'react';
import { toLookupError, type LookupError } from '../errors/lookupError.ts';
import { alignSeries, clipSeries, type AlignedSeries } from '../services/patternAnalytics.ts';
import type { StockService } from '../services/stockService.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import type { DataSource, DateWindow, StockDetails } from '../types/stock.ts';
import { withMinimumDuration } from '../utils/timing.ts';
import { useLatestRequest } from './useLatestRequest.ts';
import { DEFAULT_MIN_LOADING_MS } from './useStockLookup.ts';

/** One pick's side of a pattern lookup: its aligned window, or why it could not be fetched. */
export interface PatternWindowResult {
  /** The window's end — the reference date the API was asked for. */
  referenceDate: string;
  /** The unit picked (see `patternWindow`), which the fetched candles are clipped to. */
  window: DateWindow;
  series?: AlignedSeries;
  error?: LookupError;
}

export interface PatternLookupState {
  /** The symbol's reference data, once the lookup succeeded. */
  details: StockDetails | null;
  /** Period the results were fetched for. */
  period: PerformancePeriod | null;
  /** In pick order; `null` until a lookup has completed. */
  results: PatternWindowResult[] | null;
  loading: boolean;
  pendingPeriod: PerformancePeriod | null;
  /** Why the whole lookup failed (an unknown symbol, say); per-date failures sit on their result. */
  error: LookupError | null;
}

export interface UsePatternLookupResult extends PatternLookupState {
  /** Fetches `/stock` once and `/historic` for every window, in parallel; a window failing only affects its own line. */
  find: (symbol: string, windows: readonly DateWindow[], period: PerformancePeriod, source: DataSource) => Promise<void>;
  /** Clears results and any in-flight request (e.g. when a date, the period or the symbol changes). */
  reset: () => void;
}

export interface UsePatternLookupOptions {
  minLoadingMs?: number;
}

const IDLE: PatternLookupState = { details: null, period: null, results: null, loading: false, pendingPeriod: null, error: null };

async function fetchWindow(
  service: StockService,
  symbol: string,
  period: PerformancePeriod,
  source: DataSource,
  window: DateWindow,
): Promise<PatternWindowResult> {
  const referenceDate = window.end;
  try {
    const series = await service.history(symbol, period, source, referenceDate);
    return { referenceDate, window, series: alignSeries(clipSeries(series, window)) };
  } catch (err) {
    return { referenceDate, window, error: toLookupError(err) };
  }
}

/**
 * Async state of a pattern lookup: one symbol, one period, several windows. Mirrors
 * {@link usePerformanceLookup}: only the most recent request may update state.
 */
export function usePatternLookup(
  service: StockService,
  { minLoadingMs = DEFAULT_MIN_LOADING_MS }: UsePatternLookupOptions = {},
): UsePatternLookupResult {
  const [state, setState] = useState<PatternLookupState>(IDLE);
  const latest = useLatestRequest();

  const reset = useCallback(() => {
    latest.cancel();
    setState(IDLE);
  }, [latest]);

  const find = useCallback(
    async (symbol: string, windows: readonly DateWindow[], period: PerformancePeriod, source: DataSource) => {
      const isCurrent = latest.begin();

      setState({ ...IDLE, loading: true, pendingPeriod: period });
      try {
        const [lookup, results] = await withMinimumDuration(
          Promise.all([
            service.lookup(symbol, source),
            Promise.all(windows.map((window) => fetchWindow(service, symbol, period, source, window))),
          ]),
          minLoadingMs,
        );
        if (isCurrent()) setState({ ...IDLE, details: lookup.details, period, results });
      } catch (err) {
        if (isCurrent()) setState({ ...IDLE, error: toLookupError(err) });
      }
    },
    [service, minLoadingMs, latest],
  );

  return { ...state, find, reset };
}
