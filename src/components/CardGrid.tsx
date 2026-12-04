import type { ReactNode } from 'react';
import { Box, Skeleton } from '@mui/material';

/** From a tablet up, a grid: two, three, then five cards a row (ten cards = two rows on a desktop). */
const GRID_SX = {
  display: 'grid',
  gap: 1.5,
  p: 1.5,
  gridTemplateColumns: {
    sm: 'repeat(2, minmax(0, 1fr))',
    md: 'repeat(3, minmax(0, 1fr))',
    lg: 'repeat(5, minmax(0, 1fr))',
  },
} as const;

/**
 * On a phone, one swipeable row instead: a card and the edge of the next (so the row reads as
 * scrollable), snapping card by card — ten full cards stacked would be a page and a half.
 */
const PHONE_ROW_SX = {
  gridAutoFlow: { xs: 'column', sm: 'row' },
  gridAutoColumns: { xs: '82%', sm: 'auto' },
  overflowX: { xs: 'auto', sm: 'visible' },
  scrollSnapType: { xs: 'x mandatory', sm: 'none' },
  scrollPaddingLeft: 12,
  scrollbarWidth: 'thin',
} as const;

/** Height of a placeholder card; about a loaded {@link StockCard}'s. */
export const CARD_SKELETON_HEIGHT = 148;

export interface CardGridProps {
  /** Accessible name of the list, e.g. "Top performers in Technology". */
  label: string;
  testId: string;
  /** One node per card, in order, each with a stable key. */
  items: readonly { key: string; node: ReactNode }[];
}

/** Stock cards as an ordered list: a grid on wider screens, a swipeable row on a phone. */
export default function CardGrid({ label, testId, items }: CardGridProps) {
  return (
    <Box component="ol" aria-label={label} data-testid={testId} sx={{ ...GRID_SX, ...PHONE_ROW_SX, listStyle: 'none', m: 0 }}>
      {items.map((item) => (
        <Box component="li" key={item.key} sx={{ minWidth: 0, scrollSnapAlign: 'start' }}>
          {item.node}
        </Box>
      ))}
    </Box>
  );
}

/** Placeholder cards, laid out like the {@link CardGrid} they stand in for. */
export function CardGridSkeleton({ count, testId }: { count: number; testId: string }) {
  return (
    <Box data-testid={testId} aria-busy="true" sx={{ ...GRID_SX, ...PHONE_ROW_SX }}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} variant="rounded" height={CARD_SKELETON_HEIGHT} />
      ))}
    </Box>
  );
}
