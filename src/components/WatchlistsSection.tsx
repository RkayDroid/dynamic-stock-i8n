import { useId, useMemo, useState } from 'react';
import { Box, Button, ButtonBase, Paper, Skeleton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import BookmarksOutlinedIcon from '@mui/icons-material/BookmarksOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import type { QuickSymbol } from '../config/quickLinks.ts';
import type { LookupError } from '../errors/lookupError.ts';
import { useWatchlistQuotes } from '../hooks/useWatchlistQuotes.ts';
import type { StockService } from '../services/stockService.ts';
import { describeWatchlistStocks, type WatchlistStockView } from '../services/watchlistQuotes.ts';
import { ALL_WATCHLISTS_ID, combineWatchlists, watchlistsHolding } from '../services/watchlistService.ts';
import type { DataSource } from '../types/stock.ts';
import type { Watchlist, WatchlistDraft, WatchlistEdit } from '../types/watchlist.ts';
import { describeMove, formatPrice } from '../utils/format.ts';
import CardGrid, { CARD_SKELETON_HEIGHT } from './CardGrid.tsx';
import ChoiceChips from './ChoiceChips.tsx';
import CreateWatchlistDialog from './CreateWatchlistDialog.tsx';
import EditWatchlistDialog from './EditWatchlistDialog.tsx';
import ErrorBanner from './ErrorBanner.tsx';
import LoadingIndicator from './LoadingIndicator.tsx';
import StockCard from './StockCard.tsx';
import type { SymbolSearchConfig } from './SymbolAutocomplete.tsx';

export interface WatchlistsSectionProps {
  watchlists: readonly Watchlist[];
  /** True while the collection is being loaded from its source. */
  loading?: boolean;
  /** Why loading or deleting failed, if it did. */
  error?: LookupError | null;
  /** Where the lists live, e.g. "Saved in this browser." — shown beside the title. */
  sourceCaption: string;
  /** The list shown; `null` (or a list that is gone) shows the first. */
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Fetches what each symbol of the shown list is doing. */
  service: StockService;
  source: DataSource;
  onCreate: (draft: WatchlistDraft) => Promise<Watchlist>;
  onUpdate: (id: string, edit: WatchlistEdit) => Promise<void>;
  onRemove: (id: string) => void;
  onPickSymbol: (symbol: string) => void;
  /** Opens the comparison view of a list. */
  onCompare: (id: string) => void;
  /** The stock currently looked up in Analysis, outlined when it is in the list shown. */
  activeSymbol?: string;
  /** Symbols offered in the create dialog's "quick add" row. */
  suggestions?: readonly QuickSymbol[];
  /** Type-ahead over the symbol directory in the create / edit dialogs. */
  symbolSearch?: SymbolSearchConfig;
  disabled?: boolean;
}

/** "All watchlists" is offered from this many lists up; with one, it would only repeat that list. */
export const MIN_LISTS_FOR_ALL = 2;

/** Label of the combined view's chip. */
export const ALL_CHIP_LABEL = 'All';

/** Hover text of a card's change badge: what the % is measured over. */
export const WATCHLIST_CHANGE_TITLE = 'Change over the latest session, from its first price to its latest';

/** A watchlist stock as a {@link StockCard}: the session's move, its low and high, and the venue. */
function WatchlistStockCard({
  view,
  onPick,
  active,
  heldBy,
}: {
  view: WatchlistStockView;
  onPick: (symbol: string) => void;
  active: boolean;
  /** In the combined view: the lists holding the stock. */
  heldBy?: readonly string[];
}) {
  const { position, symbol, name, currency, price, direction, changePercent, venue } = view;
  const holders = heldBy?.length ? `In ${heldBy.join(' · ')}` : undefined;
  return (
    <StockCard
      testIdPrefix="watch"
      position={position}
      symbol={symbol}
      name={name}
      currency={currency}
      price={price}
      change={view.change}
      changePercent={changePercent}
      direction={direction}
      changeTitle={WATCHLIST_CHANGE_TITLE}
      share={view.share}
      note={view.synthetic ? { key: 'synthetic', text: 'Synthetic', title: 'Generated offline data — not market data.' } : undefined}
      facts={[
        { key: 'day-low', label: 'DAY LOW', value: formatPrice(view.dayLow, currency) },
        { key: 'day-high', label: 'DAY HIGH', value: formatPrice(view.dayHigh, currency) },
        {
          key: 'venue',
          label: 'VENUE',
          value: venue?.label ?? '—',
          title: venue ? (venue.known ? `${venue.label} (${venue.code})` : `Venue code ${venue.code}`) : undefined,
        },
      ]}
      footnote={holders}
      ariaLabel={[
        `#${position} ${symbol}${name ? `, ${name}` : ''}: ${describeMove(direction, changePercent)} at ${formatPrice(price, currency)} in the latest session.`,
        holders && `${holders}.`,
        `Look up ${symbol}.`,
      ]
        .filter(Boolean)
        .join(' ')}
      onPick={onPick}
      active={active}
    />
  );
}

/** A symbol whose figures could not be fetched: where it stands in the list, and why — no lookup. */
function UnavailableStockCard({ position, symbol, error }: { position: number; symbol: string; error?: LookupError }) {
  return (
    <Box
      component="article"
      aria-label={`#${position} ${symbol}: ${error?.title ?? 'unavailable'}.`}
      data-testid={`watch-${symbol}`}
      sx={{ height: '100%', minHeight: CARD_SKELETON_HEIGHT, p: 1.5, borderRadius: 1, border: '1px dashed', borderColor: 'divider' }}
    >
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
        <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'text.secondary', minWidth: 14, textAlign: 'right' }}>{position}</Typography>
        <Typography sx={{ fontSize: '1rem', fontWeight: 700, color: 'text.secondary' }}>{symbol}</Typography>
      </Box>
      <Typography variant="caption" color="textSecondary" component="p" data-testid="watch-unavailable" sx={{ m: 0, mt: 1, pl: 2.75 }}>
        {error?.title ?? 'Unavailable'}
        {error?.message ? ` — ${error.message}` : ''}
      </Typography>
    </Box>
  );
}

