import { APP_IDENTITY } from '../../config/appIdentity.ts';
import type { PerformancePeriod } from '../../types/performance.ts';
import type { DateWindow } from '../../types/stock.ts';
import {
  addCalendarDays,
  addCalendarMonths,
  addCalendarYears,
  diffCalendarDays,
  weekdayIndex,
} from '../../utils/date.ts';

/* ---------------------------------------------------------------------------
 * SYNTHETIC `/historic` DATA
 *
 * The offline fixtures under public/data are verbatim captures of the live API, but only
 * for two reference dates. Pattern analysis needs several arbitrary dates, and the market
 * data service (yfinance) is not reachable from a sandbox, so every other reference date is
 * served from here: a deterministic, contract-shaped `/historic?referenceDate=` payload
 * that is unmistakably marked as synthetic (`"synthetic": true` plus a note).
 *
 *   - Same symbol + period + date → byte-identical payload (seeded PRNG), so it is testable.
 *   - Candle schedule mirrors the captures: DAY 7 hourly candles 09:30–15:30 (exchange time,
 *     US-Eastern offset), WEEK 5 trading days, MONTH the trading days of the past month,
 *     HALF_YEAR 13 / YEAR 27 two-weekly candles, FIVE_YEAR 61 monthly candles.
 *   - Prices: a geometric random walk ending at a level derived from the symbol's real
 *     full-day price (drifted by how far the date is from the capture), so the numbers look
 *     plausible for the symbol — but they are NOT market data.
 * ------------------------------------------------------------------------- */

export const SYNTHETIC_NOTE = `SYNTHETIC DATA — generated offline by ${APP_IDENTITY.title} for a reference date without a captured response. Not market data.`;

export interface SyntheticHistoricOptions {
  /** A real price of the symbol to anchor the level on, e.g. `fulldayPrice` from `/stock`. */
  basePrice: number;
  /** The date `basePrice` was observed (`YYYY-MM-DD`); the level drifts away from it over time. */
  basePriceDate?: string;
}

