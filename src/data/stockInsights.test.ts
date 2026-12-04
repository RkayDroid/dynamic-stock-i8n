import { describe, expect, it } from 'vitest';
import { InvalidPayloadError } from './payload.ts';
import { PYPL_INSIGHTS_PAYLOAD } from '../test/insights.ts';
import { normalizeRecommendationKey, parseStockInsights } from './stockInsights.ts';

describe('parseStockInsights', () => {
  it('maps the documented response onto the model (wire names stay in the parser)', () => {
    expect(parseStockInsights(PYPL_INSIGHTS_PAYLOAD)).toEqual({
      symbol: 'PYPL',
      asOf: '2026-11-14T15:00:55Z',
      currency: 'USD',
      financialCurrency: 'USD',
      recommendation: { key: 'hold', mean: 2.97674, analystCount: 33 },
      priceTarget: { high: 80, low: 36, mean: 57.31364, median: 58 },
      financialHealth: { totalCash: 10279999488, totalDebt: 14250999808, revenueGrowth: 0.02, profitMargin: 0.13783 },
    });
  });

  it('takes the symbol from ticker first (the spelling the API accepts), upper-cased', () => {
    expect(parseStockInsights({ ticker: 'brk.a', symbol: 'BRK-A' }).symbol).toBe('BRK.A');
    expect(parseStockInsights({ symbol: 'pypl' }).symbol).toBe('PYPL');
  });

  it('drops missing, null and empty sections and figures — coverage varies by symbol', () => {
    expect(
      parseStockInsights({
        ticker: 'SPY',
        currency: 'usd',
        recommendation: null,
        priceTarget: { targetHighPrice: null, targetLowPrice: null },
        financialHealth: { totalCash: 5, totalDebt: null, revenueGrowth: '', profitMargins: undefined },
      }),
    ).toEqual({ symbol: 'SPY', currency: 'USD', financialHealth: { totalCash: 5 } });
  });

  it('treats recommendationKey "none" as no consensus, keeping the mean', () => {
    expect(
      parseStockInsights({ ticker: 'X', recommendation: { recommendationKey: 'none', recommendationMean: 3 } }).recommendation,
    ).toEqual({ mean: 3 });
    expect(parseStockInsights({ ticker: 'X', recommendation: { recommendationKey: 'none' } }).recommendation).toBeUndefined();
  });

  it('carries the synthetic marker of mock responses, and only a literal true', () => {
    expect(parseStockInsights({ ticker: 'X', synthetic: true, note: 'MOCK' }).synthetic).toBe(true);
    expect(parseStockInsights({ ticker: 'X', synthetic: 'yes' })).not.toHaveProperty('synthetic');
    expect(parseStockInsights(PYPL_INSIGHTS_PAYLOAD)).not.toHaveProperty('synthetic');
  });

  it('accepts numeric strings, like the other parsers', () => {
    expect(parseStockInsights({ ticker: 'X', priceTarget: { targetMeanPrice: '57.5' } }).priceTarget).toEqual({ mean: 57.5 });
  });

  it.each([
    [null, 'body is not an object'],
    [[], 'body is not an object'],
    [{ currency: 'USD' }, '"symbol" is missing'],
    [{ ticker: 'X', asOf: 'yesterday' }, '"asOf" is not a valid date'],
    [{ ticker: 'X', recommendation: 'hold' }, '"recommendation" is not an object'],
    [{ ticker: 'X', recommendation: { recommendationKey: 3 } }, '"recommendation.recommendationKey" is not a string'],
    [{ ticker: 'X', recommendation: { recommendationMean: 0.5 } }, 'outside 1–5'],
    [{ ticker: 'X', recommendation: { recommendationMean: 5.5 } }, 'outside 1–5'],
    [{ ticker: 'X', recommendation: { numberOfAnalystOpinions: 2.5 } }, 'is not a count'],
    [{ ticker: 'X', priceTarget: { targetMeanPrice: 'lots' } }, '"priceTarget.targetMeanPrice" is not a number'],
    [{ ticker: 'X', priceTarget: { targetLowPrice: -1 } }, 'priceTarget.targetLowPrice is negative'],
    [{ ticker: 'X', priceTarget: { targetLowPrice: 90, targetHighPrice: 80 } }, 'exceeds priceTarget.targetHighPrice'],
    [{ ticker: 'X', financialHealth: { totalCash: true } }, '"financialHealth.totalCash" is not a number'],
  ])('rejects off-contract payloads (%#)', (payload, reason) => {
    expect(() => parseStockInsights(payload)).toThrow(InvalidPayloadError);
    expect(() => parseStockInsights(payload)).toThrow(reason);
  });

  it('allows negative financial figures (shrinking revenue, losses)', () => {
    expect(
      parseStockInsights({ ticker: 'X', financialHealth: { revenueGrowth: -0.12, profitMargins: -0.3 } }).financialHealth,
    ).toEqual({ revenueGrowth: -0.12, profitMargin: -0.3 });
  });
});

describe('normalizeRecommendationKey', () => {
  it.each([
    ['hold', 'hold'],
    [' Strong Buy ', 'strong_buy'],
    ['strong-sell', 'strong_sell'],
    ['NONE', undefined],
    ['', undefined],
    [undefined, undefined],
  ])('%j → %j', (raw, expected) => {
    expect(normalizeRecommendationKey(raw)).toBe(expected);
  });
});
