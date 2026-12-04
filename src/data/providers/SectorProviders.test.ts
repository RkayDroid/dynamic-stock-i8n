import { AxiosError, type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import sectorJson from '../../../public/data/sector.json';
import technologyJson from '../../../public/data/sector-technology-today-mid-large.json';
import { buildSectorsUrl, buildTopPerformersUrl, createLiveApiSectorProvider } from './LiveApiSectorProvider.ts';
import type { HttpClient } from './LiveApiStockProvider.ts';
import { createLocalSectorProvider, localTopPerformersPath, LOCAL_SECTORS_PATH } from './LocalSectorProvider.ts';
import type { JsonLoader } from './LocalStockProvider.ts';
import {
  createCachingSectorProvider,
  DEFAULT_RANKING_TTL_MS,
  MIN_RANKING_TTL_MS,
  SectorNotFoundError,
  type SectorProvider,
} from './SectorProvider.ts';
import { LiveApiError } from './StockProvider.ts';
import { DEFAULT_TOP_PERFORMERS_QUERY, type SectorTopPerformers, type TopPerformersQuery } from '../../types/sector.ts';

const TODAY = DEFAULT_TOP_PERFORMERS_QUERY; // today, mid-large: what the sample answers
const LAST_YEAR_LARGE: TopPerformersQuery = { period: 'last-year', market: 'large' };

const config = { baseUrl: 'https://api.test/v1/', timeoutMs: 1234, apiKey: 'k' };

function axiosErr(init: { status?: number; code?: string }): AxiosError {
  const err = new AxiosError('boom', init.code);
  if (init.status !== undefined) err.response = { status: init.status } as AxiosResponse;
  return err;
}

function fakeClient(impl: (url: string) => unknown) {
  const get = vi.fn<(url: string, config?: AxiosRequestConfig) => Promise<{ data: unknown }>>(async (url) => ({ data: await impl(url) }));
  const client: HttpClient = { get };
  return { client, get };
}

describe('LiveApiSectorProvider', () => {
  it('builds the two urls, encoding the key and always sending period and market', () => {
    expect(buildSectorsUrl('https://api.test/v1//')).toBe('https://api.test/v1/sector');
    expect(buildTopPerformersUrl('https://api.test/v1', 'real-estate', TODAY)).toBe(
      'https://api.test/v1/sector/real-estate/top-performers?period=today&market=mid-large',
    );
    expect(buildTopPerformersUrl('https://api.test/v1', 'a b', LAST_YEAR_LARGE)).toBe(
      'https://api.test/v1/sector/a%20b/top-performers?period=last-year&market=large',
    );
  });

  it('gets and parses both endpoints, with the key and timeout', async () => {
    const { client, get } = fakeClient((url) => (url.endsWith('/sector') ? sectorJson : technologyJson));
    const provider = createLiveApiSectorProvider(config, { client });

    expect(await provider.getSectors()).toHaveLength(11);
    expect((await provider.getTopPerformers('technology', TODAY)).performers).toHaveLength(10);
    expect(get).toHaveBeenCalledWith('https://api.test/v1/sector', {
      headers: { Accept: 'application/json', Authorization: 'Bearer k' },
      timeout: 1234,
    });
    expect(get).toHaveBeenLastCalledWith('https://api.test/v1/sector/technology/top-performers?period=today&market=mid-large', expect.anything());
  });

  it('reads a 404 on a ranking as "no such sector", not "no such symbol"', async () => {
    const { client } = fakeClient(() => {
      throw axiosErr({ status: 404 });
    });
    const provider = createLiveApiSectorProvider(config, { client });
    const err = await provider.getTopPerformers('energy', LAST_YEAR_LARGE).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SectorNotFoundError);
    expect((err as SectorNotFoundError).sectorKey).toBe('energy');
    expect((err as SectorNotFoundError).query).toEqual(LAST_YEAR_LARGE);
    expect((err as Error).message).toBe('No top performers for sector "energy" (period last-year, market large) in the live API.');
    // A missing sector list is a broken API, not a missing sector.
    await expect(provider.getSectors()).rejects.toMatchObject({ name: 'LiveApiError', kind: 'http', status: 404 });
  });

  it('maps timeouts, other statuses and off-contract bodies like the stock API', async () => {
    const timeout = createLiveApiSectorProvider(config, { client: fakeClient(() => { throw axiosErr({ code: 'ECONNABORTED' }); }).client });
    await expect(timeout.getSectors()).rejects.toMatchObject({ kind: 'timeout' });

    const server = createLiveApiSectorProvider(config, { client: fakeClient(() => { throw axiosErr({ status: 503 }); }).client });
    await expect(server.getTopPerformers('technology', TODAY)).rejects.toMatchObject({ kind: 'http', status: 503 });

    const wrong = createLiveApiSectorProvider(config, { client: fakeClient(() => technologyJson).client });
    const err = await wrong.getTopPerformers('energy', TODAY).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LiveApiError);
    expect((err as LiveApiError).kind).toBe('malformed');
    expect((err as LiveApiError).message).toMatch(/top performers response for sector energy \(today, mid-large\)/);
  });

  it('reads an answer for another period or market than asked for as off-contract', async () => {
    const provider = createLiveApiSectorProvider(config, { client: fakeClient(() => technologyJson).client });
    const err = await provider.getTopPerformers('technology', LAST_YEAR_LARGE).catch((e: unknown) => e);
    expect(err).toMatchObject({ name: 'LiveApiError', kind: 'malformed' });
    expect((err as Error).message).toMatch(/period "today", not "last-year"/);
  });
});

