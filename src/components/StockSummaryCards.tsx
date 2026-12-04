import { Chip } from '@mui/material';
import { alpha } from '@mui/material/styles';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import type { PastPerformance } from '../types/stock.ts';
import { formatPrice, formatSignedPercent } from '../utils/format.ts';
import { formatPointLabel } from '../services/stockAnalytics.ts';
import Tile, { StatStrip } from './Tile.tsx';

interface StockSummaryCardsProps {
  performance: PastPerformance;
  /** ISO-4217 code used to format the prices; defaults to USD. */
  currency?: string;
  /** Formats the "occurred at" timestamps; injectable for deterministic tests. */
  formatOccurredAt?: (date: string) => string;
}

/** Hover text of the change badge: what the percentage is measured between. */
export const CHANGE_BADGE_TITLE = "Change over the period, from its first close to the latest";

/**
 * The selected period at a glance, as one strip of three figures: the latest close with the
 * change over the period, and the period's high / low (derived from the `/historic` candles)
 * with when they occurred. Sits between a chart's title and its plot (Analysis, Compare cards).
 */
export default function StockSummaryCards({
  performance,
  currency,
  formatOccurredAt = formatPointLabel,
}: StockSummaryCardsProps) {
  const positive = performance.changePercent >= 0;
  const tone = positive ? 'success' : 'error';

  return (
    <StatStrip testId="summary-tiles">
      <Tile
        label="Latest Price"
        testId="summary-price"
        secondary={
          <Chip
            icon={positive ? <TrendingUpIcon /> : <TrendingDownIcon />}
            label={formatSignedPercent(performance.changePercent)}
            color={tone}
            size="small"
            title={CHANGE_BADGE_TITLE}
            data-testid="summary-change"
            // A soft tint rather than a solid fill: the figure is what matters, the colour only
            // says which way it went (as in the insights line).
            sx={(theme) => ({
              height: 20,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              bgcolor: alpha(theme.palette[tone].main, 0.12),
              color: theme.palette[tone].dark,
              '& .MuiChip-icon': { color: 'inherit', fontSize: 15, ml: 0.5 },
              '& .MuiChip-label': { px: 0.75, fontSize: '0.72rem' },
            })}
          />
        }
      >
        {formatPrice(performance.latestPrice, currency)}
      </Tile>
      <Tile label="High" testId="summary-high" secondary={formatOccurredAt(performance.high.occurredAt)}>
        {formatPrice(performance.high.price, currency)}
      </Tile>
      <Tile label="Low" testId="summary-low" secondary={formatOccurredAt(performance.low.occurredAt)}>
        {formatPrice(performance.low.price, currency)}
      </Tile>
    </StatStrip>
  );
}
