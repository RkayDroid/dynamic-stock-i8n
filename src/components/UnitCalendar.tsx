import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Box, IconButton, Typography, useTheme } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import {
  isUnitGridKey,
  monthCells,
  moveUnitFocus,
  unitRows,
  yearCells,
  yearPageStart,
  YEARS_PER_PAGE,
  type UnitCell,
} from '../calendar/unitGrid.ts';
import type { DateWindow } from '../types/stock.ts';
import { windowsIntersect } from '../services/patternAnalytics.ts';
import { LegendRow } from './CalendarLegend.tsx';
import type { CalendarHighlight } from './DateCalendar.tsx';

export interface UnitCalendarProps {
  /** Months of a year, or a page of years. */
  units: 'month' | 'year';
  /** Selected unit as its first day (`YYYY-MM-DD`) or `''`. */
  value: string;
  onSelect: (start: string) => void;
  /** Latest selectable day; units starting after it are unavailable. */
  max: string;
  /** Why a unit (given its first day) cannot be picked, or `null` when it can. Checked in addition to `max`. */
  unavailableReason?: (start: string) => string | null;
  /** Spans to shade, each in its own colour — a unit is shaded when any of its days is in the span. */
  highlights?: readonly CalendarHighlight[];
  /** The window a unit would cover; shown while hovering / focusing it and for the selection. */
  previewWindow?: (start: string) => DateWindow;
  /** Colour of the selection and its window; defaults to the theme's primary colour. */
  accentColor?: string;
  /** What is being picked, e.g. "Date 1" — names the grid for assistive tech. */
  label: string;
}

const CELL_WIDTH = 78;
const CELL_HEIGHT = 34;

const yearOf = (date: string) => Number(date.slice(0, 4));

/**
 * A dependency-free calendar of months (one year per page) or years (twelve per page) for
 * picks that are whole calendar units. It explains itself the way {@link DateCalendar} does:
 * unavailable units are greyed and struck through with the reason, other spans are shaded in
 * their colours, and the span a unit would cover is previewed on hover or focus.
 *
 * Keyboard: arrows move by a cell / a row, Home / End to the first / last cell of the page,
 * PageUp / PageDown turn the page, Enter / Space pick.
 */
