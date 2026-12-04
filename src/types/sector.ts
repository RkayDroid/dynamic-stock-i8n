/** A market sector the system ranks stocks in — an entry of `GET /sector`. */
export interface Sector {
  /** Stable identifier used in URLs, e.g. `technology`. */
  key: string;
  /** Display name, e.g. `Technology` — the same name `/stock/{symbol}` reports as a stock's sector. */
  name: string;
}

/**
 * `period` of `GET /sector/{key}/top-performers`: what the ranking measures the move over —
 * `today` ranks by the change since the previous close, `last-year` by the 52-week change.
 */
export const TOP_PERFORMERS_PERIODS = ['today', 'last-year'] as const;
export type TopPerformersPeriod = (typeof TOP_PERFORMERS_PERIODS)[number];

/**
 * `market` of `GET /sector/{key}/top-performers`: the market-cap bucket a stock must be in to be
 * ranked. `mid-large` is mid and large caps together. The bounds are the server's; each response
 * states them in its `filters`.
 */
export const MARKET_SIZES = ['small', 'mid', 'mid-large', 'large'] as const;
export type MarketSize = (typeof MARKET_SIZES)[number];

/** The optional query of `GET /sector/{key}/top-performers`; the client always sends both. */
export interface TopPerformersQuery {
  period: TopPerformersPeriod;
  market: MarketSize;
}

/**
 * What the client asks for until the user chooses: today's moves of mid and large caps — the
 * same ranking the endpoint served before it took parameters (market cap ≥ $2B).
 */
export const DEFAULT_TOP_PERFORMERS_QUERY: TopPerformersQuery = { period: 'today', market: 'mid-large' };

export function isTopPerformersPeriod(value: unknown): value is TopPerformersPeriod {
  return (TOP_PERFORMERS_PERIODS as readonly unknown[]).includes(value);
}

export function isMarketSize(value: unknown): value is MarketSize {
  return (MARKET_SIZES as readonly unknown[]).includes(value);
}

/** `"technology|today|mid-large"`: one ranking's identity, e.g. as a cache key. */
export function topPerformersRequestKey(sectorKey: string, { period, market }: TopPerformersQuery): string {
  return `${sectorKey}|${period}|${market}`;
}

/** The performer field a ranking is ordered by (`rankedBy`). */
export const RANKING_METRICS = ['changePercent', 'fiftyTwoWeekChangePercent'] as const;
export type RankingMetric = (typeof RANKING_METRICS)[number];

export function isRankingMetric(value: unknown): value is RankingMetric {
  return (RANKING_METRICS as readonly unknown[]).includes(value);
}

/** The figure a period ranks by, for a response that does not say (`rankedBy` missing). */
export function metricOfPeriod(period: TopPerformersPeriod | undefined): RankingMetric {
  return period === 'last-year' ? 'fiftyTwoWeekChangePercent' : 'changePercent';
}

/** One ranked stock of `GET /sector/{key}/top-performers`. */
export interface SectorPerformer {
  /** 1 = best performer, as ranked by the server. */
  rank: number;
  symbol: string;
  /** Company name; may be missing. */
  name?: string;
  /** Latest price, in `currency`. */
  price: number;
  /**
   * Change in percent against the previous close: `22.7` means +22.7 %. Always there when the
   * ranking is by it; otherwise it may be missing.
   */
  changePercent?: number;
  /**
   * Change in percent over the past 52 weeks: `49.6` means +49.6 %. Always there when the ranking
   * is by it (`period=last-year`); otherwise it may be missing.
   */
  fiftyTwoWeekChangePercent?: number;
  /** Change in `currency` against the previous close. */
  change?: number;
  previousClose?: number;
  marketCap?: number;
  /** Shares traded in the session the price is from. */
  volume?: number;
  /** ISO-4217 code of the prices; USD when missing. */
  currency?: string;
  /** Venue code, e.g. `NMS`, `NYQ`, `PNK`. */
  exchange?: string;
  /** Market session the quote is from, e.g. `REGULAR`, `POST`, `POSTPOST`. */
  marketState?: string;
  /** When the price was last traded (ISO-8601). */
  marketTime?: string;
}

/** What a stock had to pass to be ranked at all. */
export interface SectorFilters {
  minMarketCap?: number;
  /** Upper bound of the market-cap bucket; missing (`null` on the wire) means none. */
  maxMarketCap?: number;
  minPrice?: number;
}

/** `GET /sector/{key}/top-performers`: a sector's best performers over a period, in a market-cap bucket. */
export interface SectorTopPerformers {
  sector: Sector;
  /** The period the ranking is for, as echoed by the server; missing from older responses. */
  period?: TopPerformersPeriod;
  /** The market-cap bucket the ranking is for, as echoed by the server; missing from older responses. */
  market?: MarketSize;
  /**
   * The performer field the ranking is ordered by. Always set once parsed: taken from `rankedBy`,
   * or derived from {@link period} when the server does not say (see {@link metricOfPeriod}).
   */
  rankedBy: RankingMetric;
  /** Region code, e.g. `us`. */
  region?: string;
  filters?: SectorFilters;
  /** When the ranking was computed (ISO-8601). */
  asOf?: string;
  /** When the server will compute the next ranking (ISO-8601); the response can be reused until then. */
  nextRefreshAt?: string;
  /** In rank order. */
  performers: SectorPerformer[];
}
