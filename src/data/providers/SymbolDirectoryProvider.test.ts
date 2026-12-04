import { describe, expect, it, vi } from 'vitest';
import type { JsonLoader } from './LocalStockProvider.ts';
import {
  createLocalSymbolDirectoryProvider,
  createStaticSymbolDirectoryProvider,
  LOCAL_SYMBOL_DIRECTORY_PATH,
  SymbolDirectoryUnavailableError,
} from './SymbolDirectoryProvider.ts';

const FEED = [
  { symbol: 'TSLA', name: 'Tesla Inc. Common Stock', exchange: 'US' },
  { symbol: 'BRK/A', name: 'Berkshire Hathaway Inc. Class A Common Stock', exchange: 'US' },
];

describe('createLocalSymbolDirectoryProvider', () => {
  it('loads data/stocks.json and parses it', async () => {
    const loadJson = vi.fn<JsonLoader>(async () => FEED);
    const entries = await createLocalSymbolDirectoryProvider(loadJson).load();

    expect(loadJson).toHaveBeenCalledWith(LOCAL_SYMBOL_DIRECTORY_PATH);
    expect(LOCAL_SYMBOL_DIRECTORY_PATH).toBe('data/stocks.json');
    expect(entries.map((e) => e.symbol)).toEqual(['BRK.A', 'TSLA']);
  });

  it('reports a missing file as unavailable', async () => {
    const provider = createLocalSymbolDirectoryProvider(async () => null);
    await expect(provider.load()).rejects.toBeInstanceOf(SymbolDirectoryUnavailableError);
    await expect(provider.load()).rejects.toThrow(/missing/);
  });

  it('reports a malformed file as unavailable, with the reason', async () => {
    const provider = createLocalSymbolDirectoryProvider(async () => ({ not: 'an array' }));
    await expect(provider.load()).rejects.toThrow(/malformed: body is not an array/);
  });

  it('wraps a transport failure, keeping the cause', async () => {
    const cause = new Error('boom');
    const provider = createLocalSymbolDirectoryProvider(async () => {
      throw cause;
    });
    const err = await provider.load().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SymbolDirectoryUnavailableError);
    expect((err as Error).cause).toBe(cause);
  });
});

describe('createStaticSymbolDirectoryProvider', () => {
  it('serves a copy of the given entries', async () => {
    const entries = [{ symbol: 'AAPL', name: 'Apple Inc. Common Stock', shortName: 'Apple Inc.' }];
    const loaded = await createStaticSymbolDirectoryProvider(entries).load();
    expect(loaded).toEqual(entries);
    expect(loaded).not.toBe(entries);
  });
});
