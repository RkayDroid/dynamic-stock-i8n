import { describe, expect, it } from 'vitest';
import { computeHighLow } from '../../services/stockAnalytics.ts';
import { PERFORMANCE_PERIODS } from '../../types/performance.ts';
import { parsePriceSeries } from '../priceSeries.ts';
import {
  createRandom,
  generateSyntheticHistoric,
  hashSeed,
  lastTradingDay,
  SYNTHETIC_INTERVALS,
  SYNTHETIC_NOTE,
  syntheticCandleDates,
  syntheticLevel,
  syntheticWindow,
  usEasternOffset,
} from './syntheticHistoric.ts';

const PERIODS = PERFORMANCE_PERIODS.map((p) => p.value);
const aapl = { basePrice: 343.83 };

describe('trading calendar', () => {
  it('lastTradingDay keeps weekdays and moves weekends back to Friday', () => {
    expect(lastTradingDay('2025-10-10')).toBe('2025-10-10'); // Friday
    expect(lastTradingDay('2025-10-11')).toBe('2025-10-10'); // Saturday
    expect(lastTradingDay('2025-10-12')).toBe('2025-10-10'); // Sunday
    expect(lastTradingDay('2026-02-02')).toBe('2026-02-02'); // Monday
  });

  it('usEasternOffset is -04:00 in daylight-saving time and -05:00 otherwise', () => {
    expect(usEasternOffset('2026-10-28')).toBe('-04:00');
    expect(usEasternOffset('2026-02-02')).toBe('-05:00');
    expect(usEasternOffset('2026-03-08')).toBe('-04:00'); // DST starts (second Sunday of March)
    expect(usEasternOffset('2026-03-07')).toBe('-05:00');
    expect(usEasternOffset('2026-11-01')).toBe('-05:00'); // DST ends (first Sunday of November)
    expect(usEasternOffset('2026-10-31')).toBe('-04:00');
  });
});

describe('syntheticCandleDates / syntheticWindow', () => {
  it('DAY: seven hourly exchange-time candles on the last trading day', () => {
    const dates = syntheticCandleDates('DAY', '2025-10-10');
    expect(dates).toHaveLength(7);
    expect(dates[0]).toBe('2025-10-10T09:30:00-04:00');
    expect(dates[6]).toBe('2025-10-10T15:30:00-04:00');
    expect(syntheticWindow('DAY', '2025-10-10')).toEqual({ start: '2025-10-10', end: '2025-10-10' });
    // A weekend reference date serves the Friday before it, the window still ending on the date asked for.
    expect(syntheticCandleDates('DAY', '2025-10-12')[0]).toBe('2025-10-10T09:30:00-04:00');
    expect(syntheticWindow('DAY', '2025-10-12')).toEqual({ start: '2025-10-10', end: '2025-10-12' });
  });

  it('WEEK: the five trading days ending on the date, as the captures have it', () => {
    expect(syntheticCandleDates('WEEK', '2025-10-10')).toEqual([
      '2025-10-06',
      '2025-10-07',
      '2025-10-08',
      '2025-10-09',
      '2025-10-10',
    ]);
    expect(syntheticCandleDates('WEEK', '2026-02-02')).toEqual([
      '2026-01-27',
      '2026-01-28',
      '2026-01-29',
      '2026-01-30',
      '2026-02-02',
    ]);
    expect(syntheticWindow('WEEK', '2026-02-02')).toEqual({ start: '2026-01-27', end: '2026-02-02' });
  });

  it('MONTH: the trading days of the month up to the date', () => {
    const dates = syntheticCandleDates('MONTH', '2025-10-10');
    expect(dates[0]).toBe('2025-09-11');
    expect(dates[dates.length - 1]).toBe('2025-10-10');
    expect(dates).toHaveLength(22);
    expect(syntheticWindow('MONTH', '2025-10-10')).toEqual({ start: '2025-09-11', end: '2025-10-10' });
  });

  it('HALF_YEAR and YEAR: two-weekly candles ending on the date; FIVE_YEAR: monthly', () => {
    const half = syntheticCandleDates('HALF_YEAR', '2025-10-10');
    expect(half).toHaveLength(13);
    expect(half[12]).toBe('2025-10-10');
    expect(half[11]).toBe('2025-09-26');
    expect(syntheticWindow('HALF_YEAR', '2025-10-10')).toEqual({ start: '2025-04-10', end: '2025-10-10' });

    const year = syntheticCandleDates('YEAR', '2025-10-10');
    expect(year).toHaveLength(27);
    expect(year[0]).toBe('2024-10-11');
    expect(syntheticWindow('YEAR', '2025-10-10')).toEqual({ start: '2024-10-10', end: '2025-10-10' });

    const five = syntheticCandleDates('FIVE_YEAR', '2025-10-10');
    expect(five).toHaveLength(61);
    expect(five[0]).toBe('2020-10-10');
    expect(five[60]).toBe('2025-10-10');
    expect(syntheticWindow('FIVE_YEAR', '2025-10-10')).toEqual({ start: '2020-10-10', end: '2025-10-10' });
  });

  it.each(PERIODS)('%s candle dates are strictly increasing', (period) => {
    const dates = syntheticCandleDates(period, '2026-06-15');
    for (let i = 1; i < dates.length; i++) expect(dates[i] > dates[i - 1]).toBe(true);
  });
});

