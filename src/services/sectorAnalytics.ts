import type {
  MarketSize,
  RankingMetric,
  Sector,
  SectorFilters,
  SectorPerformer,
  SectorTopPerformers,
  TopPerformersPeriod,
  TopPerformersQuery,
} from '../types/sector.ts';
import { directionOf, type MoveDirection } from '../types/stock.ts';
import { DEFAULT_CURRENCY, formatCompactPrice, formatPrice } from '../utils/format.ts';

/**
 * Pure view logic of the sector top performers: what each ranked stock is shown as, and what the
 * card should warn about. The sample rankings put thinly traded over-the-counter quotes at the
 * top, so a move is always shown with what it rests on — venue, volume, when it last traded.
 */

/**
 * Fewer shares than this traded in the session and a % move says little (one trade can make it).
 * A product choice, not a market standard; see docs/sector-top-performers-options.md.
 */
export const THIN_VOLUME_SHARES = 10_000;

/** What a ranking's headline % measures, per ranking metric (the card badge's hover text). */
export const METRIC_TITLES: Readonly<Record<RankingMetric, string>> = {
  changePercent: 'Change since the previous close',
  fiftyTwoWeekChangePercent: 'Change over the past 52 weeks',
};

/** How a move over each metric's span is said in a sentence ("up 4.2% today"). */
export const METRIC_PHRASES: Readonly<Record<RankingMetric, string>> = {
  changePercent: 'today',
  fiftyTwoWeekChangePercent: 'over 52 weeks',
};

export interface PeriodOption {
  value: TopPerformersPeriod;
  /** On the toggle: "Today". */
  label: string;
  /** In a sentence: "No top performers for Technology today …". */
  phrase: string;
  /** In the caption: "ranked by today’s change". */
  rankedBy: string;
}

/** The periods, in the toggle's order. */
export const PERIOD_OPTIONS: readonly PeriodOption[] = [
  { value: 'today', label: 'Today', phrase: 'today', rankedBy: 'ranked by today’s change' },
  { value: 'last-year', label: 'Past year', phrase: 'over the past year', rankedBy: 'ranked by 52-week change' },
];

export interface MarketOption {
  value: MarketSize;
  /** On the toggle: "Mid + Large". */
  label: string;
  /** In a sentence: "mid & large caps". */
  phrase: string;
  /**
   * The bucket's usual bounds, as the toggle's hover hint — before any answer says what they are.
   * Yahoo's screens (as yfinance predefines them): `day_gainers` takes ≥ $2B (the bounds the API
   * reports for `mid-large`), `small_cap_gainers` < $2B, the large-cap screens ≥ $10B (the bounds
   * the API reports for `large`); mid is what lies between. The caption shows the bounds the
   * response itself reports, which win.
   */
  hint: string;
}

/** The market-cap buckets, in the toggle's order. */
export const MARKET_OPTIONS: readonly MarketOption[] = [
  { value: 'small', label: 'Small', phrase: 'small caps', hint: 'Small caps: market cap under $2B' },
  { value: 'mid', label: 'Mid', phrase: 'mid caps', hint: 'Mid caps: market cap $2B–$10B' },
  { value: 'mid-large', label: 'Mid + Large', phrase: 'mid & large caps', hint: 'Mid and large caps together: market cap $2B and up' },
  { value: 'large', label: 'Large', phrase: 'large caps', hint: 'Large caps: market cap $10B and up' },
];

export const periodOption = (period: TopPerformersPeriod): PeriodOption => PERIOD_OPTIONS.find((o) => o.value === period)!;
export const marketOption = (market: MarketSize): MarketOption => MARKET_OPTIONS.find((o) => o.value === market)!;

/** `"today among mid & large caps"`: what was asked for, as a phrase for notes. */
export function describeQuery({ period, market }: TopPerformersQuery): string {
  return `${periodOption(period).phrase} among ${marketOption(market).phrase}`;
}

interface Venue {
  /** Short name for a card: "NASDAQ", "NYSE", "OTC Pink". */
  label: string;
  /** Over the counter rather than a listed exchange. */
  otc: boolean;
}

/** Venue codes as the API sends them (Yahoo-style). Unknown codes are shown as they are. */
const VENUES: Readonly<Record<string, Venue>> = {
  NMS: { label: 'NASDAQ', otc: false },
  NGM: { label: 'NASDAQ', otc: false },
  NCM: { label: 'NASDAQ', otc: false },
  NYQ: { label: 'NYSE', otc: false },
  ASE: { label: 'NYSE American', otc: false },
  PCX: { label: 'NYSE Arca', otc: false },
  PNK: { label: 'OTC Pink', otc: true },
};

