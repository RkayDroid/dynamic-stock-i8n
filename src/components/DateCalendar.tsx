import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Box, IconButton, NativeSelect, useTheme } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import {
  firstOfMonth,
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
  type CalendarMonth,
} from '../calendar/monthGrid.ts';
import type { DateWindow } from '../types/stock.ts';
import { weekdayIndex } from '../utils/date.ts';
import { LegendRow } from './CalendarLegend.tsx';

/** A span shaded in the grid, e.g. the window of another picked date. */
export interface CalendarHighlight {
  window: DateWindow;
  color: string;
  /** Who the span belongs to, e.g. "Date 1 (2025-10-10)" — for the legend and the day labels. */
  label: string;
}

export interface DateCalendarProps {
  /** Selected date (`YYYY-MM-DD`) or `''`. */
  value: string;
  onSelect: (date: string) => void;
  /** Latest selectable date; later days are unavailable. */
  max: string;
  /** Why a day cannot be picked, or `null` when it can. Checked in addition to `max`. */
  unavailableReason?: (date: string) => string | null;
  /** Spans to shade, each in its own colour (drawn beneath the day numbers). */
  highlights?: readonly CalendarHighlight[];
  /** The window a day would cover; shown while hovering / focusing a day and for the selection. */
  previewWindow?: (date: string) => DateWindow;
  /** Colour of the selection and its window; defaults to the theme's primary colour. */
  accentColor?: string;
  /** What is being picked, e.g. "Reference date" — names the grid for assistive tech. */
  label: string;
}

const CELL_WIDTH = 34;
const CELL_HEIGHT = 28;

const WEEKDAY_FULL_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const weekdayName = (date: string) => WEEKDAY_FULL_NAMES[weekdayIndex(date)];

/**
 * A dependency-free month calendar. Beyond "pick a day no later than `max`", it can explain the
 * calendar: days that `unavailableReason` rules out are greyed and struck through (the reason is
 * the tooltip and part of the accessible name), `highlights` shade other spans in their own colour,
 * and `previewWindow` shades the span a day would cover while it is hovered or focused.
 *
 * Keyboard: arrows move by a day / week, PageUp / PageDown by a month (with Shift, a year),
 * Home / End to the start / end of the week, Enter / Space pick. Month and year selectors jump.
 */
