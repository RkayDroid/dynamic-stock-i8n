import { describe, expect, it } from 'vitest';
import sectorJson from '../../public/data/sector.json';
import technologyJson from '../../public/data/sector-technology-today-mid-large.json';
import lastYearLargeJson from '../../public/data/sector-technology-last-year-large.json';
import legacyJson from '../test/sector-technology-otc.json';
import { DEFAULT_TOP_PERFORMERS_QUERY } from '../types/sector.ts';
import { InvalidPayloadError } from './payload.ts';
import { parseSectorList, parseTopPerformers } from './sectors.ts';

const performer = (over: Record<string, unknown> = {}) => ({ rank: 1, symbol: 'HUBS', price: 231.98, changePercent: 6.7802, ...over });
const ranking = (performers: unknown[], over: Record<string, unknown> = {}) => ({
  sector: { key: 'technology', name: 'Technology' },
  performers,
  ...over,
});

describe('parseSectorList', () => {
  it('reads the sample: eleven sectors, keys and names, in the order served', () => {
    const sectors = parseSectorList(sectorJson);
    expect(sectors).toHaveLength(11);
    expect(sectors[0]).toEqual({ key: 'basic-materials', name: 'Basic Materials' });
    expect(sectors.map((s) => s.key)).toContain('technology');
  });

  it('drops malformed and repeated entries rather than failing the list', () => {
    const sectors = parseSectorList({
      sectors: [{ key: 'energy', name: 'Energy' }, { key: 'x' }, 'junk', null, { key: 'energy', name: 'Again' }, { key: 'utilities', name: ' Utilities ' }],
    });
    expect(sectors).toEqual([
      { key: 'energy', name: 'Energy' },
      { key: 'utilities', name: 'Utilities' },
    ]);
  });

  it('rejects an envelope without a sectors array', () => {
    expect(() => parseSectorList({ count: 0 })).toThrow(InvalidPayloadError);
    expect(() => parseSectorList([])).toThrow(InvalidPayloadError);
    expect(parseSectorList({ sectors: [] })).toEqual([]);
  });
});

