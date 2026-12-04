import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import {
  RATING_SCALE,
  rangePosition,
  ratingPosition,
  type FinancialHealthView,
  type InsightsView,
  type PriceTargetView,
  type RatingView,
} from '../services/insightsAnalytics.ts';
import { formatCompactPrice, formatPrice, formatSignedPercent } from '../utils/format.ts';
import { CASH_COLOR, DEBT_COLOR, RATING_TRACK } from './insightColors.ts';
import RangeBar, { type RangeMarker } from './RangeBar.tsx';


const COLORS = { mean: 'primary.main', median: 'grey.600', price: 'text.primary' } as const;

function Block({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <Box data-testid={testId} sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

function Note({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <Typography variant="caption" color="textSecondary" sx={{ lineHeight: 1.35 }} data-testid={testId}>
      {children}
    </Typography>
  );
}

/**
 * One row of the price-target key: the marker as drawn on the range, what it is, and its value
 * right-aligned — the same row shape as Cash/Debt under Financial health, so the three figures
 * line up instead of wrapping as a run of text.
 */
function LegendKey({ color, shape, label, value }: { color: string; shape: 'dot' | 'line'; label: string; value: string }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '10px 1fr auto', alignItems: 'center', columnGap: 1 }}>
      <Box
        component="span"
        aria-hidden
        sx={
          shape === 'dot'
            ? { width: 8, height: 8, borderRadius: '50%', bgcolor: color, justifySelf: 'center' }
            : { width: 2, height: 10, bgcolor: color, justifySelf: 'center' }
        }
      />
      <Typography variant="caption" color="textSecondary">
        {label}
      </Typography>
      <Typography variant="caption" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
    </Box>
  );
}

function ConsensusBlock({ rating }: { rating: RatingView }) {
  const { mean, analystCount, label } = rating;
  return (
    <Block title="Analyst consensus" testId="insights-consensus">
      {mean !== undefined ? (
        <RangeBar
          testId="rating-scale"
          ariaLabel={`Mean rating ${mean.toFixed(2)} on a scale from 1 (Strong Buy) to 5 (Sell): ${label}.`}
          track={RATING_TRACK}
          markers={[
            { id: 'mean', position: ratingPosition(mean), shape: 'pointer', color: 'text.primary', caption: mean.toFixed(2) },
          ]}
          // 1, 3 and 5 only: five labels do not fit a third of the popover.
          ticks={[RATING_SCALE[0].label, RATING_SCALE[2].label, RATING_SCALE[4].label]}
        />
      ) : (
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          {label}
        </Typography>
      )}
      <Note>
        {analystCount !== undefined ? `${analystCount} analyst opinion${analystCount === 1 ? '' : 's'}` : 'Analyst opinions'}
        {/* No-break spaces keep "1 = Strong Buy" and "5 = Sell" whole when the note wraps. */}
        {mean !== undefined ? `, averaging ${mean.toFixed(2)} — ${label}. 1\u00a0=\u00a0Strong\u00a0Buy, 5\u00a0=\u00a0Sell.` : `: ${label}.`}
      </Note>
    </Block>
  );
}

function targetSentence(target: PriceTargetView): string | undefined {
  const { upsidePercent, price, currency } = target;
  if (upsidePercent === undefined || price === undefined) return undefined;
  const direction = upsidePercent >= 0 ? 'above' : 'below';
  return `The mean target is ${Math.abs(upsidePercent).toFixed(1)}% ${direction} the latest full-day price of ${formatPrice(price, currency)}.`;
}

