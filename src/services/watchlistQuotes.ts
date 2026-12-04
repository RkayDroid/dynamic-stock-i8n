import { directionOf, type MoveDirection, type PastPerformance, type StockDetails } from '../types/stock.ts';
import { DEFAULT_CURRENCY } from '../utils/format.ts';
import { describeVenue, type VenueView } from './sectorAnalytics.ts';

/**
 * Pure view logic of a watchlist's cards: what each stock shows, from its details and the latest
 * session's prices. Unlike a sector ranking there is no volume or market cap here, so the card's
 * facts are the session's low and high, and the venue.
 */

export interface WatchlistQuoteInput {
  symbol: string;
  details?: StockDetails;
  /** The latest session (see `WATCHLIST_QUOTE_PERIOD`); missing while loading or after a failure. */
  performance?: PastPerformance;
}

export interface WatchlistStockView {
  /** 1-based position in the list. */
  position: number;
  symbol: string;
  name?: string;
  currency: string;
  /** Latest price of the session. */
  price: number;
  /** From the session's first price to its latest, in `currency`. */
  change?: number;
  changePercent: number;
  direction: MoveDirection;
  /** The move against the list's biggest, 0 … 1. */
  share: number;
  dayLow: number;
  dayHigh: number;
  venue?: VenueView;
  /** Generated offline data rather than a capture. */
  synthetic: boolean;
}

/**
 * Every stock of a list, in list order, as its card shows it; `null` for one with no session
 * prices (yet). Bars are sized against the biggest move among the stocks that have one.
 */
export function describeWatchlistStocks(inputs: readonly WatchlistQuoteInput[]): (WatchlistStockView | null)[] {
  const biggest = Math.max(0, ...inputs.map((input) => Math.abs(input.performance?.changePercent ?? 0)));
  return inputs.map(({ symbol, details, performance }, index) => {
    if (!performance) return null;
    const first = performance.points[0]?.price;
    const view: WatchlistStockView = {
      position: index + 1,
      symbol,
      currency: details?.currency ?? DEFAULT_CURRENCY,
      price: performance.latestPrice,
      changePercent: performance.changePercent,
      direction: directionOf(performance.changePercent),
      share: biggest > 0 ? Math.abs(performance.changePercent) / biggest : 0,
      dayLow: performance.low.price,
      dayHigh: performance.high.price,
      synthetic: Boolean(performance.synthetic),
    };
    const name = details?.longName ?? details?.displayName;
    if (name !== undefined) view.name = name;
    if (first !== undefined) view.change = performance.latestPrice - first;
    if (details?.exchange) view.venue = describeVenue(details.exchange);
    return view;
  });
}
