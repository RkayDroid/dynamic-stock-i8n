import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import type { StockService } from '../services/stockService.ts';
import type { PastPerformance } from '../types/stock.ts';
import { useWatchlistQuotes, WATCHLIST_QUOTE_PERIOD } from './useWatchlistQuotes.ts';

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

const perf = (symbol: string): PastPerformance => ({
  symbol,
  period: 'DAY',
  interval: '1h',
  latestPrice: 1,
  changePercent: 1,
  points: [],
  high: { price: 1, occurredAt: 'a' },
  low: { price: 1, occurredAt: 'a' },
});

function service(over: Partial<StockService> = {}): StockService {
  return {
    lookup: vi.fn(async (symbol: string) => ({ symbol, details: { symbol } })),
    performance: vi.fn(async (symbol: string) => perf(symbol)),
    history: vi.fn(),
    insights: vi.fn(),
    ...over,
  };
}

const settle = () => act(async () => {});

describe('useWatchlistQuotes', () => {
  it('asks for every symbol’s details and latest session, in parallel, from the source', async () => {
    const svc = service();
    const symbols = ['AAPL', 'GOOG'];
    const { result } = renderHook(() => useWatchlistQuotes(svc, symbols, 'local'));
    expect(result.current).toEqual({ quotes: [undefined, undefined], loading: true });
    await settle();
    expect(result.current.loading).toBe(false);
    expect(result.current.quotes.map((q) => q?.performance?.symbol)).toEqual(['AAPL', 'GOOG']);
    expect(svc.performance).toHaveBeenCalledWith('GOOG', WATCHLIST_QUOTE_PERIOD, 'local', undefined);
    expect(WATCHLIST_QUOTE_PERIOD).toBe('DAY');
  });

  it('shows each symbol as it arrives, and a failure only on its own', async () => {
    const slow = deferred<PastPerformance>();
    const svc = service({
      performance: vi.fn((symbol: string) => {
        if (symbol === 'SLOW') return slow.promise;
        if (symbol === 'NOPE') return Promise.reject(new SymbolNotFoundError('NOPE', { source: 'x' }));
        return Promise.resolve(perf(symbol));
      }),
    });
    const symbols = ['SLOW', 'AAPL', 'NOPE'];
    const { result } = renderHook(() => useWatchlistQuotes(svc, symbols, 'api'));
    await settle();
    expect(result.current.quotes[0]).toBeUndefined();
    expect(result.current.quotes[1]?.performance?.symbol).toBe('AAPL');
    expect(result.current.quotes[2]?.error?.title).toBe('Symbol not found');
    expect(result.current.loading).toBe(true);

    await act(async () => slow.resolve(perf('SLOW')));
    expect(result.current.loading).toBe(false);
  });

  it('starts over for other symbols or another source, ignoring late answers for the old ones', async () => {
    const slow = deferred<PastPerformance>();
    const svc = service({ performance: vi.fn((symbol: string) => (symbol === 'OLD' ? slow.promise : Promise.resolve(perf(symbol)))) });
    const { result, rerender } = renderHook(({ symbols, source }) => useWatchlistQuotes(svc, symbols, source), {
      initialProps: { symbols: ['OLD'], source: 'api' as const },
    });
    rerender({ symbols: ['NEW'], source: 'api' });
    await settle();
    await act(async () => slow.resolve(perf('OLD')));
    expect(result.current.quotes.map((q) => q?.symbol)).toEqual(['NEW']);

    rerender({ symbols: ['NEW'], source: 'local' as 'api' });
    expect(result.current.quotes).toEqual([undefined]); // the other source's answer no longer counts
    await settle();
    expect(svc.performance).toHaveBeenLastCalledWith('NEW', 'DAY', 'local', undefined);
  });

  it('asks again only when the symbols really change, not for an equal new array', async () => {
    const svc = service();
    const { rerender } = renderHook(({ symbols }) => useWatchlistQuotes(svc, symbols, 'api'), { initialProps: { symbols: ['A'] } });
    await settle();
    rerender({ symbols: ['A'] });
    await settle();
    expect(svc.performance).toHaveBeenCalledTimes(1);
  });
});
