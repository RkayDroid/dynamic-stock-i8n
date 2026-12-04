import { useId, useMemo, useState, type ReactNode } from 'react';
import { Box, Button, ButtonBase, IconButton, Popover, Skeleton, Tooltip, Typography } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined';
import type { LookupError } from '../errors/lookupError.ts';
import type { InsightsStatus } from '../hooks/useStockInsights.ts';
import {
  describeInsights,
  hasCoverage,
  type FinancialHealthView,
  type InsightsView,
  type PriceTargetView,
  type RatingView,
} from '../services/insightsAnalytics.ts';
import type { StockInsights } from '../types/insights.ts';
import type { DataSource, StockDetails } from '../types/stock.ts';
import { formatCompactPrice, formatPrice, formatSignedPercent, formatUtcTimestamp } from '../utils/format.ts';
import { BalanceBar, RatingMeter } from './InsightGlyphs.tsx';
import InsightsDetails from './InsightsDetails.tsx';
import SyntheticBadge, { SYNTHETIC_INSIGHTS_TOOLTIP } from './SyntheticBadge.tsx';

/** Accessible name of the section. */
export const INSIGHTS_LABEL = 'Analyst insights';
/** What the line calls itself: it sits in the stock's header, so "analyst" goes without saying. */
export const INSIGHTS_SHORT_LABEL = 'Insights';

const SOURCE_PHRASES: Record<DataSource, string> = {
  api: 'from the live API',
  local: 'in the offline data',
};

/** Widest the details popover grows; it never exceeds the viewport. */
export const INSIGHTS_DETAILS_MAX_WIDTH = 900;

/**
 * Height of the line: a slim pill under the name and facts of the security header, so the
 * lookup panel keeps (nearly) the height of the search field beside it.
 */
export const INSIGHTS_LINE_HEIGHT = 22;

export interface InsightsPanelProps {
  status: InsightsStatus;
  /** Symbol the insights were requested for. */
  symbol: string | null;
  /** The looked-up symbol's details: the full-day price the targets are compared with. */
  details?: StockDetails;
  insights: StockInsights | null;
  error: LookupError | null;
  /** Source the insights were requested from (for the "not available" wording). */
  source: DataSource | null;
  onRetry: () => void;
}

const CONTAINER_SX = { minWidth: 0 } as const;

/**
 * The line itself: a slim pill across the security header, on a faint wash of the brand purple so
 * it reads as a companion to the stock's facts. When its content does not fit, it wraps onto a
 * second line — it never clips.
 */
const LINE_SX = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  maxWidth: '100%',
  minHeight: INSIGHTS_LINE_HEIGHT,
  borderRadius: 1,
  border: '1px solid',
  borderColor: (theme: Theme) => alpha(theme.palette.secondary.main, 0.16),
  bgcolor: (theme: Theme) => alpha(theme.palette.secondary.main, 0.04),
} as const;

/**
 * Once the insights are in, the whole line opens the details: it looks clickable (pointer, a
 * deeper tint on hover) and stays tinted while the details are open, so no separate "Details"
 * control is needed. Keyboard users reach the same popover through the signals, which are buttons.
 */
const INTERACTIVE_LINE_SX = {
  cursor: 'pointer',
  transition: 'background-color 120ms, border-color 120ms',
  '&:hover, &[data-open]': {
    borderColor: (theme: Theme) => alpha(theme.palette.secondary.main, 0.4),
    bgcolor: (theme: Theme) => alpha(theme.palette.secondary.main, 0.08),
  },
} as const;

const TEXT = { fontSize: '0.8rem', lineHeight: 1.2, whiteSpace: 'nowrap' } as const;

/**
 * A muted label and its figure ("Target $372.50 ▲8.3%"), sharing a baseline. Centred like the
 * glyphs, the smaller label would sit visibly higher than the figure beside it.
 */
function Figures({ children }: { children: ReactNode }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'baseline', gap: 0.6 }}>
      {children}
    </Box>
  );
}
const MUTED = { ...TEXT, fontSize: '0.72rem', color: 'text.secondary' } as const;

/**
 * What the line is. It sits in the stock's header, so it names itself briefly ("Insights"); the
 * full name, the symbol and the snapshot time are in the tooltip.
 */
