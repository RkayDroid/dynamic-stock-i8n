import { AxiosError, type AxiosResponse } from 'axios';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App.tsx';
import { APP_IDENTITY } from './config/appIdentity.ts';
import { createLiveApiStockProvider, type HttpClient } from './data/providers/LiveApiStockProvider.ts';
import { createLocalStockProvider, type JsonLoader } from './data/providers/LocalStockProvider.ts';
import { createLocalSectorProvider } from './data/providers/LocalSectorProvider.ts';
import type { SectorProvider } from './data/providers/SectorProvider.ts';
import { parseSectorList, parseTopPerformers } from './data/sectors.ts';
import { createLocalWatchlistProvider } from './data/providers/LocalWatchlistProvider.ts';
import { createMemoryWatchlistStore } from './data/watchlistStore.ts';
import { createLiveApiPortfolioProvider } from './data/providers/LiveApiPortfolioProvider.ts';
import { createLocalPortfolioProvider, createMemoryPortfolioStore } from './data/providers/LocalPortfolioProvider.ts';
import { createFakePortfolioApi } from './test/fakePortfolioApi.ts';
import portfolioSample from './test/portfolio-sample.json';
import type { StockProvider } from './data/providers/StockProvider.ts';
import { createLocalSymbolDirectoryProvider } from './data/providers/SymbolDirectoryProvider.ts';
import { DID_YOU_MEAN_HINT } from './errors/lookupError.ts';
import { createStockService } from './services/stockService.ts';
import { createSymbolDirectory } from './services/symbolDirectoryService.ts';
import { dayButton, openCalendar, pickDate } from './test/calendar.ts';

/** The offline fixtures (copies of the captured live responses), bundled instead of fetched. */
const FIXTURES = import.meta.glob<unknown>('../public/data/*.json', { eager: true, import: 'default' });
const fixture = (name: string): unknown => FIXTURES[`../public/data/${name}`] ?? null;

