import { describe, expect, it } from 'vitest';
import { isUnitGridKey, monthCells, moveUnitFocus, UNIT_GRID_COLUMNS, unitRows, yearCells, yearPageStart, YEARS_PER_PAGE } from './unitGrid.ts';

describe('monthCells', () => {
  it('gives the twelve months of a year with their first and last days', () => {
    const cells = monthCells(2024);
    expect(cells).toHaveLength(12);
    expect(cells[0]).toEqual({ start: '2024-01-01', end: '2024-01-31', label: 'Jan', name: 'January 2024' });
    expect(cells[1]).toEqual({ start: '2024-02-01', end: '2024-02-29', label: 'Feb', name: 'February 2024' }); // leap year
    expect(cells[11]).toEqual({ start: '2024-12-01', end: '2024-12-31', label: 'Dec', name: 'December 2024' });
  });
});

describe('yearCells', () => {
  it('gives a run of years, oldest first', () => {
    const cells = yearCells(2015, 3);
    expect(cells.map((c) => c.label)).toEqual(['2015', '2016', '2017']);
    expect(cells[0]).toEqual({ start: '2015-01-01', end: '2015-12-31', label: '2015', name: '2015' });
    expect(yearCells(2000)).toHaveLength(YEARS_PER_PAGE);
  });
});

describe('yearPageStart', () => {
  it('pages the years so that the newest page ends on the current year', () => {
    expect(yearPageStart(2026, 2026)).toBe(2015);
    expect(yearPageStart(2015, 2026)).toBe(2015);
    expect(yearPageStart(2014, 2026)).toBe(2003);
    expect(yearPageStart(1999, 2026)).toBe(1991);
  });
});

describe('unitRows', () => {
  it('lays the cells out three to a row', () => {
    const rows = unitRows(monthCells(2025));
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.length === UNIT_GRID_COLUMNS)).toBe(true);
    expect(rows[1].map((c) => c.label)).toEqual(['Apr', 'May', 'Jun']);
  });
});

describe('keyboard moves', () => {
  it('knows its keys', () => {
    expect(isUnitGridKey('ArrowDown')).toBe(true);
    expect(isUnitGridKey('Enter')).toBe(false);
  });

  it('moves by a cell, a row, or to the ends of the page, and never off it', () => {
    expect(moveUnitFocus(4, 12, 'ArrowLeft')).toBe(3);
    expect(moveUnitFocus(4, 12, 'ArrowRight')).toBe(5);
    expect(moveUnitFocus(4, 12, 'ArrowUp')).toBe(1);
    expect(moveUnitFocus(4, 12, 'ArrowDown')).toBe(7);
    expect(moveUnitFocus(4, 12, 'Home')).toBe(0);
    expect(moveUnitFocus(4, 12, 'End')).toBe(11);
    expect(moveUnitFocus(0, 12, 'ArrowLeft')).toBeNull();
    expect(moveUnitFocus(11, 12, 'ArrowDown')).toBeNull();
    expect(moveUnitFocus(4, 12, 'PageDown')).toBeNull(); // the page turns instead
  });
});
