import { AxiosError, type AxiosResponse } from 'axios';
import { render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import App, { type WatchlistProviderRegistry } from './App.tsx';
import { createLiveApiStockProvider, type HttpClient } from './data/providers/LiveApiStockProvider.ts';
import { createLiveApiWatchlistProvider } from './data/providers/LiveApiWatchlistProvider.ts';
import { createLocalStockProvider, type JsonLoader } from './data/providers/LocalStockProvider.ts';
import { createLocalSectorProvider } from './data/providers/LocalSectorProvider.ts';
import { createLocalWatchlistProvider } from './data/providers/LocalWatchlistProvider.ts';
import { createMemoryWatchlistStore } from './data/watchlistStore.ts';
import { createStockService } from './services/stockService.ts';
import { pickDate, pickUnit } from './test/calendar.ts';
import { createFakeWatchlistApi, type FakeWatchlistRecord } from './test/fakeWatchlistApi.ts';
import type { Watchlist } from './types/watchlist.ts';

/** The offline fixtures, bundled instead of fetched (same approach as App.test.tsx). */
const FIXTURES = import.meta.glob<unknown>('../public/data/*.json', { eager: true, import: 'default' });
const loadLocalJson: JsonLoader = async (path) => FIXTURES[`../public/${path}`] ?? null;

const liveRequests: string[] = [];
const fakeHttp: HttpClient = {
  get: async (url) => {
    liveRequests.push(url);
    const m = /\/stock\/([A-Z.]+)$/.exec(url);
    const data = m ? (FIXTURES[`../public/data/detail-${m[1]}.json`] ?? null) : null;
    if (data) return { data };
    throw new AxiosError('not found', undefined, undefined, undefined, { status: 404 } as AxiosResponse);
  },
};

const service = createStockService(
  {
    local: createLocalStockProvider(loadLocalJson),
    api: createLiveApiStockProvider({ baseUrl: 'https://api.test/v1', timeoutMs: 100 }, { client: fakeHttp }),
  },
  { formatLabel: (d) => d },
);

const seed: Watchlist = { id: 'seed', name: 'Seed list', symbols: ['GOOG', 'NFLX'] };

/** The watchlists offered, as their chips name them, in order. */
const listChips = () =>
  within(screen.getByRole('radiogroup', { name: 'Watchlist' }))
    .getAllByRole('radio')
    .map((chip) => chip.getAttribute('aria-label'));

/** The symbols of the watchlist shown, in order — whether each card is loaded, loading or unavailable. */
const shownSymbols = () =>
  within(screen.getByTestId('watchlist-symbols'))
    .getAllByRole('listitem')
    .map((item) => item.firstElementChild!.getAttribute('data-testid')!.replace(/^watch-(loading-)?/, ''));
let ids = 0;
const newId = () => `wl-${++ids}`;

interface Setup {
  /** Offline watchlists (this browser). */
  local?: Watchlist[];
  /** Online watchlists already on the server, keyed by id. */
  server?: Record<string, FakeWatchlistRecord>;
  /** Hook to break the fake API before the app first talks to it. */
  prepare?: (api: ReturnType<typeof createFakeWatchlistApi>) => void;
}

function renderApp({ local = [], server = {}, prepare }: Setup = {}) {
  const store = createMemoryWatchlistStore(local);
  const api = createFakeWatchlistApi(server);
  prepare?.(api);
  const watchlistProviders: WatchlistProviderRegistry = {
    local: createLocalWatchlistProvider(store, { newId }),
    api: createLiveApiWatchlistProvider(
      { baseUrl: 'https://api.test/v1', timeoutMs: 100, userId: 'alice' },
      { client: api.client },
    ),
  };
  // `today` pinned: the date pickers offer nothing after it, so tests must not depend on the clock.
  // No symbol directory: these tests are about navigation, and a plain text box keeps them free of network.
  render(
    <App
      sectorProviders={{ api: createLocalSectorProvider(loadLocalJson), local: createLocalSectorProvider(loadLocalJson) }}
      service={service}
      lookupOptions={{ minLoadingMs: 0 }}
      watchlistProviders={watchlistProviders}
      today="2026-10-28"
      symbolDirectory={null}
    />,
  );
  return { store, api };
}

const navTo = (label: 'Analysis' | 'Watchlist' | 'Patterns') =>
  userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: label }));