export interface VenueView extends Venue {
  code: string;
  /** False for a code the app has no name for (e.g. `OID`): shown raw, not classified. */
  known: boolean;
}

export function describeVenue(code: string): VenueView {
  const venue = VENUES[code.toUpperCase()];
  return venue ? { code, known: true, ...venue } : { code, known: false, label: code, otc: false };
}

export interface PerformerView {
  rank: number;
  symbol: string;
  name?: string;
  currency: string;
  price: number;
  /** The figure the ranking is by (`rankedBy`), so what {@link changePercent} measures. */
  metric: RankingMetric;
  /** The move the stock is ranked on, in percent: today's change, or the 52-week change. */
  changePercent: number;
  /** Direction of {@link changePercent}. */
  direction: MoveDirection;
  /** Change in `currency` since the previous close (today's, whatever the ranking is by). */
  change?: number;
  /** Change in percent since the previous close, when served. */
  dayChangePercent?: number;
  /** Change in percent over the past 52 weeks, when served. */
  yearChangePercent?: number;
  /** The move against the biggest move in the list, 0 … 1 — the length of the card's bar. */
  share: number;
  marketCap?: number;
  volume?: number;
  venue?: VenueView;
  marketTime?: string;
  /** Fewer than {@link THIN_VOLUME_SHARES} shares traded. Only judged for a ranking by today's move. */
  thin: boolean;
  /**
   * Last traded on an earlier day than the freshest stock in the list: the move is not the latest
   * session's. Only judged for a ranking by today's move.
   */
  stale: boolean;
  /** Thin or stale: the move deserves less trust (the card says why). */
  cautious: boolean;
}

const utcDay = (iso: string) => new Date(iso).toISOString().slice(0, 10);

function latestDay(performers: readonly SectorPerformer[]): string | undefined {
  const days = performers.flatMap((p) => (p.marketTime ? [utcDay(p.marketTime)] : []));
  return days.length ? days.reduce((a, b) => (a > b ? a : b)) : undefined;
}

/** The move a performer is ranked on; the parser guarantees it for the ranking's metric. */
function rankedMove(p: SectorPerformer, metric: RankingMetric): number {
  return p[metric] ?? 0;
}

/**
 * Every performer of a ranking, in rank order, with what its card shows and warns about. The
 * headline move (and the bar) is the figure the ranking is by — today's change, or the 52-week
 * change — so the cards read in rank order.
 *
 * The cautions (thin volume, a last trade before the latest session) describe one session, so
 * they are only judged when the ranking is by today's move; over 52 weeks, volume is a plain fact.
 */
export function describePerformers(ranking: SectorTopPerformers): PerformerView[] {
  const { performers, rankedBy: metric } = ranking;
  const biggest = Math.max(0, ...performers.map((p) => Math.abs(rankedMove(p, metric))));
  const latest = latestDay(performers);
  const bySession = metric === 'changePercent';

  return performers.map((p) => {
    const move = rankedMove(p, metric);
    const thin = bySession && p.volume !== undefined && p.volume < THIN_VOLUME_SHARES;
    const stale = bySession && Boolean(p.marketTime && latest && utcDay(p.marketTime) < latest);
    const view: PerformerView = {
      rank: p.rank,
      symbol: p.symbol,
      currency: p.currency ?? DEFAULT_CURRENCY,
      price: p.price,
      metric,
      changePercent: move,
      direction: directionOf(move),
      share: biggest > 0 ? Math.abs(move) / biggest : 0,
      thin,
      stale,
      cautious: thin || stale,
    };
    if (p.name !== undefined) view.name = p.name;
    if (p.change !== undefined) view.change = p.change;
    if (p.changePercent !== undefined) view.dayChangePercent = p.changePercent;
    if (p.fiftyTwoWeekChangePercent !== undefined) view.yearChangePercent = p.fiftyTwoWeekChangePercent;
    if (p.marketCap !== undefined) view.marketCap = p.marketCap;
    if (p.volume !== undefined) view.volume = p.volume;
    if (p.exchange !== undefined) view.venue = describeVenue(p.exchange);
    if (p.marketTime !== undefined) view.marketTime = p.marketTime;
    return view;
  });
}

