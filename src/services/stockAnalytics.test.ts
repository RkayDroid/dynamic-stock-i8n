import { describe, expect, it } from 'vitest';
import type { PriceRecord, PriceSeries } from '../types/stock.ts';
import {
  axisTickFormatter,
  buildTrendPoints,
  computeChangePercent,
  computeHighLow,
  computeTrend,
  formatAxisLabel,
  formatAxisTick,
  formatHourLabel,
  formatPointLabel,
  isBareDate,
  summarizePerformance,
} from './stockAnalytics.ts';

describe('computeTrend', () => {
  it.each([
    [5, undefined, 'neutral'],
    [5, 5, 'neutral'],
    [6, 5, 'up'],
    [4, 5, 'down'],
  ])('current=%s previous=%s → %s', (current, previous, expected) => {
    expect(computeTrend(current, previous)).toBe(expected);
  });
});

describe('computeChangePercent', () => {
  it('rounds to two decimals', () => {
    expect(computeChangePercent(275.2, 282.5)).toBe(2.65);
    expect(computeChangePercent(100, 90)).toBe(-10);
  });

  it('guards against division by zero', () => {
    expect(computeChangePercent(0, 10)).toBe(0);
  });
});

describe('isBareDate', () => {
  it('distinguishes bare dates from timestamps', () => {
    expect(isBareDate('2026-10-19')).toBe(true);
    expect(isBareDate('2026-10-22T09:30:00-04:00')).toBe(false);
    expect(isBareDate('2026-10-19T00:00:00Z')).toBe(false);
  });
});

describe('formatHourLabel', () => {
  it('formats with explicit locale and time zone', () => {
    expect(formatHourLabel('2026-10-21T15:00:00Z', { locale: 'en-US', timeZone: 'UTC' })).toBe(
      'Oct 21, 03:00 PM',
    );
  });

  it('honours the API offset when rendered in that zone', () => {
    expect(formatHourLabel('2026-10-22T09:30:00-04:00', { locale: 'en-US', timeZone: 'America/New_York' })).toBe(
      'Oct 22, 09:30 AM',
    );
  });
});

describe('formatPointLabel', () => {
  it('formats full timestamps like formatHourLabel', () => {
    expect(formatPointLabel('2026-10-21T15:00:00Z', { locale: 'en-US', timeZone: 'UTC' })).toBe('Oct 21, 03:00 PM');
  });

  it('formats bare dates as calendar dates, unaffected by the display time zone', () => {
    for (const timeZone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      expect(formatPointLabel('2026-10-19', { locale: 'en-US', timeZone })).toBe('Oct 19, 2026');
    }
  });
});

describe('formatAxisLabel', () => {
  const en = { locale: 'en-US', timeZone: 'UTC' } as const;

  it('drops the date on a DAY axis: every tick is the same session, only the time differs', () => {
    expect(formatAxisLabel('2026-10-21T15:00:00Z', 'DAY', en)).toBe('03:00 PM');
  });

  it('drops the year on the axes that stay within one', () => {
    expect(formatAxisLabel('2026-10-19', 'WEEK', en)).toBe('Oct 19');
    expect(formatAxisLabel('2026-10-19', 'MONTH', en)).toBe('Oct 19');
    expect(formatAxisLabel('2026-10-19', 'HALF_YEAR', en)).toBe('Oct 19');
  });

  it('keeps only the month on a YEAR axis', () => {
    expect(formatAxisLabel('2025-10-29', 'YEAR', en)).toBe('Oct');
  });

  it('shows the year alone on a FIVE_YEAR axis', () => {
    expect(formatAxisLabel('2021-10-29', 'FIVE_YEAR', en)).toBe('2021');
  });

  it('is always shorter than the full label it replaces', () => {
    for (const [date, period] of [
      ['2026-10-21T15:00:00Z', 'DAY'],
      ['2026-10-19', 'WEEK'],
      ['2026-10-19', 'MONTH'],
      ['2026-10-19', 'HALF_YEAR'],
      ['2025-10-29', 'YEAR'],
      ['2021-10-29', 'FIVE_YEAR'],
    ] as const) {
      expect(formatAxisLabel(date, period, en).length).toBeLessThan(formatPointLabel(date, en).length);
    }
  });

  it('reads bare dates as calendar dates, whatever the display time zone', () => {
    for (const timeZone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      expect(formatAxisLabel('2026-01-01', 'WEEK', { locale: 'en-US', timeZone })).toBe('Jan 1');
      expect(formatAxisLabel('2026-01-01', 'FIVE_YEAR', { locale: 'en-US', timeZone })).toBe('2026');
    }
  });

});

