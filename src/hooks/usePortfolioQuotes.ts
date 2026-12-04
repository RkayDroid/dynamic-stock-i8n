import { useEffect, useState } from 'react';
import { toLookupError } from '../errors/lookupError.ts';
import type { HoldingQuote } from '../services/portfolioService.ts';
import type { StockService } from '../services/stockService.ts';
import type { DataSource } from '../types/stock.ts';

/** Answers received so far, tagged with the request they answer. */
interface Settled {
  service: StockService;
  source: DataSource;
  symbolsKey: string;
  bySymbol: Readonly<Record<string, HoldingQuote>>;
}

/**
 * The latest quote of each held symbol — its full-day price, currency and name from
 * `GET /stock/{symbol}` — for valuing the holdings. Requested in parallel whenever the symbols or
 * the source change; each arrives on its own (one slow or failing symbol never holds the others
 * back). As in the watchlist quotes, an answer only counts for the symbols, source and service it
 * was asked for; a symbol not answered yet reads as `loading`.
 */
export function usePortfolioQuotes(
  service: StockService,
  symbols: readonly string[],
  source: DataSource,
): Readonly<Record<string, HoldingQuote>> {
  // Symbols never contain a comma (see SYMBOL_PATTERN), so the list is safe to key on.
  const symbolsKey = symbols.join(',');
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    let current = true;
    const list = symbolsKey ? symbolsKey.split(',') : [];
    const settle = (symbol: string, quote: HoldingQuote) => {
      if (!current) return;
      setSettled((prev) => {
        const same = prev && prev.service === service && prev.source === source && prev.symbolsKey === symbolsKey;
        return { service, source, symbolsKey, bySymbol: { ...(same ? prev.bySymbol : {}), [symbol]: quote } };
      });
    };
    for (const symbol of list) {
      service.lookup(symbol, source).then(
        ({ details }) => {
          const quote: HoldingQuote = { status: 'loaded' };
          if (details.fulldayPrice !== undefined) quote.price = details.fulldayPrice;
          if (details.currency) quote.currency = details.currency.toUpperCase();
          const name = details.longName ?? details.displayName;
          if (name) quote.name = name;
          settle(symbol, quote);
        },
        (err: unknown) => settle(symbol, { status: 'failed', message: toLookupError(err).title }),
      );
    }
    return () => {
      current = false;
    };
  }, [service, source, symbolsKey]);

  const answered =
    settled && settled.service === service && settled.source === source && settled.symbolsKey === symbolsKey ? settled.bySymbol : {};
  return Object.fromEntries(symbols.map((symbol) => [symbol, answered[symbol] ?? { status: 'loading' }]));
}
