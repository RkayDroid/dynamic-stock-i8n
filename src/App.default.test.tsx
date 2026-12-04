import axios, { AxiosError, type AxiosResponse } from 'axios';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import detailGoog from '../public/data/detail-GOOG.json';
import insightsGoog from '../public/data/insights-GOOG.json';
import detailAapl from '../public/data/detail-AAPL.json';
import historicAaplMonth from '../public/data/historic-AAPL-MONTH.json';
import stocks from '../public/data/stocks.json';
import sectors from '../public/data/sector.json';
import technology from '../public/data/sector-technology-today-mid-large.json';
import technologyLastYearLarge from '../public/data/sector-technology-last-year-large.json';

/** Only the transport is replaced; axios' error helpers stay real so 404 handling is exercised. */
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return { ...actual, default: { ...actual.default, get: vi.fn() } };
});

/**
 * The live base URL the default wiring must pick up from the environment. Stubbed, so the tests
 * do not depend on whatever a developer's `.env.local` says (Vite loads it in test mode too).
 */
const LIVE_BASE = 'https://api.test/v1';

/** The symbol directory every symbol field fetches (once) when first focused, whatever the source. */
const DIRECTORY_URL = '/data/stocks.json';
const json = (data: unknown) => ({ data, headers: { 'content-type': 'application/json' } });
/** Mock responses for the given URLs; anything else is an unexpected request. */
const serve = (routes: Record<string, unknown>) =>
  vi.mocked(axios.get).mockImplementation(async (url: string) => {
    if (url in routes) return json(routes[url]);
    throw new Error(`unexpected request: ${url}`);
  });
/** Every URL requested so far, in order. */
const allRequested = () => vi.mocked(axios.get).mock.calls.map((c) => String(c[0]));
/**
 * The top performers' requests (live `/sector…`, offline `data/sector…`): the Analysis view asks for
 * them as soon as it shows, whatever is looked up.
 */
const isSectorUrl = (url: string) => /\/sector(\/|$)|\/data\/sector[-.]/.test(url);
/** The stock data URLs requested so far: without the directory's and the top performers'. */
const requested = () => allRequested().filter((url) => url !== DIRECTORY_URL && !isSectorUrl(url));
const directoryRequests = () => allRequested().filter((url) => url === DIRECTORY_URL).length;

beforeEach(() => vi.stubEnv('VITE_LIVE_API_BASE_URL', LIVE_BASE));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/**
 * Exercises App's real default wiring (offline JSON provider over HTTP + live API provider
 * configured from the environment), with only the network layer replaced.
 */
