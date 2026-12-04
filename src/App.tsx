import { useCallback, useMemo, useState } from 'react';
import { Box, Container, Paper, Typography } from '@mui/material';
import AppNav from './components/AppNav.tsx';
import ComparePage from './components/ComparePage.tsx';
import { DARK_TOOLBAR_SX } from './components/darkToolbar.ts';
import SourceToggle from './components/SourceToggle.tsx';
import WatchlistPage from './components/WatchlistPage.tsx';
import PortfolioPage from './components/PortfolioPage.tsx';
import LookupForm from './components/LookupForm.tsx';
import SecurityHeader from './components/SecurityHeader.tsx';
import PastPerformanceSection from './components/PastPerformanceSection.tsx';
import PatternsPage from './components/PatternsPage.tsx';
import LoadingIndicator from './components/LoadingIndicator.tsx';
import ErrorBanner from './components/ErrorBanner.tsx';
import InsightsPanel from './components/InsightsPanel.tsx';
import TopPerformersPanel, { DEFAULT_SECTOR_KEY } from './components/TopPerformersPanel.tsx';
import type { SymbolSearchConfig } from './components/SymbolAutocomplete.tsx';
import { useStockLookup, type UseStockLookupOptions } from './hooks/useStockLookup.ts';
import { usePerformanceLookup } from './hooks/usePerformanceLookup.ts';
import { useStockInsights } from './hooks/useStockInsights.ts';
import { useSimilarSymbols } from './hooks/useSymbolDirectory.ts';
import { useWatchlists } from './hooks/useWatchlists.ts';
import { usePortfolio } from './hooks/usePortfolio.ts';
import { createDefaultLocalStockProvider, OFFLINE_SYMBOLS } from './data/providers/LocalStockProvider.ts';
import { createLiveApiStockProvider } from './data/providers/LiveApiStockProvider.ts';
import { createDefaultLocalWatchlistProvider } from './data/providers/LocalWatchlistProvider.ts';
import { createLiveApiWatchlistProvider } from './data/providers/LiveApiWatchlistProvider.ts';
import { createLiveApiPortfolioProvider } from './data/providers/LiveApiPortfolioProvider.ts';
import { createDefaultLocalPortfolioProvider } from './data/providers/LocalPortfolioProvider.ts';
import type { PortfolioProvider } from './data/providers/PortfolioProvider.ts';
import { createLiveApiSectorProvider } from './data/providers/LiveApiSectorProvider.ts';
import { createDefaultLocalSectorProvider, OFFLINE_SECTORS } from './data/providers/LocalSectorProvider.ts';
import { createCachingSectorProvider, type SectorProvider } from './data/providers/SectorProvider.ts';
import { DEFAULT_TOP_PERFORMERS_QUERY, type TopPerformersQuery } from './types/sector.ts';
import { createDefaultLocalSymbolDirectoryProvider } from './data/providers/SymbolDirectoryProvider.ts';
import type { WatchlistProvider } from './data/providers/WatchlistProvider.ts';
import { APP_IDENTITY } from './config/appIdentity.ts';
import { getLiveApiConfig } from './config/liveApiConfig.ts';
import { QUICK_SYMBOLS } from './config/quickLinks.ts';
import { withSimilarSymbols } from './errors/lookupError.ts';
import { createStockService, type StockService } from './services/stockService.ts';
import { resolveWatchlist } from './services/watchlistService.ts';
import { createSymbolDirectory, type SymbolDirectory } from './services/symbolDirectoryService.ts';
import type { DataSource } from './types/stock.ts';
import { DEFAULT_PERFORMANCE_PERIOD, type PerformancePeriod } from './types/performance.ts';
import { DEFAULT_APP_VIEW, menuViewOf, type AppView, type ViewState } from './types/view.ts';
import { todayIsoDate } from './utils/date.ts';

export interface AppProps {
  /** Inject a pre-built service (e.g. with fake providers) for testing. */
  service?: StockService;
  /** Override lookup behaviour (e.g. disable the minimum loading time in tests). */
  lookupOptions?: UseStockLookupOptions;
  /** Today's date (`YYYY-MM-DD`): the upper bound of the reference date. Injectable for tests. */
  today?: string;
  /** Watchlist storage per data source; defaults to the watchlist API / `localStorage`. Injectable for tests. */
  watchlistProviders?: WatchlistProviderRegistry;
  /**
   * Searchable symbol directory behind every symbol field; defaults to `public/data/stocks.json`.
   * `null` switches the type-ahead off (the fields are then plain text boxes). Injectable for tests.
   */
  symbolDirectory?: SymbolDirectory | null;
  /**
   * Sector rankings per data source, behind the Top performers view; defaults to the live API /
   * `public/data/`, each cached. Injectable for tests.
   */
  sectorProviders?: SectorProviderRegistry;
  /** Portfolio storage per data source; defaults to the portfolio API / `localStorage`. Injectable for tests. */
  portfolioProviders?: PortfolioProviderRegistry;
}

