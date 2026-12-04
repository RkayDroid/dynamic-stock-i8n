import { useState, type FormEvent, type ReactNode } from 'react';
import { Box, Button, CircularProgress, Paper } from '@mui/material';
import QueryStatsIcon from '@mui/icons-material/QueryStats';
import { LAYOUT } from '../layout.ts';
import SymbolAutocomplete, {
  SYMBOL_FIELD_HINT,
  type SymbolSearchConfig,
  type SymbolSelection,
} from './SymbolAutocomplete.tsx';

export interface LookupFormProps {
  symbol: string;
  loading: boolean;
  onSymbolChange: (symbol: string) => void;
  /** Submits the typed symbol; the data source is the app-wide setting (see `SourceToggle`). */
  onSubmit: (symbol: string) => void;
  /** Type-ahead for the symbol field; without it the field is a plain text box. */
  symbolSearch?: SymbolSearchConfig;
  /**
   * Content for the free space beside Get data (the looked-up stock's header), in the same
   * panel. It fills the rest of the row while at least {@link LOOKUP_ASIDE_MIN_WIDTH} px are free
   * there, and wraps under the field otherwise — decided by the space itself, not a breakpoint.
   * Not part of the form.
   */
  aside?: ReactNode;
}

/** Width below which the aside stops sharing the row with the form and wraps under it. */
export const LOOKUP_ASIDE_MIN_WIDTH = 520;

/** Label of the button that fetches the symbol's data. */
export const LOOKUP_ACTION_LABEL = 'Get data';

/**
 * Controlled lookup form, in two explicit steps: *search* for the symbol (the type-ahead field;
 * picking a suggestion turns it into a green pill and names the company beneath), then *get
 * data* for it (the button, or Enter). Get data waits for a selected symbol — free text only
 * counts when there is no directory to select from. The parent owns the symbol so it can
 * pre-fill it.
 */
export default function LookupForm({ symbol, loading, onSymbolChange, onSubmit, symbolSearch, aside }: LookupFormProps) {
  const [selection, setSelection] = useState<SymbolSelection>({ entry: null, resolvable: Boolean(symbolSearch) });
  const hasSymbol = selection.resolvable ? selection.entry !== null : symbol.trim().length > 0;
  const canSubmit = hasSymbol && !loading;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSubmit(selection.entry?.symbol ?? symbol);
  };

  return (
    <Paper
      data-testid="lookup-panel"
      sx={{
        px: 2,
        py: 1.5,
        mb: 2,
        display: 'flex',
        alignItems: 'stretch',
        columnGap: 3,
        rowGap: 1.5,
        flexWrap: 'wrap',
      }}
    >
      <Box
        component="form"
        onSubmit={handleSubmit}
        aria-label="stock lookup form"
        data-testid="lookup-form"
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 1.5,
          flexWrap: { xs: 'wrap', md: 'nowrap' },
          flexShrink: 0,
          width: { xs: '100%', md: 'auto' },
        }}
      >
        <SymbolAutocomplete
          value={symbol}
          onChange={onSymbolChange}
          onPick={(entry) => onSymbolChange(entry.symbol)}
          onSelectionChange={setSelection}
          search={symbolSearch}
          hint={SYMBOL_FIELD_HINT}
          required
          fullWidth={false}
          inputTestId="lookup-symbol"
          sx={{ width: { xs: '100%', md: LAYOUT.symbolInput }, flexShrink: 0 }}
        />
        <Button
          type="submit"
          variant="contained"
          size="medium"
          startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <QueryStatsIcon />}
          disabled={!canSubmit}
          data-testid="lookup-submit"
          // Matches the small text field's height so the two line up; the helper line sits below.
          sx={{ flexShrink: 0, whiteSpace: 'nowrap', minWidth: 120, height: 40 }}
        >
          {LOOKUP_ACTION_LABEL}
        </Button>
      </Box>
      {aside && (
        <Box data-testid="lookup-aside" sx={{ display: 'flex', flex: `1 1 ${LOOKUP_ASIDE_MIN_WIDTH}px`, minWidth: 0 }}>
          {aside}
        </Box>
      )}
    </Paper>
  );
}