describe('formatAxisTick', () => {
  const en = { locale: 'en-US', timeZone: 'UTC' } as const;

  it('puts the year on the first tick, so the axis is self-contained', () => {
    expect(formatAxisTick('2026-10-22', 'WEEK', undefined, en)).toBe('Oct 22, 2026');
    expect(formatAxisTick('2025-10-29', 'YEAR', undefined, en)).toBe('Oct 2025');
  });

  it('leaves the year off a tick in the same year as the one before', () => {
    expect(formatAxisTick('2026-10-23', 'WEEK', '2026-10-22', en)).toBe('Oct 23');
    expect(formatAxisTick('2026-01-07', 'YEAR', '2026-01-01', en)).toBe('Jan');
  });

  it('puts the year back on the tick where it changes', () => {
    expect(formatAxisTick('2027-01-05', 'MONTH', '2026-12-29', en)).toBe('Jan 5, 2027');
    expect(formatAxisTick('2026-01-05', 'HALF_YEAR', '2025-11-24', en)).toBe('Jan 5, 2026');
    expect(formatAxisTick('2026-01-07', 'YEAR', '2025-11-12', en)).toBe('Jan 2026');
  });

  it('never adds a year where it is meaningless or already the label', () => {
    expect(formatAxisTick('2026-10-21T15:00:00Z', 'DAY', undefined, en)).toBe('03:00 PM');
    expect(formatAxisTick('2022-10-31', 'FIVE_YEAR', '2021-10-29', en)).toBe('2022');
  });

  it('axisTickFormatter binds the period', () => {
    const tick = axisTickFormatter('WEEK', en);
    expect(tick('2026-10-22', undefined)).toBe('Oct 22, 2026');
    expect(tick('2026-10-23', '2026-10-22')).toBe('Oct 23');
  });
});

/** A candle whose open/high/low are uninteresting; only `close` drives the trend points. */
const candle = (date: string, close: number, extra: Partial<PriceRecord> = {}): PriceRecord => ({
  date,
  open: close,
  high: close,
  low: close,
  close,
  ...extra,
});

describe('buildTrendPoints', () => {
  const records = [
    candle('2026-10-21T15:00:00Z', 10, { high: 99, low: 1 }),
    candle('2026-10-21T16:00:00Z', 12),
    candle('2026-10-21T17:00:00Z', 12),
    candle('2026-10-21T18:00:00Z', 9),
  ];

  it('labels each point, plots the close as price, carries open/high/low and trends on the close', () => {
    expect(buildTrendPoints(records, (d) => d)).toEqual([
      { date: '2026-10-21T15:00:00Z', label: '2026-10-21T15:00:00Z', open: 10, high: 99, low: 1, price: 10, trend: 'neutral' },
      { date: '2026-10-21T16:00:00Z', label: '2026-10-21T16:00:00Z', open: 12, high: 12, low: 12, price: 12, trend: 'up' },
      { date: '2026-10-21T17:00:00Z', label: '2026-10-21T17:00:00Z', open: 12, high: 12, low: 12, price: 12, trend: 'neutral' },
      { date: '2026-10-21T18:00:00Z', label: '2026-10-21T18:00:00Z', open: 9, high: 9, low: 9, price: 9, trend: 'down' },
    ]);
  });

  it('derives the trend from the close, not from the candle range', () => {
    // Close rises while the intraday high falls.
    const [, second] = buildTrendPoints([candle('d1', 10, { high: 50 }), candle('d2', 11, { high: 12 })], (d) => d);
    expect(second.trend).toBe('up');
  });

  it('uses the bare-date-aware formatter by default', () => {
    const [point] = buildTrendPoints([candle('2026-10-19', 1)]);
    expect(point.label).toMatch(/Oct 19, 2026/);
  });
});