export type WatchlistProviderRegistry = Record<DataSource, WatchlistProvider>;
export type PortfolioProviderRegistry = Record<DataSource, PortfolioProvider>;
export type SectorProviderRegistry = Record<DataSource, SectorProvider>;

/** What the Watchlist view says about where its lists live, per source. */
const WATCHLIST_SOURCE_CAPTIONS: Record<DataSource, string> = {
  api: 'Saved on the server.',
  local: 'Saved in this browser (offline mode).',
};

/** What the Portfolio view says about where the portfolio lives, per source. */
const PORTFOLIO_SOURCE_CAPTIONS: Record<DataSource, string> = WATCHLIST_SOURCE_CAPTIONS;

function createDefaultStockService(): StockService {
  return createStockService({
    api: createLiveApiStockProvider(getLiveApiConfig()),
    local: createDefaultLocalStockProvider(),
  });
}

/** Badge on the suggestions of symbols that resolve offline. */
export const OFFLINE_SUGGESTION_BADGE = 'offline';

function createDefaultSymbolDirectory(): SymbolDirectory {
  return createSymbolDirectory(createDefaultLocalSymbolDirectoryProvider());
}

function createDefaultSectorProviders(): SectorProviderRegistry {
  return {
    api: createCachingSectorProvider(createLiveApiSectorProvider(getLiveApiConfig())),
    local: createCachingSectorProvider(createDefaultLocalSectorProvider()),
  };
}

/** Sectors the top performers open on, per source: offline, those that have a ranking there. */
const PREFERRED_SECTORS: Record<DataSource, readonly string[]> = {
  api: [DEFAULT_SECTOR_KEY],
  local: OFFLINE_SECTORS,
};

function createDefaultPortfolioProviders(): PortfolioProviderRegistry {
  const config = getLiveApiConfig();
  return {
    api: createLiveApiPortfolioProvider(config),
    local: createDefaultLocalPortfolioProvider(config.userId),
  };
}

function createDefaultWatchlistProviders(): WatchlistProviderRegistry {
  return {
    api: createLiveApiWatchlistProvider(getLiveApiConfig()),
    local: createDefaultLocalWatchlistProvider(),
  };
}

