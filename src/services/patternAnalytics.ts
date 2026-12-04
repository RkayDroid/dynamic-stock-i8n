import { performancePeriodLabel, type PerformancePeriod } from '../types/performance.ts';
import type { DateWindow, PriceSeries } from '../types/stock.ts';
import {
  addCalendarDays,
  addCalendarMonths,
  calendarDateOf,
  dayOfMonth,
  daysInMonth,
  diffCalendarDays,
  monthIndex,
  MONTH_NAMES,
  validateReferenceDate,
  WEEKDAY_NAMES,
  weekdayIndex,
} from '../utils/date.ts';
import { computeChangePercent, formatPointLabel, type LabelFormatter } from './stockAnalytics.ts';

/**
 * Pure rules of the pattern view: a symbol's price path over the same period anchored on up
 * to four reference dates, overlaid on one chart. No state, no I/O.
 *
 *   - Each reference date + period implies a look-back window; windows must not overlap.
 *   - Candles are aligned on a shared x-axis in the period's natural unit. Where that unit is
 *     a calendar position that repeats — hour of the day, day of the week, day of the month,
 *     month of the year — windows from different years overlay by calendar, and the axis runs
 *     from the earliest start to the latest end of the plotted windows. Only five-year windows
 *     have no repeating unit (years do not come round), so they overlay by offset.
 */

export const PATTERN_MAX_DATES = 4;

/** Label of the n-th date slot (1-based): "Date 1" … "Date 4". Used by the toolbar and the legend. */
export const patternDateLabel = (slot: number): string => `Date ${slot}`;

/* ---------------------------------------------------------------------------
 * Picks and windows
 *
 * A slot holds the *start* of a calendar unit, chosen in a picker that only offers the units
 * the period is made of: a weekday for DAY, a Monday for WEEK, the 1st of a month for MONTH
 * and HALF_YEAR, the 1st of January for YEAR and FIVE_YEAR. Every window of a period then
 * starts at the same calendar position, so the overlaid lines share one clean axis. The
 * window's end is the unit's natural end — or today, for a unit that is still running — and
 * is what goes to the API as `referenceDate`.
 * ------------------------------------------------------------------------- */

/** Monday of the week `date` falls in. */
export function mondayOf(date: string): string {
  return addCalendarDays(date, -((weekdayIndex(date) + 6) % 7));
}

/** True on Saturday or Sunday. */
export function isWeekend(date: string): boolean {
  const weekday = weekdayIndex(date);
  return weekday === 0 || weekday === 6;
}

const firstOfMonthOf = (date: string) => `${date.slice(0, 7)}-01`;
const lastOfMonthOf = (date: string) => `${date.slice(0, 7)}-${String(daysInMonth(date)).padStart(2, '0')}`;

/** The unit of `period` that contains `date`, as its start — what a pick snaps to. */
export function patternUnitStart(period: PerformancePeriod, date: string): string {
  switch (period) {
    case 'DAY':
      return date;
    case 'WEEK':
      return mondayOf(date);
    case 'MONTH':
    case 'HALF_YEAR':
      return firstOfMonthOf(date);
    case 'YEAR':
    case 'FIVE_YEAR':
      return `${date.slice(0, 4)}-01-01`;
  }
}

/** The last day of the unit of `period` that starts on `start` (the Friday, the month's end, 31 December…). */
export function patternUnitEnd(period: PerformancePeriod, start: string): string {
  switch (period) {
    case 'DAY':
      return start;
    case 'WEEK':
      return addCalendarDays(start, 4);
    case 'MONTH':
      return lastOfMonthOf(start);
    case 'HALF_YEAR':
      return lastOfMonthOf(addCalendarMonths(start, 5));
    case 'YEAR':
      return `${start.slice(0, 4)}-12-31`;
    case 'FIVE_YEAR':
      return `${Number(start.slice(0, 4)) + 4}-12-31`;
  }
}

/**
 * The window a pick covers: the unit starting on `start`, cut short at `today` while the unit
 * is still running (this week so far, the year to date). Its end is the reference date the
 * API is asked for.
 */
export function patternWindow(period: PerformancePeriod, start: string, today: string): DateWindow {
  const end = patternUnitEnd(period, start);
  return { start, end: end < today ? end : today };
}

