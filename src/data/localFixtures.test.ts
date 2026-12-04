import { describe, expect, it } from 'vitest';
import { computeHighLow } from '../services/stockAnalytics.ts';
import { PERFORMANCE_PERIODS } from '../types/performance.ts';
import { parsePriceSeries } from './priceSeries.ts';
import { OFFLINE_RANKINGS, OFFLINE_SECTORS } from './providers/LocalSectorProvider.ts';
import { OFFLINE_REFERENCE_DATES, OFFLINE_SYMBOLS } from './providers/LocalStockProvider.ts';
import { parseSectorList, parseTopPerformers } from './sectors.ts';
import { LOCAL_SYMBOL_DIRECTORY_PATH } from './providers/SymbolDirectoryProvider.ts';
import { parseStockDetails } from './stockDetails.ts';
import { parseStockInsights } from './stockInsights.ts';
import { parseSymbolDirectory } from './symbolDirectory.ts';
import { MARKET_SIZES, TOP_PERFORMERS_PERIODS, type MarketSize, type TopPerformersPeriod } from '../types/sector.ts';

/**
 * Guards the offline fixtures under `public/data/`: every file the offline provider
 * can ask for exists, parses under the live contract, and matches its file name.
 * (The provider resolves files by symbol and period, so a mismatch would be silent.)
 */
const served = import.meta.glob<unknown>('../../public/data/*.json', { eager: true, import: 'default' });
const byName = Object.fromEntries(Object.entries(served).map(([p, v]) => [p.split('/').pop()!, v]));

/** The symbol directory lives in the same folder but is not a per-symbol fixture. */
const DIRECTORY_FILE = LOCAL_SYMBOL_DIRECTORY_PATH.split('/').pop()!;
/**
 * Mock `/insights` responses (`insights-{SYMBOL}.json`), one per offline symbol. Checked
 * separately from the captured fixtures, since they are not captures.
 */
const INSIGHTS_FILE = /^insights-(.+)\.json$/;
/**
 * The top performers' data: `sector.json` (the sector list) and `sector-{key}-{period}-{market}.json`
 * (one sector's ranking for a period and market). Checked separately from the per-symbol fixtures below.
 */
const SECTOR_LIST_FILE = 'sector.json';
const RANKING_FILE = new RegExp(`^sector-([a-z0-9-]+)-(${TOP_PERFORMERS_PERIODS.join('|')})-(${[...MARKET_SIZES].sort((a, b) => b.length - a.length).join('|')})\\.json$`);
const SECTOR_FILE = /^sector(-[a-z0-9_-]+)?\.json$/;
const rankingKeys = Object.keys(byName).flatMap((name) => {
  const match = RANKING_FILE.exec(name);
  return match ? [`${match[1]}|${match[2]}|${match[3]}`] : [];
});
const insightsNames = Object.keys(byName).filter((name) => INSIGHTS_FILE.test(name));
const fixtureNames = Object.keys(byName).filter(
  (name) => name !== DIRECTORY_FILE && !INSIGHTS_FILE.test(name) && !SECTOR_FILE.test(name),
);

const PERIODS = PERFORMANCE_PERIODS.map((p) => p.value);