function Identity({ symbol, asOf, synthetic }: { symbol: string | null; asOf?: string; synthetic?: boolean }) {
  return (
    <Tooltip
      title={[
        [INSIGHTS_LABEL, symbol && `for ${symbol}`, asOf && `· as of ${formatUtcTimestamp(asOf)}`].filter(Boolean).join(' '),
        synthetic && SYNTHETIC_INSIGHTS_TOOLTIP,
      ]
        .filter(Boolean)
        .join(' — ')}
    >
      <Box data-testid="insights-identity" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: 1, pr: 1 }}>
        <InsightsOutlinedIcon sx={{ fontSize: 16 }} color="secondary" />
        <Typography component="h3" aria-label={INSIGHTS_LABEL} sx={{ ...TEXT, fontWeight: 700 }}>
          {INSIGHTS_SHORT_LABEL}
        </Typography>
        {synthetic && (
          <ScienceOutlinedIcon data-testid="insights-mock-mark" color="warning" sx={{ fontSize: 15 }} titleAccess="Mock data" />
        )}
      </Box>
    </Tooltip>
  );
}

/** How a signal opens the details, and what it tells assistive tech about them. */
interface Opener {
  onOpen: () => void;
  /** Whether the details popover is open. */
  expanded: boolean;
  /** Id of the popover, while it is open. */
  controls?: string;
}

interface SignalProps {
  testId: string;
  /** Full sentence for assistive tech (the visible text is terse). */
  ariaLabel: string;
  /** A little more than the line shows, on hover. */
  tooltip: ReactNode;
  opener: Opener;
  children: ReactNode;
}

/** One signal: a glyph and a few words; hover for more, click (or Enter) for the details. */
function Signal({ testId, ariaLabel, tooltip, opener, children }: SignalProps) {
  return (
    <Tooltip title={tooltip} describeChild>
      <ButtonBase
        data-testid={testId}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={opener.expanded}
        aria-controls={opener.controls}
        onClick={opener.onOpen}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.6,
          px: 0.9,
          minHeight: INSIGHTS_LINE_HEIGHT - 2,
          borderRadius: 1,
          '&:hover, &.Mui-focusVisible': { bgcolor: (theme: Theme) => alpha(theme.palette.secondary.main, 0.08) },
        }}
      >
        {children}
      </ButtonBase>
    </Tooltip>
  );
}

function ratingSignal(rating: RatingView, opener: Opener) {
  const { label, tone, step, mean, analystCount } = rating;
  const detail = [mean !== undefined && `${mean.toFixed(2)} of 5`, analystCount !== undefined && `${analystCount} analysts`]
    .filter(Boolean)
    .join(' from ');
  return (
    <Signal
      key="rating"
      testId="insights-rating"
      ariaLabel={`Analyst consensus: ${label}${detail ? `, ${detail}` : ''}. Show details.`}
      tooltip={`Analyst consensus${detail ? ` · ${detail}` : ''}`}
      opener={opener}
    >
      <RatingMeter step={step} />
      <Typography component="span" sx={{ ...TEXT, fontWeight: 700, color: tone === 'default' ? 'text.primary' : `${tone}.dark` }}>
        {label}
      </Typography>
      {analystCount !== undefined && (
        <Typography component="span" sx={{ ...MUTED, display: 'inline-flex', alignItems: 'center', gap: 0.25 }} data-testid="insights-analysts">
          <PeopleAltOutlinedIcon aria-hidden sx={{ fontSize: 13 }} />
          {analystCount}
        </Typography>
      )}
    </Signal>
  );
}

