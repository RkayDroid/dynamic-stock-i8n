import { describe, expect, it } from 'vitest';
import { parseStockInsights } from '../data/stockInsights.ts';
import { PYPL_DETAILS, PYPL_INSIGHTS_PAYLOAD } from '../test/insights.ts';
import {
  describeFinancialHealth,
  describeInsights,
  describePriceTarget,
  describeRecommendation,
  hasCoverage,
  percentFrom,
  rangePosition,
  ratingKeyFromMean,
  ratingPosition,
} from './insightsAnalytics.ts';

const pypl = parseStockInsights(PYPL_INSIGHTS_PAYLOAD);

describe('ratingKeyFromMean / ratingPosition', () => {
  it.each([
    [1, 'strong_buy'],
    [1.49, 'strong_buy'],
    [1.95, 'buy'],
    [2.97674, 'hold'],
    [3.6, 'underperform'],
    [4.8, 'sell'],
  ])('%d rounds to %s', (mean, key) => {
    expect(ratingKeyFromMean(mean)).toBe(key);
  });

  it('places the mean on the 1…5 scale as a fraction', () => {
    expect(ratingPosition(1)).toBe(0);
    expect(ratingPosition(3)).toBe(0.5);
    expect(ratingPosition(5)).toBe(1);
  });
});

describe('describeRecommendation', () => {
  it('labels and colours a known key', () => {
    expect(describeRecommendation(pypl.recommendation)).toEqual({
      label: 'Hold',
      tone: 'warning',
      step: 2,
      mean: 2.97674,
      analystCount: 33,
    });
    expect(describeRecommendation({ key: 'strong_buy' })).toMatchObject({ label: 'Strong Buy', tone: 'success', step: 0 });
    expect(describeRecommendation({ key: 'strong_sell' })).toMatchObject({ label: 'Strong Sell', step: 4 }); // on the Sell step
    expect(describeRecommendation({ key: 'underperform' })).toMatchObject({ tone: 'error' });
  });

  it('title-cases an unknown key, coloured by the mean when there is one', () => {
    expect(describeRecommendation({ key: 'moderate_buy', mean: 2.1 })).toMatchObject({ label: 'Moderate Buy', tone: 'success', step: 1 });
    expect(describeRecommendation({ key: 'outperform' })).toEqual({ label: 'Outperform', tone: 'default' }); // no step
  });

  it('derives the label from the mean when no key was sent', () => {
    expect(describeRecommendation({ mean: 4.2, analystCount: 5 })).toEqual({
      label: 'Underperform',
      tone: 'error',
      step: 3,
      mean: 4.2,
      analystCount: 5,
    });
  });

  it('is nothing without a key or a mean (a bare count is no consensus)', () => {
    expect(describeRecommendation(undefined)).toBeUndefined();
    expect(describeRecommendation({ analystCount: 12 })).toBeUndefined();
  });
});

describe('rangePosition / percentFrom', () => {
  it('places a value within a range, clamped; the middle of an empty range', () => {
    expect(rangePosition(58, 36, 80)).toBe(0.5);
    expect(rangePosition(10, 36, 80)).toBe(0);
    expect(rangePosition(99, 36, 80)).toBe(1);
    expect(rangePosition(5, 5, 5)).toBe(0.5);
  });

  it('measures the distance from a price in percent, only from a positive price', () => {
    expect(percentFrom(50, 60)).toBe(20);
    expect(percentFrom(50, 40)).toBe(-20);
    expect(percentFrom(0, 40)).toBeUndefined();
    expect(percentFrom(undefined, 40)).toBeUndefined();
    expect(percentFrom(50, undefined)).toBeUndefined();
  });
});

describe('describePriceTarget', () => {
  it('compares the mean target with the latest full-day price', () => {
    const view = describePriceTarget(pypl, PYPL_DETAILS)!;
    expect(view).toMatchObject({ low: 36, high: 80, mean: 57.31364, median: 58, price: 51.2, currency: 'USD' });
    expect(view.upsidePercent).toBeCloseTo(11.94, 2);
  });

  it('does not compare across currencies (no bogus upside)', () => {
    const view = describePriceTarget({ ...pypl, currency: 'EUR' }, PYPL_DETAILS)!;
    expect(view.price).toBeUndefined();
    expect(view.upsidePercent).toBeUndefined();
    expect(view.currency).toBe('EUR');
  });

  it('works without details or a price, and is nothing without targets', () => {
    expect(describePriceTarget(pypl)).toMatchObject({ mean: 57.31364, price: undefined, upsidePercent: undefined });
    expect(describePriceTarget({ symbol: 'X' }, PYPL_DETAILS)).toBeUndefined();
  });
});

describe('describeFinancialHealth', () => {
  it('nets cash against debt and turns fractions into percentages', () => {
    const view = describeFinancialHealth(pypl)!;
    expect(view).toMatchObject({
      totalCash: 10279999488,
      totalDebt: 14250999808,
      netCash: 10279999488 - 14250999808,
      revenueGrowthPercent: 2,
      currency: 'USD',
    });
    expect(view.profitMarginPercent).toBeCloseTo(13.783, 6);
  });

  it('has no net figure unless both sides are known; amounts are in the financial currency', () => {
    const view = describeFinancialHealth({ symbol: 'X', currency: 'USD', financialCurrency: 'TWD', financialHealth: { totalCash: 1 } })!;
    expect(view.netCash).toBeUndefined();
    expect(view.currency).toBe('TWD');
  });
});

describe('describeInsights / hasCoverage', () => {
  it('derives every section at once', () => {
    const view = describeInsights(pypl, PYPL_DETAILS);
    expect(view.symbol).toBe('PYPL');
    expect(view.asOf).toBe('2026-11-14T15:00:55Z');
    expect(view.rating?.label).toBe('Hold');
    expect(view.target?.mean).toBe(57.31364);
    expect(view.health?.netCash).toBeLessThan(0);
    expect(hasCoverage(view)).toBe(true);
  });

  it('passes the mock marker through', () => {
    expect(describeInsights({ ...pypl, synthetic: true }).synthetic).toBe(true);
    expect(describeInsights(pypl)).not.toHaveProperty('synthetic');
  });

  it('reports no coverage for a snapshot without sections', () => {
    expect(hasCoverage(describeInsights({ symbol: 'SPY', asOf: '2026-11-14T15:00:55Z' }))).toBe(false);
  });
});
