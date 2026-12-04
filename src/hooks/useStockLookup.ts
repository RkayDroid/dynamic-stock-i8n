import { useCallback, useState } from 'react';
import { toLookupError, type LookupError } from '../errors/lookupError.ts';
import type { StockService } from '../services/stockService.ts';
import type { DataSource, StockData } from '../types/stock.ts';
import { withMinimumDuration } from '../utils/timing.ts';
import { useLatestRequest } from './useLatestRequest.ts';

export interface StockLookupState {
  data: StockData | null;
  loading: boolean;
  /** Symbol (as typed) of the in-flight request, for the loading indicator. */
  pendingSymbol: string | null;
  error: LookupError | null;
}

export interface UseStockLookupResult extends StockLookupState {
  lookup: (symbol: string, source: DataSource) => Promise<void>;
}

export interface UseStockLookupOptions {
  /** Loading state is shown for at least this long, so fast sources still give feedback. */
  minLoadingMs?: number;
}

export const DEFAULT_MIN_LOADING_MS = 1000;

const IDLE: StockLookupState = { data: null, loading: false, pendingSymbol: null, error: null };

/**
 * Manages the async lifecycle of a stock lookup. Starting a lookup clears previous
 * results; only the most recent request is allowed to update state, so rapid
 * successive lookups can't race. The source is not remembered: follow-up requests
 * (past performance, comparison) always use the app-wide switch at the time they are made.
 */
export function useStockLookup(
  service: StockService,
  { minLoadingMs = DEFAULT_MIN_LOADING_MS }: UseStockLookupOptions = {},
): UseStockLookupResult {
  const [state, setState] = useState<StockLookupState>(IDLE);
  const latest = useLatestRequest();

  const lookup = useCallback(
    async (symbol: string, source: DataSource) => {
      const isCurrent = latest.begin();

      setState({ ...IDLE, loading: true, pendingSymbol: symbol.trim().toUpperCase() });

      try {
        const data = await withMinimumDuration(service.lookup(symbol, source), minLoadingMs);
        if (isCurrent()) setState({ ...IDLE, data });
      } catch (err) {
        if (isCurrent()) setState({ ...IDLE, error: toLookupError(err) });
      }
    },
    [service, minLoadingMs, latest],
  );

  return { ...state, lookup };
}
