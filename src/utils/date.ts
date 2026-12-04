/** Calendar-date helpers for the reference date (`YYYY-MM-DD`, no time zone). */

export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Zero-padded `YYYY-MM-DD` of a `Date` in the local time zone. */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Today's local calendar date as `YYYY-MM-DD`; `now` is injectable for tests. */
export function todayIsoDate(now: Date = new Date()): string {
  return toIsoDate(now);
}

/** True for a `YYYY-MM-DD` string that names a real calendar date (so not `2026-02-30`). */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Why `value` is not an acceptable reference date, or `null` when it is. The reference date
 * is optional, so a blank value is fine; anything after `max` (normally today) is rejected.
 * `YYYY-MM-DD` strings compare correctly as plain strings.
 */
export function validateReferenceDate(value: string, max: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!ISO_DATE_PATTERN.test(trimmed)) return 'Use the format YYYY-MM-DD.';
  if (!isIsoDate(trimmed)) return 'Not a valid calendar date.';
  if (trimmed > max) return `Cannot be after today (${max}).`;
  return null;
}

/* ---- Calendar arithmetic on `YYYY-MM-DD` strings (UTC-based, so no DST surprises) ---- */

function toUtc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** `date` shifted by `days` (negative to go back), e.g. `addCalendarDays('2026-03-01', -1) → '2026-02-28'`. */
export function addCalendarDays(date: string, days: number): string {
  const utc = toUtc(date);
  utc.setUTCDate(utc.getUTCDate() + days);
  return fromUtc(utc);
}

/**
 * `date` shifted by `months`, clamping the day to the target month's length
 * (`addCalendarMonths('2026-03-31', -1) → '2026-02-28'`), the way "a month ago" is usually meant.
 */
export function addCalendarMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const daysInTarget = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, daysInTarget));
  return fromUtc(first);
}

/** `date` shifted by whole years (Feb 29 clamps to Feb 28). */
export function addCalendarYears(date: string, years: number): string {
  return addCalendarMonths(date, years * 12);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function diffCalendarDays(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** Day of the week of a calendar date: 0 = Sunday … 6 = Saturday. */
export function weekdayIndex(date: string): number {
  return toUtc(date).getUTCDay();
}

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Month of a calendar date: 0 = January … 11 = December. */
export function monthIndex(date: string): number {
  return Number(date.slice(5, 7)) - 1;
}

/** Day of the month of a calendar date, e.g. `dayOfMonth('2026-02-02') → 2`. */
export function dayOfMonth(date: string): number {
  return Number(date.slice(8, 10));
}

/** Days in the month a date falls in (`daysInMonth('2024-02-10') → 29`). */
export function daysInMonth(date: string): number {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Calendar year of a date, e.g. `yearOf('2026-02-02') → 2026`. */
export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

/** The calendar date part of a bare date or a full ISO timestamp (`2026-10-28T09:30:00-04:00` → `2026-10-28`). */
export function calendarDateOf(value: string): string {
  return value.slice(0, 10);
}