export default function UnitCalendar({
  units,
  value,
  onSelect,
  max,
  unavailableReason,
  highlights = [],
  previewWindow,
  accentColor,
  label,
}: UnitCalendarProps) {
  const theme = useTheme();
  const accent = accentColor ?? theme.palette.primary.main;
  const maxYear = yearOf(max);
  const startYear = value ? yearOf(value) : maxYear;
  /** First year on the page: the year shown (months) or the page's first year (years). */
  const [pageStart, setPageStart] = useState(() => (units === 'month' ? startYear : yearPageStart(startYear, maxYear)));
  const [focused, setFocused] = useState<string | null>(value || null);
  const [preview, setPreview] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveDomFocus = useRef(false);

  const cells: UnitCell[] = units === 'month' ? monthCells(pageStart) : yearCells(pageStart);
  const pageSpan = units === 'month' ? 1 : YEARS_PER_PAGE;
  const title = units === 'month' ? String(pageStart) : `${pageStart} – ${pageStart + pageSpan - 1}`;
  const atLast = pageStart + pageSpan > maxYear;

  useEffect(() => {
    if (!moveDomFocus.current || !focused) return;
    moveDomFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [focused, pageStart]);

  const reasonFor = (cell: UnitCell): string | null =>
    cell.start > max ? `After ${max}, the latest date available.` : (unavailableReason?.(cell.start) ?? null);

  const turnPage = (direction: -1 | 1) => {
    const next = pageStart + direction * pageSpan;
    setPageStart(next);
    setFocused(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!isUnitGridKey(e.key)) return;
    e.preventDefault();
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      turnPage(e.key === 'PageUp' ? -1 : 1);
      return;
    }
    const index = Math.max(
      0,
      cells.findIndex((c) => c.start === focused),
    );
    const next = moveUnitFocus(index, cells.length, e.key);
    if (next === null) return;
    moveDomFocus.current = true;
    setFocused(cells[next].start);
    setPreview(cells[next].start);
  };

  const selectionWindow = value && previewWindow ? previewWindow(value) : null;
  const previewSpan = preview && previewWindow ? previewWindow(preview) : null;
  const focusTarget = focused && cells.some((c) => c.start === focused) ? focused : (cells.find((c) => !reasonFor(c)) ?? cells[0]).start;

  return (
    <Box data-testid="unit-calendar" data-units={units} sx={{ width: CELL_WIDTH * 3, userSelect: 'none' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
        <IconButton size="small" aria-label={units === 'month' ? 'Previous year' : 'Previous years'} onClick={() => turnPage(-1)}>
          <ChevronLeftIcon fontSize="small" />
        </IconButton>
        <Typography sx={{ flexGrow: 1, textAlign: 'center', fontSize: 13, fontWeight: 600 }} data-testid="unit-calendar-title">
          {title}
        </Typography>
        <IconButton
          size="small"
          aria-label={units === 'month' ? 'Next year' : 'Next years'}
          disabled={atLast}
          onClick={() => turnPage(1)}
        >
          <ChevronRightIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box ref={gridRef} role="grid" aria-label={`${label}: ${title}`} onKeyDown={onKeyDown} onMouseLeave={() => setPreview(null)}>
        {unitRows(cells).map((row) => (
          <Box key={row[0].start} role="row" sx={{ display: 'flex' }}>
            {row.map((cell) => {
              const { start } = cell;
              const reason = reasonFor(cell);
              const selected = start === value;
              const span = { start: cell.start, end: cell.end };
              const highlight = highlights.find((h) => windowsIntersect(span, h.window));
              const inPreview = previewSpan !== null && windowsIntersect(span, previewSpan);
              const inSelection = selectionWindow !== null && windowsIntersect(span, selectionWindow);
              const background = selected
                ? accent
                : inPreview
                  ? alpha(accent, 0.28)
                  : highlight
                    ? alpha(highlight.color, 0.22)
                    : inSelection
                      ? alpha(accent, 0.12)
                      : reason
                        ? theme.palette.action.disabledBackground
                        : 'transparent';
              const name = [cell.name, selected ? 'selected' : null, highlight ? `in the window of ${highlight.label}` : null]
                .filter(Boolean)
                .join(', ');
              return (
                <Box key={start} role="gridcell" aria-selected={selected} sx={{ width: CELL_WIDTH, height: CELL_HEIGHT, p: '2px' }}>
                  <Box
                    component="button"
                    type="button"
                    data-date={start}
                    data-state={selected ? 'selected' : reason ? 'unavailable' : 'available'}
                    data-highlight={highlight?.label}
                    data-preview={inPreview || undefined}
                    aria-label={reason ? `${name} — unavailable: ${reason}` : name}
                    aria-disabled={reason ? true : undefined}
                    title={reason ?? undefined}
                    tabIndex={start === focusTarget ? 0 : -1}
                    onClick={() => {
                      if (!reason) onSelect(start);
                    }}
                    onMouseEnter={() => setPreview(start)}
                    onFocus={() => {
                      setFocused(start);
                      setPreview(start);
                    }}
                    sx={{
                      width: '100%',
                      height: '100%',
                      p: 0,
                      border: 0,
                      borderRadius: 1,
                      font: 'inherit',
                      fontSize: 12,
                      fontWeight: selected ? 700 : 500,
                      cursor: reason ? 'not-allowed' : 'pointer',
                      bgcolor: background,
                      color: selected ? theme.palette.getContrastText(accent) : reason ? 'text.disabled' : 'text.primary',
                      textDecoration: reason ? 'line-through' : 'none',
                      '&:hover': reason || selected ? {} : { outline: `1px solid ${accent}` },
                      '&:focus-visible': { outline: `2px solid ${accent}`, outlineOffset: -2 },
                    }}
                  >
                    {cell.label}
                  </Box>
                </Box>
              );
            })}
          </Box>
        ))}
      </Box>

      {(highlights.length > 0 || previewWindow) && (
        <Box data-testid="unit-calendar-legend" sx={{ mt: 0.75, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          {highlights.map((h) => (
            <LegendRow key={h.label} color={alpha(h.color, 0.35)}>
              Window of {h.label}
            </LegendRow>
          ))}
          {highlights.length > 0 && (
            <LegendRow color={theme.palette.action.disabledBackground} struck>
              Would overlap it — unavailable
            </LegendRow>
          )}
          {previewWindow && (
            <LegendRow color={alpha(accent, 0.28)}>
              Hover {units === 'month' ? 'a month' : 'a year'} to see the window it covers
            </LegendRow>
          )}
        </Box>
      )}
    </Box>
  );
}
