import { describe, expect, it } from 'vitest';
import lastYearLargeJson from '../../public/data/sector-technology-last-year-large.json';
import midLargeJson from '../../public/data/sector-technology-today-mid-large.json';
import { parseTopPerformers } from '../data/sectors.ts';
import technologyJson from '../test/sector-technology-otc.json';
import type { SectorPerformer, SectorTopPerformers } from '../types/sector.ts';
import {
  chooseSector,
  describeCaution,
  describeFilters,
  describeMarketCapRange,
  describeMarketState,
  describePerformers,
  describeQuery,
  describeRankingScope,
  formatMarketCapBounds,
  MARKET_OPTIONS,
  PERIOD_OPTIONS,
  describeVenue,
  formatShares,
  formatShortDate,
  formatUtcTime,
  formatVolume,
  THIN_VOLUME_SHARES,
} from './sectorAnalytics.ts';

/** A capture from before the parameters: thinly traded OTC quotes at the top, the cautions' test bed. */
const TECH = parseTopPerformers(technologyJson);
const bySymbol = Object.fromEntries(describePerformers(TECH).map((v) => [v.symbol, v]));
/** The capture of `?period=today&market=mid-large`. */
const MID_LARGE = parseTopPerformers(midLargeJson);

const ranking = (performers: Partial<SectorPerformer>[], over: Partial<SectorTopPerformers> = {}): SectorTopPerformers => ({
  sector: { key: 's', name: 'S' },
  rankedBy: 'changePercent',
  performers: performers.map((p, i) => ({ rank: i + 1, symbol: `S${i}`, price: 10, changePercent: 1, ...p })),
  ...over,
});

describe('describePerformers (the today / mid-large sample)', () => {
  it('heads each card with today’s move, the figure it is ranked by, and keeps the 52-week one beside it', () => {
    const [tenb, , , , , , okta] = describePerformers(MID_LARGE);
    expect(tenb).toMatchObject({
      symbol: 'TENB',
      metric: 'changePercent',
      changePercent: 14.948189,
      change: 5.7700005,
      dayChangePercent: 14.948189,
      yearChangePercent: 49.612404,
      share: 1,
      cautious: false,
    });
    expect(okta).toMatchObject({ symbol: 'OKTA', changePercent: 10.607884, yearChangePercent: 117.92984 });
  });

  it('flags none of the listed, heavily traded stocks', () => {
    expect(describePerformers(MID_LARGE).filter((v) => v.cautious)).toEqual([]);
  });
});

describe('describePerformers (a ranking over the past year)', () => {
  const views = describePerformers(
    ranking(
      [
        { symbol: 'OKTA', changePercent: 10.6, change: 18.5, fiftyTwoWeekChangePercent: 117.9 },
        { symbol: 'TENB', changePercent: 14.9, fiftyTwoWeekChangePercent: 49.6 },
        { symbol: 'AKAM', changePercent: undefined, fiftyTwoWeekChangePercent: -2.2 },
      ],
      { period: 'last-year', rankedBy: 'fiftyTwoWeekChangePercent' },
    ),
  );

  it('heads each card, and sizes its bar, with the 52-week move', () => {
    expect(views.map((v) => [v.symbol, v.metric, v.changePercent, v.direction])).toEqual([
      ['OKTA', 'fiftyTwoWeekChangePercent', 117.9, 'up'],
      ['TENB', 'fiftyTwoWeekChangePercent', 49.6, 'up'],
      ['AKAM', 'fiftyTwoWeekChangePercent', -2.2, 'down'],
    ]);
    expect(views[1].share).toBeCloseTo(49.6 / 117.9, 5);
  });

  it('keeps today’s move as a second figure when served', () => {
    expect(views[0]).toMatchObject({ dayChangePercent: 10.6, change: 18.5 });
    expect(views[2]).not.toHaveProperty('dayChangePercent');
  });
});

describe('describePerformers (the past-year / large sample)', () => {
  const LAST_YEAR = parseTopPerformers(lastYearLargeJson);
  const views = describePerformers(LAST_YEAR);

  it('heads the cards with the 52-week move, in rank order, today’s beneath', () => {
    expect(views.map((v) => v.changePercent)).toEqual([...views.map((v) => v.changePercent)].sort((a, b) => b - a));
    expect(views[0]).toMatchObject({ symbol: 'YZOFF', metric: 'fiftyTwoWeekChangePercent', changePercent: 2109.7087, dayChangePercent: 0, share: 1 });
    expect(views[1]).toMatchObject({ symbol: 'SNDK', changePercent: 224.13402, dayChangePercent: -2.8305771 });
  });

  it('judges no session warnings: thin OTC quotes last traded the day before are plain facts over 52 weeks', () => {
    const otc = views.filter((v) => v.venue?.otc).map((v) => v.symbol);
    expect(otc).toEqual(['YZOFF', 'KGBLY', 'YAGOY']); // 178, 71 and 193 shares, last traded Nov 17
    expect(views.filter((v) => v.thin || v.stale || v.cautious)).toEqual([]);
    // The same quotes, ranked by today's move, would be flagged.
    const asToday = describePerformers({ ...LAST_YEAR, rankedBy: 'changePercent' });
    expect(asToday.filter((v) => v.cautious).map((v) => v.symbol)).toEqual(['YZOFF', 'KGBLY', 'YAGOY']);
  });
});