function PriceTargetBlock({ target }: { target: PriceTargetView }) {
  const { low, high, mean, median, price, currency } = target;
  const money = (value: number) => formatPrice(value, currency);
  const hasRange = low !== undefined && high !== undefined;

  // The scale spans the analysts' range, widened to take in today's price when it falls outside.
  const start = hasRange ? Math.min(low, price ?? low) : undefined;
  const end = hasRange ? Math.max(high, price ?? high) : undefined;
  const at = (value: number) => rangePosition(value, start!, end!);

  const markers: RangeMarker[] = [];
  if (hasRange) {
    if (median !== undefined) markers.push({ id: 'median', position: at(median), shape: 'line', color: COLORS.median });
    if (price !== undefined) markers.push({ id: 'price', position: at(price), shape: 'line', color: COLORS.price });
    if (mean !== undefined) markers.push({ id: 'mean', position: at(mean), shape: 'dot', color: COLORS.mean });
  }

  const sentence = targetSentence(target);
  return (
    <Block title="12-month price target" testId="insights-target-block">
      {hasRange && (
        <RangeBar
          testId="target-range"
          ariaLabel={`Analyst price targets from ${money(low)} to ${money(high)}${
            mean !== undefined ? `, mean ${money(mean)}` : ''
          }${median !== undefined ? `, median ${money(median)}` : ''}${price !== undefined ? `; latest price ${money(price)}` : ''}.`}
          markers={markers}
          track="linear-gradient(90deg, rgba(0,0,0,0.10), rgba(0,0,0,0.18))"
          ticks={[`Low ${money(start!)}`, `High ${money(end!)}`].map((text, i) =>
            // Only the analysts' own bounds are "Low"/"High"; a widened end is today's price.
            (i === 0 ? start !== low : end !== high) ? `Now ${money(i === 0 ? start! : end!)}` : text,
          )}
        />
      )}
      {(mean !== undefined || median !== undefined || price !== undefined) && (
        <Box data-testid="insights-target-key" sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          {mean !== undefined && <LegendKey color={COLORS.mean} shape="dot" label="Mean" value={money(mean)} />}
          {median !== undefined && <LegendKey color={COLORS.median} shape="line" label="Median" value={money(median)} />}
          {price !== undefined && <LegendKey color={COLORS.price} shape="line" label="Latest" value={money(price)} />}
        </Box>
      )}
      {!hasRange && (low !== undefined || high !== undefined) && (
        <Note>
          {[low !== undefined && `Low ${money(low)}`, high !== undefined && `High ${money(high)}`].filter(Boolean).join(' · ')}
        </Note>
      )}
      {sentence && <Note testId="insights-target-sentence">{sentence}</Note>}
    </Block>
  );
}

function AmountBar({ label, value, max, color, currency }: { label: string; value: number; max: number; color: string; currency?: string }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '40px 1fr auto', alignItems: 'center', gap: 1 }}>
      <Typography variant="caption" color="textSecondary">
        {label}
      </Typography>
      <Box sx={{ height: 8, borderRadius: 4, bgcolor: 'grey.200', overflow: 'hidden' }} aria-hidden>
        <Box sx={{ height: '100%', width: `${max > 0 ? (Math.max(0, value) / max) * 100 : 0}%`, bgcolor: color, borderRadius: 4 }} />
      </Box>
      <Typography variant="caption" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        {formatCompactPrice(value, currency)}
      </Typography>
    </Box>
  );
}

function HealthBlock({ health }: { health: FinancialHealthView }) {
  const { totalCash, totalDebt, netCash, revenueGrowthPercent, profitMarginPercent, currency } = health;
  const max = Math.max(totalCash ?? 0, totalDebt ?? 0);
  return (
    <Block title="Financial health" testId="insights-health-block">
      {(totalCash !== undefined || totalDebt !== undefined) && (
        <Box
          role="img"
          aria-label={[
            totalCash !== undefined && `Total cash ${formatCompactPrice(totalCash, currency)}`,
            totalDebt !== undefined && `total debt ${formatCompactPrice(totalDebt, currency)}`,
          ]
            .filter(Boolean)
            .join(', ')}
          sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
        >
          {totalCash !== undefined && <AmountBar label="Cash" value={totalCash} max={max} color={CASH_COLOR} currency={currency} />}
          {totalDebt !== undefined && <AmountBar label="Debt" value={totalDebt} max={max} color={DEBT_COLOR} currency={currency} />}
        </Box>
      )}
      <Note testId="insights-health-summary">
        {[
          netCash !== undefined &&
            (netCash >= 0
              ? `Cash exceeds debt by ${formatCompactPrice(netCash, currency)}.`
              : `Debt exceeds cash by ${formatCompactPrice(-netCash, currency)}.`),
          revenueGrowthPercent !== undefined && `Revenue ${formatSignedPercent(revenueGrowthPercent, 1)} year over year.`,
          profitMarginPercent !== undefined && `Profit margin ${profitMarginPercent.toFixed(1)}%.`,
        ]
          .filter(Boolean)
          .join(' ')}
      </Note>
    </Block>
  );
}

export interface InsightsDetailsProps {
  view: InsightsView;
}

/**
 * The second step of the insights line, opened by clicking it: the consensus on the
 * analysts' scale, the target range against today's price, cash against debt. Each block is
 * shown only when its section was served.
 */
export default function InsightsDetails({ view }: InsightsDetailsProps) {
  return (
    <Box
      data-testid="insights-details"
      sx={{
        display: 'grid',
        gap: { xs: 2, md: 3 },
        gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
        px: 2,
        py: 1.5,
      }}
    >
      {view.rating && <ConsensusBlock rating={view.rating} />}
      {view.target && <PriceTargetBlock target={view.target} />}
      {view.health && <HealthBlock health={view.health} />}
    </Box>
  );
}