const offlineToggle = () => screen.getByRole('switch', { name: /offline mode/i });

beforeEach(() => {
  liveRequests.length = 0;
});

async function goOffline() {
  if (!(offlineToggle() as HTMLInputElement).checked) await userEvent.click(offlineToggle());
}

/** Waits for the Watchlist view to finish loading. */
const watchlistsLoaded = () => waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());

describe('App — header: views and the offline toggle', () => {
  it('opens on Top performers (with the lookup form), online, with the menu and the toggle in the header', () => {
    renderApp();
    expect(screen.getByRole('main', { name: 'Top performers' })).toContainElement(screen.getByTestId('lookup-form'));
    expect(screen.queryByRole('main', { name: 'Analysis' })).not.toBeInTheDocument();
    expect(screen.queryByRole('main', { name: 'Watchlist' })).not.toBeInTheDocument();

    const header = screen.getByTestId('app-header');
    const nav = within(header).getByRole('navigation', { name: 'Main' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Analysis', 'Watchlist', 'Portfolio', 'Patterns', 'Top performers']);
    expect(within(nav).getByRole('button', { name: 'Top performers' })).toHaveAttribute('aria-current', 'page');
    expect(within(header).getByRole('switch', { name: /offline mode/i })).not.toBeChecked();

    // The source is no longer chosen on the lookup form.
    expect(within(screen.getByTestId('lookup-form')).queryByRole('radio')).not.toBeInTheDocument();
  });

  it('the toggle drives stock lookups: offline uses the fixtures, online the live API', async () => {
    renderApp();
    await goOffline();
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL{enter}');
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
    expect(liveRequests).toHaveLength(0);

    await userEvent.click(offlineToggle());
    await userEvent.clear(screen.getByLabelText(/stock symbol/i));
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'META{enter}');
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('META');
    expect(liveRequests).toContain('https://api.test/v1/stock/META');
  });

  it('the Watchlist view shows only the watchlists — no lookup form, no results', async () => {
    renderApp({ local: [seed] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();

    const main = screen.getByRole('main', { name: 'Watchlist' });
    expect(within(main).getByRole('article', { name: 'Watchlist Seed list' })).toBeInTheDocument();
    expect(main).toHaveTextContent('Saved in this browser (offline mode).');
    expect(screen.queryByTestId('lookup-form')).not.toBeInTheDocument();
    expect(screen.queryByTestId('security-header')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Watchlist' })).toHaveAttribute('aria-current', 'page');

    await navTo('Analysis');
    expect(screen.getByTestId('lookup-form')).toBeInTheDocument();
    expect(screen.queryByRole('main', { name: 'Watchlist' })).not.toBeInTheDocument();
  });

  it('keeps lookup results while visiting the Watchlist view and back', async () => {
    renderApp();
    await goOffline();
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL{enter}');
    await screen.findByTestId('summary-symbol');

    await navTo('Watchlist');
    expect(screen.queryByTestId('summary-symbol')).not.toBeInTheDocument();
    await navTo('Analysis');
    expect(screen.getByTestId('summary-symbol')).toHaveTextContent('AAPL');
    expect(screen.getByLabelText(/stock symbol/i)).toHaveValue('AAPL');
  });

  it('clicking a watchlist symbol switches to Analysis and looks it up with the app-wide source', async () => {
    renderApp({ local: [seed] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(await screen.findByRole('button', { name: /^#2 NFLX, Netflix, Inc\.:.* Look up NFLX\.$/ }));

    expect(screen.getByRole('main', { name: 'Analysis' })).toBeInTheDocument();
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('NFLX');
    expect(screen.getByLabelText(/stock symbol/i)).toHaveValue('NFLX');
    expect(offlineToggle()).toBeChecked();
    expect(liveRequests).toHaveLength(0);
  });

  it('switching the toggle on the Watchlist view reloads the lists from the other source', async () => {
    renderApp({ local: [seed], server: { k1: { name: 'Server list', symbols: ['AAPL'] } } });
    await navTo('Watchlist');
    await watchlistsLoaded();
    expect(screen.getByRole('article', { name: 'Watchlist Server list' })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Watchlist' })).toHaveTextContent('Saved on the server.');

    await userEvent.click(offlineToggle());
    await watchlistsLoaded();
    expect(screen.getByRole('article', { name: 'Watchlist Seed list' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Watchlist Server list' })).not.toBeInTheDocument();
  });
});

describe('App — watchlists offline (this browser)', () => {
  it('invites a first watchlist, creates one through the dialog, shows it newest first and persists it', async () => {
    const { store } = renderApp();
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    expect(screen.getByText('Create your first watchlist')).toBeInTheDocument();

    await userEvent.click(screen.getByTestId('create-watchlist'));
    const dialog = screen.getByRole('dialog', { name: 'Create watchlist' });
    await userEvent.type(within(dialog).getByTestId('watchlist-name-input'), 'Big tech');
    await userEvent.type(within(dialog).getByTestId('watchlist-symbols-input'), 'aapl, meta');
    await userEvent.click(
      within(within(dialog).getByTestId('watchlist-suggestions')).getByRole('button', { name: 'TSLA' }),
    );
    await userEvent.click(within(dialog).getByTestId('save-watchlist'));
    await waitForElementToBeRemoved(dialog);

    // The new list is offered, and shown: its stocks as cards, in the order given.
    expect(listChips()).toEqual(['Big tech']);
    expect(screen.getByRole('article', { name: 'Watchlist Big tech' })).toBeInTheDocument();
    expect(shownSymbols()).toEqual(['AAPL', 'META', 'TSLA']);
    expect(store.load()).toEqual([
      { id: expect.stringMatching(/^wl-\d+$/), name: 'Big tech', symbols: ['AAPL', 'META', 'TSLA'] },
    ]);
  });

  it('deletes a watchlist through the store', async () => {
    const { store } = renderApp({ local: [seed] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(screen.getByRole('button', { name: 'Delete watchlist Seed list' }));
    await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument());
    expect(screen.getByText('Create your first watchlist')).toBeInTheDocument();
    expect(store.load()).toEqual([]);
  });

  it('keeps the list shown through Compare and back, and through a lookup and back', async () => {
    renderApp({ local: [seed, { id: 'two', name: 'Second', symbols: ['AAPL'] }] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(screen.getByRole('radio', { name: 'Second' }));

    await userEvent.click(screen.getByRole('button', { name: 'Compare Second' }));
    expect(screen.getByRole('main', { name: 'Compare Second' })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('compare-back'));
    expect(screen.getByRole('radio', { name: 'Second' })).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(await screen.findByRole('button', { name: /^#1 AAPL/ }));
    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
    await navTo('Watchlist');
    expect(screen.getByRole('radio', { name: 'Second' })).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('button', { name: /^#1 AAPL/ })).toHaveAttribute('aria-current', 'true');
  });

  it('compares all the watchlists at once — each symbol once — and comes back to them', async () => {
    renderApp({ local: [seed, { id: 'two', name: 'Second', symbols: ['AAPL', 'NFLX'] }] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(screen.getByRole('radio', { name: 'All watchlists' }));
    expect(shownSymbols()).toEqual(['GOOG', 'NFLX', 'AAPL']);

    await userEvent.click(screen.getByRole('button', { name: 'Compare All watchlists' }));
    expect(screen.getByRole('main', { name: 'Compare All watchlists' })).toBeInTheDocument();
    expect(screen.getByTestId('compare-caption')).toHaveTextContent('3 symbols: GOOG, NFLX, AAPL');
    await userEvent.click(screen.getByRole('button', { name: 'Compare' }));
    const grid = await screen.findByTestId('compare-grid');
    expect(within(grid).getAllByRole('article').map((card) => card.getAttribute('aria-label'))).toEqual([
      'Comparison for GOOG',
      'Comparison for NFLX',
      'Comparison for AAPL',
    ]);

    await userEvent.click(screen.getByTestId('compare-back'));
    expect(screen.getByRole('radio', { name: 'All watchlists' })).toHaveAttribute('aria-checked', 'true');
  });

  it('renames, reorders, removes and adds through the edit dialog and persists it', async () => {
    const { store } = renderApp({ local: [{ ...seed, symbols: ['GOOG', 'NFLX', 'TSLA'] }] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(screen.getByRole('button', { name: 'Edit watchlist Seed list' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit watchlist' });
    const name = within(dialog).getByTestId('edit-watchlist-name-input');
    await userEvent.clear(name);
    await userEvent.type(name, 'Streaming first');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move NFLX up' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove TSLA' }));
    await userEvent.type(within(dialog).getByTestId('edit-watchlist-add-input'), 'rblx{enter}');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add BRK.A' }));
    await userEvent.click(within(dialog).getByTestId('save-watchlist-edit'));
    await waitForElementToBeRemoved(dialog);

    expect(screen.getByRole('article', { name: 'Watchlist Streaming first' })).toBeInTheDocument();
    expect(shownSymbols()).toEqual(['NFLX', 'GOOG', 'RBLX', 'BRK.A']);
    expect(store.load()).toEqual([{ ...seed, name: 'Streaming first', symbols: ['NFLX', 'GOOG', 'RBLX', 'BRK.A'] }]);
  });
});

describe('App — watchlists online (watchlist API)', () => {
  it('loads the lists with GET /user/{userId}/watchlists, then GET /watchlist/{id} for each', async () => {
    const { api } = renderApp({
      server: { k1: { name: 'One', symbols: ['AAPL'] }, k2: { name: 'Two', symbols: ['NOPE'] } },
    });
    await navTo('Watchlist');
    await watchlistsLoaded();
    expect(listChips()).toEqual(['All watchlists', 'One', 'Two']);
    expect(screen.getByRole('article', { name: 'Watchlist One' })).toBeInTheDocument(); // the first is shown
    expect(api.calls).toEqual([
      'GET https://api.test/v1/user/alice/watchlists',
      'GET https://api.test/v1/watchlist/k1',
      'GET https://api.test/v1/watchlist/k2',
    ]);
  });

  it('creates with POST /watchlist and shows the list under the server id', async () => {
    const { api } = renderApp();
    await navTo('Watchlist');
    await watchlistsLoaded();

    await userEvent.click(screen.getByTestId('create-watchlist'));
    const dialog = screen.getByRole('dialog', { name: 'Create watchlist' });
    await userEvent.type(within(dialog).getByTestId('watchlist-name-input'), 'Tech');
    await userEvent.type(within(dialog).getByTestId('watchlist-symbols-input'), 'aapl, msft');
    await userEvent.click(within(dialog).getByTestId('save-watchlist'));
    await waitForElementToBeRemoved(dialog);

    expect(api.calls.at(-1)).toBe(
      'POST https://api.test/v1/watchlist {"userId":"alice","watchListName":"Tech","symbols":["AAPL","MSFT"]}',
    );
    expect(api.db['srv-1']).toEqual({ name: 'Tech', symbols: ['AAPL', 'MSFT'] });
    expect(screen.getByTestId('watchlist-srv-1')).toHaveTextContent('Tech');
  });

  it('edits with PUT /watchlist and deletes with DELETE /watchlist/{id}', async () => {
    const { api } = renderApp({ server: { k1: { name: 'One', symbols: ['AAPL', 'NOPE'] } } });
    await navTo('Watchlist');
    await watchlistsLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'Edit watchlist One' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit watchlist' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move NOPE up' }));
    await userEvent.click(within(dialog).getByTestId('save-watchlist-edit'));
    await waitForElementToBeRemoved(dialog);
    expect(api.calls.at(-1)).toBe(
      'PUT https://api.test/v1/watchlist {"watchListId":"k1","watchListName":"One","symbols":["NOPE","AAPL"]}',
    );
    expect(within(screen.getByTestId('watchlist-k1')).getByTestId('watchlist-symbols')).toBeInTheDocument();
    expect(shownSymbols()).toEqual(['NOPE', 'AAPL']);

    await userEvent.click(screen.getByRole('button', { name: 'Delete watchlist One' }));
    await waitFor(() => expect(screen.queryByRole('article')).not.toBeInTheDocument());
    expect(api.calls.at(-1)).toBe('DELETE https://api.test/v1/watchlist/k1');
    expect(api.db.k1).toBeUndefined();
  });

  it('keeps the dialog open with the API error when a save fails', async () => {
    const { api } = renderApp();
    api.client.post = async () => {
      throw new AxiosError('down', undefined, undefined, undefined, { status: 503 } as AxiosResponse);
    };
    await navTo('Watchlist');
    await watchlistsLoaded();

    await userEvent.click(screen.getByTestId('create-watchlist'));
    const dialog = screen.getByRole('dialog', { name: 'Create watchlist' });
    await userEvent.type(within(dialog).getByTestId('watchlist-name-input'), 'Tech');
    await userEvent.type(within(dialog).getByTestId('watchlist-symbols-input'), 'aapl');
    await userEvent.click(within(dialog).getByTestId('save-watchlist'));

    expect(await within(dialog).findByTestId('watchlist-save-error')).toHaveTextContent('HTTP 503');
    expect(screen.getByRole('dialog', { name: 'Create watchlist' })).toBeInTheDocument();
  });

  it('reports an unreachable API on the Watchlist view instead of an empty list', async () => {
    renderApp({
      server: { k1: { name: 'One', symbols: ['AAPL'] } },
      prepare: (api) => {
        api.client.get = async () => {
          throw Object.assign(new AxiosError('refused'), { code: 'ECONNREFUSED' });
        };
      },
    });
    await navTo('Watchlist');
    await watchlistsLoaded();
    expect(screen.getByRole('alert')).toHaveTextContent('Live API unreachable');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });
});

describe('App — compare view', () => {
  it('opens from a card, keeps Watchlist selected in the menu, compares with the app-wide source, and goes back', async () => {
    renderApp({ local: [{ id: 'w1', name: 'Big tech', symbols: ['AAPL', 'GOOG', 'MSFT'] }] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'Compare Big tech' }));
    const main = screen.getByRole('main', { name: 'Compare Big tech' });
    expect(screen.queryByRole('main', { name: 'Watchlist' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Watchlist' })).toHaveAttribute('aria-current', 'page');

    await userEvent.click(within(main).getByRole('radio', { name: 'Week' }));
    await userEvent.click(within(main).getByRole('button', { name: 'Compare' }));

    const grid = await screen.findByTestId('compare-grid');
    const cards = within(grid).getAllByRole('article');
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Comparison for AAPL',
      'Comparison for GOOG',
      'Comparison for MSFT',
    ]);
    // Offline fixtures: AAPL and GOOG resolve; MSFT has no fixture and says so in its own card.
    expect(within(cards[0]).getByTestId('summary-high')).toHaveTextContent('$351.73');
    expect(within(cards[0]).getByTestId('compare-window')).toHaveTextContent('Past Week');
    expect(within(cards[0]).getByRole('img', { name: /^Price Trend — Past Week/ })).toBeInTheDocument();
    expect(within(cards[0]).getByTestId('summary-tiles')).toBeInTheDocument();
    expect(cards[0]).toHaveTextContent('Apple');
    expect(within(cards[1]).getByTestId('summary-price')).toBeInTheDocument();
    expect(within(cards[2]).getByRole('alert')).toHaveTextContent('Symbol not found');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(liveRequests).toHaveLength(0);

    await userEvent.click(screen.getByTestId('compare-back'));
    expect(screen.getByRole('main', { name: 'Watchlist' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Watchlist Big tech' })).toBeInTheDocument();
  });

  it('the menu items still work from the compare view', async () => {
    renderApp({ local: [{ id: 'w1', name: 'Big tech', symbols: ['AAPL'] }] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(screen.getByRole('button', { name: 'Compare Big tech' }));

    await navTo('Analysis');
    expect(screen.getByRole('main', { name: 'Analysis' })).toBeInTheDocument();
    await navTo('Watchlist');
    expect(screen.getByRole('main', { name: 'Watchlist' })).toBeInTheDocument();
  });

  it('falls back to the watchlists when the compared list is not in the other source', async () => {
    renderApp({ local: [{ id: 'w1', name: 'Big tech', symbols: ['AAPL'] }] });
    await goOffline();
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(screen.getByRole('button', { name: 'Compare Big tech' }));
    expect(screen.getByRole('main', { name: 'Compare Big tech' })).toBeInTheDocument();

    await userEvent.click(offlineToggle()); // online: the server has no such list
    await watchlistsLoaded();
    expect(screen.queryByRole('main', { name: /compare/i })).not.toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Watchlist' })).toBeInTheDocument();

    // The fallback is for good: the list coming back (offline again) does not reopen the comparison.
    await userEvent.click(offlineToggle());
    await watchlistsLoaded();
    expect(screen.getByRole('button', { name: 'Compare Big tech' })).toBeInTheDocument();
    expect(screen.queryByRole('main', { name: /compare/i })).not.toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Watchlist' })).toBeInTheDocument();
  });

  it('compares with whatever the Offline mode switch says at the time, even for a list that lives online', async () => {
    // The same list exists in both sources, so switching keeps the compare view open.
    renderApp({
      local: [{ id: 'k1', name: 'Both', symbols: ['AAPL'] }],
      server: { k1: { name: 'Both', symbols: ['AAPL'] } },
    });
    await navTo('Watchlist');
    await watchlistsLoaded();
    await userEvent.click(screen.getByRole('button', { name: 'Compare Both' }));

    // Online: the live stock API serves /stock and /historic.
    await userEvent.click(screen.getByRole('radio', { name: 'Week' }));
    await userEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByTestId('compare-grid');
    expect(liveRequests).toContain('https://api.test/v1/stock/AAPL/historic?period=WEEK');

    // Offline: the results vanish with the switch, and a new Compare is served by the fixtures only.
    await userEvent.click(offlineToggle());
    await watchlistsLoaded();
    expect(screen.getByRole('main', { name: 'Compare Both' })).toBeInTheDocument();
    expect(screen.queryByTestId('compare-grid')).not.toBeInTheDocument();
    liveRequests.length = 0;
    await userEvent.click(screen.getByRole('radio', { name: 'Week' }));
    await userEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await screen.findByTestId('compare-grid');
    expect(liveRequests).toEqual([]);
    expect(within(screen.getByTestId('compare-AAPL')).getByTestId('summary-high')).toHaveTextContent('$351.73');
  });
});

describe('App — patterns view', () => {
  const pickPatternDate = (slot: number, date: string) => pickDate(date, `pattern-date-${slot}`);

  it('opens from the menu, starts from the symbol looked up on Analysis, and never touches the watchlist API', async () => {
    const { api } = renderApp();
    await goOffline();
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'goog{enter}');
    await screen.findByTestId('summary-symbol');

    await navTo('Patterns');
    const main = screen.getByRole('main', { name: 'Patterns' });
    expect(screen.getByRole('button', { name: 'Patterns' })).toHaveAttribute('aria-current', 'page');
    expect(within(main).getByLabelText(/stock symbol/i)).toHaveValue('GOOG');
    expect(within(main).getAllByRole('textbox', { name: /^date \d/i })).toHaveLength(4);
    expect(screen.queryByRole('main', { name: 'Analysis' })).not.toBeInTheDocument();
    expect(api.calls).toEqual([]);

    // The Analysis results are still there on the way back.
    await navTo('Analysis');
    expect(screen.getByTestId('summary-symbol')).toHaveTextContent('GOOG');
  });

  it('offline: overlays captured and synthetic weeks of one symbol, Monday to Friday', async () => {
    renderApp();
    await goOffline();
    await navTo('Patterns');
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL');
    await userEvent.click(screen.getByRole('radio', { name: 'Week' }));
    await pickPatternDate(1, '2025-10-06'); // the week ending Fri 2025-10-10: captured
    await pickPatternDate(2, '2026-01-26'); // the week ending Fri 2026-01-30: synthetic (the capture is anchored on Mon 02-02)
    await pickPatternDate(4, '2025-06-09'); // synthetic
    await userEvent.click(screen.getByRole('button', { name: 'Find patterns' }));

    const results = await screen.findByTestId('pattern-results');
    expect(screen.getByTestId('pattern-symbol-caption')).toHaveTextContent('AAPL · Apple');
    expect(within(results).getByTestId('pattern-title')).toHaveTextContent('Price Patterns — Past Week by day of the week');
    const legend = within(results).getAllByRole('listitem');
    expect(legend).toHaveLength(3);
    expect(legend[0]).toHaveTextContent('Date 1 · Week of 2025-10-06');
    expect(legend[0]).toHaveTextContent('2025-10-06 → 2025-10-10');
    expect(within(legend[0]).queryByTestId('synthetic-badge')).not.toBeInTheDocument();
    expect(legend[1]).toHaveTextContent('2026-01-26 → 2026-01-30');
    expect(within(legend[1]).getByTestId('synthetic-badge')).toBeInTheDocument();
    expect(legend[2]).toHaveTextContent('Date 3 · Week of 2025-06-09');
    expect(legend[2]).toHaveTextContent('2025-06-09 → 2025-06-13');
    expect(within(legend[2]).getByTestId('synthetic-badge')).toBeInTheDocument();

    expect(screen.getAllByTestId('pattern-line')).toHaveLength(3);
    expect(screen.getAllByTestId('pattern-x-tick').map((t) => t.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    expect(liveRequests).toHaveLength(0);
  });

  it('offline: a month is picked from a grid of months and plotted by day of the month', async () => {
    renderApp();
    await goOffline();
    await navTo('Patterns');
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL');
    await userEvent.click(screen.getByRole('radio', { name: 'Month' }));
    await pickUnit('2025-09-01', 'pattern-date-1');
    await pickUnit('2025-10-01', 'pattern-date-2');
    expect(screen.getByRole('textbox', { name: /^date 1/i })).toHaveValue('Sep 2025');
    await userEvent.click(screen.getByRole('button', { name: 'Find patterns' }));

    const results = await screen.findByTestId('pattern-results');
    expect(within(results).getByTestId('pattern-title')).toHaveTextContent('Price Patterns — Past Month by day of the month');
    const legend = within(results).getAllByRole('listitem');
    expect(legend[0]).toHaveTextContent('Date 1 · Sep 2025');
    expect(legend[0]).toHaveTextContent('2025-09-01 → 2025-09-30'); // clipped to the month, not the API's "a month back from the 30th"
    expect(legend[1]).toHaveTextContent('2025-10-01 → 2025-10-31');
    expect(screen.getAllByTestId('pattern-x-tick').map((t) => t.textContent)).toEqual(['1', '8', '15', '22', '29']);
  });

  it('online: asks the live API for every date with its referenceDate, each failing on its own', async () => {
    renderApp();
    await navTo('Patterns');
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL');
    await pickPatternDate(1, '2025-10-10');
    await pickPatternDate(2, '2026-02-02');
    await userEvent.click(screen.getByRole('button', { name: 'Find patterns' }));

    const results = await screen.findByTestId('pattern-results');
    expect(liveRequests).toEqual([
      'https://api.test/v1/stock/AAPL',
      'https://api.test/v1/stock/AAPL/historic?period=DAY&referenceDate=2025-10-10',
      'https://api.test/v1/stock/AAPL/historic?period=DAY&referenceDate=2026-02-02',
    ]);
    // The fake live API serves /stock only, so each date reports its own failure in the legend.
    expect(within(results).getAllByTestId('pattern-legend-error')).toHaveLength(2);
    expect(screen.queryByTestId('pattern-chart')).not.toBeInTheDocument();
  });

  it('flipping the Offline mode switch drops loaded patterns, as it does elsewhere', async () => {
    renderApp();
    await goOffline();
    await navTo('Patterns');
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL');
    await pickPatternDate(1, '2025-10-10');
    await userEvent.click(screen.getByRole('button', { name: 'Find patterns' }));
    await screen.findByTestId('pattern-results');

    await userEvent.click(offlineToggle());
    expect(screen.queryByTestId('pattern-results')).not.toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Patterns' })).toBeInTheDocument();
  });
});
