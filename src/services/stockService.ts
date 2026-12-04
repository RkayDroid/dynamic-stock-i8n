import type { StockProvider } from '../data/providers/StockProvider.ts';
import type { StockInsights } from '../types/insights.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import type { DataSource, PastPerformance, PriceSeries, StockData } from '../types/stock.ts';
import { normalizeSymbol } from '../utils/symbol.ts';
import { summarizePerformance, type LabelFormatter } from './stockAnalytics.ts';

export type ProviderRegistry = Record<DataSource, StockProvider>;

export interface StockService {
  /** Resolves a symbol's details (`GET /stock/{symbol}`). */
  lookup(symbol: string, source: DataSource): Promise<StockData>;
  /**
   * Resolves the "Past Performance" view for a symbol and period from
   * `GET /stock/{symbol}/historic?period=` — the candles it returns also yield the high/low.
   * `referenceDate` (`YYYY-MM-DD`) anchors the window on that day instead of today.
   */
  performance(
    symbol: string,
    period: PerformancePeriod,
    source: DataSource,
    referenceDate?: string,
  ): Promise<PastPerformance>;
  /**
   * The raw candles behind {@link performance} — the same `/historic` call, unsummarised —
   * for views that align several windows of one symbol (pattern analysis).
   */
  history(symbol: string, period: PerformancePeriod, source: DataSource, referenceDate?: string): Promise<PriceSeries>;
  /** Analyst consensus, price targets and financial health (`GET /stock/{symbol}/insights`). */
  insights(symbol: string, source: DataSource): Promise<StockInsights>;
}

export interface StockServiceOptions {
  formatLabel?: LabelFormatter;
}

export class InvalidSymbolError extends Error {
  constructor() {
    super('Please enter a stock symbol.');
    this.name = 'InvalidSymbolError';
  }
}

function requireSymbol(rawSymbol: string): string {
  const symbol = normalizeSymbol(rawSymbol);
  if (!symbol) throw new InvalidSymbolError();
  return symbol;
}

/**
 * Composes provider calls with the analytics layer. Providers are injected so
 * the service (and the UI above it) can be tested with fakes.
 */
export function createStockService(
  providers: ProviderRegistry,
  options: StockServiceOptions = {},
): StockService {
  const history: StockService['history'] = async (rawSymbol, period, source, referenceDate) => {
    const symbol = requireSymbol(rawSymbol);
    return providers[source].getPriceSeries(symbol, period, referenceDate || undefined);
  };

  return {
    async lookup(rawSymbol, source) {
      const symbol = requireSymbol(rawSymbol);
      const details = await providers[source].getDetails(symbol);
      return { symbol: details.symbol, details };
    },

    history,

    async insights(rawSymbol, source) {
      return providers[source].getInsights(requireSymbol(rawSymbol));
    },

    async performance(rawSymbol, period, source, referenceDate) {
      const series = await history(rawSymbol, period, source, referenceDate);
      return summarizePerformance(series, options.formatLabel);
    },
  };
}
