import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  dayOfMonth,
  addCalendarMonths,
  addCalendarYears,
  calendarDateOf,
  diffCalendarDays,
  isIsoDate,
  MONTH_NAMES,
  monthIndex,
  todayIsoDate,
  toIsoDate,
  validateReferenceDate,
  WEEKDAY_NAMES,
  weekdayIndex,
  yearOf,
} from './date.ts';

describe('toIsoDate / todayIsoDate', () => {
  it('formats local calendar dates zero-padded as YYYY-MM-DD', () => {
    expect(toIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(toIsoDate(new Date(2026, 9, 28))).toBe('2026-10-28');
    expect(todayIsoDate(new Date(2024, 1, 29))).toBe('2024-02-29');
  });

  it('defaults to now', () => {
    expect(todayIsoDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(todayIsoDate()).toBe(toIsoDate(new Date()));
  });
});

describe('isIsoDate', () => {
  it.each(['2026-10-28', '2024-02-29', '1999-12-31'])('accepts %s', (v) => expect(isIsoDate(v)).toBe(true));
  it.each(['2026-02-30', '2023-02-29', '2026-13-01', '2026-00-10', '2026-10-32', '26-10-28', '2026/10/28', '10/28/2026', '', 'today'])(
    'rejects %s',
    (v) => expect(isIsoDate(v)).toBe(false),
  );
});

describe('validateReferenceDate', () => {
  const today = '2026-10-28';

  it('accepts no date at all (the field is optional)', () => {
    expect(validateReferenceDate('', today)).toBeNull();
    expect(validateReferenceDate('   ', today)).toBeNull();
  });

  it('accepts today and any earlier real date', () => {
    expect(validateReferenceDate('2026-10-28', today)).toBeNull();
    expect(validateReferenceDate('2025-10-10', today)).toBeNull();
    expect(validateReferenceDate(' 2026-02-02 ', today)).toBeNull();
  });

  it.each([
    ['28/10/2026', 'Use the format YYYY-MM-DD.'],
    ['2026-10-2', 'Use the format YYYY-MM-DD.'],
    ['2026-02-30', 'Not a valid calendar date.'],
    ['2026-10-29', 'Cannot be after today (2026-10-28).'],
    ['2027-01-01', 'Cannot be after today (2026-10-28).'],
  ])('explains why %j is rejected', (value, message) => {
    expect(validateReferenceDate(value, today)).toBe(message);
  });
});

describe('calendar arithmetic', () => {
  it('adds and subtracts days across month and year ends', () => {
    expect(addCalendarDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addCalendarDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(addCalendarDays('2025-12-31', 1)).toBe('2026-01-01');
    expect(addCalendarDays('2026-10-10', -6)).toBe('2026-10-04');
  });

  it('adds months, clamping the day to the target month', () => {
    expect(addCalendarMonths('2026-10-10', -1)).toBe('2026-09-10');
    expect(addCalendarMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addCalendarMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addCalendarMonths('2026-01-15', -6)).toBe('2025-07-15');
    expect(addCalendarMonths('2026-02-02', -6)).toBe('2025-08-02');
  });

  it('adds years (leap day clamps)', () => {
    expect(addCalendarYears('2026-10-28', -1)).toBe('2025-10-28');
    expect(addCalendarYears('2024-02-29', 1)).toBe('2025-02-28');
    expect(addCalendarYears('2026-10-28', -5)).toBe('2021-10-28');
  });

  it('measures whole days between dates, signed', () => {
    expect(diffCalendarDays('2026-09-29', '2026-10-28')).toBe(29);
    expect(diffCalendarDays('2026-10-28', '2026-09-29')).toBe(-29);
    expect(diffCalendarDays('2026-10-28', '2026-10-28')).toBe(0);
    expect(diffCalendarDays('2025-10-29', '2026-10-28')).toBe(364);
  });

  it('knows the weekday of a date and the calendar part of a timestamp', () => {
    expect(weekdayIndex('2025-10-10')).toBe(5); // Friday
    expect(WEEKDAY_NAMES[weekdayIndex('2026-02-02')]).toBe('Mon');
    expect(weekdayIndex('2026-10-25')).toBe(0); // Sunday
    expect(calendarDateOf('2026-10-28T09:30:00-04:00')).toBe('2026-10-28');
    expect(calendarDateOf('2026-10-28')).toBe('2026-10-28');
  });
});

describe('month and year of a calendar date', () => {
  it('names every month', () => {
    expect(MONTH_NAMES).toHaveLength(12);
    expect(MONTH_NAMES[0]).toBe('Jan');
    expect(MONTH_NAMES[11]).toBe('Dec');
  });

  it('reads the month as a zero-based index', () => {
    expect(monthIndex('2026-01-31')).toBe(0);
    expect(monthIndex('2026-10-10')).toBe(9);
    expect(monthIndex('2026-12-01')).toBe(11);
  });

  it('reads the day of the month', () => {
    expect(dayOfMonth('2026-02-02')).toBe(2);
    expect(dayOfMonth('2026-10-31')).toBe(31);
  });

  it('reads the year', () => {
    expect(yearOf('2026-02-02')).toBe(2026);
    expect(yearOf('1999-12-31')).toBe(1999);
  });

  it('reads the calendar date, not the local one: no time-zone drift', () => {
    // The first of a month is where an off-by-one time zone would show up.
    expect(MONTH_NAMES[monthIndex('2026-01-01')]).toBe('Jan');
    expect(yearOf('2026-01-01')).toBe(2026);
  });
});
