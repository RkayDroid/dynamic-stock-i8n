import { formatPatternPick, isWeekend, patternWindow } from '../services/patternAnalytics.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import { weekdayIndex } from '../utils/date.ts';
import DateCalendar, { type CalendarHighlight } from './DateCalendar.tsx';
import ReferenceDatePicker from './ReferenceDatePicker.tsx';
import UnitCalendar from './UnitCalendar.tsx';

export interface PatternDatePickerProps {
  period: PerformancePeriod;
  /** The start of the picked unit (`YYYY-MM-DD`), or `''`. */
  value: string;
  onChange: (start: string) => void;
  /** Today: no unit may start after it; a unit still running ends on it. */
  today: string;
  /** Why a unit (by its start) cannot be picked — another slot's window, say — or `null`. */
  unavailableReason?: (start: string) => string | null;
  /** The other slots' windows, shaded in their colours. */
  highlights?: readonly CalendarHighlight[];
  accentColor?: string;
  error?: string | null;
  disabled?: boolean;
  contrast?: boolean;
  label: string;
  testId: string;
}

/** Room for "Aug 2025–Jan 2026" plus the clear and calendar buttons; the same for every period so the toolbar holds still. */
export const PATTERN_FIELD_WIDTH = 172;

export const WEEKEND_REASON = 'Weekend — markets are closed.';
export const NOT_MONDAY_REASON = 'A week is picked by its Monday.';

/**
 * The date field of a Patterns slot. It picks the unit the period is made of, nothing finer:
 * a weekday for a day; a week by its Monday (the other days are greyed out, and hovering a
 * Monday previews Monday to Friday); a month from a year of months; a half-year by the month
 * it starts in, the six months previewed; a year, or five years by the first, from a grid of
 * years. The field reads the unit back ("Week of 2025-10-06", "Oct 2025", "2020–2024").
 */
export default function PatternDatePicker({
  period,
  value,
  onChange,
  today,
  unavailableReason,
  highlights,
  accentColor,
  error,
  disabled,
  contrast,
  label,
  testId,
}: PatternDatePickerProps) {
  const previewWindow = (start: string) => patternWindow(period, start, today);
  const common = { value, max: today, label, highlights, previewWindow, accentColor };

  const dayReason = (date: string): string | null => {
    if (period === 'DAY' && isWeekend(date)) return WEEKEND_REASON;
    if (period === 'WEEK' && weekdayIndex(date) !== 1) return NOT_MONDAY_REASON;
    return unavailableReason?.(date) ?? null;
  };

  return (
    <ReferenceDatePicker
      value={value}
      displayValue={formatPatternPick(period, value)}
      fieldWidth={PATTERN_FIELD_WIDTH}
      onChange={onChange}
      max={today}
      error={error}
      disabled={disabled}
      contrast={contrast}
      label={label}
      testId={testId}
      accentColor={accentColor}
      renderCalendar={(select) =>
        period === 'DAY' || period === 'WEEK' ? (
          <DateCalendar {...common} unavailableReason={dayReason} onSelect={select} />
        ) : (
          <UnitCalendar
            {...common}
            units={period === 'MONTH' || period === 'HALF_YEAR' ? 'month' : 'year'}
            unavailableReason={unavailableReason}
            onSelect={select}
          />
        )
      }
    />
  );
}