describe('describePerformers (the OTC sample, from before the parameters)', () => {
  it('keeps rank order and the served figures', () => {
    const views = describePerformers(TECH);
    expect(views.map((v) => v.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(bySymbol.HUBS).toMatchObject({ price: 231.98, change: 14.73, changePercent: 6.7802, currency: 'USD', direction: 'up' });
    expect(bySymbol.HUBS.metric).toBe('changePercent');
    expect(bySymbol.HUBS).not.toHaveProperty('yearChangePercent');
  });

  it('sizes each bar against the biggest move', () => {
    expect(bySymbol.AACAF.share).toBe(1);
    expect(bySymbol.HUBS.share).toBeCloseTo(6.7802 / 22.707424, 5);
  });

  it('flags the thinly traded OTC quotes and leaves the listed stocks alone', () => {
    const flagged = describePerformers(TECH).filter((v) => v.cautious).map((v) => v.symbol);
    expect(flagged).toEqual(['AACAF', 'HPHTF', 'FJTSF', 'WTCHF', 'ERIXF', 'ADYYF', 'ASMXF']);
    for (const listed of ['HUBS', 'BILL', 'QLYS']) expect(bySymbol[listed]).toMatchObject({ thin: false, stale: false, cautious: false });
    // 1,140 shares is thin; 976,056 is not.
    expect(bySymbol.FJTSF.thin).toBe(true);
    expect(bySymbol.QLYS.thin).toBe(false);
  });

  it('marks a last trade on an earlier day than the freshest stock as stale', () => {
    expect(bySymbol.AACAF.stale).toBe(true); // Nov 13, the listed stocks traded Nov 16
    expect(bySymbol.HUBS.stale).toBe(false);
  });

  it('names the venues it knows and shows the others as they are', () => {
    expect(bySymbol.AACAF.venue).toEqual({ code: 'PNK', label: 'OTC Pink', otc: true, known: true });
    expect(bySymbol.QLYS.venue).toMatchObject({ label: 'NASDAQ', otc: false });
    expect(bySymbol.HUBS.venue).toMatchObject({ label: 'NYSE', otc: false });
    expect(bySymbol.ASMXF.venue).toEqual({ code: 'OID', label: 'OID', otc: false, known: false });
    expect(describeVenue('nms').label).toBe('NASDAQ');
  });
});

describe('describePerformers (edge cases)', () => {
  it('handles losers, unchanged stocks and missing figures', () => {
    const views = describePerformers(ranking([{ changePercent: -4 }, { changePercent: 0 }, { changePercent: 2 }]));
    expect(views.map((v) => v.direction)).toEqual(['down', 'flat', 'up']);
    expect(views.map((v) => v.share)).toEqual([1, 0, 0.5]); // by size of the move, whichever way
    expect(views[0]).toMatchObject({ currency: 'USD', thin: false, stale: false });
    expect(views[0]).not.toHaveProperty('venue');
  });

  it('calls a volume thin only below the threshold, and a list that all traded on one day fresh', () => {
    const views = describePerformers(
      ranking([
        { volume: THIN_VOLUME_SHARES - 1, marketTime: '2026-11-16T15:00:00Z' },
        { volume: THIN_VOLUME_SHARES, marketTime: '2026-11-16T21:00:00Z' },
      ]),
    );
    expect(views.map((v) => v.thin)).toEqual([true, false]);
    expect(views.map((v) => v.stale)).toEqual([false, false]);
  });

  it('gives an empty ranking no views', () => {
    expect(describePerformers(ranking([]))).toEqual([]);
  });
});

describe('describeCaution', () => {
  it('says why, in one sentence, and nothing for a sound move', () => {
    expect(describeCaution(bySymbol.AACAF)).toBe('Only 100 shares traded; last traded Nov 13, before the latest session.');
    expect(describeCaution(bySymbol.ASMXF)).toMatch(/^Only 1 share traded;/);
    expect(describeCaution(bySymbol.HUBS)).toBeUndefined();
  });
});

describe('formatting', () => {
  it('formats volumes, shares, dates and times', () => {
    expect(formatVolume(976_056)).toBe('976.1K');
    expect(formatVolume(87)).toBe('87');
    expect(formatShares(2_223_915)).toBe('2.2M shares');
    expect(formatShares(1)).toBe('1 share');
    expect(formatShortDate('2026-11-13T21:00:00Z')).toBe('Nov 13');
    expect(formatUtcTime('2026-11-17T02:00:00Z')).toBe('02:00 UTC');
  });

  it('says what qualified for the ranking', () => {
    expect(describeFilters(TECH.region, TECH.filters)).toBe('US · market cap ≥ $2B · price ≥ $5.00');
    expect(describeFilters(undefined, { minPrice: 1 })).toBe('price ≥ $1.00');
    expect(describeFilters(undefined, undefined)).toBeUndefined();
    expect(describeFilters(MID_LARGE.region, MID_LARGE.filters)).toBe('US · market cap ≥ $2B · price ≥ $5.00');
  });
});

describe('describeRankingScope', () => {
  it('says the bucket with the bounds the response reports, the other filters, and how it is ranked', () => {
    expect(describeRankingScope(MID_LARGE, { period: 'today', market: 'mid-large' })).toBe(
      'Mid & large caps (≥ $2B) · price ≥ $5.00 · US · ranked by today’s change',
    );
    expect(describeRankingScope(parseTopPerformers(lastYearLargeJson), { period: 'last-year', market: 'large' })).toBe(
      'Large caps (≥ $10B) · price ≥ $5.00 · US · ranked by 52-week change',
    );
    expect(describeRankingScope({ filters: { minMarketCap: 2e9, maxMarketCap: 1e10 } }, { period: 'today', market: 'mid' })).toBe(
      'Mid caps ($2B–$10B) · ranked by today’s change',
    );
    expect(describeRankingScope({}, { period: 'last-year', market: 'small' })).toBe('Small caps · ranked by 52-week change');
  });

  it('words what was asked for, for the notes', () => {
    expect(describeQuery({ period: 'today', market: 'mid-large' })).toBe('today among mid & large caps');
    expect(describeQuery({ period: 'last-year', market: 'small' })).toBe('over the past year among small caps');
  });

  it('offers every period and market the API takes, in order, with the usual bounds as hints', () => {
    expect(PERIOD_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ['today', 'Today'],
      ['last-year', 'Past year'],
    ]);
    expect(MARKET_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ['small', 'Small'],
      ['mid', 'Mid'],
      ['mid-large', 'Mid + Large'],
      ['large', 'Large'],
    ]);
    expect(MARKET_OPTIONS.map((o) => o.hint)).toEqual([
      'Small caps: market cap under $2B',
      'Mid caps: market cap $2B–$10B',
      'Mid and large caps together: market cap $2B and up',
      'Large caps: market cap $10B and up',
    ]);
  });
});

