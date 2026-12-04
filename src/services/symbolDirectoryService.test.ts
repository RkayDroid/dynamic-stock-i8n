import { describe, expect, it, vi } from 'vitest';
import type { SymbolDirectoryProvider } from '../data/providers/SymbolDirectoryProvider.ts';
import type { SymbolEntry } from '../types/symbolDirectory.ts';
import { createStaticSymbolDirectory, createSymbolDirectory } from './symbolDirectoryService.ts';

const AAPL: SymbolEntry = { symbol: 'AAPL', name: 'Apple Inc. Common Stock', shortName: 'Apple Inc.' };

describe('createSymbolDirectory', () => {
  it('loads the provider once, however many callers ask, and indexes the result', async () => {
    const provider: SymbolDirectoryProvider = { load: vi.fn(async () => [AAPL]) };
    const directory = createSymbolDirectory(provider);

    expect(directory.peek()).toBeNull();
    const [a, b] = await Promise.all([directory.load(), directory.load()]);
    await directory.load();

    expect(provider.load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(a.bySymbol.get('AAPL')).toEqual(AAPL);
    expect(directory.peek()).toBe(a);
  });

  it('remembers a failed load instead of retrying on every call', async () => {
    const provider: SymbolDirectoryProvider = {
      load: vi.fn(async () => {
        throw new Error('offline');
      }),
    };
    const directory = createSymbolDirectory(provider);

    await expect(directory.load()).rejects.toThrow('offline');
    await expect(directory.load()).rejects.toThrow('offline');
    expect(provider.load).toHaveBeenCalledTimes(1);
    expect(directory.peek()).toBeNull();
  });
});

describe('createStaticSymbolDirectory', () => {
  it('is indexed up front', async () => {
    const directory = createStaticSymbolDirectory([AAPL]);
    expect(directory.peek()?.entries).toEqual([AAPL]);
    expect(await directory.load()).toBe(directory.peek());
  });
});
