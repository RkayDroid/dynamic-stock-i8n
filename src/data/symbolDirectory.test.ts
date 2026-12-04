import { describe, expect, it } from 'vitest';
import { InvalidPayloadError } from './payload.ts';
import {
  normalizeDirectorySymbol,
  parseSymbolDirectory,
  parseSymbolEntry,
  shortenListingName,
} from './symbolDirectory.ts';

describe('shortenListingName', () => {
  it.each([
    ['Apple Inc. Common Stock', 'Apple Inc.'],
    ['Alphabet Inc. Class C Capital Stock', 'Alphabet Inc.'],
    ['Berkshire Hathaway Inc. Class A Common Stock', 'Berkshire Hathaway Inc.'],
    ['ATA Creativity Global American Depositary Shares', 'ATA Creativity Global'],
    ['Armada Acquisition Corp. III Class A Ordinary Share', 'Armada Acquisition Corp. III'],
    ['Apogee Acquisition Corp Rights', 'Apogee Acquisition Corp'],
    ['Netflix, Inc. Common Stock', 'Netflix, Inc.'],
    ['Roblox Corporation Class A Common Stock', 'Roblox Corporation'],
  ])('%s → %s', (name, short) => {
    expect(shortenListingName(name)).toBe(short);
  });

  it('leaves a name without boilerplate alone and tidies whitespace', () => {
    expect(shortenListingName('  Tesla   Inc. ')).toBe('Tesla Inc.');
  });

  it('falls back to the whole name when stripping would leave nothing', () => {
    expect(shortenListingName('Common Stock')).toBe('Common Stock');
  });
});

describe('normalizeDirectorySymbol', () => {
  it('trims, upper-cases and writes share classes with a dot, as the API does', () => {
    expect(normalizeDirectorySymbol(' brk/a ')).toBe('BRK.A');
    expect(normalizeDirectorySymbol('ECC           ')).toBe('ECC');
  });
});

describe('parseSymbolEntry', () => {
  it('maps a feed entry to a normalised entry with a short name', () => {
    expect(parseSymbolEntry({ symbol: 'AAPL', name: 'Apple Inc. Common Stock', exchange: 'US' })).toEqual({
      symbol: 'AAPL',
      name: 'Apple Inc. Common Stock',
      shortName: 'Apple Inc.',
      exchange: 'US',
    });
  });

  it('omits the exchange when the feed has none', () => {
    expect(parseSymbolEntry({ symbol: 'X', name: 'X Corp' })).toEqual({ symbol: 'X', name: 'X Corp', shortName: 'X Corp' });
  });

  it.each([
    ['a preferred issue', { symbol: 'ABR^D', name: 'Arbor Realty Trust 6.375% Series D' }],
    ['an over-long ticker', { symbol: 'ABCDEFGHIJK', name: 'Too Long Inc.' }],
    ['a blank symbol', { symbol: '   ', name: 'Nameless' }],
    ['a missing name', { symbol: 'AAPL' }],
    ['a non-object', 'AAPL'],
  ])('rejects %s as null', (_what, payload) => {
    expect(parseSymbolEntry(payload)).toBeNull();
  });

  it('throws for a field of the wrong type', () => {
    expect(() => parseSymbolEntry({ symbol: 42, name: 'Num' })).toThrow(InvalidPayloadError);
  });
});

describe('parseSymbolDirectory', () => {
  it('keeps usable entries, drops the rest, de-duplicates and sorts by symbol', () => {
    const entries = parseSymbolDirectory([
      { symbol: 'TSLA', name: 'Tesla Inc. Common Stock', exchange: 'US' },
      { symbol: 'BRK/A', name: 'Berkshire Hathaway Inc. Class A Common Stock', exchange: 'US' },
      { symbol: 'ABR^D', name: 'Preferred' },
      { symbol: 'AAPL', name: 'Apple Inc. Common Stock', exchange: 'US' },
      { symbol: 'aapl ', name: 'Duplicate after normalisation' },
      { symbol: 7, name: 'Wrong type is skipped, not fatal' },
      null,
    ]);
    expect(entries.map((e) => e.symbol)).toEqual(['AAPL', 'BRK.A', 'TSLA']);
    expect(entries[0].shortName).toBe('Apple Inc.');
  });

  it('accepts an empty array', () => {
    expect(parseSymbolDirectory([])).toEqual([]);
  });

  it('rejects a body that is not an array', () => {
    expect(() => parseSymbolDirectory({ symbols: [] })).toThrow(InvalidPayloadError);
    expect(() => parseSymbolDirectory(null)).toThrow(/not an array/);
  });
});
