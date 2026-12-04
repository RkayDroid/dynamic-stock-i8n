import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SectorNotFoundError, type SectorProvider } from '../data/providers/SectorProvider.ts';
import { LiveApiError } from '../data/providers/StockProvider.ts';
import { DEFAULT_TOP_PERFORMERS_QUERY, type Sector, type SectorTopPerformers, type TopPerformersQuery } from '../types/sector.ts';
import { useSectors } from './useSectors.ts';
import { useTopPerformers } from './useTopPerformers.ts';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const SECTORS: Sector[] = [
  { key: 'energy', name: 'Energy' },
  { key: 'technology', name: 'Technology' },
];
const TODAY = DEFAULT_TOP_PERFORMERS_QUERY;
const LAST_YEAR: TopPerformersQuery = { period: 'last-year', market: 'mid-large' };
const LARGE: TopPerformersQuery = { period: 'today', market: 'large' };

const rankingOf = (key: string, { period, market }: TopPerformersQuery = TODAY): SectorTopPerformers => ({
  sector: { key, name: key },
  period,
  market,
  rankedBy: period === 'last-year' ? 'fiftyTwoWeekChangePercent' : 'changePercent',
  performers: [{ rank: 1, symbol: `${key.toUpperCase()}1`, price: 1, changePercent: 1, fiftyTwoWeekChangePercent: 10 }],
});

function provider(over: Partial<SectorProvider> = {}): SectorProvider {
  return {
    getSectors: vi.fn(async () => SECTORS),
    getTopPerformers: vi.fn(async (key: string, query: TopPerformersQuery) => rankingOf(key, query)),
    ...over,
  };
}

/** Lets pending promise callbacks (and the state updates they make) run. */
const settle = () => act(async () => {});

describe('useSectors', () => {
  it('loads the list on mount: loading → loaded', async () => {
    const p = provider();
    const { result } = renderHook(() => useSectors(p));
    expect(result.current).toMatchObject({ status: 'loading', sectors: [] });
    await settle();
    expect(result.current).toMatchObject({ status: 'loaded', sectors: SECTORS, error: null });
    expect(p.getSectors).toHaveBeenCalledTimes(1);
  });

  it('reports a failure and asks again on retry', async () => {
    const getSectors = vi.fn<SectorProvider['getSectors']>().mockRejectedValueOnce(new LiveApiError('timeout', 'slow')).mockResolvedValue(SECTORS);
    const p = provider({ getSectors }); // stable, as App's memoised providers are
    const { result } = renderHook(() => useSectors(p));
    await settle();
    expect(result.current.status).toBe('failed');
    expect(result.current.error?.title).toBe('Live API timed out');

    act(() => result.current.retry());
    expect(result.current.status).toBe('loading');
    await settle();
    expect(result.current).toMatchObject({ status: 'loaded', sectors: SECTORS });
  });

  it('starts over for a new provider and ignores the old one’s late answer', async () => {
    const slow = deferred<Sector[]>();
    const first = provider({ getSectors: () => slow.promise });
    const second = provider({ getSectors: async () => [SECTORS[1]] });
    const { result, rerender } = renderHook(({ p }) => useSectors(p), { initialProps: { p: first } });

    rerender({ p: second });
    await settle();
    expect(result.current.sectors).toEqual([SECTORS[1]]);

    await act(async () => slow.resolve(SECTORS));
    expect(result.current.sectors).toEqual([SECTORS[1]]);
  });
});

describe('useTopPerformers', () => {
  it('asks for nothing without a sector', () => {
    const p = provider();
    const { result } = renderHook(() => useTopPerformers(p, null, TODAY));
    expect(result.current).toMatchObject({ status: 'idle', sectorKey: null, data: null });
    expect(p.getTopPerformers).not.toHaveBeenCalled();
  });

  it('loads the sector’s ranking: loading → loaded', async () => {
    const p = provider();
    const { result } = renderHook(() => useTopPerformers(p, 'technology', TODAY));
    expect(result.current).toMatchObject({ status: 'loading', sectorKey: 'technology', data: null });
    await settle();
    expect(result.current).toMatchObject({ status: 'loaded', sectorKey: 'technology', data: rankingOf('technology') });
  });

  it('never shows a slow answer under a sector picked after it', async () => {
    const slow = deferred<SectorTopPerformers>();
    const p = provider({
      getTopPerformers: vi.fn((key: string) => (key === 'technology' ? slow.promise : Promise.resolve(rankingOf(key)))),
    });
    const { result, rerender } = renderHook(({ key }) => useTopPerformers(p, key, TODAY), { initialProps: { key: 'technology' } });

    rerender({ key: 'energy' });
    await settle();
    expect(result.current).toMatchObject({ status: 'loaded', sectorKey: 'energy', data: rankingOf('energy') });

    await act(async () => slow.resolve(rankingOf('technology')));
    expect(result.current).toMatchObject({ sectorKey: 'energy', data: rankingOf('energy') });
  });

  it('asks again for a new period or market, and never shows a slow answer under one picked after it', async () => {
    const slow = deferred<SectorTopPerformers>();
    const getTopPerformers = vi.fn((key: string, query: TopPerformersQuery) =>
      query.period === 'today' && query.market === 'mid-large' ? slow.promise : Promise.resolve(rankingOf(key, query)),
    );
    const p = provider({ getTopPerformers });
    const { result, rerender } = renderHook(({ query }) => useTopPerformers(p, 'technology', query), { initialProps: { query: TODAY } });
    expect(result.current.status).toBe('loading');

    rerender({ query: LAST_YEAR });
    expect(result.current.status).toBe('loading');
    await settle();
    expect(result.current).toMatchObject({ status: 'loaded', data: rankingOf('technology', LAST_YEAR) });

    await act(async () => slow.resolve(rankingOf('technology', TODAY)));
    expect(result.current.data).toEqual(rankingOf('technology', LAST_YEAR));

    rerender({ query: LARGE });
    expect(result.current).toMatchObject({ status: 'loading', data: null }); // not the last-year ranking under "large"
    await settle();
    expect(result.current.data).toEqual(rankingOf('technology', LARGE));
    // A new object with the same values is the same request.
    rerender({ query: { ...LARGE } });
    expect(result.current.status).toBe('loaded');
    expect(getTopPerformers.mock.calls.map(([, q]) => `${q.period} ${q.market}`)).toEqual(['today mid-large', 'last-year mid-large', 'today large']);
  });

  it('tells "no ranking for this sector" apart from a failure, and retries', async () => {
    const getTopPerformers = vi
      .fn<SectorProvider['getTopPerformers']>()
      .mockRejectedValueOnce(new SectorNotFoundError('energy', 'the live API'))
      .mockRejectedValueOnce(new LiveApiError('unreachable', 'down'))
      .mockResolvedValue(rankingOf('technology'));
    const p = provider({ getTopPerformers });

    const { result, rerender } = renderHook(({ key }) => useTopPerformers(p, key, TODAY), { initialProps: { key: 'energy' } });
    await settle();
    expect(result.current).toMatchObject({ status: 'unavailable', sectorKey: 'energy' });

    rerender({ key: 'technology' });
    await settle();
    expect(result.current.status).toBe('failed');
    expect(result.current.error?.title).toBe('Live API unreachable');

    act(() => result.current.retry());
    await settle();
    expect(result.current).toMatchObject({ status: 'loaded', sectorKey: 'technology' });
    expect(getTopPerformers).toHaveBeenCalledTimes(3);
  });
});