export default function App({
  service,
  lookupOptions,
  today = todayIsoDate(),
  watchlistProviders,
  symbolDirectory,
  sectorProviders,
  portfolioProviders,
}: AppProps) {
  const stockService = useMemo(() => service ?? createDefaultStockService(), [service]);
  const providers = useMemo(() => watchlistProviders ?? createDefaultWatchlistProviders(), [watchlistProviders]);
  const sectors = useMemo(() => sectorProviders ?? createDefaultSectorProviders(), [sectorProviders]);
  const portfolios = useMemo(() => portfolioProviders ?? createDefaultPortfolioProviders(), [portfolioProviders]);
  const directory = useMemo(
    () => (symbolDirectory === null ? undefined : (symbolDirectory ?? createDefaultSymbolDirectory())),
    [symbolDirectory],
  );
  /** App-wide data source, switched from the header; applies to stock lookups and watchlists alike. */
  const [source, setSource] = useState<DataSource>('api');
  /**
   * The directory is the same whatever the source (it only helps find a ticker), but offline
   * only the fixture symbols resolve — so those are ranked first and badged there.
   */
  const symbolSearch = useMemo<SymbolSearchConfig | undefined>(
    () =>
      directory && {
        directory,
        ...(source === 'local' ? { preferredSymbols: OFFLINE_SYMBOLS, preferredBadge: OFFLINE_SUGGESTION_BADGE } : {}),
      },
    [directory, source],
  );
  const [view, setView] = useState<ViewState>({ kind: DEFAULT_APP_VIEW });
  const showView = useCallback((next: AppView) => setView({ kind: next }), []);
  const { data, loading, pendingSymbol, error, lookup } = useStockLookup(stockService, lookupOptions);
  /**
   * "Did you mean…" for a symbol the live API does not know. Offline, the error already lists
   * the fixture symbols, which is the only advice that helps there (see `withSimilarSymbols`).
   */
  const similar = useSimilarSymbols(source === 'api' ? directory : undefined, error?.symbol);
  const shownError = error && withSimilarSymbols(error, similar);
  const { fetch: fetchPerf, reset: resetPerf, ...performance } = usePerformanceLookup(stockService, lookupOptions);
  /**
   * Insights ride along with every lookup — requested in parallel, from the same source — so the
   * strip is there when the details are. Like the details they stay with the lookup when the
   * Offline switch flips; unlike them, their failure never fails the lookup.
   */
  const { fetch: fetchInsights, retry: retryInsights, ...insights } = useStockInsights(stockService);
  const {
    watchlists,
    loading: watchlistsLoading,
    error: watchlistsError,
    create: createWatchlist,
    update: updateWatchlist,
    remove: removeWatchlist,
  } = useWatchlists(providers[source], { enabled: view.kind === 'watchlist' || view.kind === 'compare' });
  /** The user's portfolio, read once its view is first shown (and again for the other source). */
  const portfolio = usePortfolio(portfolios[source], { enabled: view.kind === 'portfolio', today });

  /** The list being compared; gone (deleted, or not in the other source) → back to the watchlists. */
  // Either a stored list or "All watchlists" (worked out from the lists), compared alike.
  const comparing = view.kind === 'compare' ? resolveWatchlist(watchlists, view.watchlistId) : undefined;
  const showWatchlists = useCallback(() => setView({ kind: 'watchlist' }), []);
  /**
   * Once the lists have (re)loaded without the compared one, leave the compare state for good —
   * so the view state agrees with what is shown. While they are still loading the state is kept:
   * the same list may well exist in the other source, and the comparison then simply resumes.
   * This adjusts state *during render* (React's pattern for state that depends on other state)
   * rather than in an effect, so no frame is committed with the stale view.
   */
  if (view.kind === 'compare' && !watchlistsLoading && !comparing) showWatchlists();
  const compareWatchlist = useCallback((id: string) => setView({ kind: 'compare', watchlistId: id }), []);

  const [symbol, setSymbol] = useState('');
  /** The sector of the top performers; `null` until one is picked. Kept across views and lookups. */
  const [sectorKey, setSectorKey] = useState<string | null>(null);
  /** The top performers' period and market-cap bucket; kept like the sector (and across sources). */
  const [rankingQuery, setRankingQuery] = useState<TopPerformersQuery>(DEFAULT_TOP_PERFORMERS_QUERY);
  /** The watchlist shown; `null` shows the first. Kept across views, so Compare's "back" returns to it. */
  const [watchlistId, setWatchlistId] = useState<string | null>(null);
  /** Kept across lookups so a chosen window survives searching another symbol. */
  const [period, setPeriod] = useState<PerformancePeriod>(DEFAULT_PERFORMANCE_PERIOD);
  /** Optional reference date the window is anchored on; `''` until one is picked (→ no query parameter). */
  const [referenceDate, setReferenceDate] = useState('');

  /** A new symbol lookup invalidates any past-performance results shown for the previous one. */
  const startLookup = useCallback(
    (nextSymbol: string) => {
      resetPerf();
      void lookup(nextSymbol, source);
      void fetchInsights(nextSymbol, source);
    },
    [lookup, fetchInsights, resetPerf, source],
  );

  const pickSuggestedSymbol = useCallback(
    (suggested: string) => {
      setSymbol(suggested);
      startLookup(suggested);
    },
    [startLookup],
  );

  /** Offline, only the bundled symbols resolve, so only their cards offer a lookup. */
  const canLookUp = useCallback(
    (candidate: string) => source === 'api' || OFFLINE_SYMBOLS.includes(candidate),
    [source],
  );

  /**
   * A symbol picked elsewhere — in a watchlist, or a top performer's card — is looked up on the
   * Analysis view, which the app moves to.
   */
  const lookupInAnalysis = useCallback(
    (picked: string) => {
      setView({ kind: 'analysis' });
      pickSuggestedSymbol(picked);
    },
    [pickSuggestedSymbol],
  );

  /** A search run from the top performers' view: the results are Analysis's, so it moves there. */
  const searchInAnalysis = useCallback(
    (searched: string) => {
      setView({ kind: 'analysis' });
      startLookup(searched);
    },
    [startLookup],
  );

  /** Results belong to the period they were fetched for; a new choice hides them until the next Fetch. */
  const changePeriod = useCallback(
    (next: PerformancePeriod) => {
      setPeriod(next);
      resetPerf();
    },
    [resetPerf],
  );

  /** Like the period: results belong to the reference date they were fetched for. */
  const changeReferenceDate = useCallback(
    (next: string) => {
      setReferenceDate(next);
      resetPerf();
    },
    [resetPerf],
  );

  /**
   * Historic data always comes from the source the Offline mode switch currently says — never
   * from the one the symbol happened to be looked up with — so the switch is authoritative.
   */
  const fetchPerformance = useCallback(() => {
    if (data) void fetchPerf(data.symbol, period, source, referenceDate || undefined);
  }, [data, period, source, referenceDate, fetchPerf]);

  /** Loaded past-performance results belong to the source they came from; a switch hides them. */
  const changeSource = useCallback(
    (next: DataSource) => {
      setSource(next);
      resetPerf();
    },
    [resetPerf],
  );

  return (
    <Container maxWidth={false} sx={{ py: 2, px: { xs: 2, md: 3 } }}>
      <Paper data-testid="app-header" sx={{ ...DARK_TOOLBAR_SX, mb: 1.5 }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, color: 'inherit', flexGrow: 1 }}>
          {APP_IDENTITY.title}
        </Typography>
        <AppNav current={menuViewOf(view)} onChange={showView} />
        <SourceToggle source={source} onChange={changeSource} contrast />
      </Paper>

      {view.kind === 'top-performers' ? (
        // Where the app opens: the search, then a sector's leaders (today or over the past year). Searching, or picking
        // a performer, moves on to Analysis — this view has no results of its own.
        <Box component="main" aria-label="Top performers" data-testid="top-performers-page">
          <LookupForm
            symbol={symbol}
            loading={loading}
            onSymbolChange={setSymbol}
            onSubmit={searchInAnalysis}
            symbolSearch={symbolSearch}
          />
          {/* Keyed by source, like the other views, so a switch starts over from that source's sectors. */}
          <TopPerformersPanel
            key={source}
            provider={sectors[source]}
            source={source}
            sectorKey={sectorKey}
            onSectorChange={setSectorKey}
            query={rankingQuery}
            onQueryChange={setRankingQuery}
            preferredSectors={PREFERRED_SECTORS[source]}
            onPick={lookupInAnalysis}
            canLookUp={canLookUp}
            activeSymbol={data?.symbol}
          />
        </Box>
      ) : view.kind === 'portfolio' ? (
        <PortfolioPage
          portfolio={portfolio}
          sourceCaption={PORTFOLIO_SOURCE_CAPTIONS[source]}
          service={stockService}
          source={source}
          today={today}
          onPickSymbol={lookupInAnalysis}
          symbolSearch={symbolSearch}
        />
      ) : view.kind === 'patterns' ? (
        // Keyed by source so a switch drops results that came from the other source, as everywhere else.
        <PatternsPage
          key={source}
          service={stockService}
          source={source}
          today={today}
          initialSymbol={data?.symbol ?? symbol}
          lookupOptions={lookupOptions}
          symbolSearch={symbolSearch}
        />
      ) : view.kind === 'compare' && comparing ? (
        <ComparePage
          key={`${source}:${comparing.id}`}
          watchlist={comparing}
          service={stockService}
          source={source}
          today={today}
          onBack={showWatchlists}
          lookupOptions={lookupOptions}
        />
      ) : view.kind === 'watchlist' || view.kind === 'compare' ? (
        <WatchlistPage
          watchlists={watchlists}
          loading={watchlistsLoading}
          error={watchlistsError}
          sourceCaption={WATCHLIST_SOURCE_CAPTIONS[source]}
          selectedId={watchlistId}
          onSelect={setWatchlistId}
          service={stockService}
          source={source}
          activeSymbol={data?.symbol}
          onPickSymbol={lookupInAnalysis}
          onCompare={compareWatchlist}
          onCreateWatchlist={createWatchlist}
          onUpdateWatchlist={updateWatchlist}
          onRemoveWatchlist={removeWatchlist}
          suggestions={QUICK_SYMBOLS}
          symbolSearch={symbolSearch}
        />
      ) : (
        // Lookup state lives above this switch, so results survive a detour to the Watchlist view.
        <Box component="main" aria-label="Analysis" data-testid="analysis-page">
          <LookupForm
            symbol={symbol}
            loading={loading}
            onSymbolChange={setSymbol}
            onSubmit={startLookup}
            symbolSearch={symbolSearch}
            // What the looked-up stock is, beside Get data, with its analyst insights as the header's
            // last line — shown with the lookup's other results, not while it is in flight nor after
            // a failed one (the error banner covers that). Insights that arrive first simply wait;
            // later ones show placeholders until they are in.
            aside={
              data &&
              !loading && (
                <SecurityHeader
                  details={data.details}
                  footer={
                    <InsightsPanel
                      status={insights.status}
                      symbol={insights.symbol}
                      details={data.details}
                      insights={insights.data}
                      error={insights.error}
                      source={insights.source}
                      onRetry={retryInsights}
                    />
                  }
                />
              )
            }
          />

          {shownError && <ErrorBanner error={shownError} onPickSymbol={pickSuggestedSymbol} />}

          {loading && <LoadingIndicator symbol={pendingSymbol} />}

          {data && !loading && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <PastPerformanceSection
                details={data.details}
                referenceDate={referenceDate}
                onReferenceDateChange={changeReferenceDate}
                maxReferenceDate={today}
                period={period}
                onPeriodChange={changePeriod}
                onFetch={fetchPerformance}
                performance={performance.data}
                loading={performance.loading}
                pendingPeriod={performance.pendingPeriod}
                error={performance.error}
              />
            </Box>
          )}
        </Box>
      )}
    </Container>
  );
}
