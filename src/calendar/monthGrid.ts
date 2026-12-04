import { addCalendarDays, addCalendarMonths, weekdayIndex } from '../utils/date.ts';

/**
 * Pure geometry of a month calendar: which dates fill the grid, and where keyboard
 * navigation lands. Dates are `YYYY-MM-DD` strings throughout; no `Date` objects leak out.
 */

export interface CalendarMonth {
  year: number;
  /** 1 – 12. */
  month: number;
}

export interface CalendarCell {
  date: string;
  /** Day of the month, for the label. */
  day: number;
  /** False for the leading / trailing days of the neighbouring months. */
  inMonth: boolean;
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Column headings, Monday first: a trading week reads left to right, the weekend sits at the end. */
export const WEEKDAY_HEADINGS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

export const GRID_WEEKS = 6;

const pad = (n: number) => String(n).padStart(2, '0');

/** The first of the month as `YYYY-MM-01`. */
export function firstOfMonth({ year, month }: CalendarMonth): string {
  return `${year}-${pad(month)}-01`;
}

/** The month a date falls in. */
export function monthOf(date: string): CalendarMonth {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

/** `month` moved by `delta` months (negative to go back). */
export function shiftMonth(month: CalendarMonth, delta: number): CalendarMonth {
  return monthOf(addCalendarMonths(firstOfMonth(month), delta));
}

export function sameMonth(a: CalendarMonth, b: CalendarMonth): boolean {
  return a.year === b.year && a.month === b.month;
}

/**
 * The 6 × 7 grid shown for a month, Monday first. Always six weeks, so the popover does not
 * change height from month to month; the days of the neighbouring months fill the gaps.
 */
export function monthGrid(month: CalendarMonth): CalendarCell[][] {
  const first = firstOfMonth(month);
  const mondayOffset = (weekdayIndex(first) + 6) % 7; // Mon → 0 … Sun → 6
  const start = addCalendarDays(first, -mondayOffset);
  return Array.from({ length: GRID_WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, dow) => {
      const date = addCalendarDays(start, week * 7 + dow);
      return { date, day: Number(date.slice(8, 10)), inMonth: Number(date.slice(5, 7)) === month.month };
    }),
  );
}

export type CalendarKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'PageUp' | 'PageDown' | 'Home' | 'End';

const CALENDAR_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];

export function isCalendarKey(key: string): key is CalendarKey {
  return CALENDAR_KEYS.includes(key);
}

/**
 * Where the keyboard focus goes from `date` (the WAI-ARIA date-grid conventions): arrows by a
 * day / week, PageUp / PageDown by a month (Shift: a year), Home / End to the week's Monday / Sunday.
 */
export function moveFocus(date: string, key: CalendarKey, shift = false): string {
  switch (key) {
    case 'ArrowLeft':
      return addCalendarDays(date, -1);
    case 'ArrowRight':
      return addCalendarDays(date, 1);
    case 'ArrowUp':
      return addCalendarDays(date, -7);
    case 'ArrowDown':
      return addCalendarDays(date, 7);
    case 'PageUp':
      return addCalendarMonths(date, shift ? -12 : -1);
    case 'PageDown':
      return addCalendarMonths(date, shift ? 12 : 1);
    case 'Home':
      return addCalendarDays(date, -((weekdayIndex(date) + 6) % 7));
    case 'End':
      return addCalendarDays(date, 6 - ((weekdayIndex(date) + 6) % 7));
  }
}

/** `[max year, …, max year − span]`, newest first, for the year selector. */
export function yearOptions(maxDate: string, span = 30): number[] {
  const maxYear = Number(maxDate.slice(0, 4));
  return Array.from({ length: span + 1 }, (_, i) => maxYear - i);
}

/** True when `date` lies within the window (inclusive). */
export function inWindow(date: string, window: { start: string; end: string }): boolean {
  return window.start <= date && date <= window.end;
}