describe('describeMarketCapRange', () => {
  it('words a bucket by the bounds it has', () => {
    expect(describeMarketCapRange({ minMarketCap: 2e9 })).toBe('market cap ≥ $2B');
    expect(describeMarketCapRange({ minMarketCap: 2e9, maxMarketCap: 1e10 })).toBe('market cap $2B–$10B');
    expect(describeMarketCapRange({ maxMarketCap: 3e8, minPrice: 5 })).toBe('market cap < $300M');
    expect(describeMarketCapRange({ minPrice: 5 })).toBeUndefined();
    expect(describeMarketCapRange(undefined)).toBeUndefined();
    expect(formatMarketCapBounds({ minMarketCap: 1e10 })).toBe('≥ $10B');
    expect(describeFilters('us', { minMarketCap: 3e8, maxMarketCap: 2e9, minPrice: 1 })).toBe('US · market cap $300M–$2B · price ≥ $1.00');
  });
});

describe('describeMarketState', () => {
  it('reads the session off the most recently traded stock', () => {
    expect(describeMarketState(TECH)).toBe('Market closed');
    const open = ranking([
      { marketState: 'POSTPOST', marketTime: '2026-11-13T21:00:00Z' },
      { marketState: 'REGULAR', marketTime: '2026-11-17T15:00:00Z' },
    ]);
    expect(describeMarketState(open)).toBe('Market open');
    expect(describeMarketState(ranking([{ marketState: 'WEIRD', marketTime: '2026-11-17T15:00:00Z' }]))).toBeUndefined();
    expect(describeMarketState(ranking([{}]))).toBeUndefined();
  });
});

describe('chooseSector', () => {
  const sectors = [
    { key: 'energy', name: 'Energy' },
    { key: 'technology', name: 'Technology' },
  ];

  it('keeps the current choice, else the first preferred that is listed, else the first', () => {
    expect(chooseSector(sectors, 'energy', ['technology'])).toBe('energy');
    expect(chooseSector(sectors, null, ['utilities', 'technology'])).toBe('technology');
    expect(chooseSector(sectors, 'gone', [])).toBe('energy');
    expect(chooseSector([], null, ['technology'])).toBeNull();
  });
});