describe('App (default service wiring)', () => {
  it('fetches public/data/detail-*.json over HTTP for the local source', async () => {
    serve({ '/data/detail-GOOG.json': detailGoog, '/data/insights-GOOG.json': insightsGoog, [DIRECTORY_URL]: stocks });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);

    await userEvent.click(screen.getByRole('switch', { name: /offline mode/i }));
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'goog');
    await screen.findByTestId('symbol-option-GOOG'); // the directory has arrived
    await userEvent.keyboard('{Enter}{Enter}'); // select, then get data

    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('GOOG');
    expect(screen.getByTestId('detail-company')).toHaveTextContent('Alphabet');
    // Details and the offline (mock) insights, side by side.
    expect(requested()).toEqual(['/data/detail-GOOG.json', '/data/insights-GOOG.json']);
    expect(axios.get).toHaveBeenCalledWith('/data/detail-GOOG.json', expect.anything());
    expect(await screen.findByTestId('insights-rating')).toHaveTextContent('Strong Buy');
    expect(screen.getByTestId('insights-mock-mark')).toBeInTheDocument();
  });

  it('fetches public/data/stocks.json once, on first focus of a symbol field, and suggests from it', async () => {
    serve({ [DIRECTORY_URL]: stocks });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);
    expect(directoryRequests()).toBe(0);

    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'netfl');
    expect(await screen.findByTestId('symbol-option-NFLX')).toHaveTextContent('Netflix Inc.');
    expect(directoryRequests()).toBe(1);
    expect(axios.get).toHaveBeenCalledWith(DIRECTORY_URL, expect.anything());

    // The Patterns field shares the loaded directory: no second request.
    await userEvent.click(screen.getByTestId('nav-patterns'));
    await userEvent.type(screen.getByTestId('pattern-symbol'), 'x');
    expect(directoryRequests()).toBe(1);
  });

  it('reports a missing fixture as "not found" with the offline symbols as suggestions', async () => {
    vi.mocked(axios.get).mockRejectedValue(
      new AxiosError('nf', undefined, undefined, undefined, { status: 404 } as AxiosResponse),
    );
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);

    await userEvent.click(screen.getByRole('switch', { name: /offline mode/i }));
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'msft{enter}');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Symbol not found');
    expect(alert).toHaveTextContent('AAPLBRK.AGOOGMETANFLXRBLXTSLA');
  });

  it('calls the live API base URL configured in the environment for the API source', async () => {
    vi.mocked(axios.get).mockRejectedValue(Object.assign(new Error('ECONNREFUSED'), { isAxiosError: true }));
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);

    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL{enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Live API unreachable');
    expect(requested()).toEqual([`${LIVE_BASE}/stock/AAPL`, `${LIVE_BASE}/stock/AAPL/insights`]);
  });

  it('still works as a plain lookup when the symbol directory cannot be fetched', async () => {
    vi.mocked(axios.get).mockImplementation(async (url: string) => {
      if (url === `${LIVE_BASE}/stock/AAPL`) return json(detailAapl);
      throw new AxiosError('nf', undefined, undefined, undefined, { status: 404 } as AxiosResponse);
    });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);

    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL{enter}');

    expect(await screen.findByTestId('summary-symbol')).toHaveTextContent('AAPL');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('Fetch calls the live historic endpoint on the configured host when the Live API source is selected', async () => {
    const base = LIVE_BASE;
    serve({
      [`${base}/stock/AAPL`]: detailAapl,
      [`${base}/stock/AAPL/historic?period=MONTH`]: historicAaplMonth,
      [DIRECTORY_URL]: stocks,
    });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);

    // Online is the default; nothing offline is touched.
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL');
    await screen.findByTestId('symbol-option-AAPL');
    await userEvent.keyboard('{Enter}{Enter}'); // select, then get data
    await screen.findByTestId('summary-symbol');
    await userEvent.click(screen.getByRole('radio', { name: 'Month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Performance' }));

    expect(await screen.findByTestId('summary-tiles')).toBeInTheDocument();
    expect(screen.getByTestId('summary-high')).toHaveTextContent('$351.73');
    expect(screen.getByTestId('summary-low')).toHaveTextContent('$325.81');
    expect(screen.getAllByRole('row')).toHaveLength(23); // header + 22 daily candles
    expect(requested()).toEqual([
      `${base}/stock/AAPL`,
      `${base}/stock/AAPL/insights`,
      `${base}/stock/AAPL/historic?period=MONTH`,
    ]);
    // Nothing offline is touched — the directory is not stock data, it is the same for both sources.
    expect(requested().some((url) => url.includes('/data/'))).toBe(false);
  });

  it('asks the live API for the sectors and the default sector’s top performers (today, mid & large caps), once each', async () => {
    const routes: Record<string, unknown> = {
      [`${LIVE_BASE}/sector`]: sectors,
      [`${LIVE_BASE}/sector/technology/top-performers?period=today&market=mid-large`]: technology,
    };
    vi.mocked(axios.get).mockImplementation(async (url: string) => {
      if (url in routes) return json(routes[url]);
      throw new AxiosError('nf', undefined, undefined, undefined, { status: 404 } as AxiosResponse);
    });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);

    expect(await screen.findByTestId('performer-TENB')).toBeInTheDocument();
    expect(allRequested()).toEqual([`${LIVE_BASE}/sector`, `${LIVE_BASE}/sector/technology/top-performers?period=today&market=mid-large`]);

    // Away and back: the cached ranking is reused (the server said when it refreshes).
    await userEvent.click(screen.getByTestId('sector-energy'));
    expect(await screen.findByTestId('top-performers-note')).toHaveTextContent(
      'No top performers for Energy today among mid & large caps from the live API.',
    );
    await userEvent.click(screen.getByTestId('sector-technology'));
    expect(await screen.findByTestId('performer-TENB')).toBeInTheDocument();
    expect(allRequested().filter((url) => url.includes('/technology/top-performers'))).toHaveLength(1);
  });

  it('asks the live API for the period and market picked, and reuses each ranking', async () => {
    const base = `${LIVE_BASE}/sector/technology/top-performers`;
    const routes: Record<string, unknown> = {
      [`${LIVE_BASE}/sector`]: sectors,
      [`${base}?period=today&market=mid-large`]: technology,
      [`${base}?period=last-year&market=large`]: technologyLastYearLarge,
    };
    vi.mocked(axios.get).mockImplementation(async (url: string) => {
      if (url in routes) return json(routes[url]);
      throw new AxiosError('nf', undefined, undefined, undefined, { status: 404 } as AxiosResponse);
    });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);
    expect(await screen.findByTestId('performer-TENB')).toBeInTheDocument();

    await userEvent.click(screen.getByTestId('period-last-year'));
    expect(await screen.findByTestId('top-performers-note')).toHaveTextContent(
      'No top performers for Technology over the past year among mid & large caps from the live API.',
    );
    await userEvent.click(screen.getByTestId('market-large'));
    expect(await screen.findByTestId('performer-YZOFF')).toBeInTheDocument();

    await userEvent.click(screen.getByTestId('period-today'));
    await userEvent.click(screen.getByTestId('market-mid-large'));
    expect(await screen.findByTestId('performer-TENB')).toBeInTheDocument();
    expect(allRequested().filter((url) => url.startsWith(base))).toEqual([
      `${base}?period=today&market=mid-large`,
      `${base}?period=last-year&market=mid-large`,
      `${base}?period=last-year&market=large`,
      `${base}?period=today&market=large`,
    ]);
  });

  it('reads the sectors and rankings from public/data offline', async () => {
    serve({ '/data/sector.json': sectors, '/data/sector-technology-today-mid-large.json': technology });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);
    await userEvent.click(screen.getByRole('switch', { name: /offline mode/i }));

    expect(await screen.findByTestId('performer-OKTA')).toBeInTheDocument();
    expect(allRequested().filter((url) => url.startsWith('/data/'))).toEqual([
      '/data/sector.json',
      '/data/sector-technology-today-mid-large.json',
    ]);
  });

  it('asks the portfolio API for the user’s portfolio when the Portfolio view opens, and offers to start one on a 404', async () => {
    // No portfolio yet (404) — and nothing else served either.
    vi.mocked(axios.get).mockImplementation(async () => {
      throw new AxiosError('nf', undefined, undefined, undefined, { status: 404 } as AxiosResponse);
    });
    render(<App lookupOptions={{ minLoadingMs: 0 }} />);
    await userEvent.click(screen.getByTestId('nav-portfolio'));
    expect(await screen.findByTestId('create-portfolio-form')).toBeInTheDocument();
    expect(allRequested()).toContain(`${LIVE_BASE}/portfolio?userId=anonymous`);
  });
});
