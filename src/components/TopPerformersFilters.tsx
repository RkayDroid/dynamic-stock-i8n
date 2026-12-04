import { useId } from 'react';
import { Box, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { MARKET_OPTIONS, PERIOD_OPTIONS } from '../services/sectorAnalytics.ts';
import { isMarketSize, isTopPerformersPeriod, type TopPerformersQuery } from '../types/sector.ts';

export interface TopPerformersFiltersProps {
  query: TopPerformersQuery;
  onChange: (query: TopPerformersQuery) => void;
}

const GROUP_SX = {
  '& .MuiToggleButton-root': { py: 0.25, px: 1.25, fontSize: '0.75rem', fontWeight: 600, textTransform: 'none', lineHeight: 1.6 },
} as const;

/**
 * How the top performers are ranked, as one row of segmented toggles under the sectors:
 * `[Today | Past year]` and `Market cap [Small | Mid | Mid + Large | Large]`. They look like filters
 * rather than more sectors, and every choice is one click away. A checked toggle cannot be
 * un-checked (there is always a period and a market). Each bucket's usual bounds are its hover hint.
 */
export default function TopPerformersFilters({ query, onChange }: TopPerformersFiltersProps) {
  const marketLabelId = useId();
  return (
    <Box
      data-testid="top-performers-filters-row"
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2, rowGap: 1, px: 1.5, pt: 1.25 }}
    >
      <ToggleButtonGroup
        size="small"
        exclusive
        color="secondary"
        aria-label="Period"
        data-testid="top-performers-period"
        value={query.period}
        onChange={(_, value: unknown) => {
          if (isTopPerformersPeriod(value) && value !== query.period) onChange({ ...query, period: value });
        }}
        sx={GROUP_SX}
      >
        {PERIOD_OPTIONS.map((option) => (
          <ToggleButton key={option.value} value={option.value} data-testid={`period-${option.value}`}>
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography id={marketLabelId} variant="caption" color="textSecondary" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
          Market cap
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          color="secondary"
          aria-labelledby={marketLabelId}
          data-testid="top-performers-market"
          value={query.market}
          onChange={(_, value: unknown) => {
            if (isMarketSize(value) && value !== query.market) onChange({ ...query, market: value });
          }}
          sx={GROUP_SX}
        >
          {MARKET_OPTIONS.map((option) => (
            <Tooltip key={option.value} title={option.hint} describeChild>
              <ToggleButton value={option.value} data-testid={`market-${option.value}`}>
                {option.label}
              </ToggleButton>
            </Tooltip>
          ))}
        </ToggleButtonGroup>
      </Box>
    </Box>
  );
}
