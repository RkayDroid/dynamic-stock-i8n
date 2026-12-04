import { describe, expect, it } from 'vitest';
import type { SymbolEntry } from '../types/symbolDirectory.ts';
import {
  buildSymbolIndex,
  editDistance,
  normalizeQuery,
  searchSymbols,
  suggestSimilarSymbols,
} from './symbolSearch.ts';

const entry = (symbol: string, shortName: string, name = `${shortName} Common Stock`): SymbolEntry => ({
  symbol,
  name,
  shortName,
});

const ENTRIES: SymbolEntry[] = [
  entry('AAPL', 'Apple Inc.'),
  entry('APLE', 'Apple Hospitality REIT'),
  entry('AMZN', 'Amazon.com Inc.'),
  entry('AMD', 'Advanced Micro Devices Inc.'),
  entry('GOOG', 'Alphabet Inc.', 'Alphabet Inc. Class C Capital Stock'),
  entry('GOOGL', 'Alphabet Inc.', 'Alphabet Inc. Class A Common Stock'),
  entry('META', 'Meta Platforms Inc.'),
  entry('MSFT', 'Microsoft Corporation'),
  entry('MU', 'Micron Technology'),
  entry('NFLX', 'Netflix Inc.'),
  entry('TSLA', 'Tesla Inc.'),
  entry('BRK.A', 'Berkshire Hathaway Inc.'),
  entry('PINE', 'Alpine Income Property Trust'),
];

const index = buildSymbolIndex(ENTRIES);
const symbolsOf = (matches: { entry: SymbolEntry }[]) => matches.map((m) => m.entry.symbol);

describe('normalizeQuery', () => {
  it('trims, collapses blanks and upper-cases', () => {
    expect(normalizeQuery('  berkshire   hath ')).toBe('BERKSHIRE HATH');
  });
});

describe('searchSymbols', () => {
  it('returns nothing for a blank query', () => {
    expect(searchSymbols(index, '')).toEqual([]);
    expect(searchSymbols(index, '   ')).toEqual([]);
  });

  it('ranks an exact symbol first, then symbol prefixes, then names', () => {
    const matches = searchSymbols(index, 'goog');
    expect(symbolsOf(matches)).toEqual(['GOOG', 'GOOGL']);
    expect(matches.map((m) => m.kind)).toEqual(['symbol', 'symbol-prefix']);
  });

  it('finds a company by the start of its name, shortest name first', () => {
    const matches = searchSymbols(index, 'apple');
    expect(symbolsOf(matches)).toEqual(['AAPL', 'APLE']);
    expect(matches.every((m) => m.kind === 'name-start')).toBe(true);
  });

  it('ranks a name starting with the query above a later word starting with it ("micro")', () => {
    const matches = searchSymbols(index, 'micro');
    expect(symbolsOf(matches)).toEqual(['MU', 'MSFT', 'AMD']);
    expect(matches.map((m) => m.kind)).toEqual(['name-start', 'name-start', 'name-word']);
  });

  it('matches inside a word last ("pine" → Alpine) and is case-insensitive', () => {
    const matches = searchSymbols(index, 'Pine');
    expect(symbolsOf(matches)).toEqual(['PINE']);
    expect(matches[0].kind).toBe('symbol');
    expect(symbolsOf(searchSymbols(index, 'lpine'))).toEqual(['PINE']);
    expect(searchSymbols(index, 'lpine')[0].kind).toBe('name');
  });

  it('does not search the listing boilerplate, so "depositary" or "class a" find nothing', () => {
    expect(searchSymbols(index, 'class a')).toEqual([]);
    expect(searchSymbols(index, 'common stock')).toEqual([]);
  });

  it('breaks ties between names alphabetically, then by symbol', () => {
    expect(symbolsOf(searchSymbols(index, 'alphabet'))).toEqual(['GOOG', 'GOOGL']);
  });

  it('lists preferred symbols first within the same rank, without changing the ranks', () => {
    const symbols = symbolsOf(searchSymbols(index, 'a', { preferred: ['PINE', 'TSLA'] }));
    expect(symbols).toEqual([
      'AMD', 'AAPL', 'AMZN', 'APLE', // symbol prefixes still come first, preferred or not
      'PINE', 'GOOG', 'GOOGL', // names starting with "A": the preferred one leads
      'TSLA', // names merely containing an "a": again the preferred one leads
    ]);
  });

  it('caps the result list', () => {
    expect(searchSymbols(index, 'a', { limit: 2 })).toHaveLength(2);
    expect(searchSymbols(index, 'a', { limit: 0 })).toEqual([]);
    expect(searchSymbols(index, 'inc').length).toBeLessThanOrEqual(8);
  });
});

describe('editDistance', () => {
  it.each([
    ['AAPL', 'AAPL', 0],
    ['AAPL', 'APL', 1],
    ['AAPL', 'AAPLE', 1],
    ['MSFT', 'MSTF', 2],
    ['', 'ABC', 3],
  ])('%s ↔ %s = %i', (a, b, distance) => {
    expect(editDistance(a, b)).toBe(distance);
  });

  it('gives up early past the bound', () => {
    expect(editDistance('ABCDEFG', 'XYZ', 1)).toBe(2);
    expect(editDistance('AAPL', 'MSFT', 2)).toBe(3);
  });
});

describe('suggestSimilarSymbols', () => {
  it('offers tickers one edit away from a short one, a longer ticker starting with it first', () => {
    expect(suggestSimilarSymbols(index, 'APL').map((e) => e.symbol)).toEqual(['APLE', 'AAPL']);
    expect(suggestSimilarSymbols(index, 'AAP').map((e) => e.symbol)).toEqual(['AAPL']);
  });

  it('allows two edits for longer tickers', () => {
    expect(suggestSimilarSymbols(index, 'GOOGEL').map((e) => e.symbol)).toEqual(['GOOGL', 'GOOG']);
  });

  it('treats a longer ticker that starts with the typed one as a near miss', () => {
    expect(suggestSimilarSymbols(index, 'GOO').map((e) => e.symbol)).toEqual(['GOOG', 'GOOGL']);
  });

  it('never suggests the ticker that failed, and nothing for a blank or for something far off', () => {
    expect(suggestSimilarSymbols(index, 'GOOG').map((e) => e.symbol)).toEqual(['GOOGL']);
    expect(suggestSimilarSymbols(index, '')).toEqual([]);
    expect(suggestSimilarSymbols(index, 'ZZZZZZ')).toEqual([]);
  });

  it('caps the list', () => {
    expect(suggestSimilarSymbols(index, 'A', 1)).toHaveLength(1);
  });
});