/**
 * Why `start` is not a usable pick for `period`, or `null` when it is: a real date no later
 * than `today` that starts a unit of the period (see the contract above). The pickers only
 * offer such dates; this guards the state against a period change or a stale value.
 */
export function validatePatternPick(period: PerformancePeriod, start: string, today: string): string | null {
  const trimmed = start.trim();
  const basic = validateReferenceDate(trimmed, today);
  if (basic || !trimmed) return basic;
  switch (period) {
    case 'DAY':
      return isWeekend(trimmed) ? 'Pick a weekday: markets are closed at the weekend.' : null;
    case 'WEEK':
      return weekdayIndex(trimmed) === 1 ? null : 'Pick a week by its Monday.';
    case 'MONTH':
    case 'HALF_YEAR':
      return trimmed.endsWith('-01') ? null : 'Pick a month.';
    case 'YEAR':
    case 'FIVE_YEAR':
      return trimmed.endsWith('-01-01') ? null : 'Pick a year.';
  }
}

const shortMonth = (date: string) => MONTH_NAMES[monthIndex(date)];

/**
 * How a pick reads in its field and in the legend: the unit, not a date — "2025-10-10" for a
 * day, "Week of 2025-10-06", "Oct 2025", "Jan–Jun 2025" (or "Aug 2025–Jan 2026"), "2025",
 * "2020–2024".
 */
export function formatPatternPick(period: PerformancePeriod, start: string): string {
  if (!start) return '';
  const year = start.slice(0, 4);
  switch (period) {
    case 'DAY':
      return start;
    case 'WEEK':
      return `Week of ${start}`;
    case 'MONTH':
      return `${shortMonth(start)} ${year}`;
    case 'HALF_YEAR': {
      const end = patternUnitEnd(period, start);
      const endYear = end.slice(0, 4);
      return endYear === year
        ? `${shortMonth(start)}–${shortMonth(end)} ${year}`
        : `${shortMonth(start)} ${year}–${shortMonth(end)} ${endYear}`;
    }
    case 'YEAR':
      return year;
    case 'FIVE_YEAR':
      return `${year}–${Number(year) + 4}`;
  }
}

export interface WindowOverlap {
  /** The two picks (unit starts), in the order they were picked. */
  first: string;
  second: string;
  /** The span both windows cover. */
  shared: DateWindow;
}

/** Every pair of picks whose windows intersect (blank slots are ignored), in pick order. */
export function findWindowOverlaps(starts: readonly string[], period: PerformancePeriod, today: string): WindowOverlap[] {
  const picked = starts.map((start) => start.trim()).filter(Boolean);
  const overlaps: WindowOverlap[] = [];
  for (let i = 0; i < picked.length; i++) {
    for (let j = i + 1; j < picked.length; j++) {
      const a = patternWindow(period, picked[i], today);
      const b = patternWindow(period, picked[j], today);
      if (!windowsIntersect(a, b)) continue;
      const shared = { start: a.start > b.start ? a.start : b.start, end: a.end < b.end ? a.end : b.end };
      overlaps.push({ first: picked[i], second: picked[j], shared });
    }
  }
  return overlaps;
}

/** True when two windows share at least one day. */
export function windowsIntersect(a: DateWindow, b: DateWindow): boolean {
  return a.start <= b.end && b.start <= a.end;
}

/** A pick in a slot (1-based): the start of its unit. */
export interface PickedDate {
  slot: number;
  date: string;
}

/** The picks that are filled in, with their slots — what the other slots must keep clear of. */
export function pickedDates(dates: readonly string[]): PickedDate[] {
  return dates.flatMap((date, i) => (date.trim() ? [{ slot: i + 1, date: date.trim() }] : []));
}

/**
 * The first of `others` whose window would overlap the window of the unit starting on
 * `candidate`, or `null` when the candidate is free — what the picker greys out. Uses the same
 * windows as the validation, so a unit the picker offers is never rejected afterwards.
 */
export function findConflict(
  candidate: string,
  period: PerformancePeriod,
  others: readonly PickedDate[],
  today: string,
): PickedDate | null {
  const window = patternWindow(period, candidate, today);
  return others.find((other) => windowsIntersect(window, patternWindow(period, other.date, today))) ?? null;
}