/**
 * The shown list: its name and actions, and one card per symbol. For the combined view
 * (`combinedFrom` set) only Compare is offered — there is no stored list to edit or delete — and
 * each card says which lists hold its stock.
 */
function WatchlistBody({
  list,
  combinedFrom,
  service,
  source,
  onPickSymbol,
  onCompare,
  onEdit,
  onRemove,
  activeSymbol,
  disabled,
}: {
  list: Watchlist;
  combinedFrom?: readonly Watchlist[];
  service: StockService;
  source: DataSource;
  onPickSymbol: (symbol: string) => void;
  onCompare: (id: string) => void;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
  activeSymbol?: string;
  disabled: boolean;
}) {
  const { id, name, symbols } = list;
  const { quotes } = useWatchlistQuotes(service, symbols, source);
  const views = useMemo(
    () => describeWatchlistStocks(symbols.map((symbol, i) => ({ symbol, details: quotes[i]?.details, performance: quotes[i]?.performance }))),
    [symbols, quotes],
  );
  const holding = useMemo(() => (combinedFrom ? watchlistsHolding(combinedFrom) : undefined), [combinedFrom]);
  const action = { size: 'small', color: 'inherit', disabled, sx: { color: 'text.secondary', minWidth: 0, px: 1 } } as const;
  const count = `${symbols.length} ${symbols.length === 1 ? 'symbol' : 'symbols'}`;

  return (
    <Box component="article" aria-label={combinedFrom ? name : `Watchlist ${name}`} data-testid={`watchlist-${id}`}>
      <Box sx={{ px: 1.5, pt: 1, display: 'flex', alignItems: 'center', columnGap: 1.5, rowGap: 0.5, flexWrap: 'wrap' }}>
        <Box sx={{ minWidth: 0, flex: '1 1 auto' }}>
          <Typography variant="subtitle1" component="h3" noWrap sx={{ lineHeight: 1.3 }} data-testid="watchlist-name">
            {name}
          </Typography>
          <Typography variant="caption" color="textSecondary" component="p" sx={{ m: 0 }} data-testid="watchlist-caption">
            {combinedFrom ? `${count} from ${combinedFrom.length} watchlists, each once` : count} · change over the latest session · click a
            stock to look it up
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 0.25, flexShrink: 0 }}>
          <Button
            {...action}
            startIcon={<ShowChartIcon />}
            aria-label={`Compare ${name}`}
            onClick={() => onCompare(id)}
            sx={{ ...action.sx, '&:hover': { color: 'secondary.main' } }}
          >
            Compare
          </Button>
          {!combinedFrom && (
            <>
              <Button
                {...action}
                startIcon={<EditOutlinedIcon />}
                aria-label={`Edit watchlist ${name}`}
                onClick={() => onEdit(id)}
                sx={{ ...action.sx, '&:hover': { color: 'secondary.main' } }}
              >
                Edit
              </Button>
              <Button
                {...action}
                startIcon={<DeleteOutlineIcon />}
                aria-label={`Delete watchlist ${name}`}
                onClick={() => onRemove(id)}
                sx={{ ...action.sx, '&:hover': { color: 'error.main' } }}
              >
                Delete
              </Button>
            </>
          )}
        </Box>
      </Box>

      <CardGrid
        label={`Stocks in ${name}`}
        testId="watchlist-symbols"
        items={symbols.map((symbol, i) => {
          const view = views[i];
          const quote = quotes[i];
          return {
            key: symbol,
            node: view ? (
              <WatchlistStockCard view={view} onPick={onPickSymbol} active={symbol === activeSymbol} heldBy={holding?.[symbol]} />
            ) : quote ? (
              <UnavailableStockCard position={i + 1} symbol={symbol} error={quote.error} />
            ) : (
              <Skeleton variant="rounded" height={CARD_SKELETON_HEIGHT} data-testid={`watch-loading-${symbol}`} />
            ),
          };
        })}
      />
    </Box>
  );
}