/** Why a card's move deserves care, as one sentence — or `undefined` when it does not. */
export function describeCaution(view: PerformerView, formatDate: (iso: string) => string = formatShortDate): string | undefined {
  const reasons = [
    view.thin && view.volume !== undefined && `only ${formatShares(view.volume)} traded`,
    view.stale && view.marketTime && `last traded ${formatDate(view.marketTime)}, before the latest session`,
  ].filter(Boolean);
  if (!reasons.length) return undefined;
  const text = reasons.join('; ');
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/** `100 → "100 shares"`, `1 → "1 share"`, `2_223_915 → "2.2M shares"`. */
export function formatShares(volume: number): string {
  return `${formatVolume(volume)} ${volume === 1 ? 'share' : 'shares'}`;
}

/** `976_056 → "976.1K"`, `87 → "87"`. */
export function formatVolume(volume: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(volume);
}

/** `"2026-11-13T21:00:00Z" → "Nov 13"`, in UTC so it reads the same for every user. */
export function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(iso));
}

/** `"2026-11-17T02:00:00Z" → "02:00 UTC"`. */
export function formatUtcTime(iso: string): string {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  return `${time} UTC`;
}

/** The market-cap bounds alone: `"≥ $2B"`, `"$2B–$10B"`, `"< $2B"`. */
export function formatMarketCapBounds(filters: SectorFilters | undefined): string | undefined {
  const min = filters?.minMarketCap;
  const max = filters?.maxMarketCap;
  if (min !== undefined && max !== undefined) return `${formatCompactPrice(min)}–${formatCompactPrice(max)}`;
  if (min !== undefined) return `≥ ${formatCompactPrice(min)}`;
  if (max !== undefined) return `< ${formatCompactPrice(max)}`;
  return undefined;
}

/** The market-cap bounds: `"market cap ≥ $2B"`, `"market cap $2B–$10B"`, `"market cap < $300M"`. */
export function describeMarketCapRange(filters: SectorFilters | undefined): string | undefined {
  const bounds = formatMarketCapBounds(filters);
  return bounds && `market cap ${bounds}`;
}

/**
 * What a ranking covers and how it is ordered, for the line above the cards:
 * `"Mid & large caps (≥ $2B) · price ≥ $5.00 · US · ranked by today’s change"`. The bucket and
 * order are the ones asked for (a ranking for others is rejected on parsing); the bounds are the
 * ones the response reports.
 */
export function describeRankingScope(ranking: Pick<SectorTopPerformers, 'region' | 'filters'>, query: TopPerformersQuery): string {
  const market = marketOption(query.market).phrase;
  const bounds = formatMarketCapBounds(ranking.filters);
  return [
    `${market[0].toUpperCase()}${market.slice(1)}${bounds ? ` (${bounds})` : ''}`,
    ranking.filters?.minPrice !== undefined && `price ≥ ${formatPrice(ranking.filters.minPrice)}`,
    ranking.region?.toUpperCase(),
    periodOption(query.period).rankedBy,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** What qualified for the ranking: `"US · market cap ≥ $2B · price ≥ $5.00"`. */
export function describeFilters(region: string | undefined, filters: SectorFilters | undefined): string | undefined {
  const parts = [
    region?.toUpperCase(),
    describeMarketCapRange(filters),
    filters?.minPrice !== undefined && `price ≥ ${formatPrice(filters.minPrice)}`,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

const MARKET_STATES: Readonly<Record<string, string>> = {
  PRE: 'Pre-market',
  REGULAR: 'Market open',
  POST: 'After hours',
  POSTPOST: 'Market closed',
  PREPRE: 'Market closed',
  CLOSED: 'Market closed',
};

/**
 * The session the ranking's prices are from, read off the most recently traded stock — the OTC
 * quotes that last traded days ago say nothing about the market now.
 */
export function describeMarketState(ranking: SectorTopPerformers): string | undefined {
  const freshest = ranking.performers
    .filter((p) => p.marketTime && p.marketState)
    .reduce<SectorPerformer | undefined>((best, p) => (!best || p.marketTime! > best.marketTime! ? p : best), undefined);
  return freshest ? MARKET_STATES[freshest.marketState!] : undefined;
}

/**
 * The sector to show first: the current choice while it exists, else the first of `preferred`
 * that is listed (e.g. the sectors with offline data), else the first listed. `null` for no sectors.
 */
export function chooseSector(
  sectors: readonly Sector[],
  current: string | null,
  preferred: readonly string[] = [],
): string | null {
  const keys = new Set(sectors.map((s) => s.key));
  if (current && keys.has(current)) return current;
  return preferred.find((key) => keys.has(key)) ?? sectors[0]?.key ?? null;
}