function targetSignal(target: PriceTargetView, opener: Opener) {
  const { mean, median, low, high, upsidePercent, price, currency } = target;
  const headline = mean ?? median;
  const money = (value: number) => formatPrice(value, currency);
  const range = low !== undefined && high !== undefined ? `${money(low)} – ${money(high)}` : undefined;
  const kind = mean !== undefined ? 'Mean' : 'Median';
  const versus =
    upsidePercent !== undefined && price !== undefined
      ? `${Math.abs(upsidePercent).toFixed(1)}% ${upsidePercent >= 0 ? 'above' : 'below'} the latest ${money(price)}`
      : undefined;
  return (
    <Signal
      key="target"
      testId="insights-target"
      ariaLabel={`${headline !== undefined ? `${kind} price target ${money(headline)}` : `Price targets ${range}`}${
        versus ? `, ${versus}` : ''
      }. Show details.`}
      tooltip={[`${kind} 12-month target`, range && `range ${range}`, versus].filter(Boolean).join(' · ')}
      opener={opener}
    >
      <Figures>
        <Typography component="span" sx={MUTED}>
          Target
        </Typography>
        <Typography component="span" sx={{ ...TEXT, fontWeight: 700 }} data-testid="insights-target-value">
          {headline !== undefined ? money(headline) : range}
        </Typography>
        {upsidePercent !== undefined && price !== undefined && (
          <Typography
            component="span"
            data-testid="insights-upside"
            sx={{ ...TEXT, fontSize: '0.72rem', fontWeight: 700, color: upsidePercent >= 0 ? 'success.dark' : 'error.dark' }}
          >
            {upsidePercent >= 0 ? '▲' : '▼'}
            {Math.abs(upsidePercent).toFixed(1)}%
          </Typography>
        )}
      </Figures>
    </Signal>
  );
}

function healthSignal(health: FinancialHealthView, opener: Opener) {
  const { totalCash, totalDebt, netCash, revenueGrowthPercent, profitMarginPercent, currency } = health;
  const money = (value: number) => formatCompactPrice(value, currency);
  const facts = [
    totalCash !== undefined && `cash ${money(totalCash)}`,
    totalDebt !== undefined && `debt ${money(totalDebt)}`,
    revenueGrowthPercent !== undefined && `revenue ${formatSignedPercent(revenueGrowthPercent, 1)} YoY`,
    profitMarginPercent !== undefined && `margin ${profitMarginPercent.toFixed(1)}%`,
  ].filter(Boolean) as string[];

  // The headline: what the balance sheet nets to; failing that, growth, then margin.
  let name: string;
  let value: string;
  if (netCash !== undefined) {
    name = netCash >= 0 ? 'Net cash' : 'Net debt';
    value = money(Math.abs(netCash));
  } else if (revenueGrowthPercent !== undefined) {
    name = 'Revenue';
    value = formatSignedPercent(revenueGrowthPercent, 1);
  } else if (profitMarginPercent !== undefined) {
    name = 'Margin';
    value = `${profitMarginPercent.toFixed(1)}%`;
  } else {
    name = totalCash !== undefined ? 'Cash' : 'Debt';
    value = money((totalCash ?? totalDebt)!);
  }

  return (
    <Signal
      key="health"
      testId="insights-health"
      ariaLabel={`${name} ${value}${facts.length ? `; ${facts.join(', ')}` : ''}. Show details.`}
      tooltip={facts.length ? facts.map((f) => f[0].toUpperCase() + f.slice(1)).join(' · ') : name}
      opener={opener}
    >
      {totalCash !== undefined && totalDebt !== undefined && <BalanceBar cash={totalCash} debt={totalDebt} />}
      <Figures>
        <Typography component="span" sx={MUTED}>
          {name}
        </Typography>
        <Typography component="span" sx={{ ...TEXT, fontWeight: 700 }} data-testid="insights-health-value">
          {value}
        </Typography>
      </Figures>
    </Signal>
  );
}

/** Up to three signals; one appears only when its section was served. */
function signals(view: InsightsView, opener: Opener): ReactNode[] {
  return [
    view.rating && ratingSignal(view.rating, opener),
    view.target && targetSignal(view.target, opener),
    view.health && healthSignal(view.health, opener),
  ].filter(Boolean);
}

/**
 * Analyst insights as **one slim line inside the security header**, under the stock's name and
 * facts, on a faint tint — instead of a block of tiles. Three signals, each a glyph and a few words:
 *
 *   ✦ Insights │ ▂▃▅▆█ Hold 33 │ Target $57.31 ▲11.9% │ ▬▬ Net debt $3.97B
 *
 * Three levels of detail: glance at the line; hover a signal for a sentence more; click anywhere
 * on the line for the popover with the scale, the range and the balance sheet. The line appears with
 * the rest of the lookup's results, never ahead of them (see App). Missing coverage and failures
 * are a muted note in the same line — never an alert — and a failure offers Retry.
 */
