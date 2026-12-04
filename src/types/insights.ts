/**
 * Analyst and fundamentals snapshot for a symbol, from `GET /stock/{symbol}/insights`.
 * Every figure is optional: coverage varies by symbol (an ETF has no analysts, a young listing no
 * targets), so each section is present only when at least one of its figures is.
 */
export interface StockInsights {
  /** Upper-case ticker, as for {@link StockDetails.symbol}. */
  symbol: string;
  /** When the snapshot was taken (ISO-8601 timestamp). */
  asOf?: string;
  /** Currency of the price targets (the listing's trading currency). */
  currency?: string;
  /** Currency the company reports in — that of the financial-health amounts. */
  financialCurrency?: string;
  recommendation?: AnalystRecommendation;
  priceTarget?: PriceTarget;
  financialHealth?: FinancialHealth;
  /**
   * True when the payload declared itself synthetic (`"synthetic": true`): the mock responses
   * shipped for offline testing, not analyst figures. Shown as such wherever insights are.
   */
  synthetic?: boolean;
}

/** Known consensus keys, best to worst. The API may send others; they are kept verbatim. */
export const RECOMMENDATION_KEYS = ['strong_buy', 'buy', 'hold', 'underperform', 'sell', 'strong_sell'] as const;
export type KnownRecommendationKey = (typeof RECOMMENDATION_KEYS)[number];

export interface AnalystRecommendation {
  /** Normalised consensus key: lower-case, `_`-separated (e.g. `strong_buy`). `none` is dropped. */
  key?: string;
  /** Mean rating on the 1 (strong buy) … 5 (strong sell) scale. */
  mean?: number;
  /** Number of analyst opinions behind the consensus. */
  analystCount?: number;
}

/** Analysts' 12-month price targets, in {@link StockInsights.currency}. */
export interface PriceTarget {
  high?: number;
  low?: number;
  mean?: number;
  median?: number;
}

/** Balance-sheet and income figures, amounts in {@link StockInsights.financialCurrency}. */
export interface FinancialHealth {
  totalCash?: number;
  totalDebt?: number;
  /** Year-over-year revenue growth as a fraction (`0.02` = 2 %). */
  revenueGrowth?: number;
  /** Net profit margin as a fraction (`0.138` = 13.8 %). */
  profitMargin?: number;
}