export default function DateCalendar({
  value,
  onSelect,
  max,
  unavailableReason,
  highlights = [],
  previewWindow,
  accentColor,
  label,
}: DateCalendarProps) {
  const theme = useTheme();
  const accent = accentColor ?? theme.palette.primary.main;
  const start = value && value <= max ? value : max;
  const [visible, setVisible] = useState<CalendarMonth>(() => monthOf(start));
  const [focused, setFocused] = useState(start);
  const [preview, setPreview] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  /** Set when the focused day changed by keyboard, so the effect moves DOM focus after render. */
  const moveDomFocus = useRef(true);

  useEffect(() => {
    if (!moveDomFocus.current) return;
    moveDomFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [focused, visible]);

  const reasonFor = (date: string): string | null =>
    date > max ? `After ${max}, the latest date available.` : (unavailableReason?.(date) ?? null);

  const showMonth = (next: CalendarMonth) => {
    setVisible(next);
    setFocused(value && sameMonth(monthOf(value), next) ? value : firstOfMonth(next));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!isCalendarKey(e.key)) return;
    e.preventDefault();
    const next = moveFocus(focused, e.key, e.shiftKey);
    moveDomFocus.current = true;
    setFocused(next);
    setPreview(next);
    if (!sameMonth(monthOf(next), visible)) setVisible(monthOf(next));
  };

  const lastMonth = monthOf(max);
  const atLastMonth = visible.year > lastMonth.year || sameMonth(visible, lastMonth);
  const years = [...new Set([...yearOptions(max), visible.year])].sort((a, b) => b - a);
  const selectionWindow = value && previewWindow ? previewWindow(value) : null;
  const previewSpan = preview && previewWindow ? previewWindow(preview) : null;

  return (
    <Box data-testid="date-calendar" sx={{ width: CELL_WIDTH * 7, userSelect: 'none' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
        <IconButton size="small" aria-label="Previous month" onClick={() => showMonth(shiftMonth(visible, -1))}>
          <ChevronLeftIcon fontSize="small" />
        </IconButton>
        <NativeSelect
          value={visible.month}
          onChange={(e) => showMonth({ ...visible, month: Number(e.target.value) })}
          inputProps={{ 'aria-label': 'Month' }}
          disableUnderline
          sx={{ flexGrow: 1, fontSize: 13, fontWeight: 600 }}
        >
          {MONTH_NAMES.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={visible.year}
          onChange={(e) => showMonth({ ...visible, year: Number(e.target.value) })}
          inputProps={{ 'aria-label': 'Year' }}
          disableUnderline
          sx={{ fontSize: 13, fontWeight: 600 }}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </NativeSelect>
        <IconButton
          size="small"
          aria-label="Next month"
          disabled={atLastMonth}
          onClick={() => showMonth(shiftMonth(visible, 1))}
        >
          <ChevronRightIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box
        ref={gridRef}
        role="grid"
        aria-label={`${label}: ${MONTH_NAMES[visible.month - 1]} ${visible.year}`}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setPreview(null)}
      >
        <Box role="row" sx={{ display: 'flex' }}>
          {WEEKDAY_HEADINGS.map((heading) => (
            <Box
              key={heading}
              role="columnheader"
              sx={{ width: CELL_WIDTH, textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'text.secondary', py: 0.25 }}
            >
              {heading}
            </Box>
          ))}
        </Box>
        {monthGrid(visible).map((week) => (
          <Box key={week[0].date} role="row" sx={{ display: 'flex' }}>
            {week.map((cell) => {
              const { date } = cell;
              const reason = reasonFor(date);
              const selected = date === value;
              const highlight = highlights.find((h) => inWindow(date, h.window));
              const inPreview = previewSpan !== null && inWindow(date, previewSpan);
              const inSelection = selectionWindow !== null && inWindow(date, selectionWindow);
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
              const name = [
                `${date}, ${weekdayName(date)}`,
                selected ? 'selected' : null,
                highlight ? `in the window of ${highlight.label}` : null,
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <Box key={date} role="gridcell" aria-selected={selected} sx={{ width: CELL_WIDTH, height: CELL_HEIGHT, p: '1px' }}>
                  <Box
                    component="button"
                    type="button"
                    data-date={date}
                    data-state={selected ? 'selected' : reason ? 'unavailable' : 'available'}
                    data-highlight={highlight?.label}
                    data-preview={inPreview || undefined}
                    aria-label={reason ? `${name} — unavailable: ${reason}` : name}
                    aria-disabled={reason ? true : undefined}
                    title={reason ?? undefined}
                    tabIndex={date === focused ? 0 : -1}
                    onClick={() => {
                      if (!reason) onSelect(date);
                    }}
                    onMouseEnter={() => setPreview(date)}
                    onFocus={() => setPreview(date)}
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
                      color: selected
                        ? theme.palette.getContrastText(accent)
                        : reason
                          ? 'text.disabled'
                          : cell.inMonth
                            ? 'text.primary'
                            : 'text.secondary',
                      textDecoration: reason ? 'line-through' : 'none',
                      opacity: cell.inMonth ? 1 : 0.6,
                      boxShadow: date === max && !selected ? `inset 0 0 0 1px ${theme.palette.text.secondary}` : 'none',
                      '&:hover': reason || selected ? {} : { outline: `1px solid ${accent}` },
                      '&:focus-visible': { outline: `2px solid ${accent}`, outlineOffset: -2 },
                    }}
                  >
                    {cell.day}
                  </Box>
                </Box>
              );
            })}
          </Box>
        ))}
      </Box>

      {(highlights.length > 0 || previewWindow) && (
        <Box data-testid="date-calendar-legend" sx={{ mt: 0.75, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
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
            <LegendRow color={alpha(accent, 0.28)}>Hover a day to see the window it covers</LegendRow>
          )}
        </Box>
      )}
    </Box>
  );
}