export default function InsightsPanel({ status, symbol, details, insights, error, source, onRetry }: InsightsPanelProps) {
  const detailsId = useId();
  // The popover's anchor, held in state via a callback ref so it re-renders once the line mounts.
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const view = useMemo(() => (insights ? describeInsights(insights, details) : null), [insights, details]);
  const show = () => setOpen(true);

  if (status === 'idle') return null;

  const line = (content: ReactNode, props: { busy?: boolean; onOpen?: () => void } = {}) => (
    <Box component="section" aria-label={INSIGHTS_LABEL} aria-busy={props.busy || undefined} data-testid="insights-panel" sx={CONTAINER_SX}>
      <Box
        ref={setAnchorEl}
        data-testid="insights-line"
        data-open={(props.onOpen && open) || undefined}
        // A click anywhere on the line — the label, a signal, the space after them — opens the
        // details. Not a button itself (it holds the signal buttons); those serve the keyboard.
        onClick={props.onOpen}
        sx={props.onOpen ? { ...LINE_SX, ...INTERACTIVE_LINE_SX } : LINE_SX}
      >
        {content}
      </Box>
    </Box>
  );

  if (status === 'loading') {
    return line(
      <>
        <Identity symbol={symbol} />
        <Box data-testid="insights-loading" sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 1.5 }}>
          {[72, 112, 104].map((width, i) => (
            <Skeleton key={i} variant="rounded" width={width} height={14} />
          ))}
        </Box>
      </>,
      { busy: true },
    );
  }

  const note = (text: string, action?: ReactNode) =>
    line(
      <>
        <Identity symbol={symbol} />
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1.25 }}>
          <Typography sx={{ ...MUTED, whiteSpace: 'normal' }} data-testid="insights-note">
            {text}
          </Typography>
          {action}
        </Box>
      </>,
    );

  if (status === 'unavailable' || (status === 'loaded' && view && !hasCoverage(view))) {
    return note(`No analyst insights for ${symbol} ${SOURCE_PHRASES[source ?? 'api']}.`);
  }

  if (status === 'failed' || !view) {
    return note(
      `Insights for ${symbol} couldn’t be loaded${error ? ` — ${error.title}` : ''}.`,
      <Button size="small" onClick={onRetry} data-testid="insights-retry" sx={{ minWidth: 0, py: 0, flexShrink: 0 }}>
        Retry
      </Button>,
    );
  }

  return (
    <>
      {line(
        <>
          <Identity symbol={symbol} asOf={view.asOf} synthetic={view.synthetic} />
          {signals(view, { onOpen: show, expanded: open, controls: open ? detailsId : undefined })}
        </>,
        { onOpen: show },
      )}

      <Popover
        open={open && anchorEl !== null}
        anchorEl={anchorEl}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            id: detailsId,
            role: 'dialog',
            'aria-label': `${INSIGHTS_LABEL} for ${view.symbol}`,
            sx: { mt: 0.75, width: `min(${INSIGHTS_DETAILS_MAX_WIDTH}px, calc(100vw - 32px))` },
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, pl: 2, pr: 1, pt: 1 }}>
          {/* Title, time and badge wrap as whole pieces when the popover is narrow (a phone), and
              the close button keeps its corner. */}
          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.25, flexGrow: 1, minWidth: 0, pt: 0.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <InsightsOutlinedIcon fontSize="small" color="secondary" />
              <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                {view.symbol} insights
              </Typography>
            </Box>
            {view.asOf && (
              <Typography variant="caption" color="textSecondary" sx={{ whiteSpace: 'nowrap' }} data-testid="insights-as-of">
                as of {formatUtcTimestamp(view.asOf)}
              </Typography>
            )}
            {view.synthetic && <SyntheticBadge dense tooltip={SYNTHETIC_INSIGHTS_TOOLTIP} />}
          </Box>
          <IconButton size="small" aria-label="Close insights details" onClick={() => setOpen(false)} sx={{ flexShrink: 0 }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
        <InsightsDetails view={view} />
        <Typography
          variant="caption"
          color="textSecondary"
          component="p"
          sx={{ px: 2, pb: 1.25, fontSize: '0.68rem' }}
          data-testid="insights-disclaimer"
        >
          {view.synthetic
            ? 'Mock figures for offline testing — not real analyst data.'
            : 'Analyst figures are third-party opinions and estimates, not investment advice.'}
        </Typography>
      </Popover>
    </>
  );
}
