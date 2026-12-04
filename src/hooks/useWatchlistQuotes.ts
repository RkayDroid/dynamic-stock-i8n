import { useEffect, useState } from 'react';
import type { StockService } from '../services/stockService.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import type { DataSource } from '../types/stock.ts';
import { compareSymbol, type SymbolComparison } from './useWatchlistComparison.ts';

/** The span a watchlist card's move covers: the latest session. */
export const WATCHLIST_QUOTE_PERIOD: PerformancePeriod = 'DAY';

export interface UseWatchlistQuotesResult {
  /** One per symbol, in list order; `undefined` while that symbol is still on its way. */
  quotes: (SymbolComparison | undefined)[];
  /** True while any symbol is still on its way. */
  loading: boolean;
}

/** Answers received so far, tagged with the request they answer. */
interface Settled {
  service: StockService;
  source: DataSource;
  symbolsKey: string;
  bySymbol: Readonly<Record<string, SymbolComparison>>;
}

/**
 * What each symbol of a watchlist is doing — its details and the latest session's prices — for the
 * watchlist's cards. Requested in parallel whenever the symbols or the source change; each symbol
 * shows as soon as it arrives (a slow one never holds the others back), and one failing only
 * affects its own card. As in the sector hooks, "still loading" is derived: answers only count for
 * the symbols, source and service they were asked for.
 */
export function useWatchlistQuotes(
  service: StockService,
  symbols: readonly string[],
  source: DataSource,
): UseWatchlistQuotesResult {
  // Symbols never contain a comma (see SYMBOL_PATTERN), so the list is safe to key on.
  const symbolsKey = symbols.join(',');
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    let current = true;
    const list = symbolsKey ? symbolsKey.split(',') : [];
    for (const symbol of list) {
      void compareSymbol(service, symbol, WATCHLIST_QUOTE_PERIOD, source).then((result) => {
        if (!current) return;
        setSettled((prev) => {
          const same = prev && prev.service === service && prev.source === source && prev.symbolsKey === symbolsKey;
          return { service, source, symbolsKey, bySymbol: { ...(same ? prev.bySymbol : {}), [symbol]: result } };
        });
      });
    }
    return () => {
      current = false;
    };
  }, [service, source, symbolsKey]);

  const answered =
    settled && settled.service === service && settled.source === source && settled.symbolsKey === symbolsKey
      ? settled.bySymbol
      : {};
  const quotes = symbols.map((symbol) => answered[symbol]);
  return { quotes, loading: quotes.some((quote) => quote === undefined) };
}