export interface SyntheticCandle {
  datetime: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

/** The `/historic?referenceDate=` response shape, with the synthetic markers. */
export interface SyntheticHistoricPayload {
  ticker: string;
  symbol: string;
  period: PerformancePeriod;
  interval: string;
  synthetic: true;
  note: string;
  results: Record<string, { window: DateWindow; count: number; data: SyntheticCandle[] }>;
}

/** Date of the captured fixtures, whose `fulldayPrice` anchors the synthetic level by default. */
export const DEFAULT_BASE_PRICE_DATE = '2026-10-28';

export const SYNTHETIC_INTERVALS: Readonly<Record<PerformancePeriod, string>> = {
  DAY: '1h',
  WEEK: '1d',
  MONTH: '1d',
  HALF_YEAR: '2wk',
  YEAR: '2wk',
  FIVE_YEAR: '1mo',
};

/* ---- Trading calendar (weekends only; no holiday table) ---- */

function isWeekend(date: string): boolean {
  const day = weekdayIndex(date);
  return day === 0 || day === 6;
}

/** `date` itself when it is a weekday, else the Friday before it. */
export function lastTradingDay(date: string): string {
  let d = date;
  while (isWeekend(d)) d = addCalendarDays(d, -1);
  return d;
}

/** The `count` most recent weekdays ending on `lastTradingDay(end)`, oldest first. */
function tradingDaysEnding(end: string, count: number): string[] {
  const days: string[] = [];
  let d = lastTradingDay(end);
  while (days.length < count) {
    days.unshift(d);
    d = lastTradingDay(addCalendarDays(d, -1));
  }
  return days;
}

/** Weekdays in `[start, end]`, oldest first. */
function tradingDaysBetween(start: string, end: string): string[] {
  const days: string[] = [];
  for (let d = start; d <= end; d = addCalendarDays(d, 1)) if (!isWeekend(d)) days.push(d);
  return days;
}

/** `count` dates `stepDays` apart ending on `lastTradingDay(end)`, oldest first. */
function stepsEnding(end: string, count: number, stepDays: number): string[] {
  const last = lastTradingDay(end);
  return Array.from({ length: count }, (_, i) => addCalendarDays(last, -stepDays * (count - 1 - i)));
}

/**
 * UTC offset of US Eastern time on a date, as the captures carry it (`-04:00` in daylight-saving
 * time — second Sunday of March to first Sunday of November — and `-05:00` otherwise).
 */
export function usEasternOffset(date: string): string {
  const year = date.slice(0, 4);
  const firstSunday = (month: string) => {
    const first = `${year}-${month}-01`;
    return addCalendarDays(first, (7 - weekdayIndex(first)) % 7);
  };
  const dstStart = addCalendarDays(firstSunday('03'), 7);
  const dstEnd = firstSunday('11');
  return date >= dstStart && date < dstEnd ? '-04:00' : '-05:00';
}

const DAY_HOURS = [9, 10, 11, 12, 13, 14, 15];

/** The candle timestamps (`datetime` values) a period has, anchored on a reference date. Pure. */
export function syntheticCandleDates(period: PerformancePeriod, referenceDate: string): string[] {
  switch (period) {
    case 'DAY': {
      const day = lastTradingDay(referenceDate);
      const offset = usEasternOffset(day);
      return DAY_HOURS.map((h) => `${day}T${String(h).padStart(2, '0')}:30:00${offset}`);
    }
    case 'WEEK':
      return tradingDaysEnding(referenceDate, 5);
    case 'MONTH':
      return tradingDaysBetween(addCalendarDays(addCalendarMonths(referenceDate, -1), 1), referenceDate);
    case 'HALF_YEAR':
      return stepsEnding(referenceDate, 13, 14);
    case 'YEAR':
      return stepsEnding(referenceDate, 27, 14);
    case 'FIVE_YEAR': {
      const last = lastTradingDay(referenceDate);
      return Array.from({ length: 61 }, (_, i) => addCalendarMonths(last, -(60 - i)));
    }
  }
}

/** The calendar window a period covers when anchored on a reference date, as the API reports it. */
export function syntheticWindow(period: PerformancePeriod, referenceDate: string): DateWindow {
  const end = referenceDate;
  switch (period) {
    case 'DAY':
      return { start: lastTradingDay(referenceDate), end };
    case 'WEEK':
      return { start: tradingDaysEnding(referenceDate, 5)[0], end };
    case 'MONTH':
      return { start: addCalendarDays(addCalendarMonths(referenceDate, -1), 1), end };
    case 'HALF_YEAR':
      return { start: addCalendarMonths(referenceDate, -6), end };
    case 'YEAR':
      return { start: addCalendarYears(referenceDate, -1), end };
    case 'FIVE_YEAR':
      return { start: addCalendarYears(referenceDate, -5), end };
  }
}

/* ---- Deterministic randomness ---- */

/** FNV-1a 32-bit hash of a string, as a seed. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: a tiny seeded PRNG yielding uniforms in [0, 1). */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roughly standard-normal: the sum of three uniforms, centred and scaled. */
function gaussian(random: () => number): number {
  return (random() + random() + random() - 1.5) * 2;
}

/** Per-candle volatility (standard deviation of the return) by sampling interval. */
const VOLATILITY: Readonly<Record<string, number>> = { '1h': 0.004, '1d': 0.012, '2wk': 0.035, '1mo': 0.055 };

/** Annual drift applied to the base price to derive the level at another date. */
const ANNUAL_DRIFT = 0.08;

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * The price level the synthetic series ends on: the base price drifted by the time between
 * its date and the reference date, times a ±10% wobble that depends on the symbol and date only
 * (so every period of the same date ends near the same level).
 */
export function syntheticLevel(symbol: string, referenceDate: string, options: SyntheticHistoricOptions): number {
  const years = diffCalendarDays(options.basePriceDate ?? DEFAULT_BASE_PRICE_DATE, referenceDate) / 365.25;
  const wobble = 0.9 + 0.2 * createRandom(hashSeed(`${symbol}|${referenceDate}`))();
  return options.basePrice * Math.exp(ANNUAL_DRIFT * years) * wobble;
}

/**
 * A synthetic `/historic?period={period}&referenceDate={referenceDate}` response for `symbol`.
 * Deterministic in its inputs; parses with `parsePriceSeries` like a live payload.
 */
export function generateSyntheticHistoric(
  symbol: string,
  period: PerformancePeriod,
  referenceDate: string,
  options: SyntheticHistoricOptions,
): SyntheticHistoricPayload {
  if (!(options.basePrice > 0)) throw new Error(`Cannot generate synthetic prices for ${symbol} without a positive base price.`);

  const interval = SYNTHETIC_INTERVALS[period];
  const dates = syntheticCandleDates(period, referenceDate);
  const random = createRandom(hashSeed(`${symbol}|${period}|${referenceDate}`));
  const sigma = VOLATILITY[interval];

  // Walk backwards from the level so the last close lands exactly on it.
  const returns = dates.map(() => gaussian(random) * sigma);
  const closes = new Array<number>(dates.length);
  closes[dates.length - 1] = syntheticLevel(symbol, referenceDate, options);
  for (let i = dates.length - 1; i > 0; i--) closes[i - 1] = closes[i] / (1 + returns[i]);

  const data: SyntheticCandle[] = dates.map((datetime, i) => {
    const close = closes[i];
    const open = i === 0 ? close / (1 + returns[0]) : closes[i - 1];
    const upperWick = Math.abs(gaussian(random)) * sigma * 0.6;
    const lowerWick = Math.abs(gaussian(random)) * sigma * 0.6;
    return {
      datetime,
      open: round2(open),
      high: round2(Math.max(open, close) * (1 + upperWick)),
      low: round2(Math.min(open, close) * (1 - lowerWick)),
      close: round2(close),
    };
  });

  return {
    ticker: symbol,
    symbol,
    period,
    interval,
    synthetic: true,
    note: SYNTHETIC_NOTE,
    results: { [referenceDate]: { window: syntheticWindow(period, referenceDate), count: data.length, data } },
  };
}
