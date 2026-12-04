import { Box } from '@mui/material';
import type { QuickSymbol } from '../config/quickLinks.ts';
import type { LookupError } from '../errors/lookupError.ts';
import type { StockService } from '../services/stockService.ts';
import type { DataSource } from '../types/stock.ts';
import type { Watchlist, WatchlistDraft, WatchlistEdit } from '../types/watchlist.ts';
import type { SymbolSearchConfig } from './SymbolAutocomplete.tsx';
import WatchlistsSection from './WatchlistsSection.tsx';

export interface WatchlistPageProps {
  watchlists: readonly Watchlist[];
  loading?: boolean;
  error?: LookupError | null;
  /** Where the lists live, e.g. "Saved in this browser." */
  sourceCaption: string;
  /** The list shown; `null` shows the first. */
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Fetches what each symbol of the shown list is doing, from `source`. */
  service: StockService;
  source: DataSource;
  /** The stock currently looked up in Analysis. */
  activeSymbol?: string;
  /** Looks a symbol up (switches to the Analysis view). */
  onPickSymbol: (symbol: string) => void;
  /** Opens the comparison view of a list. */
  onCompare: (id: string) => void;
  onCreateWatchlist: (draft: WatchlistDraft) => Promise<Watchlist>;
  onUpdateWatchlist: (id: string, edit: WatchlistEdit) => Promise<void>;
  onRemoveWatchlist: (id: string) => void;
  /** Symbols offered as "quick add" toggles in the create dialog. */
  suggestions: readonly QuickSymbol[];
  /** Type-ahead over the symbol directory in the create / edit dialogs. */
  symbolSearch?: SymbolSearchConfig;
}

/** The Watchlist view: the user's watchlists, one shown at a time as stock cards, and the way to create one. */
export default function WatchlistPage({
  watchlists,
  loading,
  error,
  sourceCaption,
  selectedId,
  onSelect,
  service,
  source,
  activeSymbol,
  onPickSymbol,
  onCompare,
  onCreateWatchlist,
  onUpdateWatchlist,
  onRemoveWatchlist,
  suggestions,
  symbolSearch,
}: WatchlistPageProps) {
  return (
    <Box component="main" aria-label="Watchlist" data-testid="watchlist-page">
      <WatchlistsSection
        watchlists={watchlists}
        loading={loading}
        error={error}
        sourceCaption={sourceCaption}
        selectedId={selectedId}
        onSelect={onSelect}
        service={service}
        source={source}
        activeSymbol={activeSymbol}
        onCreate={onCreateWatchlist}
        onUpdate={onUpdateWatchlist}
        onRemove={onRemoveWatchlist}
        onPickSymbol={onPickSymbol}
        onCompare={onCompare}
        suggestions={suggestions}
        symbolSearch={symbolSearch}
      />
    </Box>
  );
}
