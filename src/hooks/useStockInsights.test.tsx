import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LiveApiError, SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import type { StockService } from '../services/stockService.ts';
import type { StockInsights } from '../types/insights.ts';
import { useStockInsights } from './useStockInsights.ts';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const snapshot = (symbol: string): StockInsights => ({ symbol, recommendation: { key: 'buy' } });

function service(insights: StockService['insights']): StockService {
  return { lookup: vi.fn(), performance: vi.fn(), history: vi.fn(), insights: vi.fn(insights) };
}

describe('useStockInsights', () => {
  it('goes idle → loading → loaded, remembering the symbol and source', async () => {
    const d = deferred<StockInsights>();
    const svc = service(() => d.promise);
    const { result } = renderHook(() => useStockInsights(svc));
    expect(result.current).toMatchObject({ status: 'idle', data: null, error: null, symbol: null, source: null });

    act(() => {
      void result.current.fetch(' pypl ', 'api');
    });
    expect(result.current).toMatchObject({ status: 'loading', symbol: 'PYPL', source: 'api', data: null });
    expect(svc.insights).toHaveBeenCalledWith('PYPL', 'api');

    await act(async () => {
      d.resolve(snapshot('PYPL'));
      await d.promise;
    });
    expect(result.current).toMatchObject({ status: 'loaded', symbol: 'PYPL', source: 'api', error: null });
    expect(result.current.data).toEqual(snapshot('PYPL'));
  });

  it('calls a symbol the source has no insights for "unavailable", not failed', async () => {
    const svc = service(async (symbol) => {
      throw new SymbolNotFoundError(symbol, { source: 'the offline data' });
    });
    const { result } = renderHook(() => useStockInsights(svc));
    await act(() => result.current.fetch('GOOG', 'local'));
    expect(result.current).toMatchObject({ status: 'unavailable', symbol: 'GOOG', source: 'local', data: null });
  });

  it('calls anything else "failed", with a presentable error', async () => {
    const svc = service(async () => {
      throw new LiveApiError('timeout', 'The live API timed out for PYPL.');
    });
    const { result } = renderHook(() => useStockInsights(svc));
    await act(() => result.current.fetch('PYPL', 'api'));
    expect(result.current.status).toBe('failed');
    expect(result.current.error).toMatchObject({ title: 'Live API timed out' });
  });

  it('retry repeats the last request with the same symbol and source', async () => {
    let calls = 0;
    const svc = service(async (symbol) => {
      if (++calls === 1) throw new LiveApiError('unreachable', 'down');
      return snapshot(symbol);
    });
    const { result } = renderHook(() => useStockInsights(svc));
    await act(() => result.current.fetch('PYPL', 'local'));
    expect(result.current.status).toBe('failed');

    await act(async () => result.current.retry());
    expect(svc.insights).toHaveBeenLastCalledWith('PYPL', 'local');
    expect(result.current.status).toBe('loaded');
  });

  it('only the latest request may update state', async () => {
    const first = deferred<StockInsights>();
    const second = deferred<StockInsights>();
    const svc = service((symbol) => (symbol === 'AAPL' ? first.promise : second.promise));
    const { result } = renderHook(() => useStockInsights(svc));

    act(() => {
      void result.current.fetch('AAPL', 'api');
      void result.current.fetch('PYPL', 'api');
    });
    await act(async () => {
      second.resolve(snapshot('PYPL'));
      first.resolve(snapshot('AAPL')); // arrives late: ignored
      await Promise.all([first.promise, second.promise]);
    });
    expect(result.current.data?.symbol).toBe('PYPL');
  });

  it('reset returns to idle and drops a request in flight; retry then does nothing', async () => {
    const d = deferred<StockInsights>();
    const svc = service(() => d.promise);
    const { result } = renderHook(() => useStockInsights(svc));

    act(() => {
      void result.current.fetch('PYPL', 'api');
    });
    act(() => result.current.reset());
    await act(async () => {
      d.resolve(snapshot('PYPL'));
      await d.promise;
    });
    expect(result.current.status).toBe('idle');

    act(() => result.current.retry());
    expect(svc.insights).toHaveBeenCalledTimes(1);
  });
});
