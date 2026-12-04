import { Alert, Box, Chip, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import InsightsIcon from '@mui/icons-material/Insights';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import type { PatternValueMode } from '../charts/patternChartLayout.ts';
import type { PatternWindowResult } from '../hooks/usePatternLookup.ts';
import { describePatternAxis, formatPatternPick, patternDateLabel } from '../services/patternAnalytics.ts';
import { performancePeriodLabel, type PerformancePeriod } from '../types/performance.ts';
import { formatPrice, formatSignedPercent } from '../utils/format.ts';
import PatternChart, { type PatternLine } from './PatternChart.tsx';
import { patternColor } from './patternColors.ts';
import SyntheticBadge from './SyntheticBadge.tsx';

export interface PatternResultsProps {
  /** In slot order, as the hook returns them. */
  results: readonly PatternWindowResult[];
  period: PerformancePeriod;
  currency?: string;
  mode: PatternValueMode;
  onModeChange: (mode: PatternValueMode) => void;
}

/**
 * The loaded pattern: a title naming the period and axis, the value-mode toggle, a legend with
 * one entry per picked date (colour, window, change over the window, synthetic badge — or the
 * reason the date could not be fetched) and the overlaid chart.
 */
export default function PatternResults({ results, period, currency, mode, onModeChange }: PatternResultsProps) {
  const lines: PatternLine[] = results.flatMap((r, i) =>
    r.series ? [{ slot: i + 1, color: patternColor(i + 1), series: r.series }] : [],
  );
  const title = `Price Patterns — Past ${performancePeriodLabel(period)} by ${describePatternAxis(period)}`;

  return (
    <Box data-testid="pattern-results" sx={{ display: 'flex', flexDirection: 'column' }}>
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          flexWrap: 'wrap',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <InsightsIcon color="primary" fontSize="small" />
        <Typography variant="subtitle1" data-testid="pattern-title">
          {title}
        </Typography>
        <ToggleButtonGroup
          value={mode}
          exclusive
          size="small"
          onChange={(_, next: PatternValueMode | null) => {
            if (next) onModeChange(next);
          }}
          aria-label="Y-axis"
          sx={{ ml: 'auto', '& .MuiToggleButton-root': { py: 0.25, px: 1, fontSize: '0.7rem', fontWeight: 700 } }}
          data-testid="pattern-mode"
        >
          <ToggleButton value="price" aria-label="Price">
            Price
          </ToggleButton>
          <ToggleButton value="percent" aria-label="% change">
            % change
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Box component="ul" data-testid="pattern-legend" sx={{ listStyle: 'none', m: 0, px: 1.5, py: 1, display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        {results.map((result, i) => {
          const color = patternColor(i + 1);
          const { series } = result;
          return (
            <Box
              component="li"
              key={`${i}-${result.referenceDate}`}
              data-testid={`pattern-legend-${i + 1}`}
              sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}
            >
              <Box
                aria-hidden="true"
                sx={{ width: 14, height: 4, borderRadius: 1, bgcolor: series ? color : 'text.disabled', flexShrink: 0 }}
              />
              <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                {patternDateLabel(i + 1)} · {formatPatternPick(period, result.window.start)}
              </Typography>
              {series ? (
                <>
                  <Typography variant="caption" color="textSecondary" sx={{ whiteSpace: 'nowrap' }}>
                    {series.window.start} → {series.window.end} · ends {formatPrice(series.points[series.points.length - 1].price, currency)}
                  </Typography>
                  <Chip
                    icon={series.changePercent >= 0 ? <TrendingUpIcon /> : <TrendingDownIcon />}
                    label={formatSignedPercent(series.changePercent)}
                    color={series.changePercent >= 0 ? 'success' : 'error'}
                    size="small"
                    sx={{ height: 20, '& .MuiChip-label': { px: 0.75, fontSize: '0.7rem' } }}
                    data-testid="pattern-change"
                  />
                  {series.synthetic && <SyntheticBadge dense />}
                </>
              ) : (
                <Alert severity="error" sx={{ py: 0, px: 1, '& .MuiAlert-message': { py: 0.25 } }} data-testid="pattern-legend-error">
                  {result.error?.title}: {result.error?.message}
                </Alert>
              )}
            </Box>
          );
        })}
      </Box>

      <Box sx={{ px: 1.5, pb: 1.5 }}>
        <PatternChart lines={lines} period={period} mode={mode} currency={currency} />
      </Box>
    </Box>
  );
}
