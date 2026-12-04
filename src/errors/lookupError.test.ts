import { describe, expect, it } from 'vitest';
import { SectorNotFoundError } from '../data/providers/SectorProvider.ts';
import { LiveApiError, SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import { InvalidSymbolError } from '../services/stockService.ts';
import { DID_YOU_MEAN_HINT, GENERIC_LOOKUP_ERROR, toLookupError, withSimilarSymbols } from './lookupError.ts';

describe('toLookupError', () => {
  it('describes a missing symbol with suggestions when available', () => {
    const err = toLookupError(
      new SymbolNotFoundError('TSLA', { source: 'the local data file', availableSymbols: ['AAPL', 'V'] }),
    );
    expect(err).toEqual({
      symbol: 'TSLA',
      title: 'Symbol not found',
      message: '"TSLA" is not available from this data source.',
      hint: 'Try one of the available symbols:',
      suggestedSymbols: ['AAPL', 'V'],
    });
  });

  describe('withSimilarSymbols', () => {
    const similar = [
      { symbol: 'AAPL', name: 'Apple Inc. Common Stock', shortName: 'Apple Inc.' },
      { symbol: 'APLE', name: 'Apple Hospitality REIT', shortName: 'Apple Hospitality REIT' },
    ];

    it('adds look-alikes as "did you mean" suggestions to a not-found error that has none', () => {
      const err = toLookupError(new SymbolNotFoundError('APL', { source: 'the live API' }));
      expect(withSimilarSymbols(err, similar)).toEqual({
        ...err,
        hint: DID_YOU_MEAN_HINT,
        suggestedSymbols: ['AAPL', 'APLE'],
      });
    });

    it('leaves an error alone when it already suggests symbols, has nothing similar, or is not about a symbol', () => {
      const offline = toLookupError(new SymbolNotFoundError('APL', { source: 'offline', availableSymbols: ['AAPL'] }));
      expect(withSimilarSymbols(offline, similar)).toBe(offline);

      const live = toLookupError(new SymbolNotFoundError('APL', { source: 'the live API' }));
      expect(withSimilarSymbols(live, [])).toBe(live);

      const other = toLookupError(new Error('boom'));
      expect(withSimilarSymbols(other, similar)).toBe(other);
    });
  });

  it('omits suggestions when the source cannot enumerate symbols', () => {
    const err = toLookupError(new SymbolNotFoundError('X', { source: 'the live API' }));
    expect(err.hint).toBeUndefined();
    expect(err.suggestedSymbols).toBeUndefined();
  });

  it.each([
    ['unreachable', undefined, 'Live API unreachable', true],
    ['timeout', undefined, 'Live API timed out', true],
    ['http', 503, 'Live API error (HTTP 503)', false],
    ['malformed', undefined, 'Unexpected API response', false],
  ] as const)('maps LiveApiError kind=%s', (kind, status, title, hasHint) => {
    const err = toLookupError(new LiveApiError(kind, 'detail', { status }));
    expect(err.title).toBe(title);
    expect(err.message).toBe('detail');
    expect(Boolean(err.hint)).toBe(hasHint);
    if (hasHint) expect(err.hint).toContain('VITE_LIVE_API_BASE_URL');
  });

  it('maps a sector without a ranking, without treating it as a missing symbol', () => {
    const error = toLookupError(new SectorNotFoundError('energy', 'the offline data'));
    expect(error).toEqual({
      title: 'No ranking for this sector',
      message: 'No top performers for sector "energy" in the offline data.',
    });
    expect(error.symbol).toBeUndefined();
  });

  it('maps InvalidSymbolError', () => {
    expect(toLookupError(new InvalidSymbolError())).toEqual({
      title: 'Symbol required',
      message: 'Please enter a stock symbol.',
    });
  });

  it('falls back for generic errors and non-errors', () => {
    expect(toLookupError(new Error('boom'))).toEqual({ ...GENERIC_LOOKUP_ERROR, message: 'boom' });
    expect(toLookupError(new Error(''))).toEqual(GENERIC_LOOKUP_ERROR);
    expect(toLookupError('str')).toEqual(GENERIC_LOOKUP_ERROR);
  });
});
