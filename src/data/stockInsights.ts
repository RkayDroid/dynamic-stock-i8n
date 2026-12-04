import {
  type AnalystRecommendation,
  type FinancialHealth,
  type PriceTarget,
  type StockInsights,
} from '../types/insights.ts';
import { InvalidPayloadError, isRecord, optionalNumber, optionalString } from './payload.ts';

/* ---------------------------------------------------------------------------
 * Payload of `GET /stock/{symbol}/insights`:
 *
 *   { "ticker": "PYPL", "symbol": "PYPL", "asOf": "2026-11-14T15:00:55Z",
 *     "currency": "USD", "financialCurrency": "USD",
 *     "recommendation":  { "recommendationKey": "hold", "recommendationMean": 2.97674,
 *                          "numberOfAnalystOpinions": 33 },
 *     "priceTarget":     { "targetHighPrice": 80, "targetLowPrice": 36,
 *                          "targetMeanPrice": 57.31364, "targetMedianPrice": 58 },
 *     "financialHealth": { "totalCash": 10279999488, "totalDebt": 14250999808,
 *                          "revenueGrowth": 0.02, "profitMargins": 0.13783 } }
 *
 * As with `/stock`, `ticker` is the identifier the API was asked for and wins over `symbol`.
 * Every section and every figure may be missing or `null` (coverage varies by symbol); a
 * section left with no figures is dropped. `recommendationKey: "none"` means no consensus.
 *
 * Offline, the same shape is read from public/data/insights-{SYMBOL}.json. Those files are mock
 * responses marked with a top-level `"synthetic": true` (plus a `note`); the flag is carried onto
 * the model so the UI can say so, as for synthetic price history.
 * ------------------------------------------------------------------------- */

export const STOCK_INSIGHTS_SUBJECT = 'insights';

const RECOMMENDATION_MEAN_RANGE = [1, 5] as const;

/** `undefined` when every value of the section is, so an empty section is not shown. */
function compact<T extends object>(section: T): T | undefined {
  return Object.values(section).some((value) => value !== undefined)
    ? (Object.fromEntries(Object.entries(section).filter(([, value]) => value !== undefined)) as T)
    : undefined;
}

function section(subject: string, value: unknown, field: string): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new InvalidPayloadError(subject, `"${field}" is not an object`);
  return value;
}

/** `"Strong Buy"`, `"strong-buy"` → `strong_buy`; `none` (no consensus) → `undefined`. */
export function normalizeRecommendationKey(raw: string | undefined): string | undefined {
  const key = raw
    ?.trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return key && key !== 'none' ? key : undefined;
}

function parseRecommendation(subject: string, value: unknown): AnalystRecommendation | undefined {
  const raw = section(subject, value, 'recommendation');
  if (!raw) return undefined;
  const at = (field: string) => `recommendation.${field}`;

  const mean = optionalNumber(subject, raw.recommendationMean, at('recommendationMean'));
  const [min, max] = RECOMMENDATION_MEAN_RANGE;
  if (mean !== undefined && (mean < min || mean > max)) {
    throw new InvalidPayloadError(subject, `${at('recommendationMean')} (${mean}) is outside ${min}–${max}`);
  }
  const analystCount = optionalNumber(subject, raw.numberOfAnalystOpinions, at('numberOfAnalystOpinions'));
  if (analystCount !== undefined && (analystCount < 0 || !Number.isInteger(analystCount))) {
    throw new InvalidPayloadError(subject, `${at('numberOfAnalystOpinions')} (${analystCount}) is not a count`);
  }

  return compact({
    key: normalizeRecommendationKey(optionalString(subject, raw.recommendationKey, at('recommendationKey'))),
    mean,
    analystCount,
  });
}

function parsePriceTarget(subject: string, value: unknown): PriceTarget | undefined {
  const raw = section(subject, value, 'priceTarget');
  if (!raw) return undefined;
  const price = (field: string) => {
    const num = optionalNumber(subject, raw[field], `priceTarget.${field}`);
    if (num !== undefined && num < 0) throw new InvalidPayloadError(subject, `priceTarget.${field} is negative`);
    return num;
  };

  const target = compact({
    high: price('targetHighPrice'),
    low: price('targetLowPrice'),
    mean: price('targetMeanPrice'),
    median: price('targetMedianPrice'),
  });
  if (target?.low !== undefined && target.high !== undefined && target.low > target.high) {
    throw new InvalidPayloadError(
      subject,
      `priceTarget.targetLowPrice (${target.low}) exceeds priceTarget.targetHighPrice (${target.high})`,
    );
  }
  return target;
}

function parseFinancialHealth(subject: string, value: unknown): FinancialHealth | undefined {
  const raw = section(subject, value, 'financialHealth');
  if (!raw) return undefined;
  const at = (field: string) => `financialHealth.${field}`;

  return compact({
    totalCash: optionalNumber(subject, raw.totalCash, at('totalCash')),
    totalDebt: optionalNumber(subject, raw.totalDebt, at('totalDebt')),
    revenueGrowth: optionalNumber(subject, raw.revenueGrowth, at('revenueGrowth')),
    profitMargin: optionalNumber(subject, raw.profitMargins, at('profitMargins')),
  });
}

/**
 * Validates a raw `/insights` payload and maps it to {@link StockInsights}. Throws
 * {@link InvalidPayloadError} for anything off-contract (wrong types, a mean rating off the 1–5
 * scale, a low target above the high one); missing figures are simply absent.
 */
export function parseStockInsights(payload: unknown): StockInsights {
  const subject = STOCK_INSIGHTS_SUBJECT;
  if (!isRecord(payload)) throw new InvalidPayloadError(subject, 'body is not an object');

  const symbol =
    optionalString(subject, payload.ticker, 'ticker') ?? optionalString(subject, payload.symbol, 'symbol');
  if (!symbol) throw new InvalidPayloadError(subject, '"symbol" is missing');

  const asOf = optionalString(subject, payload.asOf, 'asOf');
  if (asOf !== undefined && Number.isNaN(Date.parse(asOf))) {
    throw new InvalidPayloadError(subject, '"asOf" is not a valid date');
  }

  const insights: StockInsights = { symbol: symbol.toUpperCase() };
  const optional = {
    asOf,
    currency: optionalString(subject, payload.currency, 'currency')?.toUpperCase(),
    financialCurrency: optionalString(subject, payload.financialCurrency, 'financialCurrency')?.toUpperCase(),
    recommendation: parseRecommendation(subject, payload.recommendation),
    priceTarget: parsePriceTarget(subject, payload.priceTarget),
    financialHealth: parseFinancialHealth(subject, payload.financialHealth),
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) Object.assign(insights, { [key]: value });
  }
  if (payload.synthetic === true) insights.synthetic = true;
  return insights;
}
