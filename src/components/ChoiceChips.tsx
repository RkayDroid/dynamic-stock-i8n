import { useEffect, useRef, type ReactNode } from 'react';
import { Box, Chip } from '@mui/material';

export interface ChoiceChip {
  key: string;
  /** Visible label; defaults to {@link name}. */
  label?: ReactNode;
  /** Accessible name of the chip. */
  name: string;
}

export interface ChoiceChipsProps {
  /** Accessible name of the group, e.g. "Sector". */
  label: string;
  options: readonly ChoiceChip[];
  /** Key of the checked chip. */
  selected: string | null;
  onSelect: (key: string) => void;
  /** The group's test id; each chip's is `{testId}-{key}` unless {@link chipTestId} says otherwise. */
  testId: string;
  chipTestId?: (key: string) => string;
}

/**
 * A single choice as a row of chips (the sectors of the top performers, the user's watchlists): a
 * radio group, the checked chip filled in the brand purple. From a tablet up the row wraps so every
 * chip is in view; on a phone it is one row that scrolls sideways, with the checked chip brought
 * into view (it may be far along).
 */
export default function ChoiceChips({ label, options, selected, onSelect, testId, chipTestId }: ChoiceChipsProps) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    const chip = el?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!el || !chip || el.scrollWidth <= el.clientWidth) return;
    // Measured on screen, so it holds whatever the chips' offset parent is. Scrolls the row only.
    el.scrollLeft += chip.getBoundingClientRect().left - el.getBoundingClientRect().left - 16;
  }, [selected, options.length]);

  return (
    <Box
      ref={row}
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      sx={{
        display: 'flex',
        gap: 0.75,
        px: 1.5,
        pt: 1.25,
        pb: 0.25,
        flexWrap: { xs: 'nowrap', md: 'wrap' },
        overflowX: { xs: 'auto', md: 'visible' },
        scrollbarWidth: 'thin',
      }}
    >
      {options.map((option) => {
        const checked = option.key === selected;
        return (
          <Chip
            key={option.key}
            role="radio"
            aria-checked={checked}
            aria-label={option.name}
            label={option.label ?? option.name}
            size="small"
            clickable
            color={checked ? 'secondary' : 'default'}
            variant={checked ? 'filled' : 'outlined'}
            onClick={() => onSelect(option.key)}
            data-testid={chipTestId ? chipTestId(option.key) : `${testId}-${option.key}`}
            sx={{ fontWeight: 600, flexShrink: 0 }}
          />
        );
      })}
    </Box>
  );
}
