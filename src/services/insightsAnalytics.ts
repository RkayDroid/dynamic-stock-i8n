import {
  RECOMMENDATION_KEYS,
  type AnalystRecommendation,
  type KnownRecommendationKey,
  type StockInsights,
} from '../types/insights.ts';
import type { StockDetails } from '../types/stock.ts';

/* ---------------------------------------------------------------------------
 * Pure view logic behind the insights strip: what the consensus means, how far the
 * price target is from today's price, what the balance sheet nets to. No formatting here
 * (that is utils/format.ts); numbers in, numbers and labels out.
 * ------------------------------------------------------------------------- */

/** MUI palette key the consensus is drawn in. */
export type RatingTone = 'success' | 'warning' | 'error' | 'default';

/** The 1…5 analyst scale, best to worst, as the scale in the details shows it. */
export const RATING_SCALE: readonly { key: KnownRecommendationKey; label: string }[] = [
  { key: 'strong_buy', label: 'Strong Buy' },
  { key: 'buy', label: 'Buy' },
  { key: 'hold', label: 'Hold' },
  { key: 'underperform', label: 'Underperform' },
  { key: 'sell', label: 'Sell' },
];

const RATING_LABELS: Readonly<Record<KnownRecommendationKey, string>> = {
  strong_buy: 'Strong Buy',
  buy: 'Buy',
  hold: 'Hold',
  underperform: 'Underperform',
  sell: 'Sell',
  strong_sell: 'Strong Sell',
};

const RATING_TONES: Readonly<Record<KnownRecommendationKey, RatingTone>> = {
  strong_buy: 'success',
  buy: 'success',
  hold: 'warning',
  underperform: 'error',
  sell: 'error',
  strong_sell: 'error',
};

export const RATING_MIN = 1;
export const RATING_MAX = 5;

function isKnownKey(key: string): key is KnownRecommendationKey {
  return (RECOMMENDATION_KEYS as readonly string[]).includes(key);
}

/** `"outperform"` → `"Outperform"`, `"moderate_buy"` → `"Moderate Buy"`. */
function titleCase(key: string): string {
  return key
    .split('_')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}

/** The scale step a mean rating rounds to: `2.97 → hold`, `1.4 → strong_buy`. */
export function ratingKeyFromMean(mean: number): KnownRecommendationKey {
  const step = Math.min(RATING_MAX, Math.max(RATING_MIN, Math.round(mean)));
  return RATING_SCALE[step - RATING_MIN].key;
}

/** Where a value sits on the 1…5 scale, as a 0…1 fraction (1 → 0, 5 → 1). */
export function ratingPosition(mean: number): number {
  return clamp01((mean - RATING_MIN) / (RATING_MAX - RATING_MIN));
}

export interface RatingView {
  /** Display label, e.g. "Hold". */
  label: string;
  tone: RatingTone;
  /**
   * Index into {@link RATING_SCALE} (0 = Strong Buy … 4 = Sell) the consensus sits on — from the
   * key when it is on the scale (`strong_sell` counts as Sell), else from the mean. Unknown keys
   * without a mean have none.
   */
  step?: number;
  mean?: number;
  analystCount?: number;
}

/**
 * The consensus as shown: the API's key when it sent one (unknown keys title-cased, coloured
 * by the mean if there is one), else the step the mean rounds to. `undefined` when there is
 * neither — a bare analyst count is no consensus.
 */
export function describeRecommendation(rec: AnalystRecommendation | undefined): RatingView | undefined {
  if (!rec || (rec.key === undefined && rec.mean === undefined)) return undefined;
  const fromMean = rec.mean !== undefined ? ratingKeyFromMean(rec.mean) : undefined;
  const key = rec.key ?? fromMean!;
  const known = isKnownKey(key);
  const stepKey = known ? (key === 'strong_sell' ? 'sell' : key) : fromMean;
  const step = stepKey ? RATING_SCALE.findIndex((s) => s.key === stepKey) : -1;
  return {
    label: known ? RATING_LABELS[key] : titleCase(key),
    tone: known ? RATING_TONES[key] : fromMean ? RATING_TONES[fromMean] : 'default',
    ...(step >= 0 ? { step } : {}),
    mean: rec.mean,
    analystCount: rec.analystCount,
  };
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Where `value` sits between `low` and `high` as a 0…1 fraction, clamped; ½ for a zero-width range. */
export function rangePosition(value: number, low: number, high: number): number {
  return high > low ? clamp01((value - low) / (high - low)) : 0.5;
}

/** Percentage from `price` to `target`: `(57.31, 51) → 12.4`. `undefined` without a positive price. */
export function percentFrom(price: number | undefined, target: number | undefined): number | undefined {
  if (price === undefined || target === undefined || !(price > 0)) return undefined;
  return ((target - price) / price) * 100;
}

export interface PriceTargetView {
  low?: number;
  high?: number;
  mean?: number;
  median?: number;
  /** Today's price the targets are measured against (`/stock` → `fulldayPrice`), when comparable. */
  price?: number;
  /** Mean target vs `price`, in percent. */
  upsidePercent?: number;
  /** Currency of every figure above. */
  currency?: string;
}

/**
 * The price targets, compared with today's price only when both are in the same currency —
 * an ADR quoted in USD with targets in another currency must not produce a bogus upside.
 */
export function describePriceTarget(insights: StockInsights, details?: StockDetails): PriceTargetView | undefined {
  const target = insights.priceTarget;
  if (!target) return undefined;
  const currency = insights.currency ?? details?.currency;
  const comparable = details?.fulldayPrice !== undefined && (!insights.currency || !details.currency || insights.currency === details.currency);
  const price = comparable ? details!.fulldayPrice : undefined;
  return { ...target, price, upsidePercent: percentFrom(price, target.mean), currency };
}

export interface FinancialHealthView {
  totalCash?: number;
  totalDebt?: number;
  /** Cash minus debt; negative when debt exceeds cash. */
  netCash?: number;
  /** In percent (`0.02` → `2`). */
  revenueGrowthPercent?: number;
  /** In percent. */
  profitMarginPercent?: number;
  currency?: string;
}

export function describeFinancialHealth(insights: StockInsights): FinancialHealthView | undefined {
  const health = insights.financialHealth;
  if (!health) return undefined;
  const { totalCash, totalDebt, revenueGrowth, profitMargin } = health;
  return {
    totalCash,
    totalDebt,
    netCash: totalCash !== undefined && totalDebt !== undefined ? totalCash - totalDebt : undefined,
    revenueGrowthPercent: revenueGrowth !== undefined ? revenueGrowth * 100 : undefined,
    profitMarginPercent: profitMargin !== undefined ? profitMargin * 100 : undefined,
    currency: insights.financialCurrency ?? insights.currency,
  };
}

/** Everything the insights strip and its details show, derived once. */
export interface InsightsView {
  symbol: string;
  asOf?: string;
  /** Mock data (see {@link StockInsights.synthetic}). */
  synthetic?: boolean;
  rating?: RatingView;
  target?: PriceTargetView;
  health?: FinancialHealthView;
}

export function describeInsights(insights: StockInsights, details?: StockDetails): InsightsView {
  return {
    symbol: insights.symbol,
    asOf: insights.asOf,
    ...(insights.synthetic ? { synthetic: true } : {}),
    rating: describeRecommendation(insights.recommendation),
    target: describePriceTarget(insights, details),
    health: describeFinancialHealth(insights),
  };
}

/** True when there is anything to show (a fund with no analyst coverage has nothing). */
export function hasCoverage(view: InsightsView): boolean {
  return Boolean(view.rating || view.target || view.health);
}
