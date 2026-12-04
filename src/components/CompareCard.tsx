import { Box, Divider, Paper, Typography } from '@mui/material';
import type { SymbolComparison } from '../hooks/useWatchlistComparison.ts';
import { performancePeriodLabel } from '../types/performance.ts';
import ErrorBanner from './ErrorBanner.tsx';
import PriceChart from './PriceChart.tsx';
import StockSummaryCards from './StockSummaryCards.tsx';
import SyntheticBadge from './SyntheticBadge.tsx';

export interface CompareCardProps {
  comparison: SymbolComparison;
}

/** Height of the miniature chart; about two thirds of the Analysis chart. */
export const COMPARE_CHART_HEIGHT = 190;

/**
 * One symbol of a watchlist comparison: a header with the symbol, company and the window shown,
 * the latest price / high / low as one strip of figures, and a miniature price chart, or the
 * reason the symbol could not be fetched. The card has a single border: its parts are separated
 * by hairlines, not nested boxes. No interval table here; that is the Analysis view's job.
 */
export default function CompareCard({ comparison }: CompareCardProps) {
  const { symbol, details, performance, error } = comparison;
  const name = details?.displayName ?? details?.longName;
  // The window each card covers: the shared period, and the date the served data really ends on
  // (which can differ per symbol offline), so it belongs to the card rather than to the page.
  const windowLabel = performance
    ? `Past ${performancePeriodLabel(performance.period)}${performance.referenceDate ? ` to ${performance.referenceDate}` : ''}`
    : undefined;

  return (
    <Paper
      component="article"
      aria-label={`Comparison for ${symbol}`}
      data-testid={`compare-${symbol}`}
      sx={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}
    >
      <Box sx={{ px: 1.5, py: 1, display: 'flex', alignItems: 'center', columnGap: 1, rowGap: 0.25, flexWrap: 'wrap', minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0, flex: '1 1 auto' }}>
          <Typography variant="subtitle1" component="h3" sx={{ lineHeight: 1.3 }} data-testid="compare-symbol">
            {symbol}
          </Typography>
          {name && (
            <Typography variant="caption" color="textSecondary" noWrap sx={{ minWidth: 0 }}>
              {name}
            </Typography>
          )}
        </Box>
        {windowLabel && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, ml: 'auto', flexShrink: 0 }}>
            <Typography variant="caption" color="textSecondary" sx={{ whiteSpace: 'nowrap' }} data-testid="compare-window">
              {windowLabel}
            </Typography>
            {performance?.synthetic && <SyntheticBadge dense />}
          </Box>
        )}
      </Box>
      <Divider />

      {error && (
        <Box sx={{ p: 1.5 }}>
          <ErrorBanner error={error} />
        </Box>
      )}

      {performance && windowLabel && (
        <PriceChart
          history={performance.points}
          period={performance.period}
          title={`Price Trend — ${windowLabel}`}
          showTitle={false}
          summary={<StockSummaryCards performance={performance} currency={details?.currency} />}
          currency={details?.currency}
          height={COMPARE_CHART_HEIGHT}
          embedded
        />
      )}
    </Paper>
  );
}
