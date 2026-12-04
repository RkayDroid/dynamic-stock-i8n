import type { MoveDirection } from '../types/stock.ts';
/**
 * Pure display formatters for stock detail fields. All output is English
 * (`en-US`) to match the rest of the UI and stay deterministic in tests.
 */

const LOCALE = 'en-US';
export const DEFAULT_CURRENCY = 'USD';

/**
 * Formats a price in the given ISO-4217 currency, e.g. `(347.725, 'USD') → "$347.73"`.
 * Well-formed but unknown codes render as `"XYZ 347.73"` (Intl's own fallback);
 * malformed codes, which would make Intl throw, render as `"347.73 <code>"`.
 */
export function formatPrice(value: number, currency: string = DEFAULT_CURRENCY): string {
  try {
    return new Intl.NumberFormat(LOCALE, { style: 'currency', currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

/** `(1234.5, 'USD') → "+$1,234.50"`, `(-3, 'EUR') → "−€3.00"`: an amount with its sign (a true minus). */
export function formatSignedAmount(value: number, currency: string = DEFAULT_CURRENCY): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatPrice(Math.abs(value), currency)}`;
}

/** A number of shares: `20 → "20"`, `2.5 → "2.5"`, `1234.125 → "1,234.125"` (up to 6 decimals). */
export function formatQuantity(quantity: number): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 6 }).format(quantity);
}

/** The figures of a candle the chart reads out; `price` is the close, as in `TrendPoint`. */
export interface CandleFigures {
  label: string;
  high: number;
  low: number;
  price: number;
}

/**
 * One-line description of a candle for assistive tech / SVG `<title>`s, e.g.
 * "Oct 21, 2026: close $282.50 (high $283.00, low $274.70)".
 */
export function describeCandle(candle: CandleFigures, currency?: string): string {
  const f = (value: number) => formatPrice(value, currency);
  return `${candle.label}: close ${f(candle.price)} (high ${f(candle.high)}, low ${f(candle.low)})`;
}

/** Friendly names for the exchange codes the API is known to return. */
export const EXCHANGE_NAMES: Readonly<Record<string, string>> = {
  NMS: 'NASDAQ Global Select Market',
  NGM: 'NASDAQ Global Market',
  NCM: 'NASDAQ Capital Market',
  NYQ: 'New York Stock Exchange',
  ASE: 'NYSE American',
  PCX: 'NYSE Arca',
};

/** Full exchange name for a code such as "NMS", or `undefined` when unknown. */
export function describeExchange(code: string): string | undefined {
  return EXCHANGE_NAMES[code.toUpperCase()];
}

/**
 * Humanises a market identifier: `"us_market" → "US Market"`.
 * Short tokens (≤ 3 chars) are treated as region codes and upper-cased.
 */
export function formatMarket(market: string): string {
  return market
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((token) => (token.length <= 3 ? token.toUpperCase() : token[0].toUpperCase() + token.slice(1)))
    .join(' ');
}

function displayName(type: 'currency', code: string): string | undefined {
  try {
    const name = new Intl.DisplayNames([LOCALE], { type, fallback: 'none' }).of(code);
    // Some engines echo the code back instead of honouring `fallback: 'none'`.
    return name && name !== code ? name : undefined;
  } catch {
    return undefined;
  }
}

/** `"USD" → "US Dollar"`, or `undefined` for unknown codes. */
export function describeCurrency(code: string): string | undefined {
  return displayName('currency', code.toUpperCase());
}

const INTERVAL_UNITS: Readonly<Record<string, [singular: string, adverb: string]>> = {
  m: ['minute', 'every minute'],
  h: ['hour', 'hourly'],
  d: ['day', 'daily'],
  wk: ['week', 'weekly'],
  mo: ['month', 'monthly'],
  y: ['year', 'yearly'],
};

/**
 * Describes an API sampling interval: `"1h" → "hourly"`, `"1d" → "daily"`,
 * `"2wk" → "every 2 weeks"`, `"1mo" → "monthly"`. Unknown formats are returned as-is.
 */
export function describeInterval(interval: string): string {
  const match = /^(\d+)\s*(m|h|d|wk|mo|y)$/i.exec(interval.trim());
  if (!match) return interval;
  const count = Number(match[1]);
  const [singular, adverb] = INTERVAL_UNITS[match[2].toLowerCase()];
  return count === 1 ? adverb : `every ${count} ${singular}s`;
}

/** A percentage with an explicit sign and two decimals (or `digits`): `+1.25%`, `-0.80%`, `0.00%`. */
export function formatSignedPercent(value: number, digits = 2): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
}

/** A fraction as a percentage: `(0.13783) → "13.8%"`, `(0.02, 0) → "2%"`. */
export function formatFractionPercent(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

/**
 * A large amount in compact notation: `(10279999488, 'USD') → "$10.28B"`, `-3.97e9 → "-$3.97B"`.
 * Falls back like {@link formatPrice} for codes Intl rejects.
 */
export function formatCompactPrice(value: number, currency: string = DEFAULT_CURRENCY): string {
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: 'currency',
      currency,
      notation: 'compact',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 2 }).format(value)} ${currency}`;
  }
}

/**
 * An ISO timestamp in UTC, minute precision: `"2026-11-14T15:00:55Z" → "Nov 14, 2026, 15:00 UTC"`.
 * UTC so the "as of" reads the same for every user (and in tests). Unparseable input is returned as-is.
 */
export function formatUtcTimestamp(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return iso;
  const text = new Intl.DateTimeFormat(LOCALE, {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(time);
  return `${text} UTC`;
}

/**
 * A move in words, for sentences (accessible names): `('down', -12.5) → "down 12.50%"`. The word
 * carries the direction, so the figure goes unsigned; `flat` → `"unchanged"`.
 */
export function describeMove(direction: MoveDirection, changePercent: number): string {
  return direction === 'flat' ? 'unchanged' : `${direction} ${Math.abs(changePercent).toFixed(2)}%`;
}
