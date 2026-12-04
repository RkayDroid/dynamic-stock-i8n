import type { PerformancePeriod } from '../types/performance.ts';
import type { HighLow, PastPerformance, PriceRecord, PriceSeries, Trend, TrendPoint } from '../types/stock.ts';

/** Direction of `current` relative to `previous`. The first point has no previous → neutral. */
export function computeTrend(current: number, previous: number | undefined): Trend {
  if (previous === undefined || current === previous) return 'neutral';
  return current > previous ? 'up' : 'down';
}

/** Percentage change from `start` to `end`, rounded to 2 decimals. */
export function computeChangePercent(start: number, end: number): number {
  if (start === 0) return 0;
  return parseFloat((((end - start) / start) * 100).toFixed(2));
}

export interface LabelOptions {
  locale?: string | string[];
  timeZone?: string;
}

const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a bare `YYYY-MM-DD` date (daily and coarser samples), false for a full timestamp. */
export function isBareDate(value: string): boolean {
  return BARE_DATE.test(value);
}

/** Formats a full ISO timestamp as e.g. "Oct 21, 03:00 PM" (locale dependent). */
export function formatHourLabel(isoDate: string, options: LabelOptions = {}): string {
  return new Date(isoDate).toLocaleTimeString(options.locale, {
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
    timeZone: options.timeZone,
  });
}

/**
 * Formats a sample timestamp for display. Full timestamps become "Oct 21, 03:00 PM";
 * bare dates become "Oct 21, 2026" and are rendered as calendar dates (in UTC) so they
 * never shift by a day in western time zones.
 */
