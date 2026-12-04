import { Box, Button, CircularProgress, Typography } from '@mui/material';
import InsightsIcon from '@mui/icons-material/Insights';
import {
  describeConflict,
  findConflict,
  formatPatternPick,
  PATTERN_MAX_DATES,
  patternDateLabel,
  patternWindow,
  pickedDates,
  validatePatternDates,
  validatePatternPick,
} from '../services/patternAnalytics.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import { DARK_TOOLBAR_SX } from './darkToolbar.ts';
import { patternColor } from './patternColors.ts';
import PatternDatePicker from './PatternDatePicker.tsx';
import PeriodSelector from './PeriodSelector.tsx';

export interface PatternToolbarProps {
  /** One entry per slot: the start of the picked unit, or `''`; always {@link PATTERN_MAX_DATES} long. */
  dates: readonly string[];
  onDateChange: (index: number, value: string) => void;
  /** Today (`YYYY-MM-DD`): no unit may start after it, and one still running ends on it. */
  maxDate: string;
  period: PerformancePeriod;
  onPeriodChange: (period: PerformancePeriod) => void;
  /** Runs the lookup; blocked while the dates are unusable (see `validatePatternDates`) or `disabled`. */
  onAction: () => void;
  /** Blocks the action for a reason outside the toolbar (no symbol typed, say). */
  disabled?: boolean;
  loading?: boolean;
}

export const PATTERN_ACTION_LABEL = 'Find patterns';

/**
 * The dark bar of the Patterns view: up to four pickers of the period's units (see
 * {@link PatternDatePicker}), the period radios and the "Find patterns" button.
 *
 * Overlap is prevented up front: each slot's calendar greys out the units whose window would
 * overlap another slot's (with the reason on the unit), shades the other slots' windows in
 * their line colours and previews the window of the hovered unit. A pick that is not a unit of
 * the period (a stale value, say) is flagged on its picker and blocks the button.
 */
export default function PatternToolbar({
  dates,
  onDateChange,
  maxDate,
  period,
  onPeriodChange,
  onAction,
  disabled = false,
  loading = false,
}: PatternToolbarProps) {
  const picked = dates.some((d) => d.trim());
  const problem = validatePatternDates(dates, period, maxDate);
  // A date that is wrong on its own is flagged on its picker; the line beneath is for problems
  // between dates (overlaps). "Pick at least one" is the empty state, not a mistake.
  const flaggedOnAPicker = dates.some((d) => validatePatternPick(period, d, maxDate) !== null);
  const message = picked && !flaggedOnAPicker ? problem : null;
  const picks = pickedDates(dates);

  return (
    <Box data-testid="pattern-toolbar" sx={{ ...DARK_TOOLBAR_SX, rowGap: 1 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 2, flexBasis: '100%' }}>
        {Array.from({ length: PATTERN_MAX_DATES }, (_, i) => {
          const slot = i + 1;
          const others = picks.filter((p) => p.slot !== slot);
          return (
            <PatternDatePicker
              key={slot}
              period={period}
              label={patternDateLabel(slot)}
              testId={`pattern-date-${slot}`}
              value={dates[i] ?? ''}
              onChange={(value) => onDateChange(i, value)}
              today={maxDate}
              error={validatePatternPick(period, dates[i] ?? '', maxDate)}
              unavailableReason={(start) => {
                const conflict = findConflict(start, period, others, maxDate);
                return conflict ? describeConflict(conflict, period) : null;
              }}
              highlights={others.map((other) => ({
                window: patternWindow(period, other.date, maxDate),
                color: patternColor(other.slot),
                label: `${patternDateLabel(other.slot)} (${formatPatternPick(period, other.date)})`,
              }))}
              accentColor={patternColor(slot)}
              disabled={loading}
              contrast
            />
          );
        })}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, flexBasis: '100%' }}>
        <PeriodSelector value={period} onChange={onPeriodChange} disabled={loading} contrast />
        <Button
          variant="contained"
          size="small"
          startIcon={loading ? undefined : <InsightsIcon />}
          disabled={disabled || loading || problem !== null}
          onClick={onAction}
          aria-label={PATTERN_ACTION_LABEL}
          sx={{
            flexShrink: 0,
            whiteSpace: 'nowrap',
            minWidth: 148,
            fontWeight: 700,
            bgcolor: 'common.white',
            color: 'grey.900',
            '&:hover': { bgcolor: 'grey.200' },
            '&.Mui-disabled': { bgcolor: 'grey.700', color: 'grey.400' },
          }}
          data-testid="find-patterns"
        >
          {loading ? <CircularProgress size={18} color="inherit" /> : PATTERN_ACTION_LABEL}
        </Button>
      </Box>
      {message && (
        <Typography
          role="alert"
          variant="caption"
          sx={{ color: 'error.light', fontWeight: 600, flexBasis: '100%' }}
          data-testid="pattern-dates-problem"
        >
          {message}
        </Typography>
      )}
    </Box>
  );
}
