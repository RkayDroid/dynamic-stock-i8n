import { Box } from '@mui/material';
import { RATING_STEP_COLORS, CASH_COLOR, DEBT_COLOR } from './insightColors.ts';

/**
 * Micro-visuals for the one-line insights beside Get data: small enough to sit inside a line of
 * text, each standing in for a label ("analyst consensus", "balance sheet"). Decorative —
 * the text and tooltip beside them carry the meaning, so they are hidden from assistive tech.
 */

export interface RatingMeterProps {
  /** Lit step, 0 (Strong Buy) … 4 (Sell); none lit when undefined. */
  step?: number;
}

/** Five rising bars coloured green → red, the consensus step lit and the others faint. */
export function RatingMeter({ step }: RatingMeterProps) {
  return (
    <Box aria-hidden data-testid="rating-meter" sx={{ display: 'inline-flex', alignItems: 'flex-end', gap: '2px', height: 14 }}>
      {RATING_STEP_COLORS.map((color, i) => (
        <Box
          key={color}
          data-lit={i === step || undefined}
          sx={{
            width: 4,
            height: 6 + i * 2,
            borderRadius: '1px',
            bgcolor: color,
            opacity: i === step ? 1 : 0.22,
          }}
        />
      ))}
    </Box>
  );
}

export interface BalanceBarProps {
  cash: number;
  debt: number;
  width?: number;
}

/** One bar split cash | debt in proportion: mostly green is a cash-rich balance sheet. */
export function BalanceBar({ cash, debt, width = 32 }: BalanceBarProps) {
  const total = Math.max(0, cash) + Math.max(0, debt);
  const cashShare = total > 0 ? Math.max(0, cash) / total : 0.5;
  return (
    <Box
      aria-hidden
      data-testid="balance-bar"
      sx={{ display: 'inline-flex', width, height: 6, borderRadius: 3, overflow: 'hidden', bgcolor: 'grey.200', flexShrink: 0 }}
    >
      <Box sx={{ width: `${cashShare * 100}%`, bgcolor: CASH_COLOR }} />
      <Box sx={{ flexGrow: 1, bgcolor: DEBT_COLOR }} />
    </Box>
  );
}