/** Resolves `public/data/{path}` from the bundled fixtures. */
const loadLocalJson: JsonLoader = async (path) => fixture(path.replace(/^data\//, ''));

/**
 * The top performers' sectors and rankings from the bundled `sector*.json` samples, for both
 * sources — so every render shows the panel with real data and none reaches the network.
 */
const sectorProviders = { api: createLocalSectorProvider(loadLocalJson), local: createLocalSectorProvider(loadLocalJson) };

/** The real symbol directory (`public/data/stocks.json`), served from the bundle like the fixtures. */
const directory = createSymbolDirectory(createLocalSymbolDirectoryProvider(loadLocalJson));

/** `/stock/AAPL/insights` as the fake live API serves it (shape of the API's sample response; test data). */
const AAPL_INSIGHTS = {
  ticker: 'AAPL',
  symbol: 'AAPL',
  asOf: '2026-11-14T15:00:55Z',
  currency: 'USD',
  financialCurrency: 'USD',
  recommendation: { recommendationKey: 'buy', recommendationMean: 1.95, numberOfAnalystOpinions: 41 },
  priceTarget: { targetHighPrice: 420, targetLowPrice: 250, targetMeanPrice: 372.5, targetMedianPrice: 375 },
  financialHealth: { totalCash: 65e9, totalDebt: 101.7e9, revenueGrowth: 0.081, profitMargins: 0.243 },
};

const AAPL_URL = 'https://api.test/v1/stock/AAPL';
const AAPL_INSIGHTS_URL = `${AAPL_URL}/insights`;

/**
 * Fake HTTP client standing in for the live API: serves AAPL from the captured responses
 * (details and historic candles for every period) plus {@link AAPL_INSIGHTS}, and 404s everything else.
 */
const liveRequests: string[] = [];
const fakeHttp: HttpClient = {
  get: async (url) => {
    liveRequests.push(url);
    if (url === AAPL_INSIGHTS_URL) return { data: AAPL_INSIGHTS };
    const m = /\/stock\/AAPL(?:\/historic\?period=([A-Z_]+)(?:&referenceDate=(\d{4}-\d{2}-\d{2}))?)?$/.exec(url);
    const variant = m?.[2] ? { '2025-10-10': '-1', '2026-02-02': '-2' }[m[2]] : '';
    const data =
      m && variant !== undefined ? fixture(m[1] ? `historic-AAPL-${m[1]}${variant}.json` : 'detail-AAPL.json') : null;
    if (data) return { data };
    throw new AxiosError('not found', undefined, undefined, undefined, { status: 404 } as AxiosResponse);
  },
};

/** The security header for AAPL, part by part. */
function expectAaplHeader() {
  const header = screen.getByRole('region', { name: 'Apple Inc. (AAPL)' });
  expect(within(header).getByRole('heading', { name: 'Apple Inc.' })).toBeInTheDocument();
  expect(within(header).getByTestId('summary-symbol')).toHaveTextContent('AAPL');
  expect(within(header).getByTestId('security-facts')).toHaveTextContent(
    'TechnologyNASDAQ Global Select Market (NMS)US Market',
  );
  expect(within(header).getByTestId('detail-fullday-price')).toHaveTextContent('$343.83');
  expect(within(header).getByTestId('detail-price-caption')).toHaveTextContent('USD · full-day price');
}

function buildService(local: StockProvider = createLocalStockProvider(loadLocalJson)) {
  return createStockService(
    {
      local,
      api: createLiveApiStockProvider({ baseUrl: 'https://api.test/v1', timeoutMs: 100 }, { client: fakeHttp }),
    },
    { formatLabel: (d) => d },
  );
}

/** Flips the app-wide "Offline mode" switch in the header to the wanted source (no-op if already there). */
async function selectSource(source: 'api' | 'local') {
  const toggle = screen.getByRole('switch', { name: /offline mode/i });
  if ((toggle as HTMLInputElement).checked !== (source === 'local')) await userEvent.click(toggle);
}

/** The lookup field's `<input>` (by role: the open suggestion list shares its label). */
const symbolField = () => screen.getByRole('combobox');

/**
 * Looks a symbol up the way a user does: type it, wait for the directory to list it, Enter to
 * select it (the green pill), choose the source, Get data. `symbol` must be in the directory —
 * Get data is disabled for anything else while a directory is there.
 */
async function lookup(symbol: string, source: 'api' | 'local') {
  if (screen.queryByTestId('symbol-pill')) await userEvent.click(screen.getByTestId('symbol-clear'));
  await userEvent.clear(symbolField());
  await userEvent.type(symbolField(), symbol);
  await screen.findByTestId(`symbol-option-${symbol.toUpperCase()}`);
  await userEvent.keyboard('{Enter}');
  expect(screen.getByTestId('symbol-pill')).toHaveTextContent(symbol.toUpperCase());
  await selectSource(source);
  await userEvent.click(screen.getByRole('button', { name: 'Get data' }));
}

const periodRadio = (label: string | RegExp) =>
  within(screen.getByTestId('period-selector')).getByRole('radio', { name: label });

const fetchButton = () => screen.getByRole('button', { name: 'Performance' });

describe('App', () => {
  it('styles the page header like the past-performance toolbar (dark, white bold text)', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    const header = screen.getByTestId('app-header');
    expect(header).toContainElement(screen.getByRole('heading', { level: 1, name: APP_IDENTITY.title }));

    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');
    const toolbar = screen.getByTestId('past-performance-toolbar');

    for (const prop of ['backgroundColor', 'color', 'fontWeight', 'paddingLeft', 'paddingTop'] as const) {
      expect(getComputedStyle(header)[prop]).toBe(getComputedStyle(toolbar)[prop]);
    }
    expect(getComputedStyle(header).backgroundColor).toBe('rgb(33, 33, 33)');
  });

  describe('insights beside Get data', () => {
    it('arrive with the lookup, as the last line of the security header beside Get data, with details on demand', async () => {
      liveRequests.length = 0;
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('AAPL', 'api');
      await screen.findByTestId('summary-symbol');

      expect(liveRequests).toEqual([AAPL_URL, AAPL_INSIGHTS_URL]); // requested together
      const insights = await screen.findByRole('region', { name: 'Analyst insights' });
      // Inside the security header, under its name and facts — no section of its own.
      const header = screen.getByTestId('security-header');
      expect(screen.getByTestId('lookup-panel')).toContainElement(header);
      expect(header).toContainElement(insights);
      expect(screen.getByTestId('security-facts').compareDocumentPosition(insights)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(header.lastElementChild).toBe(insights);

      expect(within(insights).getByTestId('insights-rating')).toHaveTextContent('Buy');
      expect(within(insights).getByTestId('insights-target-value')).toHaveTextContent('$372.50');
      expect(within(insights).getByTestId('insights-upside')).toHaveTextContent('▲8.3%'); // vs AAPL's $343.83
      expect(within(insights).queryByTestId('insights-mock-mark')).not.toBeInTheDocument(); // live data is not mock

      await userEvent.click(within(insights).getByTestId('insights-line'));
      expect(await screen.findByRole('dialog', { name: 'Analyst insights for AAPL' })).toBeInTheDocument();
    });

    it('come from the mock responses offline, flagged as mock', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('TSLA', 'local');

      const insights = await screen.findByRole('region', { name: 'Analyst insights' });
      expect(within(insights).getByTestId('insights-mock-mark')).toBeInTheDocument();
      expect(within(insights).getByTestId('insights-rating')).toHaveTextContent('Hold');
      expect(within(insights).getByTestId('insights-upside')).toHaveTextContent('▼4.8%'); // $385 mean vs $404.22

      await userEvent.click(within(insights).getByTestId('insights-line'));
      const dialog = await screen.findByRole('dialog', { name: 'Analyst insights for TSLA' });
      expect(within(dialog).getByTestId('synthetic-badge')).toBeInTheDocument();
    });

    it('appear together with the lookup’s other results, not ahead of them', async () => {
      const service = buildService();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const slowLookup: typeof service = {
        ...service,
        lookup: async (symbol, source) => {
          await gate; // the details take a while; insights resolve at once
          return service.lookup(symbol, source);
        },
      };
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={slowLookup} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('AAPL', 'local');

      expect(await screen.findByTestId('loading-indicator')).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 20)); // insights are in by now…
      expect(screen.queryByRole('region', { name: 'Analyst insights' })).not.toBeInTheDocument(); // …but wait

      release();
      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
      expect(screen.getByRole('region', { name: 'Analyst insights' })).toHaveTextContent('Buy');
    });

    it('are a quiet note, never an alert, when the source has none — and the lookup is unaffected', async () => {
      // An offline source without the insights files.
      const noInsights = createLocalStockProvider(async (path) =>
        path.startsWith('data/insights-') ? null : loadLocalJson(path),
      );
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService(noInsights)} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('META', 'local');

      expect(await screen.findByTestId('insights-note')).toHaveTextContent('No analyst insights for META in the offline data.');
      expect(screen.getByTestId('summary-symbol')).toHaveTextContent('META');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('are not shown beside a failed lookup: the error banner says it all', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('NFLX', 'api'); // the fake live API only knows AAPL

      expect(await screen.findByRole('alert')).toHaveTextContent('Symbol not found');
      expect(screen.queryByRole('region', { name: 'Analyst insights' })).not.toBeInTheDocument();
    });

    it('do not follow the Offline switch on their own: like the details, they belong to the lookup', async () => {
      liveRequests.length = 0;
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('AAPL', 'api');
      await screen.findByTestId('insights-rating');

      await selectSource('local');
      expect(screen.getByTestId('insights-rating')).toHaveTextContent('Buy');
      expect(screen.queryByTestId('insights-mock-mark')).not.toBeInTheDocument(); // still the live ones, not the mock
      expect(liveRequests).toEqual([AAPL_URL, AAPL_INSIGHTS_URL]);
    });
  });

  it('shows GET /stock/{symbol} as a security header beside Get data, for the live API source', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('aapl', 'api');

    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
    expectAaplHeader();
    const header = screen.getByTestId('security-header');
    expect(screen.getByTestId('lookup-panel')).toContainElement(header);
    expect(screen.getByRole('button', { name: 'Get data' }).compareDocumentPosition(header)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.queryByTestId('detail-tiles')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the same header from the offline JSON fixture', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('aapl', 'local');

    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
    expectAaplHeader();
  });

  it('shows the past-performance toolbar beneath the insights, with no chart or table until Performance is clicked', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('META', 'local');
    await screen.findByTestId('summary-symbol');

    const section = screen.getByRole('region', { name: /past performance/i });
    const insights = screen.getByRole('region', { name: 'Analyst insights' });
    expect(insights.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(within(section).getByRole('button', { name: 'Performance' })).toBeEnabled();
    expect(within(section).queryByTestId('price-chart-panel')).not.toBeInTheDocument();
    expect(within(section).queryByTestId('price-table-panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('summary-tiles')).not.toBeInTheDocument();
  });

  it('changing the period hides the loaded chart and table until Performance is clicked again', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');
    await userEvent.click(fetchButton()); // Day
    await screen.findByTestId('summary-tiles');
    expect(screen.getByText('Price Trend — Past Day to 2026-10-28')).toBeInTheDocument();

    await userEvent.click(periodRadio('Month'));
    expect(screen.queryByTestId('summary-tiles')).not.toBeInTheDocument();
    expect(screen.queryByTestId('price-chart-panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(periodRadio('Month')).toBeChecked();

    // Flipping back does not resurrect the old results either — only Fetch does.
    await userEvent.click(periodRadio('Day'));
    expect(screen.queryByTestId('price-chart-panel')).not.toBeInTheDocument();

    await userEvent.click(fetchButton());
    expect(await screen.findByTestId('summary-tiles')).toBeInTheDocument();
    expect(screen.getByText('Price Trend — Past Day to 2026-10-28')).toBeInTheDocument();
  });

  it('changing the period also dismisses a previous fetch error', async () => {
    const local = createLocalStockProvider(loadLocalJson);
    const failing: StockProvider = {
      ...local,
      async getPriceSeries() {
        throw new Error('historic exploded');
      },
    };
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService(failing)} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');
    await userEvent.click(fetchButton());
    await screen.findByRole('alert');

    await userEvent.click(periodRadio('Week'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Fetch calls historic once for the selected period and populates tiles (high/low included), chart and table (live API)', async () => {
    liveRequests.length = 0;
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'api');
    await screen.findByTestId('summary-symbol');

    await userEvent.click(periodRadio('Week'));
    await userEvent.click(fetchButton());

    expect(await screen.findByTestId('summary-tiles')).toBeInTheDocument();
    // The lookup asked for details and insights (in parallel); Fetch adds exactly one /historic call.
    expect(liveRequests).toEqual([AAPL_URL, AAPL_INSIGHTS_URL, `${AAPL_URL}/historic?period=WEEK`]);

    // Tiles: latest close + change over the week, and the high/low derived from the candles.
    expect(screen.getByTestId('summary-price')).toHaveTextContent('$343.83');
    expect(screen.getByTestId('summary-change')).toHaveTextContent('-1.26%'); // 348.22 → 343.83
    expect(screen.getByTestId('summary-high')).toHaveTextContent('$351.73');
    expect(screen.getByTestId('summary-high-secondary')).toHaveTextContent('Oct 23, 2026'); // the candle's date
    expect(screen.getByTestId('summary-low')).toHaveTextContent('$341.03');
    expect(screen.getByTestId('summary-low-secondary')).toHaveTextContent('Oct 26, 2026');

    // Chart and table: one point per candle of the 5-day series, plotting the closes.
    const chart = screen.getByTestId('price-chart');
    expect(chart).toHaveAttribute('data-direction', 'down');
    expect(within(chart).getAllByTestId('price-point')).toHaveLength(5);
    expect(screen.getByText('Price Trend — Past Week to 2026-10-28')).toBeInTheDocument();
    expect(screen.getByText('Price Intervals — Past Week (daily)')).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(6); // header + 5 days
    expect(rows[1]).toHaveTextContent('2026-10-22'); // formatLabel is identity in tests
    expect(
      within(rows[1])
        .getAllByRole('cell')
        .map((td) => td.textContent),
    ).toEqual([
      '2026-10-22',
      '$344.94', // open
      '$348.36', // high
      '$342.28', // low
      '$348.22', // close
      'neutral',
    ]);
    expect(screen.getByTestId('price-table-currency')).toHaveTextContent('Prices in USD');
    expect(rows[5]).toHaveTextContent('$343.83');
  });

  it('Fetch works the same against the offline fixtures, for every period', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('GOOG', 'local');
    await screen.findByTestId('summary-symbol');

    await userEvent.click(fetchButton()); // default period: Day
    expect(await screen.findByTestId('summary-tiles')).toBeInTheDocument();
    expect(screen.getByText('Price Intervals — Past Day (hourly)')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(8); // header + 7 hourly candles
    expect(screen.getByTestId('summary-high')).toHaveTextContent('$323.13');

    await userEvent.click(periodRadio('5 Years'));
    await userEvent.click(fetchButton());
    await screen.findByText('Price Intervals — Past 5 Years (monthly)');
    expect(screen.getAllByRole('row')).toHaveLength(62); // header + 61 monthly candles
    expect(screen.getByTestId('summary-low')).toHaveTextContent('$82.67');
    expect(screen.getByTestId('summary-low-secondary')).toHaveTextContent('Nov 30, 2022'); // bare date, no TZ shift
  });

  it('shows a loading state during the fetch and an error inside the section when it fails', async () => {
    const local = createLocalStockProvider(loadLocalJson);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const flaky: StockProvider = {
      ...local,
      async getPriceSeries(symbol, period) {
        await gate;
        if (period === 'YEAR') throw new Error('historic exploded');
        return local.getPriceSeries(symbol, period);
      },
    };
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService(flaky)} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');

    await userEvent.click(periodRadio('Year'));
    await userEvent.click(fetchButton());
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Fetching past performance for AAPL…');
    expect(fetchButton()).toBeDisabled();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    release();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('historic exploded');
    expect(screen.getByRole('region', { name: /past performance/i })).toContainElement(alert);
    expect(screen.queryByTestId('summary-tiles')).not.toBeInTheDocument();
    expect(fetchButton()).toBeEnabled();
    // The detail tiles above are unaffected.
    expect(screen.getByTestId('summary-symbol')).toHaveTextContent('AAPL');
  });

  it('looking up another symbol clears the previous past-performance results', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');
    await userEvent.click(fetchButton());
    await screen.findByTestId('summary-tiles');

    await lookup('META', 'local');
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('META');
    expect(screen.queryByTestId('summary-tiles')).not.toBeInTheDocument();
    expect(screen.queryByTestId('price-chart-panel')).not.toBeInTheDocument();
  });

  it('fetches historic data from the source the Offline mode switch says now, not the one the symbol was loaded with', async () => {
    liveRequests.length = 0;
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'api');
    await screen.findByTestId('summary-symbol');
    expect(liveRequests).toEqual([AAPL_URL, AAPL_INSIGHTS_URL]);

    await selectSource('local'); // switch to offline without looking up again
    await userEvent.click(periodRadio('Week'));
    await userEvent.click(fetchButton());
    await screen.findByTestId('summary-tiles');

    // Served by the offline fixture: no /historic request reached the live API.
    expect(liveRequests).toEqual([AAPL_URL, AAPL_INSIGHTS_URL]);
    expect(screen.getByTestId('summary-high')).toHaveTextContent('$351.73');

    await selectSource('api');
    expect(screen.queryByTestId('summary-tiles')).not.toBeInTheDocument(); // results belong to their source
    await userEvent.click(fetchButton());
    await screen.findByTestId('summary-tiles');
    expect(liveRequests).toEqual([AAPL_URL, AAPL_INSIGHTS_URL, `${AAPL_URL}/historic?period=WEEK`]);
  });

  it('starts with no reference date, shows a picked one as YYYY-MM-DD, and keeps it across lookups', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} today="2026-10-28" />);
    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');

    const field = screen.getByRole('textbox', { name: /reference date/i });
    expect(field).toHaveValue('');
    expect(screen.getByTestId('past-performance-toolbar')).toContainElement(field);
    // Laid out before the period radios on the same toolbar.
    expect(
      screen.getByTestId('reference-date').compareDocumentPosition(screen.getByTestId('period-selector')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(fetchButton()).toBeEnabled(); // optional: fetching without a date is fine

    await pickDate('2026-10-01');
    expect(field).toHaveValue('2026-10-01');

    await lookup('GOOG', 'local');
    await screen.findByTestId('summary-symbol');
    expect(screen.getByRole('textbox', { name: /reference date/i })).toHaveValue('2026-10-01');

    await userEvent.click(screen.getByRole('button', { name: 'Clear reference date' }));
    expect(screen.getByRole('textbox', { name: /reference date/i })).toHaveValue('');
  });

  it('caps the calendar at today: later days are greyed out and cannot be picked', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} today="2026-10-28" />);
    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');

    const dialog = await openCalendar();
    expect(within(dialog).getByRole('grid')).toHaveAccessibleName('Reference date: October 2026');
    expect(dayButton(dialog, '2026-10-29')).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(dayButton(dialog, '2026-10-29'));
    expect(screen.getByRole('dialog', { name: 'Choose reference date' })).toBeInTheDocument(); // nothing picked

    await userEvent.click(dayButton(dialog, '2026-10-28'));
    const field = screen.getByRole('textbox', { name: /reference date/i });
    expect(field).toHaveValue('2026-10-28');
    expect(field).toBeValid();
    expect(fetchButton()).toBeEnabled();
  });

  it('changing the reference date hides loaded results until Performance is clicked again', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} today="2026-10-28" />);
    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');
    await userEvent.click(fetchButton());
    await screen.findByTestId('summary-tiles');

    await pickDate('2026-10-27');
    expect(screen.getByRole('textbox', { name: /reference date/i })).toHaveValue('2026-10-27');
    expect(screen.queryByTestId('summary-tiles')).not.toBeInTheDocument();
  });

  it('sends the picked reference date as &referenceDate= to the live API, and omits it when none is picked', async () => {
    liveRequests.length = 0;
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} today="2026-10-28" />);
    await lookup('AAPL', 'api');
    await screen.findByTestId('summary-symbol');
    await userEvent.click(periodRadio('Week'));

    await userEvent.click(fetchButton()); // no date → no parameter
    await screen.findByTestId('summary-tiles');
    expect(screen.getByText('Price Trend — Past Week to 2026-10-28')).toBeInTheDocument();

    await pickDate('2025-10-10');
    await userEvent.click(fetchButton());
    await screen.findByTestId('summary-tiles');
    expect(screen.getByText('Price Trend — Past Week to 2025-10-10')).toBeInTheDocument();
    expect(screen.getByTestId('summary-price')).toHaveTextContent('$244.37'); // last close of the 2025-10-10 window
    expect(screen.getByTestId('summary-high')).toHaveTextContent('$258.12');
    expect(screen.getAllByRole('row')[5]).toHaveTextContent('2025-10-10');

    await userEvent.click(screen.getByRole('button', { name: 'Clear reference date' }));
    await userEvent.click(fetchButton());
    await screen.findByTestId('summary-tiles');

    expect(liveRequests.slice(2)).toEqual([
      'https://api.test/v1/stock/AAPL/historic?period=WEEK',
      'https://api.test/v1/stock/AAPL/historic?period=WEEK&referenceDate=2025-10-10',
      'https://api.test/v1/stock/AAPL/historic?period=WEEK',
    ]);
  });

  it('offline: serves the 2025-10-10 and 2026-02-02 captures for those dates, and marked synthetic data for any other date', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} today="2026-10-28" />);
    await lookup('GOOG', 'local');
    await screen.findByTestId('summary-symbol');
    await userEvent.click(periodRadio('Week'));

    await pickDate('2025-10-10');
    await userEvent.click(fetchButton());
    await screen.findByText('Price Trend — Past Week to 2025-10-10');
    expect(screen.getAllByRole('row')[5]).toHaveTextContent('2025-10-10');

    await pickDate('2026-02-02');
    await userEvent.click(fetchButton());
    await screen.findByText('Price Trend — Past Week to 2026-02-02');
    expect(screen.getAllByRole('row')[5]).toHaveTextContent('2026-02-02');

    expect(screen.queryByTestId('synthetic-badge')).not.toBeInTheDocument();

    await pickDate('2026-06-15');
    await userEvent.click(fetchButton());
    // No capture for that date: generated data, ending on the date asked for and badged as synthetic.
    await screen.findByText('Price Trend — Past Week to 2026-06-15');
    expect(screen.getByRole('textbox', { name: /reference date/i })).toHaveValue('2026-06-15');
    expect(screen.getAllByRole('row')[5]).toHaveTextContent('2026-06-15');
    expect(screen.getByTestId('synthetic-badge')).toBeInTheDocument();
  });

  it('offers the six performance periods with Day selected by default', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'api');
    await screen.findByTestId('summary-symbol');

    const radios = within(screen.getByTestId('period-selector')).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('value'))).toEqual([
      'DAY',
      'WEEK',
      'MONTH',
      'HALF_YEAR',
      'YEAR',
      'FIVE_YEAR',
    ]);
    expect(periodRadio('Day')).toBeChecked();
    expect(radios.filter((r) => (r as HTMLInputElement).checked)).toHaveLength(1);
  });

  it('keeps the chosen period when another symbol is looked up', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AAPL', 'api');
    await screen.findByTestId('summary-symbol');

    await userEvent.click(periodRadio('5 Years'));
    expect(periodRadio('5 Years')).toBeChecked();
    expect(periodRadio('Day')).not.toBeChecked();

    await lookup('GOOG', 'local');
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('GOOG');
    expect(periodRadio('5 Years')).toBeChecked();
  });

  it('shows a not-found error with offline suggestions for symbols without a fixture', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('MSFT', 'local');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Symbol not found');
    expect(alert).toHaveTextContent('"MSFT" is not available from this data source.');
    expect(
      within(alert)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['AAPL', 'BRK.A', 'GOOG', 'META', 'NFLX', 'RBLX', 'TSLA']);
    expect(screen.queryByTestId('summary-symbol')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /past performance/i })).not.toBeInTheDocument();
  });

  it('clicking a suggested symbol fills the box and runs the lookup', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('MSFT', 'local');
    await userEvent.click(await screen.findByRole('button', { name: 'GOOG' }));

    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('GOOG');
    expect(screen.getByTestId('symbol-pill')).toHaveTextContent('GOOG'); // selected, as if picked
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('replaces previous results with a loading indicator while a new lookup runs', async () => {
    // Gate the local provider so the second lookup stays in flight until we release it.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const local = createLocalStockProvider(loadLocalJson);
    let calls = 0;
    const gated: StockProvider = {
      ...local,
      async getDetails(symbol) {
        if (++calls > 1) await gate;
        return local.getDetails(symbol);
      },
    };
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService(gated)} lookupOptions={{ minLoadingMs: 0 }} />);

    await lookup('AAPL', 'local');
    await screen.findByTestId('summary-symbol');

    await lookup('META', 'local');
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Fetching results for META…');
    expect(screen.queryByTestId('summary-symbol')).not.toBeInTheDocument();

    release();
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('META');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('clears a previous error on a successful lookup', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('MSFT', 'local');
    await screen.findByRole('alert');

    await lookup('META', 'local');
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('META');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a not-found error when the live API returns 404, with no suggestions when nothing looks alike', async () => {
    render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
    await lookup('AZUL', 'api'); // in the directory (so it can be selected), unknown to the fake live API

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Symbol not found');
    expect(alert).toHaveTextContent('"AZUL" is not available from this data source.');
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
  });

  describe('top performers', () => {
    /**
     * Technology's sample ranking with AAPL slotted in at #2 — a stock both sources resolve —
     * so picking a card can be followed through to the lookup.
     */
    const withAapl: SectorProvider = {
      getSectors: async () => parseSectorList(fixture('sector.json')),
      getTopPerformers: async (key, query) => {
        const tech = parseTopPerformers(fixture(`sector-technology-${query.period}-${query.market}.json`), { sectorKey: key, query });
        const aapl = { rank: 2, symbol: 'AAPL', name: 'Apple Inc.', price: 343.83, change: 20, changePercent: 6.2, exchange: 'NMS' };
        return { ...tech, performers: [tech.performers[0], aapl, ...tech.performers.slice(1).map((p) => ({ ...p, rank: p.rank + 1 }))] };
      },
    };
    const renderWith = (providers = { api: withAapl, local: withAapl }) =>
      render(
        <App sectorProviders={providers} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />,
      );

    it('are where the app opens: the search, then the leaders, with Top performers selected in the menu', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      const page = screen.getByRole('main', { name: 'Top performers' });
      expect(screen.getByTestId('nav-top-performers')).toHaveAttribute('aria-current', 'page');
      const panel = await within(page).findByRole('region', { name: 'Top performers' });
      expect(within(page).getByTestId('lookup-panel').compareDocumentPosition(panel)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(await within(panel).findByRole('list', { name: 'Top performers in Technology, today among mid & large caps' })).toBeInTheDocument();
      expect(screen.queryByTestId('analysis-page')).not.toBeInTheDocument();
    });

    it('move to Analysis for a card’s stock, leaving the leaders behind until the menu brings them back', async () => {
      renderWith();
      await userEvent.click(await screen.findByRole('button', { name: /^#2 AAPL/ }));

      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
      expectAaplHeader();
      expect(screen.getByTestId('nav-analysis')).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('region', { name: 'Top performers' })).not.toBeInTheDocument();

      await userEvent.click(screen.getByTestId('nav-top-performers'));
      const panel = await screen.findByRole('region', { name: 'Top performers' });
      // The stock just looked up is marked among the leaders.
      expect(await within(panel).findByRole('button', { name: /^#2 AAPL/ })).toHaveAttribute('aria-current', 'true');
    });

    it('move to Analysis for a search run above them', async () => {
      renderWith();
      await screen.findByRole('list', { name: 'Top performers in Technology, today among mid & large caps' });
      await lookup('AAPL', 'api');

      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
      expect(screen.getByRole('main', { name: 'Analysis' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Top performers' })).not.toBeInTheDocument();
    });

    it('are not part of Analysis, Watchlist or Patterns', async () => {
      renderWith();
      await screen.findByRole('region', { name: 'Top performers' });
      for (const view of ['analysis', 'watchlist', 'patterns']) {
        await userEvent.click(screen.getByTestId(`nav-${view}`));
        expect(screen.queryByRole('region', { name: 'Top performers' })).not.toBeInTheDocument();
      }
    });

    it('offline, offer a lookup only for the stocks the bundled data has', async () => {
      renderWith();
      await selectSource('local');
      const panel = await screen.findByRole('region', { name: 'Top performers' });
      const aapl = await within(panel).findByRole('button', { name: /^#2 AAPL/ });
      expect(within(panel).getByRole('article', { name: /^#1 TENB/ })).toBeInTheDocument(); // not a button
      expect(within(panel).getByTestId('top-performers-offline-note')).toHaveTextContent(
        '10 of these 11 stocks can’t be looked up in the offline data.',
      );

      await userEvent.click(aapl);
      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
    });

    it('keep the chosen sector through a visit to another view', async () => {
      renderWith();
      await userEvent.click(await screen.findByRole('radio', { name: 'Energy' }));
      await userEvent.click(screen.getByTestId('nav-watchlist'));
      await userEvent.click(screen.getByTestId('nav-top-performers'));
      expect(await screen.findByRole('radio', { name: 'Energy' })).toHaveAttribute('aria-checked', 'true');
    });

    it('keep the chosen period and market through a visit to another view and a switch of source', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await userEvent.click(await screen.findByRole('button', { name: 'Past year' }));
      await userEvent.click(screen.getByRole('button', { name: 'Large' }));
      const list = 'Top performers in Technology, over the past year among large caps';
      expect(await screen.findByRole('list', { name: list })).toBeInTheDocument();

      await userEvent.click(screen.getByTestId('nav-watchlist'));
      await userEvent.click(screen.getByTestId('nav-top-performers'));
      expect(await screen.findByRole('list', { name: list })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Past year' })).toHaveAttribute('aria-pressed', 'true');

      await selectSource('local');
      expect(await screen.findByRole('list', { name: list })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('symbol directory', () => {
    it('suggests tickers for a company name typed in the lookup box; picking one fills it, Get data fetches', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      const before = liveRequests.length;

      await userEvent.type(screen.getByLabelText(/stock symbol/i), 'apple');
      const option = await screen.findByTestId('symbol-option-AAPL');
      expect(option).toHaveTextContent('Apple Inc.');
      await userEvent.click(option);

      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('AAPL');
      expect(symbolField()).toHaveValue('');
      expect(symbolField()).toHaveAccessibleDescription('✓ Apple Inc.');
      expect(liveRequests).toHaveLength(before); // the pick is step one; nothing fetched yet
      expect(screen.queryByTestId('summary-symbol')).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Get data' }));
      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
      expect(liveRequests.slice(before)).toEqual([AAPL_URL, AAPL_INSIGHTS_URL]);
    });

    it('finds share classes under the spelling the API uses (BRK.A, not the feed\'s BRK/A)', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await userEvent.type(screen.getByLabelText(/stock symbol/i), 'berkshire');

      const rows = within(await screen.findByRole('listbox')).getAllByRole('option');
      expect(rows.map((r) => within(r).getByText(/^BRK/).textContent)).toEqual(['BRK.A', 'BRK.B']);
    });

    it('offline: ranks the symbols with fixtures first among equal matches and badges them; online they are ordinary rows', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      const rowSymbols = async () =>
        within(await screen.findByRole('listbox'))
          .getAllByRole('option')
          .map((r) => r.querySelector('span')!.textContent);

      // "me" matches META and many other "ME…" tickers equally: online, plain length/alphabetical order.
      await userEvent.type(screen.getByLabelText(/stock symbol/i), 'me');
      expect((await rowSymbols()).slice(0, 3)).toEqual(['MEC', 'MED', 'MEI']);
      expect(screen.queryByText('offline')).not.toBeInTheDocument();

      await selectSource('local');
      await userEvent.clear(screen.getByLabelText(/stock symbol/i));
      await userEvent.type(screen.getByLabelText(/stock symbol/i), 'me');
      expect((await rowSymbols()).slice(0, 3)).toEqual(['META', 'MEC', 'MED']);
      const rows = within(screen.getByRole('listbox')).getAllByRole('option');
      expect(within(rows[0]).getByText('offline')).toBeInTheDocument();
      expect(within(rows[1]).queryByText('offline')).not.toBeInTheDocument();
    });

    it('live API 404: offers "did you mean" look-alikes from the directory; clicking one looks it up', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('AAP', 'api'); // Advance Auto Parts: in the directory, not served by the fake live API

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('"AAP" is not available from this data source.');
      expect(await within(alert).findByText(DID_YOU_MEAN_HINT)).toBeInTheDocument();
      const suggestions = within(alert).getByTestId('suggested-symbols');
      expect(within(suggestions).getByText('AAPL')).toBeInTheDocument();

      await userEvent.click(within(suggestions).getByText('AAPL'));
      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
    });

    it('offline 404 keeps listing the fixture symbols rather than directory look-alikes', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await lookup('AAP', 'local');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Try one of the available symbols:');
      expect(alert).not.toHaveTextContent(DID_YOU_MEAN_HINT);
    });

    it('the Patterns view shares the directory and the looked-up symbol', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await userEvent.click(screen.getByTestId('nav-patterns'));

      await userEvent.type(screen.getByTestId('pattern-symbol'), 'tesla');
      await userEvent.click(await screen.findByTestId('symbol-option-TSLA'));
      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('TSLA');
    });

    it('Get data waits for a selected symbol: typed text alone, even a ticker, does not enable it', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={directory} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      const getData = screen.getByRole('button', { name: 'Get data' });
      expect(getData).toBeDisabled();

      await userEvent.type(symbolField(), 'aapl');
      await screen.findByTestId('symbol-option-AAPL');
      expect(getData).toBeDisabled();
      expect(symbolField()).toHaveAccessibleDescription('Apple Inc. — press Enter to select');

      await userEvent.keyboard('{Enter}');
      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('AAPL');
      expect(getData).toBeEnabled();
    });

    it('a symbol clicked in a watchlist arrives selected (pill) and looked up', async () => {
      const local = createLocalWatchlistProvider(createMemoryWatchlistStore([{ id: 'w', name: 'Mine', symbols: ['META'] }]));
      render(
        <App
          sectorProviders={sectorProviders}
          symbolDirectory={directory}
          service={buildService()}
          lookupOptions={{ minLoadingMs: 0 }}
          watchlistProviders={{ local, api: local }}
        />,
      );
      await selectSource('local');
      await userEvent.click(screen.getByTestId('nav-watchlist'));
      // The list's META card (its day's figures come from the offline fixtures).
      await userEvent.click(await screen.findByRole('button', { name: /^#1 META, Meta Platforms, Inc\.:.* Look up META\.$/ }));

      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('META');
      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('META');
      expect(screen.getByRole('button', { name: 'Get data' })).toBeEnabled();
    });

    it('works without a directory: the symbol fields are plain text boxes', async () => {
      render(<App sectorProviders={sectorProviders} symbolDirectory={null} service={buildService()} lookupOptions={{ minLoadingMs: 0 }} />);
      await userEvent.type(screen.getByLabelText(/stock symbol/i), 'apple');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  describe('portfolio', () => {
    /** The sample portfolio on the (fake) portfolio API; nothing yet in the browser. */
    function renderWithPortfolio() {
      const api = createFakePortfolioApi({ portfolioId: portfolioSample.portfolioId, userId: 'alice', cash: portfolioSample.cash, lots: portfolioSample.lots });
      const portfolioProviders = {
        api: createLiveApiPortfolioProvider({ baseUrl: 'https://api.test/v1', timeoutMs: 100, userId: 'alice' }, { client: api.client }),
        local: createLocalPortfolioProvider(createMemoryPortfolioStore()),
      };
      render(
        <App
          sectorProviders={sectorProviders}
          symbolDirectory={directory}
          service={buildService()}
          lookupOptions={{ minLoadingMs: 0 }}
          portfolioProviders={portfolioProviders}
          today="2026-11-18"
        />,
      );
      return api;
    }

    it('is read from the server once its view opens, and values what the live API quotes', async () => {
      const api = renderWithPortfolio();
      expect(api.calls).toEqual([]); // nothing until the view is opened
      await userEvent.click(screen.getByTestId('nav-portfolio'));
      expect(screen.getByTestId('nav-portfolio')).toHaveAttribute('aria-current', 'page');
      const page = screen.getByRole('main', { name: 'Portfolio' });

      // AAPL is quoted by the fake live API ($343.83); META is unknown to it.
      const aapl = await within(page).findByTestId('holding-AAPL-USD');
      expect(await within(aapl).findByText('$6,876.60')).toBeInTheDocument();
      expect(await within(page).findByTestId('holding-unpriced-META')).toHaveTextContent('No quote: Symbol not found');
      expect(api.calls).toEqual(['GET https://api.test/v1/portfolio?userId=alice']);
    });

    it('switches to the browser’s own portfolio offline, and back', async () => {
      renderWithPortfolio();
      await userEvent.click(screen.getByTestId('nav-portfolio'));
      await screen.findByTestId('holding-AAPL-USD');

      await selectSource('local');
      expect(await screen.findByTestId('create-portfolio-form')).toBeInTheDocument();
      expect(screen.getByTestId('portfolio-source')).toHaveTextContent('Saved in this browser (offline mode).');

      await selectSource('api');
      expect(await screen.findByTestId('holding-AAPL-USD')).toBeInTheDocument();
    });

    it('looks a holding up in Analysis', async () => {
      renderWithPortfolio();
      await userEvent.click(screen.getByTestId('nav-portfolio'));
      await userEvent.click(await screen.findByRole('button', { name: 'Look up AAPL' }));
      expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
      expect(screen.getByTestId('nav-analysis')).toHaveAttribute('aria-current', 'page');
    });
  });
});