describe('computeHighLow', () => {
  it('picks the highest high and lowest low across the candles, with the candle timestamps', () => {
    expect(
      computeHighLow([
        candle('2026-10-19', 275.2, { high: 276.0, low: 271.1 }),
        candle('2026-10-20', 274.8, { high: 275.5, low: 270.4 }),
        candle('2026-10-21', 282.5, { high: 283.1, low: 274.0 }),
      ]),
    ).toEqual({
      high: { price: 283.1, occurredAt: '2026-10-21' },
      low: { price: 270.4, occurredAt: '2026-10-20' },
    });
  });

  it('is based on the candle extremes, not the closes', () => {
    // The day with the highest close is not the day with the highest trade.
    const { high, low } = computeHighLow([
      candle('2026-10-19', 100, { high: 130, low: 90 }),
      candle('2026-10-20', 120, { high: 121, low: 80 }),
    ]);
    expect(high).toEqual({ price: 130, occurredAt: '2026-10-19' });
    expect(low).toEqual({ price: 80, occurredAt: '2026-10-20' });
  });

  it('resolves ties in favour of the earliest candle', () => {
    const { high, low } = computeHighLow([
      candle('2026-10-19', 1, { high: 5, low: 1 }),
      candle('2026-10-20', 1, { high: 5, low: 1 }),
    ]);
    expect(high.occurredAt).toBe('2026-10-19');
    expect(low.occurredAt).toBe('2026-10-19');
  });

  it('handles a single candle', () => {
    expect(computeHighLow([candle('2026-10-19', 3, { high: 4, low: 2 })])).toEqual({
      high: { price: 4, occurredAt: '2026-10-19' },
      low: { price: 2, occurredAt: '2026-10-19' },
    });
  });

  it('rejects an empty list', () => {
    expect(() => computeHighLow([])).toThrow(/empty series/);
  });
});

describe('the candle timestamp on the view model', () => {
  it('rides along on every point, beside the formatted label, for the chart to label its axis from', () => {
    const points = summarizePerformance({
      symbol: 'AAPL',
      period: 'FIVE_YEAR',
      interval: '1mo',
      records: [candle('2021-10-29', 10), candle('2022-10-31', 11)],
    }).points;
    expect(points.map((p) => p.date)).toEqual(['2021-10-29', '2022-10-31']);
    expect(points.map((p) => p.label)).toEqual(['Oct 29, 2021', 'Oct 31, 2022']);
  });
});

describe('summarizePerformance', () => {
  const series: PriceSeries = {
    symbol: 'V',
    period: 'WEEK',
    interval: '1d',
    records: [
      candle('2026-10-19', 275.2, { high: 276.0, low: 271.1 }),
      candle('2026-10-20', 274.8, { high: 275.5, low: 270.4 }),
      candle('2026-10-21', 282.5, { high: 283.1, low: 274.0 }),
    ],
  };

  it('turns the series into the view model, deriving the high/low from the candles', () => {
    const perf = summarizePerformance(series, (d) => d);
    expect(perf).toMatchObject({
      symbol: 'V',
      period: 'WEEK',
      interval: '1d',
      latestPrice: 282.5,
      changePercent: 2.65,
      high: { price: 283.1, occurredAt: '2026-10-21' },
      low: { price: 270.4, occurredAt: '2026-10-20' },
    });
    expect(perf.points.map((p) => p.price)).toEqual([275.2, 274.8, 282.5]);
    expect(perf.points.map((p) => p.trend)).toEqual(['neutral', 'down', 'up']);
    expect(perf.points[0].label).toBe('2026-10-19');
  });

  it('marks the view model synthetic only when the series is', () => {
    expect(summarizePerformance(series)).not.toHaveProperty('synthetic');
    expect(summarizePerformance({ ...series, synthetic: true }).synthetic).toBe(true);
  });

  it('carries the reference date and window through when present, and omits them otherwise', () => {
    expect(summarizePerformance(series)).not.toHaveProperty('referenceDate');
    const anchored = summarizePerformance({ ...series, referenceDate: '2026-10-21', window: { start: '2026-10-19', end: '2026-10-21' } });
    expect(anchored).toMatchObject({ referenceDate: '2026-10-21', window: { start: '2026-10-19', end: '2026-10-21' } });
  });

  it('rejects an empty series', () => {
    expect(() => summarizePerformance({ ...series, records: [] })).toThrow(/No price history available for V/);
  });
});
