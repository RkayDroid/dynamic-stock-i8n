import { useCallback, useRef, useState } from 'react';
import { SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import { toLookupError, type LookupError } from '../errors/lookupError.ts';
import type { StockService } from '../services/stockService.ts';
import type { StockInsights } from '../types/insights.ts';
import type { DataSource } from '../types/stock.ts';
import { useLatestRequest } from './useLatestRequest.ts';

/**
 * - `unavailable`: the source has no insights for the symbol (404 / no offline file) — expected,
 *   shown as a quiet note rather than an error.
 * - `failed`: anything else (unreachable, timeout, malformed) — worth a retry.
 */
export type InsightsStatus = 'idle' | 'loading' | 'loaded' | 'unavailable' | 'failed';

export interface StockInsightsState {
  status: InsightsStatus;
  /** Symbol (upper-cased, as requested) the state belongs to. */
  symbol: string | null;
  /** Source the request went to. */
  source: DataSource | null;
  data: StockInsights | null;
  error: LookupError | null;
}

export interface UseStockInsightsResult extends StockInsightsState {
  fetch: (symbol: string, source: DataSource) => Promise<void>;
  /** Repeats the last request (same symbol, same source). */
  retry: () => void;
  reset: () => void;
}

const IDLE: StockInsightsState = { status: 'idle', symbol: null, source: null, data: null, error: null };

/**
 * Async state of the insights strip (`/stock/{symbol}/insights`). Independent of the main
 * lookup on purpose: insights are a supplement, so their failure never fails the lookup, and
 * they are fetched in parallel with it rather than after. Only the latest request may update state.
 */
export function useStockInsights(service: StockService): UseStockInsightsResult {
  const [state, setState] = useState<StockInsightsState>(IDLE);
  const latest = useLatestRequest();
  const last = useRef<{ symbol: string; source: DataSource } | null>(null);

  const fetch = useCallback(
    async (rawSymbol: string, source: DataSource) => {
      const isCurrent = latest.begin();
      const symbol = rawSymbol.trim().toUpperCase();
      last.current = { symbol, source };
      setState({ ...IDLE, status: 'loading', symbol, source });

      try {
        const data = await service.insights(symbol, source);
        if (isCurrent()) setState({ ...IDLE, status: 'loaded', symbol, source, data });
      } catch (err) {
        if (!isCurrent()) return;
        const status = err instanceof SymbolNotFoundError ? 'unavailable' : 'failed';
        setState({ ...IDLE, status, symbol, source, error: toLookupError(err) });
      }
    },
    [service, latest],
  );

  const retry = useCallback(() => {
    if (last.current) void fetch(last.current.symbol, last.current.source);
  }, [fetch]);

  const reset = useCallback(() => {
    latest.cancel();
    last.current = null;
    setState(IDLE);
  }, [latest]);

  return { ...state, fetch, retry, reset };
}