/**
 * The user's watchlists, laid out like the top performers: the lists as chips, the chosen list's
 * stocks as cards (the latest session's move, each one click from a lookup), with the list's own
 * actions — Compare, Edit, Delete — beside its name. With no lists yet, a single inviting
 * "create" tile stands in for it all.
 */
export default function WatchlistsSection({
  watchlists,
  loading = false,
  error = null,
  sourceCaption,
  selectedId,
  onSelect,
  service,
  source,
  onCreate,
  onUpdate,
  onRemove,
  onPickSymbol,
  onCompare,
  activeSymbol,
  suggestions,
  symbolSearch,
  disabled = false,
}: WatchlistsSectionProps) {
  const titleId = useId();
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = editingId === null ? null : (watchlists.find((list) => list.id === editingId) ?? null);
  const combined = useMemo(
    () => (watchlists.length >= MIN_LISTS_FOR_ALL ? combineWatchlists(watchlists) : null),
    [watchlists],
  );
  const selected =
    (selectedId === ALL_WATCHLISTS_ID ? combined : watchlists.find((list) => list.id === selectedId)) ?? watchlists[0] ?? null;

  /** A new list is the one shown next. */
  const create = async (draft: WatchlistDraft) => {
    const created = await onCreate(draft);
    onSelect(created.id);
    return created;
  };

  return (
    <Box component="section" aria-labelledby={titleId} data-testid="watchlists">
      <Paper sx={{ overflow: 'hidden' }}>
        {/* Title, where the lists live, and Create */}
        <Box
          sx={{
            px: 1.5,
            py: 0.75,
            display: 'flex',
            alignItems: 'center',
            columnGap: 1,
            rowGap: 0.5,
            flexWrap: 'wrap',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <BookmarksOutlinedIcon fontSize="small" color="secondary" />
          <Typography id={titleId} variant="subtitle1" component="h2">
            Watchlists
          </Typography>
          <Typography variant="caption" color="textSecondary" data-testid="watchlists-source">
            {sourceCaption}
          </Typography>
          {watchlists.length > 0 && (
            <Button
              size="small"
              variant="outlined"
              color="secondary"
              startIcon={<AddIcon />}
              onClick={() => setCreating(true)}
              disabled={disabled}
              data-testid="create-watchlist"
              sx={{ ml: 'auto' }}
            >
              Create watchlist
            </Button>
          )}
        </Box>

        {error && (
          <Box sx={{ px: 1.5, pt: 1.5 }}>
            <ErrorBanner error={error} />
          </Box>
        )}

        {loading ? (
          <LoadingIndicator subject="watchlists" caption="Retrieving your watchlists" py={3} />
        ) : !selected ? (
          <Box sx={{ p: 1.5 }}>
            <Paper
              component={ButtonBase}
              onClick={() => setCreating(true)}
              disabled={disabled}
              data-testid="create-watchlist"
              sx={{
                width: '100%',
                px: 2,
                py: 2.5,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.5,
                borderStyle: 'dashed',
                '&:hover, &:focus-visible': { borderColor: 'secondary.main', bgcolor: 'secondary.main' + '0a' },
              }}
            >
              <AddIcon color="secondary" />
              <Typography variant="subtitle1">Create your first watchlist</Typography>
              <Typography variant="caption" color="textSecondary">
                Group the symbols you follow so they are one click away.
              </Typography>
            </Paper>
          </Box>
        ) : (
          <>
            <ChoiceChips
              label="Watchlist"
              testId="watchlist-chips"
              chipTestId={(id) => `watchlist-chip-${id}`}
              options={[...(combined ? [{ ...combined, chip: ALL_CHIP_LABEL }] : []), ...watchlists].map((list) => ({
                key: list.id,
                name: list.name,
                label: (
                  <>
                    {'chip' in list ? list.chip : list.name}
                    <Box component="span" sx={{ ml: 0.75, opacity: 0.7, fontWeight: 500 }}>
                      {list.symbols.length}
                    </Box>
                  </>
                ),
              }))}
              selected={selected.id}
              onSelect={onSelect}
            />
            <WatchlistBody
              key={`${source}:${selected.id}`}
              list={selected}
              combinedFrom={selected.id === ALL_WATCHLISTS_ID ? watchlists : undefined}
              service={service}
              source={source}
              onPickSymbol={onPickSymbol}
              onCompare={onCompare}
              onEdit={setEditingId}
              onRemove={onRemove}
              activeSymbol={activeSymbol}
              disabled={disabled}
            />
          </>
        )}
      </Paper>

      <CreateWatchlistDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreate={create}
        existing={watchlists}
        suggestions={suggestions}
        symbolSearch={symbolSearch}
      />
      <EditWatchlistDialog
        watchlist={editing}
        onClose={() => setEditingId(null)}
        onSave={onUpdate}
        existing={watchlists}
        suggestions={suggestions}
        symbolSearch={symbolSearch}
      />
    </Box>
  );
}