describe('deterministic randomness', () => {
  it('hashSeed and createRandom are stable and spread', () => {
    expect(hashSeed('AAPL|WEEK|2025-10-10')).toBe(hashSeed('AAPL|WEEK|2025-10-10'));
    expect(hashSeed('AAPL|WEEK|2025-10-10')).not.toBe(hashSeed('AAPL|WEEK|2025-10-11'));
    const a = createRandom(42);
    const b = createRandom(42);
    const draws = Array.from({ length: 5 }, () => a());
    expect(draws).toEqual(Array.from({ length: 5 }, () => b()));
    for (const d of draws) {
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(1);
    }
    expect(new Set(draws).size).toBe(5);
  });

  it('the level drifts from the base price with time and wobbles per symbol and date', () => {
    const atCapture = syntheticLevel('AAPL', '2026-10-28', aapl);
    expect(atCapture).toBeGreaterThan(343.83 * 0.9);
    expect(atCapture).toBeLessThan(343.83 * 1.1);
    const aYearEarlier = syntheticLevel('AAPL', '2025-10-28', aapl);
    expect(aYearEarlier).toBeLessThan(343.83 * 1.1 * Math.exp(-0.08));
    expect(syntheticLevel('AAPL', '2025-10-10', aapl)).toBe(syntheticLevel('AAPL', '2025-10-10', aapl));
    expect(syntheticLevel('AAPL', '2025-10-10', aapl)).not.toBe(syntheticLevel('GOOG', '2025-10-10', aapl));
  });
});

describe('generateSyntheticHistoric', () => {
  it('is marked synthetic and keyed by the reference date, like a live referenceDate response', () => {
    const payload = generateSyntheticHistoric('AAPL', 'WEEK', '2025-06-13', aapl);
    expect(payload).toMatchObject({
      ticker: 'AAPL',
      symbol: 'AAPL',
      period: 'WEEK',
      interval: '1d',
      synthetic: true,
      note: SYNTHETIC_NOTE,
    });
    expect(Object.keys(payload.results)).toEqual(['2025-06-13']);
    const window = payload.results['2025-06-13'];
    expect(window.window).toEqual({ start: '2025-06-09', end: '2025-06-13' });
    expect(window.count).toBe(5);
    expect(window.data.map((c) => c.datetime)).toEqual(['2025-06-09', '2025-06-10', '2025-06-11', '2025-06-12', '2025-06-13']);
  });

  it('is deterministic: the same inputs give the same candles, other inputs differ', () => {
    const a = generateSyntheticHistoric('AAPL', 'MONTH', '2025-06-13', aapl);
    const b = generateSyntheticHistoric('AAPL', 'MONTH', '2025-06-13', aapl);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const otherDate = generateSyntheticHistoric('AAPL', 'MONTH', '2025-06-12', aapl);
    expect(otherDate.results['2025-06-12'].data[0].close).not.toBe(a.results['2025-06-13'].data[0].close);
    const otherSymbol = generateSyntheticHistoric('GOOG', 'MONTH', '2025-06-13', aapl);
    expect(otherSymbol.results['2025-06-13'].data[0].close).not.toBe(a.results['2025-06-13'].data[0].close);
  });

  it.each(PERIODS)('%s parses under the live contract for its reference date and holds sane candles', (period) => {
    const payload = generateSyntheticHistoric('AAPL', period, '2025-06-13', aapl);
    const series = parsePriceSeries(payload, { symbol: 'AAPL', period, referenceDate: '2025-06-13' });
    expect(series.synthetic).toBe(true);
    expect(series.interval).toBe(SYNTHETIC_INTERVALS[period]);
    expect(series.referenceDate).toBe('2025-06-13');
    expect(series.window?.end).toBe('2025-06-13');
    expect(series.records.length).toBeGreaterThan(1);
    expect(series.records[series.records.length - 1].date.slice(0, 10)).toBe('2025-06-13');
    for (const candle of series.records) {
      expect(candle.low).toBeLessThanOrEqual(Math.min(candle.open, candle.close));
      expect(candle.high).toBeGreaterThanOrEqual(Math.max(candle.open, candle.close));
      expect(candle.low).toBeGreaterThan(0);
      // Two decimals, like the captured prices.
      for (const v of [candle.open, candle.high, candle.low, candle.close]) expect(Math.round(v * 100) / 100).toBe(v);
    }
    const { high, low } = computeHighLow(series.records);
    expect(low.price).toBeLessThanOrEqual(high.price);
  });

  it('each candle opens where the previous one closed, and ends near the symbol level', () => {
    const { data } = generateSyntheticHistoric('AAPL', 'WEEK', '2026-10-28', aapl).results['2026-10-28'];
    for (let i = 1; i < data.length; i++) expect(data[i].open).toBe(data[i - 1].close);
    const last = data[data.length - 1].close;
    expect(last).toBeGreaterThan(343.83 * 0.9);
    expect(last).toBeLessThan(343.83 * 1.1);
  });

  it('keeps prices plausible for a six-figure symbol too', () => {
    const { data } = generateSyntheticHistoric('BRK.A', 'YEAR', '2024-03-15', { basePrice: 811947 }).results['2024-03-15'];
    for (const c of data) {
      expect(c.close).toBeGreaterThan(811947 * 0.4);
      expect(c.close).toBeLessThan(811947 * 1.6);
    }
  });

  it('refuses a missing or non-positive base price', () => {
    expect(() => generateSyntheticHistoric('AAPL', 'DAY', '2025-06-13', { basePrice: 0 })).toThrow(
      'Cannot generate synthetic prices for AAPL without a positive base price.',
    );
    expect(() => generateSyntheticHistoric('AAPL', 'DAY', '2025-06-13', { basePrice: NaN })).toThrow();
  });
});
