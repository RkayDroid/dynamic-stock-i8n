import { describe, expect, it } from 'vitest';
import {
  firstOfMonth,
  GRID_WEEKS,
  inWindow,
  isCalendarKey,
  MONTH_NAMES,
  monthGrid,
  monthOf,
  moveFocus,
  sameMonth,
  shiftMonth,
  WEEKDAY_HEADINGS,
  yearOptions,
} from './monthGrid.ts';

describe('months', () => {
  it('knows the month of a date and its first day', () => {
    expect(monthOf('2025-10-10')).toEqual({ year: 2025, month: 10 });
    expect(firstOfMonth({ year: 2025, month: 3 })).toBe('2025-03-01');
  });

  it('shifts across year ends', () => {
    expect(shiftMonth({ year: 2025, month: 12 }, 1)).toEqual({ year: 2026, month: 1 });
    expect(shiftMonth({ year: 2025, month: 1 }, -1)).toEqual({ year: 2024, month: 12 });
    expect(shiftMonth({ year: 2025, month: 6 }, -18)).toEqual({ year: 2023, month: 12 });
    expect(sameMonth({ year: 2025, month: 6 }, { year: 2025, month: 6 })).toBe(true);
    expect(sameMonth({ year: 2025, month: 6 }, { year: 2024, month: 6 })).toBe(false);
  });

  it('names months and weekday columns, Monday first', () => {
    expect(MONTH_NAMES[9]).toBe('October');
    expect(WEEKDAY_HEADINGS).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
  });
});

describe('monthGrid', () => {
  it('lays out October 2025 (starting on a Wednesday) Monday first, padded by the neighbours', () => {
    const grid = monthGrid({ year: 2025, month: 10 });
    expect(grid).toHaveLength(GRID_WEEKS);
    for (const week of grid) expect(week).toHaveLength(7);
    expect(grid[0].map((c) => c.date)).toEqual([
      '2025-09-29',
      '2025-09-30',
      '2025-10-01',
      '2025-10-02',
      '2025-10-03',
      '2025-10-04',
      '2025-10-05',
    ]);
    expect(grid[0][0]).toEqual({ date: '2025-09-29', day: 29, inMonth: false });
    expect(grid[0][2]).toEqual({ date: '2025-10-01', day: 1, inMonth: true });
    // 2025-10-10 is a Friday: second row, fifth column.
    expect(grid[1][4].date).toBe('2025-10-10');
    expect(grid[5][6]).toEqual({ date: '2025-11-09', day: 9, inMonth: false });
  });

  it('starts on the first itself when the month begins on a Monday', () => {
    const grid = monthGrid({ year: 2025, month: 9 }); // 2025-09-01 is a Monday
    expect(grid[0][0]).toEqual({ date: '2025-09-01', day: 1, inMonth: true });
  });

  it('handles leap Februaries', () => {
    const days = monthGrid({ year: 2024, month: 2 }).flat().filter((c) => c.inMonth);
    expect(days).toHaveLength(29);
    expect(days[28].date).toBe('2024-02-29');
  });

  it('is contiguous day by day', () => {
    const dates = monthGrid({ year: 2026, month: 3 }).flat().map((c) => c.date);
    for (let i = 1; i < dates.length; i++) expect(dates[i] > dates[i - 1]).toBe(true);
    expect(new Set(dates).size).toBe(42);
  });
});

describe('moveFocus', () => {
  const friday = '2025-10-10';
  it('moves by day, week, month and year, and to the ends of the week', () => {
    expect(moveFocus(friday, 'ArrowLeft')).toBe('2025-10-09');
    expect(moveFocus(friday, 'ArrowRight')).toBe('2025-10-11');
    expect(moveFocus(friday, 'ArrowUp')).toBe('2025-10-03');
    expect(moveFocus(friday, 'ArrowDown')).toBe('2025-10-17');
    expect(moveFocus(friday, 'PageUp')).toBe('2025-09-10');
    expect(moveFocus(friday, 'PageDown')).toBe('2025-11-10');
    expect(moveFocus(friday, 'PageUp', true)).toBe('2024-10-10');
    expect(moveFocus(friday, 'PageDown', true)).toBe('2026-10-10');
    expect(moveFocus(friday, 'Home')).toBe('2025-10-06');
    expect(moveFocus(friday, 'End')).toBe('2025-10-12');
    expect(moveFocus('2025-10-12', 'Home')).toBe('2025-10-06'); // Sunday belongs to the week before
  });

  it('recognises only its keys', () => {
    expect(isCalendarKey('ArrowLeft')).toBe(true);
    expect(isCalendarKey('PageDown')).toBe(true);
    expect(isCalendarKey('Enter')).toBe(false);
    expect(isCalendarKey('a')).toBe(false);
  });
});

describe('helpers', () => {
  it('offers the years from the max date back, newest first', () => {
    expect(yearOptions('2026-10-28', 3)).toEqual([2026, 2025, 2024, 2023]);
    expect(yearOptions('2026-10-28')).toHaveLength(31);
  });

  it('tests window membership inclusively', () => {
    const w = { start: '2025-10-04', end: '2025-10-10' };
    expect(inWindow('2025-10-04', w)).toBe(true);
    expect(inWindow('2025-10-10', w)).toBe(true);
    expect(inWindow('2025-10-11', w)).toBe(false);
    expect(inWindow('2025-10-03', w)).toBe(false);
  });
});
