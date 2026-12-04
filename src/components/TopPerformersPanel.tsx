import { useId, useMemo, type ReactNode } from 'react';
import { Box, Button, Chip, Paper, Skeleton, Typography } from '@mui/material';
import LeaderboardOutlinedIcon from '@mui/icons-material/LeaderboardOutlined';
import ScheduleIcon from '@mui/icons-material/Schedule';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import type { SectorProvider } from '../data/providers/SectorProvider.ts';
import { useSectors } from '../hooks/useSectors.ts';
import { useTopPerformers } from '../hooks/useTopPerformers.ts';
import {
  chooseSector,
  describeMarketState,
  describePerformers,
  describeQuery,
  describeRankingScope,
  formatUtcTime,
  formatVolume,
  THIN_VOLUME_SHARES,
} from '../services/sectorAnalytics.ts';
import { DEFAULT_TOP_PERFORMERS_QUERY, type TopPerformersQuery } from '../types/sector.ts';
import type { DataSource } from '../types/stock.ts';
import { formatUtcTimestamp } from '../utils/format.ts';
import CardGrid, { CardGridSkeleton } from './CardGrid.tsx';
import ChoiceChips from './ChoiceChips.tsx';
import PerformerCard from './PerformerCard.tsx';
import TopPerformersFilters from './TopPerformersFilters.tsx';

/** Sector shown first when nothing has been chosen yet (and it is listed). */
export const DEFAULT_SECTOR_KEY = 'technology';

/** Heading of the panel. */
export const TOP_PERFORMERS_TITLE = 'Top performers';

const SOURCE_PHRASES: Record<DataSource, string> = {
  api: 'from the live API',
  local: 'in the offline data',
};

/** Placeholder cards while a ranking loads; the sample rankings hold ten. */
const SKELETON_CARDS = 10;

export interface TopPerformersPanelProps {
  provider: SectorProvider;
  /** Source the provider reads from (for the "not available" wording). */
  source: DataSource;
  /** The chosen sector; `null` until the user picks one (then {@link preferredSectors} decide). */
  sectorKey: string | null;
  onSectorChange: (sectorKey: string) => void;
  /** The period and market-cap bucket to rank; today's mid and large caps unless said otherwise. */
  query?: TopPerformersQuery;
  /** A new period or market was picked; without it the toggles are not shown. */
  onQueryChange?: (query: TopPerformersQuery) => void;
  /** Sectors to show first, in order, when none is chosen (e.g. those with offline data). */
  preferredSectors?: readonly string[];
  /** Looks a stock up. */
  onPick: (symbol: string) => void;
  /** Whether a symbol can be looked up from this source; cards of the others are not clickable. */
  canLookUp?: (symbol: string) => boolean;
  /** The stock currently looked up, highlighted when it is in the ranking. */
  activeSymbol?: string;
}

function Note({ children, action, testId = 'top-performers-note' }: { children: ReactNode; action?: ReactNode; testId?: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 2 }}>
      <Typography variant="body2" color="textSecondary" data-testid={testId}>
        {children}
      </Typography>
      {action}
    </Box>
  );
}

/**
 * A sector's leaders, the body of the Top performers view (where the app opens): the sectors as
 * chips, then the period (today / past year) and market-cap bucket as toggles (see
 * {@link TopPerformersFilters}), then the ranking as cards (see {@link PerformerCard}), each one
 * click from a lookup in Analysis. Failures and missing data are quiet notes, never alerts.
 */
