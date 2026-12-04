import { Chip, Tooltip } from '@mui/material';
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined';

export const SYNTHETIC_BADGE_LABEL = 'Synthetic';

export const SYNTHETIC_BADGE_TOOLTIP =
  'Generated offline data for a reference date without a captured response — not market data.';

/** What the badge says about mock `/insights` responses (the offline fixtures). */
export const SYNTHETIC_INSIGHTS_TOOLTIP = 'Mock insights shipped for offline testing — not real analyst figures.';

export interface SyntheticBadgeProps {
  /** Compact variant for dense rows (legend entries). */
  dense?: boolean;
  /** What is synthetic; defaults to the generated price history's explanation. */
  tooltip?: string;
}

/** Marks a series as synthetic offline data wherever it is shown, so it can't pass for a capture. */
export default function SyntheticBadge({ dense = false, tooltip = SYNTHETIC_BADGE_TOOLTIP }: SyntheticBadgeProps) {
  return (
    <Tooltip title={tooltip}>
      <Chip
        icon={<ScienceOutlinedIcon />}
        label={SYNTHETIC_BADGE_LABEL}
        size="small"
        color="warning"
        variant="outlined"
        data-testid="synthetic-badge"
        sx={{
          height: dense ? 18 : 22,
          fontWeight: 600,
          '& .MuiChip-label': { px: 0.75, fontSize: dense ? '0.65rem' : '0.7rem' },
          '& .MuiChip-icon': { fontSize: dense ? 12 : 14, ml: 0.5 },
        }}
      />
    </Tooltip>
  );
}