export function formatPointLabel(date: string, options: LabelOptions = {}): string {
  if (!isBareDate(date)) return formatHourLabel(date, options);
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(options.locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export type LabelFormatter = (date: string) => string;

/**
 * What an axis tick says for each period, i.e. the part of the timestamp that actually varies
 * along the axis. The tooltip and the interval table keep the full {@link formatPointLabel}
 * text; repeating it on every tick only crowds the axis:
 *
 *   - `DAY` covers one session, so the date is the same on every tick → the time alone.
 *   - `WEEK`/`MONTH`/`HALF_YEAR` sample daily or fortnightly → month and day.
 *   - `YEAR` samples fortnightly → the month alone.
 *   - `FIVE_YEAR` samples monthly over five years → the year alone.
 *
 * The year is not dropped for good: {@link formatAxisTick} adds it to the first tick and to any
 * tick where it changes from the previous one ("Dec 29 | Jan 5, 2027"), so a window that
 * crosses a year boundary says so without every tick carrying it.
 */
const AXIS_LABEL_PARTS: Readonly<Record<PerformancePeriod, Intl.DateTimeFormatOptions>> = {
  DAY: { hour: '2-digit', minute: '2-digit' },
  WEEK: { month: 'short', day: 'numeric' },
  MONTH: { month: 'short', day: 'numeric' },
  HALF_YEAR: { month: 'short', day: 'numeric' },
  YEAR: { month: 'short' },
  FIVE_YEAR: { year: 'numeric' },
};

/** Periods whose tick labels carry the year when it changes; the others never need it or already are it. */
const YEAR_ON_CHANGE: ReadonlySet<PerformancePeriod> = new Set(['WEEK', 'MONTH', 'HALF_YEAR', 'YEAR']);

function formatDateParts(date: string, parts: Intl.DateTimeFormatOptions, options: LabelOptions): string {
  if (!isBareDate(date)) return new Date(date).toLocaleString(options.locale, { ...parts, timeZone: options.timeZone });
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleString(options.locale, { ...parts, timeZone: 'UTC' });
}

/**
 * Short form of a candle's timestamp for an x-axis tick, e.g. "03:00 PM" for a `DAY` chart or
 * "Oct 21" for a `WEEK` one — see {@link AXIS_LABEL_PARTS} for why each period drops what it
 * drops. Bare dates are read as calendar dates (UTC) so they never shift a day westwards.
 */
export function formatAxisLabel(date: string, period: PerformancePeriod, options: LabelOptions = {}): string {
  return formatDateParts(date, AXIS_LABEL_PARTS[period], options);
}

/**
 * The label of one x-axis tick given the tick before it: {@link formatAxisLabel}, plus the year
 * on the first tick and wherever the year differs from the previous tick's — so the axis is
 * self-contained ("Oct 22, 2026 | Oct 23 | …") and a year boundary is visible where it happens
 * ("Dec 29 | Jan 5, 2027 | Jan 12"), yet the year is not repeated on every tick.
 */
export function formatAxisTick(
  date: string,
  period: PerformancePeriod,
  previousDate: string | undefined,
  options: LabelOptions = {},
): string {
  const yearChanged = previousDate === undefined || calendarYearOf(previousDate) !== calendarYearOf(date);
  const withYear = YEAR_ON_CHANGE.has(period) && yearChanged;
  const parts = withYear ? { ...AXIS_LABEL_PARTS[period], year: 'numeric' as const } : AXIS_LABEL_PARTS[period];
  return formatDateParts(date, parts, options);
}

const calendarYearOf = (date: string) => date.slice(0, 4);

/** Labels the x-axis ticks of one chart in turn; see {@link formatAxisTick}. */
export type AxisTickFormatter = (date: string, previousDate: string | undefined) => string;

/** The {@link formatAxisTick} of one period, for a chart to label its ticks with. */
export function axisTickFormatter(period: PerformancePeriod, options?: LabelOptions): AxisTickFormatter {
  return (date, previousDate) => formatAxisTick(date, period, previousDate, options);
}

/**
 * Converts candles into chart/table points. The close is the plotted `price` and drives
 * the trend (close vs. previous close); open/high/low are carried along for the table. The
 * candle's own timestamp rides along as `date`, for the chart to label its axis from.
 */
export function buildTrendPoints(
  records: readonly PriceRecord[],
  formatLabel: LabelFormatter = formatPointLabel,
): TrendPoint[] {
  return records.map((record, index) => ({
    date: record.date,
    label: formatLabel(record.date),
    open: record.open,
    high: record.high,
    low: record.low,
    price: record.close,
    trend: computeTrend(record.close, records[index - 1]?.close),
  }));
}

/**
 * The highest `high` and lowest `low` across a period's candles, each with the
 * timestamp of the candle it was traded in. On a tie the earliest candle wins.
 * Replaces the retired `/highlow` endpoint; `records` must not be empty.
 */
export function computeHighLow(records: readonly PriceRecord[]): HighLow {
  if (records.length === 0) throw new Error('Cannot compute high/low of an empty series.');
  let highest = records[0];
  let lowest = records[0];
  for (const record of records) {
    if (record.high > highest.high) highest = record;
    if (record.low < lowest.low) lowest = record;
  }
  return {
    high: { price: highest.high, occurredAt: highest.date },
    low: { price: lowest.low, occurredAt: lowest.date },
  };
}

/**
 * Turns a `/historic` series for one period into the {@link PastPerformance} view
 * model: closing prices as trend points, change over the period and the derived high/low.
 */
export function summarizePerformance(series: PriceSeries, formatLabel?: LabelFormatter): PastPerformance {
  if (series.records.length === 0) {
    throw new Error(`No price history available for ${series.symbol}.`);
  }
  const first = series.records[0].close;
  const last = series.records[series.records.length - 1].close;

  const performance: PastPerformance = {
    symbol: series.symbol,
    period: series.period,
    interval: series.interval,
    latestPrice: last,
    changePercent: computeChangePercent(first, last),
    points: buildTrendPoints(series.records, formatLabel),
    ...computeHighLow(series.records),
  };
  if (series.referenceDate !== undefined) performance.referenceDate = series.referenceDate;
  if (series.window !== undefined) performance.window = series.window;
  if (series.synthetic) performance.synthetic = true;
  return performance;
}