/** Why a unit is unavailable, e.g. "Its Week window would overlap Date 1 (Week of 2025-10-06)." */
export function describeConflict(conflict: PickedDate, period: PerformancePeriod): string {
  return `Its ${performancePeriodLabel(period)} window would overlap ${patternDateLabel(conflict.slot)} (${formatPatternPick(period, conflict.date)}).`;
}

/** One sentence naming an overlap, e.g. "Jan–Jun 2025 and Apr–Sep 2025 overlap: both Six Months windows cover 2025-04-01 – 2025-06-30." */
export function describeOverlap(overlap: WindowOverlap, period: PerformancePeriod): string {
  const { first, second, shared } = overlap;
  if (first === second) return `${formatPatternPick(period, first)} is picked twice.`;
  const span = shared.start === shared.end ? shared.start : `${shared.start} – ${shared.end}`;
  return `${formatPatternPick(period, first)} and ${formatPatternPick(period, second)} overlap: both ${performancePeriodLabel(period)} windows cover ${span}.`;
}

/**
 * Why the picks cannot be fetched as a pattern, or `null` when they can: at least one, every
 * one a valid pick for the period (see `validatePatternPick`), no overlaps.
 */
export function validatePatternDates(
  dates: readonly string[],
  period: PerformancePeriod,
  today: string,
): string | null {
  const picked = dates.map((d) => d.trim()).filter(Boolean);
  if (picked.length === 0) return 'Pick at least one reference date.';
  if (picked.length > PATTERN_MAX_DATES) return `Pick at most ${PATTERN_MAX_DATES} reference dates.`;
  for (const start of picked) {
    const reason = validatePatternPick(period, start, today);
    if (reason) return `${formatPatternPick(period, start)}: ${reason}`;
  }
  const overlaps = findWindowOverlaps(picked, period, today);
  if (overlaps.length) return describeOverlap(overlaps[0], period);
  return null;
}

/**
 * The series cut down to `window`: the API looks back a whole period from the reference date,
 * which can reach a day or two before the unit (a month back from 30 September is 31 August),
 * and a unit still running was asked for up to today. Throws when nothing is left.
 */
export function clipSeries(series: PriceSeries, window: DateWindow): PriceSeries {
  const records = series.records.filter((r) => inWindow(calendarDateOf(r.date), window));
  if (records.length === 0) throw new Error(`No price data between ${window.start} and ${window.end}.`);
  return { ...series, window, referenceDate: window.end, records };
}

const inWindow = (date: string, window: DateWindow) => window.start <= date && date <= window.end;

/* ---------------------------------------------------------------------------
 * Alignment
 * ------------------------------------------------------------------------- */

export type PatternAxisUnit = 'hour' | 'day' | 'day-of-month' | 'month' | 'year';

/** The unit candles are aligned in, per period — what the x-axis counts. */
export const PATTERN_AXIS_UNITS: Readonly<Record<PerformancePeriod, PatternAxisUnit>> = {
  DAY: 'hour',
  WEEK: 'day',
  MONTH: 'day-of-month',
  HALF_YEAR: 'month',
  YEAR: 'month',
  FIVE_YEAR: 'year',
};

const AXIS_DESCRIPTIONS: Readonly<Record<PatternAxisUnit, string>> = {
  hour: 'hour of the day',
  day: 'day of the week',
  'day-of-month': 'day of the month',
  month: 'month of the year',
  year: 'year of the period',
};

/** How the x-axis reads for a period, e.g. "day of the week". */
export function describePatternAxis(period: PerformancePeriod): string {
  return AXIS_DESCRIPTIONS[PATTERN_AXIS_UNITS[period]];
}

/** Five years' worth of whole years — the most ticks that axis gets, even when a leap day stretches a window. */
const FIVE_YEAR_UNITS = 5;

/**
 * A calendar unit that comes round again — the cycle the candles of a period are placed on,
 * so that windows from different years line up by calendar position.
 */
interface CalendarCycle {
  /** Units in one turn of the cycle: 12 months, 31 days of the month. */
  length: number;
  /** Whole units between labelled ticks. */
  tickStep: number;
  /** A date's position in the cycle, fractional within its unit. */
  position(date: string): number;
  /** The name of the unit at a whole position, taken modulo the cycle. */
  label(position: number): string;
}