describe('public/data fixtures', () => {
  const VARIANTS = Object.values(OFFLINE_REFERENCE_DATES);

  it('cover every offline symbol with details plus historic data for all six periods and reference dates, and nothing else', () => {
    const expected = OFFLINE_SYMBOLS.flatMap((s) => [
      `detail-${s}.json`,
      ...PERIODS.flatMap((p) => [`historic-${s}-${p}.json`, ...VARIANTS.map((v) => `historic-${s}-${p}-${v}.json`)]),
    ]);
    expect(fixtureNames.sort()).toEqual(expected.sort());
    expect(fixtureNames).toHaveLength(OFFLINE_SYMBOLS.length * (1 + PERIODS.length * (1 + VARIANTS.length)));
  });

  it('hold a mock insights response for every offline symbol, and for nothing else', () => {
    expect(insightsNames.sort()).toEqual(OFFLINE_SYMBOLS.map((s) => `insights-${s}.json`).sort());
  });

  it.each(OFFLINE_SYMBOLS)('insights-%s.json parses for its symbol and says it is mock data', (symbol) => {
    const raw = byName[`insights-${symbol}.json`] as { note?: string };
    const insights = parseStockInsights(raw);
    expect(insights.symbol).toBe(symbol);
    // Made up for offline testing, so it must never pass for analyst data.
    expect(insights.synthetic).toBe(true);
    expect(raw.note).toMatch(/^MOCK DATA/);
  });

  it('mock insights cover the cases the UI distinguishes', () => {
    const all = Object.fromEntries(OFFLINE_SYMBOLS.map((s) => [s, parseStockInsights(byName[`insights-${s}.json`])]));
    const price = (s: string) => parseStockDetails(byName[`detail-${s}.json`]).fulldayPrice!;
    // A target below today's price (red ▼), and above it (green ▲).
    expect(all.TSLA.priceTarget!.mean!).toBeLessThan(price('TSLA'));
    expect(all.AAPL.priceTarget!.mean!).toBeGreaterThan(price('AAPL'));
    // Net debt and net cash; shrinking revenue; a loss.
    expect(all.AAPL.financialHealth!.totalDebt!).toBeGreaterThan(all.AAPL.financialHealth!.totalCash!);
    expect(all.GOOG.financialHealth!.totalCash!).toBeGreaterThan(all.GOOG.financialHealth!.totalDebt!);
    expect(all.TSLA.financialHealth!.revenueGrowth!).toBeLessThan(0);
    expect(all.RBLX.financialHealth!.profitMargin!).toBeLessThan(0);
    // Partial coverage: two analysts but no consensus ("none"), no targets.
    expect(all['BRK.A'].recommendation).toEqual({ analystCount: 2 });
    expect(all['BRK.A'].priceTarget).toBeUndefined();
    // Every consensus step the meter can light, bar Underperform/Sell, appears.
    expect(new Set(OFFLINE_SYMBOLS.map((s) => all[s].recommendation?.key).filter(Boolean))).toEqual(
      new Set(['buy', 'strong_buy', 'hold']),
    );
  });

  describe(DIRECTORY_FILE, () => {
    const entries = parseSymbolDirectory(byName[DIRECTORY_FILE]);
    const symbols = new Set(entries.map((e) => e.symbol));

    it('parses to thousands of usable entries, sorted and unique', () => {
      expect(entries.length).toBeGreaterThan(6000);
      expect(symbols.size).toBe(entries.length);
      expect(entries.map((e) => e.symbol)).toEqual([...entries.map((e) => e.symbol)].sort());
    });

    it('knows every offline symbol — including BRK.A, which the feed spells BRK/A', () => {
      for (const symbol of OFFLINE_SYMBOLS) expect(symbols.has(symbol), symbol).toBe(true);
    });

    it('carries readable short names for the offline symbols', () => {
      const byNameOf = (symbol: string) => entries.find((e) => e.symbol === symbol)!.shortName;
      expect(byNameOf('AAPL')).toBe('Apple Inc.');
      expect(byNameOf('GOOG')).toBe('Alphabet Inc.');
      expect(byNameOf('BRK.A')).toMatch(/^Berkshire Hathaway/);
    });

    it('offers nothing a provider would reject (preferred issues, blanks, over-long tickers)', () => {
      for (const { symbol } of entries) expect(symbol).toMatch(/^[A-Z0-9][A-Z0-9.-]{0,9}$/);
    });
  });

  it.each(OFFLINE_SYMBOLS)('detail-%s.json parses and matches its file name', (symbol) => {
    const details = parseStockDetails(byName[`detail-${symbol}.json`]);
    expect(details.symbol).toBe(symbol);
    expect(details.fulldayPrice).toEqual(expect.any(Number));
  });

  it.each(OFFLINE_SYMBOLS.flatMap((s) => PERIODS.map((p) => [s, p] as const)))(
    'historic-%s-%s.json parses for the symbol and period in its name and yields a high/low',
    (symbol, period) => {
      const series = parsePriceSeries(byName[`historic-${symbol}-${period}.json`], { symbol, period });
      expect(series.records.length).toBeGreaterThan(1);
      expect(series.interval).toMatch(/^\d+(h|d|wk|mo)$/);

      const { high, low } = computeHighLow(series.records);
      expect(low.price).toBeLessThanOrEqual(high.price);
      expect(series.records.map((r) => r.date)).toEqual(expect.arrayContaining([high.occurredAt, low.occurredAt]));
    },
  );

  it.each(
    OFFLINE_SYMBOLS.flatMap((s) => PERIODS.flatMap((p) => Object.entries(OFFLINE_REFERENCE_DATES).map(([d, v]) => [s, p, v, d] as const))),
  )('historic-%s-%s-%s.json holds the window for reference date %s', (symbol, period, variant, referenceDate) => {
    const series = parsePriceSeries(byName[`historic-${symbol}-${period}-${variant}.json`], { symbol, period, referenceDate });
    expect(series.referenceDate).toBe(referenceDate);
    expect(series.window?.end).toBe(referenceDate);
    expect(series.records.length).toBeGreaterThan(1);
    expect(series.records[series.records.length - 1].date.slice(0, 10)).toBe(referenceDate);
  });
});

describe('public/data sector fixtures', () => {
  const sectors = parseSectorList(byName[SECTOR_LIST_FILE]);

  it('list the sectors', () => {
    expect(sectors.length).toBeGreaterThan(0);
  });

  it('hold a ranking for exactly what OFFLINE_RANKINGS names, each for a listed sector, and no file of another shape', () => {
    expect([...rankingKeys].sort()).toEqual([...OFFLINE_RANKINGS].sort());
    for (const key of rankingKeys) expect(sectors.map((s) => s.key)).toContain(key.split('|')[0]);
    const sectorFiles = Object.keys(byName).filter((name) => SECTOR_FILE.test(name) && name !== SECTOR_LIST_FILE);
    expect(sectorFiles.every((name) => RANKING_FILE.test(name))).toBe(true);
    expect(OFFLINE_SECTORS).toContain('technology');
  });

  it.each(OFFLINE_RANKINGS)('the ranking %s parses as that sector’s, period’s and market’s, with performers', (id) => {
    const [key, period, market] = id.split('|') as [string, TopPerformersPeriod, MarketSize];
    const ranking = parseTopPerformers(byName[`sector-${key}-${period}-${market}.json`], { sectorKey: key, query: { period, market } });
    expect(ranking.sector.name).toBe(sectors.find((s) => s.key === key)?.name);
    expect(ranking).toMatchObject({ period, market });
    expect(ranking.performers.length).toBeGreaterThan(0);
  });

  it('use the sector names /stock reports, so a stock’s sector can be matched to its ranking', () => {
    const names = new Set(sectors.map((s) => s.name));
    for (const symbol of OFFLINE_SYMBOLS) {
      const { sector } = parseStockDetails(byName[`detail-${symbol}.json`]);
      if (sector) expect(names).toContain(sector);
    }
  });
});
