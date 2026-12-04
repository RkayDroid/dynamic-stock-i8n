import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import type { StockService } from '../services/stockService.ts';
import type { PriceSeries, StockData } from '../types/stock.ts';
import { addCalendarDays } from '../utils/date.ts';
import { usePatternLookup } from './usePatternLookup.ts';

const series = (referenceDate: string, closes: number[], synthetic = false): PriceSeries => ({
  symbol: 'AAPL',
  period: 'WEEK',
  interval: '1d',
  referenceDate,
  window: { start: `${referenceDate}-start`, end: referenceDate },
  ...(synthetic ? { synthetic } : {}),
  // One candle a day, ending on the reference date.
  records: closes.map((close, i) => ({ date: addCalendarDays(referenceDate, i - closes.length + 1), open: close, high: close, low: close, close })),
});

/** The week ending on `referenceDate`, which holds the fixture's candles. */
const win = (referenceDate: string) => ({ start: addCalendarDays(referenceDate, -4), end: referenceDate });

const stock = (symbol: string): StockData => ({ symbol, details: { symbol, displayName: `${symbol} Inc`, currency: 'USD' } });

function service({ failingDates = [] as string[], unknownSymbol = false } = {}): StockService {
  return {
    lookup: vi.fn(async (symbol) => {
      if (unknownSymbol) throw new SymbolNotFoundError(symbol, { source: 'the offline data' });
      return stock(symbol);
    }),
    performance: vi.fn(),
    history: vi.fn(async (_symbol, _period, _source, referenceDate) => {
      if (referenceDate && failingDates.includes(referenceDate)) throw new Error(`no data for ${referenceDate}`);
      return series(referenceDate!, referenceDate === '2025-10-10' ? [100, 110] : [50, 45], referenceDate === '2024-06-14');
    }),
    insights: vi.fn(),
  };
}

const instant = { minLoadingMs: 0 };

describe('usePatternLookup', () => {
  it('starts idle, then fetches the details once and one aligned window per date, in pick order', async () => {
    const svc = service();
    const { result } = renderHook(() => usePatternLookup(svc, instant));
    expect(result.current).toMatchObject({ details: null, period: null, results: null, loading: false, pendingPeriod: null, error: null });

    act(() => {
      void result.current.find('AAPL', [win('2025-10-10'), win('2024-06-14')], 'WEEK', 'local');
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.pendingPeriod).toBe('WEEK');

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.details?.displayName).toBe('AAPL Inc');
    expect(result.current.period).toBe('WEEK');
    expect(result.current.results?.map((r) => r.referenceDate)).toEqual(['2025-10-10', '2024-06-14']);
    expect(result.current.results?.[0].window).toEqual(win('2025-10-10'));
    expect(result.current.results?.[0].series).toMatchObject({ referenceDate: '2025-10-10', window: win('2025-10-10'), changePercent: 10, synthetic: false });
    expect(result.current.results?.[0].series?.points.map((p) => p.price)).toEqual([100, 110]);
    expect(result.current.results?.[1].series).toMatchObject({ referenceDate: '2024-06-14', changePercent: -10, synthetic: true });
    expect(svc.lookup).toHaveBeenCalledTimes(1);
    expect(svc.lookup).toHaveBeenCalledWith('AAPL', 'local');
    expect(svc.history).toHaveBeenCalledTimes(2);
    expect(svc.history).toHaveBeenCalledWith('AAPL', 'WEEK', 'local', '2024-06-14');
  });

  it('keeps a failing date as its own error without losing the others', async () => {
    const { result } = renderHook(() => usePatternLookup(service({ failingDates: ['2024-06-14'] }), instant));
    await act(() => result.current.find('AAPL', [win('2025-10-10'), win('2024-06-14')], 'WEEK', 'local'));
    expect(result.current.error).toBeNull();
    expect(result.current.results?.[0].series).toBeDefined();
    expect(result.current.results?.[1]).toMatchObject({ referenceDate: '2024-06-14', error: { message: 'no data for 2024-06-14' } });
    expect(result.current.results?.[1].series).toBeUndefined();
  });

  it('clips the candles to the window and reports a window the API left empty as that window\'s error', async () => {
    const { result } = renderHook(() => usePatternLookup(service(), instant));
    // Candles land on the 9th and 10th; a window of the 10th alone keeps one. The second window asks for a
    // reference date whose candles (the 1st and 2nd) fall before it, so nothing is left.
    await act(() =>
      result.current.find('AAPL', [{ start: '2025-10-10', end: '2025-10-10' }, { start: '2026-02-03', end: '2026-02-02' }], 'DAY', 'local'),
    );
    expect(result.current.results?.[0].series?.points).toHaveLength(1);
    expect(result.current.results?.[0].series?.window).toEqual({ start: '2025-10-10', end: '2025-10-10' });
    expect(result.current.results?.[1].error?.message).toBe('No price data between 2026-02-03 and 2026-02-02.');
  });

  it('fails as a whole when the symbol itself is unknown', async () => {
    const { result } = renderHook(() => usePatternLookup(service({ unknownSymbol: true }), instant));
    await act(() => result.current.find('NOPE', [win('2025-10-10')], 'WEEK', 'api'));
    expect(result.current).toMatchObject({ results: null, details: null, loading: false, error: { title: 'Symbol not found' } });
  });

  it('reset clears results and ignores a request still in flight', async () => {
    let release!: () => void;
    const svc: StockService = {
      lookup: async (symbol) => stock(symbol),
      performance: vi.fn(),
      history: () => new Promise((resolve) => (release = () => resolve(series('2025-10-10', [1, 2])))),
      insights: vi.fn(),
    };
    const { result } = renderHook(() => usePatternLookup(svc, instant));
    act(() => {
      void result.current.find('AAPL', [win('2025-10-10')], 'DAY', 'local');
    });
    act(() => result.current.reset());
    expect(result.current).toMatchObject({ results: null, loading: false });
    await act(async () => release());
    expect(result.current.results).toBeNull();
  });

  it('only the most recent request updates state', async () => {
    const releases: Array<() => void> = [];
    const svc: StockService = {
      lookup: async (symbol) => stock(symbol),
      performance: vi.fn(),
      history: (_s, _p, _src, date) => new Promise((resolve) => releases.push(() => resolve(series(date!, [1, 2])))),
      insights: vi.fn(),
    };
    const { result } = renderHook(() => usePatternLookup(svc, instant));
    act(() => {
      void result.current.find('AAPL', [win('2025-10-10')], 'DAY', 'local');
      void result.current.find('AAPL', [win('2026-02-02')], 'DAY', 'local');
    });
    await act(async () => releases[0]());
    expect(result.current.results).toBeNull();
    await act(async () => releases[1]());
    expect(result.current.results?.[0].referenceDate).toBe('2026-02-02');
  });
});