export default function TopPerformersPanel({
  provider,
  source,
  sectorKey,
  onSectorChange,
  query = DEFAULT_TOP_PERFORMERS_QUERY,
  onQueryChange,
  preferredSectors = [DEFAULT_SECTOR_KEY],
  onPick,
  canLookUp = () => true,
  activeSymbol,
}: TopPerformersPanelProps) {
  const titleId = useId();
  const sectors = useSectors(provider);
  const selected = chooseSector(sectors.sectors, sectorKey, preferredSectors);
  const ranking = useTopPerformers(provider, sectors.status === 'loaded' ? selected : null, query);
  const selectedName = sectors.sectors.find((s) => s.key === selected)?.name ?? selected ?? '';
  const views = useMemo(() => (ranking.data ? describePerformers(ranking.data) : []), [ranking.data]);

  const data = ranking.status === 'loaded' ? ranking.data : null;
  const scope = data && describeRankingScope(data, query);
  const asked = describeQuery(query);
  const marketState = data && describeMarketState(data);
  const anyCautious = views.some((v) => v.cautious);
  const notLookable = views.filter((v) => !canLookUp(v.symbol));

  return (
    <Paper component="section" aria-labelledby={titleId} data-testid="top-performers" sx={{ overflow: 'hidden' }}>
      {/* Title, and when the ranking is from */}
      <Box
        sx={{
          px: 1.5,
          py: 0.75,
          display: 'flex',
          alignItems: 'center',
          columnGap: 1,
          rowGap: 0.25,
          flexWrap: 'wrap',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <LeaderboardOutlinedIcon color="primary" fontSize="small" />
        <Typography id={titleId} variant="subtitle1" component="h2">
          {TOP_PERFORMERS_TITLE}
        </Typography>
        {data?.asOf && (
          <Box
            data-testid="top-performers-freshness"
            sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 0.75, color: 'text.secondary', flexWrap: 'wrap' }}
          >
            <ScheduleIcon sx={{ fontSize: 15 }} />
            <Typography variant="caption">
              Updated {formatUtcTimestamp(data.asOf)}
              {data.nextRefreshAt && ` · next ${formatUtcTime(data.nextRefreshAt)}`}
            </Typography>
            {marketState && (
              <Chip
                label={marketState}
                size="small"
                variant="outlined"
                data-testid="top-performers-market-state"
                sx={{ height: 18, fontSize: '0.65rem', color: 'inherit', '& .MuiChip-label': { px: 0.75 } }}
              />
            )}
          </Box>
        )}
      </Box>

      {/* The sectors */}
      {sectors.status === 'loading' && (
        <Box data-testid="sector-chips-loading" sx={{ display: 'flex', gap: 0.75, px: 1.5, pt: 1.25 }}>
          {[96, 150, 124, 136, 64, 120].map((width, i) => (
            <Skeleton key={i} variant="rounded" width={width} height={24} sx={{ borderRadius: 3 }} />
          ))}
        </Box>
      )}
      {sectors.status === 'failed' && (
        <Note
          action={
            <Button size="small" onClick={sectors.retry} data-testid="sectors-retry">
              Retry
            </Button>
          }
        >
          Sectors couldn’t be loaded{sectors.error ? ` — ${sectors.error.title}` : ''}.
        </Note>
      )}
      {sectors.status === 'loaded' && sectors.sectors.length === 0 && <Note>No sectors {SOURCE_PHRASES[source]}.</Note>}
      {sectors.status === 'loaded' && sectors.sectors.length > 0 && (
        <ChoiceChips
          label="Sector"
          testId="sector-chips"
          chipTestId={(key) => `sector-${key}`}
          options={sectors.sectors.map((sector) => ({ key: sector.key, name: sector.name }))}
          selected={selected}
          onSelect={onSectorChange}
        />
      )}

      {/* How it is ranked */}
      {sectors.status === 'loaded' && sectors.sectors.length > 0 && onQueryChange && (
        <TopPerformersFilters query={query} onChange={onQueryChange} />
      )}

      {/* What qualified */}
      {scope && (
        <Typography variant="caption" color="textSecondary" component="p" data-testid="top-performers-filters" sx={{ px: 1.5, pt: 0.75, m: 0 }}>
          {selectedName} · {scope}
          {views.some((v) => canLookUp(v.symbol)) && ' · click a stock to look it up'}
        </Typography>
      )}

      {/* The ranking */}
      {ranking.status === 'loading' && <CardGridSkeleton count={SKELETON_CARDS} testId="top-performers-loading" />}
      {ranking.status === 'unavailable' && (
        <Note>
          No top performers for {selectedName} {asked} {SOURCE_PHRASES[source]}.
        </Note>
      )}
      {ranking.status === 'failed' && (
        <Note
          action={
            <Button size="small" onClick={ranking.retry} data-testid="top-performers-retry">
              Retry
            </Button>
          }
        >
          Top performers for {selectedName} couldn’t be loaded{ranking.error ? ` — ${ranking.error.title}` : ''}.
        </Note>
      )}
      {data && views.length === 0 && (
        <Note>
          No {selectedName} stocks qualified for the ranking {asked}.
        </Note>
      )}
      {views.length > 0 && (
        <CardGrid
          label={`Top performers in ${selectedName}, ${asked}`}
          testId="performer-grid"
          items={views.map((view) => ({
            key: view.symbol,
            node: <PerformerCard view={view} onPick={canLookUp(view.symbol) ? onPick : undefined} active={view.symbol === activeSymbol} />,
          }))}
        />
      )}

      {/* What the marks mean, once, rather than on every card */}
      {(anyCautious || notLookable.length > 0) && (
        <Box sx={{ px: 1.5, pb: 1.25, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          {anyCautious && (
            <Typography variant="caption" color="textSecondary" data-testid="top-performers-caution" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <WarningAmberRoundedIcon aria-hidden sx={{ fontSize: 14, color: 'warning.main' }} />
              Fewer than {formatVolume(THIN_VOLUME_SHARES)} shares traded, or last traded before the latest session: treat the
              move with care.
            </Typography>
          )}
          {notLookable.length > 0 && (
            <Typography variant="caption" color="textSecondary" data-testid="top-performers-offline-note">
              {notLookable.length === views.length
                ? `None of these stocks can be looked up ${SOURCE_PHRASES[source]}.`
                : `${notLookable.length} of these ${views.length} stocks can’t be looked up ${SOURCE_PHRASES[source]}.`}
            </Typography>
          )}
        </Box>
      )}
    </Paper>
  );
}