const MONTH_OF_YEAR: CalendarCycle = {
  length: 12,
  tickStep: 1,
  position: (date) => monthIndex(date) + (dayOfMonth(date) - 1) / daysInMonth(date),
  label: (position) => MONTH_NAMES[position % 12],
};

/**
 * Day of the month on a 31-day cycle. Shorter months leave their last day or three unused,
 * so a candle on the 1st sits up to three days right of where the elapsed time would put
 * it — the price of the 28th of every month being one position, which is the point.
 */
const DAY_OF_MONTH: CalendarCycle = {
  length: 31,
  tickStep: 7,
  position: (date) => dayOfMonth(date) - 1,
  label: (position) => String((position % 31) + 1),
};

/** The cycle a period's candles are placed on; the others (DAY, WEEK, FIVE_YEAR) have their own rules. */
const CALENDAR_CYCLES: Readonly<Partial<Record<PerformancePeriod, CalendarCycle>>> = {
  MONTH: DAY_OF_MONTH,
  HALF_YEAR: MONTH_OF_YEAR,
  YEAR: MONTH_OF_YEAR,
};

/** `value` modulo `length`, always in `[0, length)`. */
const wrap = (value: number, length: number) => ((value % length) + length) % length;

const WALL_CLOCK = /T(\d{2}):(\d{2})/;

/**
 * Where a candle sits on the period's axis, before the windows are laid side by side. DAY:
 * its wall-clock hour (9.5 for 09:30, from the exchange-local timestamp). WEEK: its weekday,
 * Monday first. MONTH / HALF_YEAR / YEAR: its calendar position (day of
 * the month, month of the year) counted from the unit the window starts in — a window that
 * runs past the end of the cycle wraps, which `alignSeries` unwinds. FIVE_YEAR: elapsed years.
 */
export function candleOffset(period: PerformancePeriod, date: string, windowStart: string, index: number): number {
  switch (period) {
    case 'DAY': {
      const m = WALL_CLOCK.exec(date);
      return m ? Number(m[1]) + Number(m[2]) / 60 : index;
    }
    case 'WEEK':
      return (weekdayIndex(calendarDateOf(date)) + 6) % 7; // Mon → 0 … Fri → 4
    case 'MONTH':
    case 'HALF_YEAR':
    case 'YEAR': {
      const cycle = CALENDAR_CYCLES[period] as CalendarCycle;
      return wrap(cycle.position(calendarDateOf(date)) - Math.floor(cycle.position(windowStart)), cycle.length);
    }
    case 'FIVE_YEAR':
      return diffCalendarDays(windowStart, calendarDateOf(date)) / 365.25;
  }
}

/**
 * Candle offsets in order, with a calendar cycle unwound: once a window runs past the end of
 * its cycle (Dec → Jan, the 31st → the 1st) the positions would start over, so each is pushed
 * a turn forward until the sequence climbs again. Other periods' offsets already do.
 */
export function candleOffsets(period: PerformancePeriod, dates: readonly string[], windowStart: string): number[] {
  const cycle = CALENDAR_CYCLES[period];
  let previous = -Infinity;
  return dates.map((date, index) => {
    let x = candleOffset(period, date, windowStart, index);
    // Candles are distinct dates, so an equal position is a whole turn later, not the same moment.
    if (cycle) while (x <= previous) x += cycle.length;
    previous = x;
    return x;
  });
}

export interface AlignedPoint {
  /** Position on the period's axis (see {@link candleOffsets}); {@link sharePatternAxis} may shift a whole window. */
  x: number;
  /** The candle's timestamp as served. */
  date: string;
  /** Formatted timestamp for tooltips. */
  label: string;
  /** Closing price. */
  price: number;
  /** Change of the close from the first close of the window, in percent. */
  changePercent: number;
}

/** One reference date's window, aligned for overlay. */
export interface AlignedSeries {
  referenceDate: string;
  window: DateWindow;
  interval: string;
  synthetic: boolean;
  /** Change from the first to the last close, in percent. */
  changePercent: number;
  points: AlignedPoint[];
}