describe('LocalSectorProvider', () => {
  const files: Record<string, unknown> = { 'data/sector.json': sectorJson, 'data/sector-technology-today-mid-large.json': technologyJson };
  const load: JsonLoader = async (path) => files[path] ?? null;

  it('reads data/sector.json and data/sector-{key}-{period}-{market}.json', async () => {
    expect(LOCAL_SECTORS_PATH).toBe('data/sector.json');
    expect(localTopPerformersPath('real-estate', LAST_YEAR_LARGE)).toBe('data/sector-real-estate-last-year-large.json');
    const provider = createLocalSectorProvider(load);
    expect(await provider.getSectors()).toHaveLength(11);
    expect((await provider.getTopPerformers('technology', TODAY)).sector.name).toBe('Technology');
  });

  it('has no ranking offline for a sector, period or market without a file', async () => {
    const provider = createLocalSectorProvider(load);
    const err = await provider.getTopPerformers('energy', TODAY).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SectorNotFoundError);
    expect((err as Error).message).toBe('No top performers for sector "energy" (period today, market mid-large) in the offline data.');
    await expect(provider.getTopPerformers('technology', LAST_YEAR_LARGE)).rejects.toBeInstanceOf(SectorNotFoundError);
  });

  it('names the file when it is missing or malformed', async () => {
    await expect(createLocalSectorProvider(async () => null).getSectors()).rejects.toThrow('The offline file data/sector.json is missing.');
    await expect(createLocalSectorProvider(async () => ({ nope: 1 })).getSectors()).rejects.toThrow(
      /data\/sector\.json is malformed: "sectors" is not an array/,
    );
  });
});

describe('createCachingSectorProvider', () => {
  const ranking = (nextRefreshAt?: string): SectorTopPerformers => ({
    sector: { key: 'technology', name: 'Technology' },
    rankedBy: 'changePercent',
    performers: [],
    ...(nextRefreshAt ? { nextRefreshAt } : {}),
  });

  function setup(nextRefreshAt?: string) {
    let clock = Date.parse('2026-11-17T01:30:00Z');
    const inner = {
      getSectors: vi.fn<SectorProvider['getSectors']>(async () => [{ key: 'technology', name: 'Technology' }]),
      getTopPerformers: vi.fn<SectorProvider['getTopPerformers']>(async () => ranking(nextRefreshAt)),
    };
    const provider = createCachingSectorProvider(inner, { now: () => clock });
    return { inner, provider, advance: (ms: number) => (clock += ms) };
  }

  it('asks for the sector list once', async () => {
    const { inner, provider } = setup();
    await Promise.all([provider.getSectors(), provider.getSectors()]);
    await provider.getSectors();
    expect(inner.getSectors).toHaveBeenCalledTimes(1);
  });

  it('reuses a ranking until the server’s next refresh, per sector, period and market', async () => {
    const { inner, provider, advance } = setup('2026-11-17T02:00:00Z');
    await provider.getTopPerformers('technology', TODAY);
    advance(20 * 60 * 1000); // 01:50
    await provider.getTopPerformers('technology', { ...TODAY });
    await provider.getTopPerformers('energy', TODAY);
    await provider.getTopPerformers('technology', LAST_YEAR_LARGE);
    await provider.getTopPerformers('technology', { period: 'today', market: 'large' });
    await provider.getTopPerformers('technology', LAST_YEAR_LARGE);
    expect(inner.getTopPerformers.mock.calls.map(([key, q]) => `${key} ${q.period} ${q.market}`)).toEqual([
      'technology today mid-large',
      'energy today mid-large',
      'technology last-year large',
      'technology today large',
    ]);

    advance(11 * 60 * 1000); // 02:01, past the refresh
    await provider.getTopPerformers('technology', TODAY);
    expect(inner.getTopPerformers).toHaveBeenCalledTimes(5);
  });

  it('keeps a ranking at least a minute, even when its refresh time has passed', async () => {
    const { inner, provider, advance } = setup('2026-11-17T01:00:00Z'); // already past
    await provider.getTopPerformers('technology', TODAY);
    advance(MIN_RANKING_TTL_MS - 1);
    await provider.getTopPerformers('technology', TODAY);
    expect(inner.getTopPerformers).toHaveBeenCalledTimes(1);
    advance(1);
    await provider.getTopPerformers('technology', TODAY);
    expect(inner.getTopPerformers).toHaveBeenCalledTimes(2);
  });

  it('falls back to a default lifetime without a refresh time', async () => {
    const { inner, provider, advance } = setup();
    await provider.getTopPerformers('technology', TODAY);
    advance(DEFAULT_RANKING_TTL_MS - 1);
    await provider.getTopPerformers('technology', TODAY);
    expect(inner.getTopPerformers).toHaveBeenCalledTimes(1);
  });

  it('shares a request in flight, and forgets failures so a retry asks again', async () => {
    const { inner, provider } = setup();
    inner.getSectors.mockRejectedValueOnce(new Error('down'));
    inner.getTopPerformers.mockRejectedValueOnce(new Error('down'));

    await expect(provider.getSectors()).rejects.toThrow('down');
    expect(await provider.getSectors()).toHaveLength(1);

    const [a, b] = [provider.getTopPerformers('technology', TODAY), provider.getTopPerformers('technology', TODAY)];
    expect(a).toBe(b);
    await expect(a).rejects.toThrow('down');
    await provider.getTopPerformers('technology', TODAY);
    expect(inner.getTopPerformers).toHaveBeenCalledTimes(2);
  });
});
