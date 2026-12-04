import { daysInMonth } from '../utils/date.ts';
import { MONTH_NAMES } from './monthGrid.ts';

/**
 * Pure geometry of the coarser calendars — a year of months, a page of years — that the
 * Patterns view picks from. Each cell is a calendar unit with the days it spans, so the same
 * shading rules as the day calendar (windows, conflicts, previews) apply to months and years.
 */

export interface UnitCell {
  /** First day of the unit, `YYYY-MM-DD` — the value a pick stores. */
  start: string;
  /** Last day of the unit. */
  end: string;
  /** What the cell shows: "Jan", "2025". */
  label: string;
  /** Accessible name: "January 2025", "2025". */
  name: string;
}

/** Cells per row in both grids. */
export const UNIT_GRID_COLUMNS = 3;
/** Years on one page of the year grid — a 3 × 4 grid, like the twelve months. */
export const YEARS_PER_PAGE = 12;

const pad = (n: number) => String(n).padStart(2, '0');

/** The twelve months of `year`, January first. */
export function monthCells(year: number): UnitCell[] {
  return MONTH_NAMES.map((name, i) => {
    const start = `${year}-${pad(i + 1)}-01`;
    return { start, end: `${year}-${pad(i + 1)}-${pad(daysInMonth(start))}`, label: name.slice(0, 3), name: `${name} ${year}` };
  });
}

/** `count` years from `firstYear` up, oldest first. */
export function yearCells(firstYear: number, count = YEARS_PER_PAGE): UnitCell[] {
  return Array.from({ length: count }, (_, i) => {
    const year = firstYear + i;
    return { start: `${year}-01-01`, end: `${year}-12-31`, label: String(year), name: String(year) };
  });
}

/**
 * The first year of the page of {@link YEARS_PER_PAGE} years that holds `year`, with the pages
 * laid out so that the newest one ends on `maxYear` — the current year sits bottom-right of the
 * first page, the way a "choose a year" grid is expected to read.
 */
export function yearPageStart(year: number, maxYear: number): number {
  const pagesBack = Math.floor((maxYear - year) / YEARS_PER_PAGE);
  return maxYear - pagesBack * YEARS_PER_PAGE - (YEARS_PER_PAGE - 1);
}

/** The cells of a grid in rows of {@link UNIT_GRID_COLUMNS}. */
export function unitRows(cells: readonly UnitCell[]): UnitCell[][] {
  const rows: UnitCell[][] = [];
  for (let i = 0; i < cells.length; i += UNIT_GRID_COLUMNS) rows.push(cells.slice(i, i + UNIT_GRID_COLUMNS));
  return rows;
}

export type UnitGridKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown';

const UNIT_GRID_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

export function isUnitGridKey(key: string): key is UnitGridKey {
  return UNIT_GRID_KEYS.includes(key);
}

/**
 * Where keyboard focus goes from cell `index` of a page: arrows by one cell / one row, Home and
 * End to the page's first / last cell. Returns `null` for PageUp / PageDown (the page changes)
 * and when the move would leave the page.
 */
export function moveUnitFocus(index: number, count: number, key: UnitGridKey): number | null {
  const next = {
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    ArrowUp: index - UNIT_GRID_COLUMNS,
    ArrowDown: index + UNIT_GRID_COLUMNS,
    Home: 0,
    End: count - 1,
    PageUp: -1,
    PageDown: -1,
  }[key];
  return next >= 0 && next < count ? next : null;
}