describe('parseTopPerformers', () => {
  it('reads the sample: the sector, the query it answers, filters, timing and ten performers with every field', () => {
    const result = parseTopPerformers(technologyJson, { sectorKey: 'technology', query: { period: 'today', market: 'mid-large' } });
    expect(result.sector).toEqual({ key: 'technology', name: 'Technology' });
    expect(result.period).toBe('today');
    expect(result.market).toBe('mid-large');
    expect(result.rankedBy).toBe('changePercent');
    expect(result.region).toBe('us');
    // `maxMarketCap: null` is "no upper bound": left out.
    expect(result.filters).toEqual({ minMarketCap: 2_000_000_000, minPrice: 5 });
    expect(result.asOf).toBe('2026-11-18T20:02:27Z');
    expect(result.nextRefreshAt).toBe('2026-11-18T21:00:00Z');
    expect(result.performers).toHaveLength(10);
    expect(result.performers[0]).toEqual({
      rank: 1,
      symbol: 'TENB',
      name: 'Tenable Holdings, Inc.',
      price: 44.37,
      change: 5.7700005,
      changePercent: 14.948189, // kept as served; rounding is the UI's
      fiftyTwoWeekChangePercent: 49.612404,
      previousClose: 38.6,
      marketCap: 4637003264,
      volume: 2945224,
      currency: 'USD',
      exchange: 'NMS',
      marketState: 'REGULAR',
      marketTime: '2026-11-18T20:02:01Z',
    });
  });

  it('still reads a response from before the parameters: no period, market or rankedBy, ranked by today’s change', () => {
    const result = parseTopPerformers(legacyJson, { sectorKey: 'technology', query: DEFAULT_TOP_PERFORMERS_QUERY });
    expect(result).not.toHaveProperty('period');
    expect(result).not.toHaveProperty('market');
    expect(result.rankedBy).toBe('changePercent');
    expect(result.performers[0]).toMatchObject({ symbol: 'AACAF', changePercent: 22.707424 });
    expect(result.performers[0]).not.toHaveProperty('fiftyTwoWeekChangePercent');
  });

  it('rejects a ranking for another sector than the one asked for', () => {
    expect(() => parseTopPerformers(technologyJson, { sectorKey: 'energy' })).toThrow(/ranking is for "technology", not "energy"/);
  });

  it('rejects a ranking that says it is for another period or market than the one asked for', () => {
    expect(() => parseTopPerformers(technologyJson, { query: { period: 'last-year', market: 'mid-large' } })).toThrow(
      /ranking is for period "today", not "last-year"/,
    );
    expect(() => parseTopPerformers(technologyJson, { query: { period: 'today', market: 'large' } })).toThrow(
      /ranking is for market "mid-large", not "large"/,
    );
    expect(() => parseTopPerformers(ranking([], { market: 'micro' }))).toThrow(/"market" is not a known value \("micro"\)/);
    expect(() => parseTopPerformers(ranking([], { period: 'yesterday' }))).toThrow(/"period" is not a known value/);
  });

  it('reads the last-year sample: large caps over the past 52 weeks', () => {
    const result = parseTopPerformers(lastYearLargeJson, { sectorKey: 'technology', query: { period: 'last-year', market: 'large' } });
    expect(result).toMatchObject({ period: 'last-year', market: 'large', rankedBy: 'fiftyTwoWeekChangePercent' });
    expect(result.filters).toEqual({ minMarketCap: 10_000_000_000, minPrice: 5 });
    expect(result.performers.map((p) => p.symbol)).toEqual(['YZOFF', 'SNDK', 'MU', 'KGBLY', 'YAGOY', 'DELL', 'ASX', 'AMD', 'HPE', 'OKTA']);
    expect(result.performers[0]).toMatchObject({ fiftyTwoWeekChangePercent: 2109.7087, changePercent: 0, volume: 178, exchange: 'PNK' });
    expect(() => parseTopPerformers(lastYearLargeJson, { query: { period: 'today', market: 'large' } })).toThrow(
      /ranking is for period "last-year", not "today"/,
    );
  });

  it('takes the echoed period and market exactly as the API spells them', () => {
    expect(parseTopPerformers(ranking([], { period: 'last-year', market: 'mid-large' }))).toMatchObject({ period: 'last-year', market: 'mid-large' });
    for (const period of ['last_year', 'LAST-YEAR', 'Today']) {
      expect(() => parseTopPerformers(ranking([], { period }))).toThrow(`"period" is not a known value ("${period}")`);
    }
    for (const market of ['mid_large', 'Large', 'midlarge']) {
      expect(() => parseTopPerformers(ranking([], { market }))).toThrow(`"market" is not a known value ("${market}")`);
    }
  });

  it('reads the bounds of a market-cap bucket', () => {
    const result = parseTopPerformers(ranking([], { filters: { minMarketCap: 2e9, maxMarketCap: '10000000000', minPrice: null } }));
    expect(result.filters).toEqual({ minMarketCap: 2e9, maxMarketCap: 1e10 });
    expect(() => parseTopPerformers(ranking([], { filters: { maxMarketCap: 'lots' } }))).toThrow(/"filters.maxMarketCap" is not a number/);
  });

  it('needs the figure the ranking is by, and only that one', () => {
    const year = { symbol: 'OKTA', price: 193.05, fiftyTwoWeekChangePercent: 117.9 };
    const day = { symbol: 'TENB', price: 44.37, changePercent: 14.9 };
    const byYear = parseTopPerformers(ranking([year, day], { period: 'last-year', rankedBy: 'fiftyTwoWeekChangePercent' }));
    expect(byYear.rankedBy).toBe('fiftyTwoWeekChangePercent');
    expect(byYear.performers).toEqual([{ rank: 1, symbol: 'OKTA', price: 193.05, fiftyTwoWeekChangePercent: 117.9 }]);

    const byDay = parseTopPerformers(ranking([year, day], { period: 'today', rankedBy: 'changePercent' }));
    expect(byDay.performers).toEqual([{ rank: 2, symbol: 'TENB', price: 44.37, changePercent: 14.9 }]);
  });

  it('follows the period when rankedBy is missing or unknown', () => {
    const year = { symbol: 'OKTA', price: 193.05, fiftyTwoWeekChangePercent: 117.9 };
    expect(parseTopPerformers(ranking([year], { period: 'last-year' })).rankedBy).toBe('fiftyTwoWeekChangePercent');
    expect(parseTopPerformers(ranking([year], { period: 'last-year', rankedBy: 'volume' })).rankedBy).toBe('fiftyTwoWeekChangePercent');
    // Not echoed: the period asked for decides.
    expect(parseTopPerformers(ranking([year]), { query: { period: 'last-year', market: 'large' } }).rankedBy).toBe('fiftyTwoWeekChangePercent');
    expect(parseTopPerformers(ranking([year])).rankedBy).toBe('changePercent');
  });

  it('needs only rank-less minimum fields, falling back to list position for the rank', () => {
    const result = parseTopPerformers(ranking([{ symbol: 'qlys', price: '182.01', changePercent: 5.2 }, { symbol: 'BILL', price: 57.63, changePercent: 5.8 }]));
    expect(result.performers).toEqual([
      { rank: 1, symbol: 'QLYS', price: 182.01, changePercent: 5.2 },
      { rank: 2, symbol: 'BILL', price: 57.63, changePercent: 5.8 },
    ]);
    expect(result).not.toHaveProperty('asOf');
    expect(result).not.toHaveProperty('filters');
  });

  it('sorts by rank and keeps one entry per symbol', () => {
    const result = parseTopPerformers(
      ranking([performer({ rank: 3, symbol: 'C' }), performer({ rank: 1, symbol: 'A' }), performer({ rank: 2, symbol: 'A' }), performer({ rank: 2, symbol: 'B' })]),
    );
    expect(result.performers.map((p) => `${p.rank}${p.symbol}`)).toEqual(['1A', '2B', '3C']);
  });

  it('drops a malformed performer rather than hiding the rest', () => {
    const result = parseTopPerformers(
      ranking([performer({ symbol: 'OK1' }), performer({ price: 'n/a', symbol: 'BAD' }), performer({ symbol: undefined }), 7, performer({ rank: 2, symbol: 'OK2', marketTime: 'yesterday' })]),
    );
    expect(result.performers.map((p) => p.symbol)).toEqual(['OK1']);
  });

  it('rejects a broken envelope', () => {
    expect(() => parseTopPerformers({ performers: [] })).toThrow(InvalidPayloadError);
    expect(() => parseTopPerformers(ranking(undefined as unknown as unknown[]))).toThrow(/"performers" is not an array/);
    expect(() => parseTopPerformers(ranking([], { asOf: 'soon' }))).toThrow(/"asOf" is not a valid date/);
    expect(() => parseTopPerformers(ranking([], { filters: 5 }))).toThrow(/"filters" is not an object/);
  });
});
