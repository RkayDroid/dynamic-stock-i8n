import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SymbolDirectoryProvider } from '../data/providers/SymbolDirectoryProvider.ts';
import { createStaticSymbolDirectory, createSymbolDirectory } from '../services/symbolDirectoryService.ts';
import type { SymbolEntry } from '../types/symbolDirectory.ts';
import { useSimilarSymbols, useSymbolDirectory, useSymbolSearch } from './useSymbolDirectory.ts';

const ENTRIES: SymbolEntry[] = [
  { symbol: 'AAPL', name: 'Apple Inc. Common Stock', shortName: 'Apple Inc.' },
  { symbol: 'APLE', name: 'Apple Hospitality REIT', shortName: 'Apple Hospitality REIT' },
  { symbol: 'MSFT', name: 'Microsoft Corporation Common Stock', shortName: 'Microsoft Corporation' },
];

/** A provider whose load the test releases by hand. */
function deferredProvider() {
  let resolve!: (entries: SymbolEntry[]) => void;
  let reject!: (err: unknown) => void;
  const provider: SymbolDirectoryProvider = {
    load: vi.fn(
      () =>
        new Promise<SymbolEntry[]>((res, rej) => {
          resolve = res;
          reject = rej;
        }),
    ),
  };
  return { provider, resolve: (entries: SymbolEntry[]) => resolve(entries), reject: (err: unknown) => reject(err) };
}

describe('useSymbolDirectory', () => {
  it('does nothing until enabled, then loads and exposes the index', async () => {
    const { provider, resolve } = deferredProvider();
    const directory = createSymbolDirectory(provider);
    const { result, rerender } = renderHook(({ enabled }) => useSymbolDirectory(directory, { enabled }), {
      initialProps: { enabled: false },
    });

    expect(result.current).toEqual({ index: null, loading: false, failed: false });
    expect(provider.load).not.toHaveBeenCalled();

    rerender({ enabled: true });
    expect(result.current.loading).toBe(true);
    expect(provider.load).toHaveBeenCalledTimes(1);

    await act(async () => resolve(ENTRIES));
    await waitFor(() => expect(result.current.index?.entries).toEqual(ENTRIES));
    expect(result.current.loading).toBe(false);
  });

  it('adopts a directory another field already loaded, without a loading state', async () => {
    const directory = createStaticSymbolDirectory(ENTRIES);
    const { result } = renderHook(() => useSymbolDirectory(directory));
    expect(result.current.loading).toBe(false);
    expect(result.current.index).toBe(directory.peek());
  });

  it('reports a failed load and stops asking', async () => {
    const { provider, reject } = deferredProvider();
    const directory = createSymbolDirectory(provider);
    const { result, rerender } = renderHook(() => useSymbolDirectory(directory));

    await act(async () => reject(new Error('nope')));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current).toEqual({ index: null, loading: false, failed: true });

    rerender();
    expect(provider.load).toHaveBeenCalledTimes(1);
  });

  it('is inert without a directory', () => {
    const { result } = renderHook(() => useSymbolDirectory(undefined));
    expect(result.current).toEqual({ index: null, loading: false, failed: false });
  });
});

describe('useSymbolSearch', () => {
  it('searches the loaded directory for the query, preferring the given symbols', async () => {
    const directory = createStaticSymbolDirectory(ENTRIES);
    const { result, rerender } = renderHook(
      ({ query, preferred }: { query: string; preferred?: string[] }) =>
        useSymbolSearch(directory, query, { preferred }),
      { initialProps: { query: 'apple' } as { query: string; preferred?: string[] } },
    );

    expect(result.current.ready).toBe(true);
    expect(result.current.matches.map((m) => m.entry.symbol)).toEqual(['AAPL', 'APLE']);

    rerender({ query: 'apple', preferred: ['APLE'] });
    expect(result.current.matches.map((m) => m.entry.symbol)).toEqual(['APLE', 'AAPL']);

    rerender({ query: '' });
    expect(result.current.matches).toEqual([]);
  });

  it('has no matches, and says so, while the directory is loading', () => {
    const { provider } = deferredProvider();
    const { result } = renderHook(() => useSymbolSearch(createSymbolDirectory(provider), 'aapl'));
    expect(result.current).toEqual({ matches: [], loading: true, ready: false, failed: false, index: null });
  });
});

describe('useSimilarSymbols', () => {
  it('suggests look-alikes for a symbol, loading the directory on demand', async () => {
    const { provider, resolve } = deferredProvider();
    const directory = createSymbolDirectory(provider);
    const { result, rerender } = renderHook(({ symbol }: { symbol?: string }) => useSimilarSymbols(directory, symbol), {
      initialProps: {},
    });

    expect(result.current).toEqual([]);
    expect(provider.load).not.toHaveBeenCalled();

    rerender({ symbol: 'APL' });
    expect(provider.load).toHaveBeenCalledTimes(1);
    await act(async () => resolve(ENTRIES));
    await waitFor(() => expect(result.current.map((e) => e.symbol)).toEqual(['APLE', 'AAPL']));
  });
});