/** Aligns a `/historic` series on the period's axis. The window start defaults to the first candle. */
export function alignSeries(series: PriceSeries, formatLabel: LabelFormatter = formatPointLabel): AlignedSeries {
  const { records, period } = series;
  const first = records[0];
  const last = records[records.length - 1];
  const window: DateWindow = series.window ?? { start: calendarDateOf(first.date), end: calendarDateOf(last.date) };
  return {
    referenceDate: series.referenceDate ?? window.end,
    window,
    interval: series.interval,
    synthetic: series.synthetic === true,
    changePercent: computeChangePercent(first.close, last.close),
    points: candleOffsets(
      period,
      records.map((r) => r.date),
      window.start,
    ).map((x, index) => {
      const record = records[index];
      return {
      x,
      date: record.date,
      label: formatLabel(record.date),
      price: record.close,
      changePercent: computeChangePercent(first.close, record.close),
      };
    }),
  };
}

export interface PatternTick {
  x: number;
  label: string;
}

const clockLabel = (x: number) => {
  const hour = Math.floor(x);
  const minute = Math.round((x - hour) * 60);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

/** Several windows on one x-axis: the series as placed, and the ticks that label the axis. */
export interface PatternAxis {
  series: AlignedSeries[];
  ticks: PatternTick[];
}

/**
 * Lays the windows out on one shared x-axis and labels it.
 *
 * DAY: candles sit at their wall-clock time, ticks at every distinct time ("09:30"). WEEK: by
 * weekday, Monday to Friday.
 * FIVE_YEAR: by elapsed year, "Year 1" … "Year 5" — years do not come round, so there is no
 * calendar name that is true of every window.
 *
 * MONTH, HALF_YEAR, YEAR: by calendar position (day of the month, month of the year). The
 * axis starts at the earliest start among the windows and ends at the latest end, the windows
 * placed so that the axis is as short as that allows — same-season windows coincide, a
 * November–April window beside a December–May one gives November…May, two half-years that
 * do not touch sit side by side. Ticks name the day ("11") or the month ("Nov") with no year,
 * since each line has its own; the legend and the tooltips carry those.
 */
export function sharePatternAxis(period: PerformancePeriod, seriesList: readonly AlignedSeries[]): PatternAxis {
  const cycle = CALENDAR_CYCLES[period];
  const xs = seriesList.flatMap((s) => s.points.map((p) => p.x));
  if (xs.length === 0) return { series: [...seriesList], ticks: [] };
  const maxX = Math.max(...xs);

  if (!cycle) {
    switch (period) {
      case 'DAY':
        return { series: [...seriesList], ticks: [...new Set(xs)].sort((a, b) => a - b).map((x) => ({ x, label: clockLabel(x) })) };
      case 'WEEK':
        return { series: [...seriesList], ticks: WEEKDAY_NAMES.slice(1, 6).map((label, i) => ({ x: i, label })) };
      default: {
        // A leap day can stretch a window to 5.003 years; never label a "Year 6".
        const count = Math.min(Math.floor(maxX) + 1, FIVE_YEAR_UNITS);
        return { series: [...seriesList], ticks: Array.from({ length: count }, (_, i) => ({ x: i, label: `Year ${i + 1}` })) };
      }
    }
  }

  // Each window starts at a whole unit of the cycle; try each as the axis origin and keep the
  // one that packs the windows tightest (ties go to the earlier slot).
  const starts = seriesList.map((s) => Math.floor(cycle.position(s.window.start)));
  const extents = seriesList.map((s) => Math.max(...s.points.map((p) => p.x)));
  let best = { origin: starts[0], offsets: starts.map(() => 0), extent: Infinity };
  for (const origin of new Set(starts)) {
    const offsets = starts.map((start) => wrap(start - origin, cycle.length));
    const extent = Math.max(...offsets.map((offset, i) => offset + extents[i]));
    if (extent < best.extent) best = { origin, offsets, extent };
  }

  const series = seriesList.map((s, i) =>
    best.offsets[i] === 0 ? s : { ...s, points: s.points.map((p) => ({ ...p, x: p.x + best.offsets[i] })) },
  );
  const ticks: PatternTick[] = [];
  for (let x = 0; x <= best.extent; x += cycle.tickStep) ticks.push({ x, label: cycle.label(best.origin + x) });
  return { series, ticks };
}

/** The ticks of {@link sharePatternAxis}. */
export function patternAxisTicks(period: PerformancePeriod, seriesList: readonly AlignedSeries[]): PatternTick[] {
  return sharePatternAxis(period, seriesList).ticks;
}
