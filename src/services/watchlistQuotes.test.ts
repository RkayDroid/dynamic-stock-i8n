import { describe, expect, it } from 'vitest';
import type { PastPerformance } from '../types/stock.ts';
import { describeWatchlistStocks } from './watchlistQuotes.ts';

function session(open: number, close: number, changePercent: number, extra: Partial<PastPerformance> = {}): PastPerformance {
  const point = (price: number) => ({ label: 'x', open: price, high: 12, low: 8, price, trend: 'neutral' as const });
  return {
    symbol: 'S',
    period: 'DAY',
    interval: '1h',
    latestPrice: close,
    changePercent,
    points: [point(open), point(close)],
    high: { price: 12, occurredAt: 'a' },
    low: { price: 8, occurredAt: 'b' },
    ...extra,
  };
}

describe('describeWatchlistStocks', () => {
  it('gives each stock its place, the session’s move and range, its name and venue', () => {
    const [view] = describeWatchlistStocks([
      { symbol: 'AAPL', details: { symbol: 'AAPL', longName: 'Apple Inc.', displayName: 'Apple', exchange: 'NMS', currency: 'EUR' }, performance: session(10, 11, 10) },
    ]);
    expect(view).toEqual({
      position: 1,
      symbol: 'AAPL',
      name: 'Apple Inc.',
      currency: 'EUR',
      price: 11,
      change: 1,
      changePercent: 10,
      direction: 'up',
      share: 1,
      dayLow: 8,
      dayHigh: 12,
      venue: { code: 'NMS', label: 'NASDAQ', otc: false, known: true },
      synthetic: false,
    });
  });

  it('sizes bars against the list’s biggest move, either way, and keeps the place of stocks without prices', () => {
    const views = describeWatchlistStocks([
      { symbol: 'A', performance: session(10, 9, -4) },
      { symbol: 'B' },
      { symbol: 'C', performance: session(10, 10.2, 2, { synthetic: true }) },
    ]);
    expect(views[1]).toBeNull();
    expect(views[0]).toMatchObject({ position: 1, direction: 'down', share: 1, currency: 'USD' });
    expect(views[0]).not.toHaveProperty('name');
    expect(views[0]).not.toHaveProperty('venue');
    expect(views[2]).toMatchObject({ position: 3, share: 0.5, synthetic: true });
  });

  it('falls back to the display name, and handles a flat list', () => {
    const [view] = describeWatchlistStocks([{ symbol: 'M', details: { symbol: 'M', displayName: 'Meta' }, performance: session(5, 5, 0) }]);
    expect(view).toMatchObject({ name: 'Meta', direction: 'flat', share: 0, change: 0 });
  });
});
