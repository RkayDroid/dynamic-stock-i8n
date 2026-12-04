import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import sample from '../../test/portfolio-sample.json';
import { createFakePortfolioApi, type FakePortfolioRecord } from '../../test/fakePortfolioApi.ts';
import {
  buildPortfolioCollectionUrl,
  buildPortfolioLotsUrl,
  buildPortfolioUrl,
  buildUserPortfolioUrl,
  createLiveApiPortfolioProvider,
  type PortfolioHttpClient,
} from './LiveApiPortfolioProvider.ts';
import {
  createLocalPortfolioProvider,
  createMemoryPortfolioStore,
  createStoragePortfolioStore,
  defaultNewPortfolioId,
  PORTFOLIO_STORAGE_KEY,
} from './LocalPortfolioProvider.ts';
import { PortfolioExistsError, PortfolioNotFoundError } from './PortfolioProvider.ts';
import { LiveApiError } from './StockProvider.ts';

const config = { baseUrl: 'https://api.test/v1/', timeoutMs: 1234, apiKey: 'k', userId: 'alice' };
const LOT = { symbol: 'AAPL', tradeDate: '2025-01-15', quantity: 5, price: 200, currency: 'USD' };
const SAMPLE_RECORD: FakePortfolioRecord = {
  portfolioId: sample.portfolioId,
  userId: 'alice',
  cash: sample.cash,
  lots: sample.lots,
};

function failing(init: { status?: number; code?: string }): PortfolioHttpClient {
  const err = () => {
    const e = new AxiosError('boom', init.code);
    if (init.status !== undefined) e.response = { status: init.status } as AxiosResponse;
    return e;
  };
  return {
    get: vi.fn(async () => {
      throw err();
    }),
    post: vi.fn(async () => {
      throw err();
    }),
    delete: vi.fn(async () => {
      throw err();
    }),
  };
}

describe('LiveApiPortfolioProvider', () => {
  it('builds the urls, encoding the user and id', () => {
    expect(buildPortfolioCollectionUrl('https://api.test/v1//')).toBe('https://api.test/v1/portfolio');
    expect(buildUserPortfolioUrl('https://api.test/v1', 'a b&c')).toBe('https://api.test/v1/portfolio?userId=a+b%26c');
    expect(buildPortfolioUrl('https://api.test/v1', 'Pf/3')).toBe('https://api.test/v1/portfolio/Pf%2F3');
    expect(buildPortfolioLotsUrl('https://api.test/v1', 'Pf3kQ9xZ')).toBe('https://api.test/v1/portfolio/Pf3kQ9xZ/lots');
  });

  it('finds no portfolio (404) as null, then creates, adds a lot, reads and deletes it', async () => {
    const api = createFakePortfolioApi();
    const provider = createLiveApiPortfolioProvider(config, { client: api.client });

    expect(await provider.find()).toBeNull();
    const created = await provider.create({ cash: { USD: 1500, EUR: 250 } });
    expect(created).toEqual({ id: 'pf-1', userId: 'alice', cash: { USD: 1500, EUR: 250 }, holdings: [], lots: [] });

    const lot = await provider.addLot(created.id, { ...LOT, symbol: 'AAPL' });
    expect(lot).toEqual({ id: 'lot-2', ...LOT });
    const read = await provider.get(created.id);
    expect(read.holdings).toEqual([
      { currency: 'USD', costBasis: 1000, positions: [{ symbol: 'AAPL', quantity: 5, averageCost: 200, costBasis: 1000, lotCount: 1 }] },
    ]);
    expect((await provider.find())?.id).toBe('pf-1');

    await provider.remove(created.id);
    expect(await provider.find()).toBeNull();
    expect(api.calls).toEqual([
      'GET https://api.test/v1/portfolio?userId=alice',
      'POST https://api.test/v1/portfolio {"userId":"alice","cash":{"USD":1500,"EUR":250}}',
      'POST https://api.test/v1/portfolio/pf-1/lots {"symbol":"AAPL","tradeDate":"2025-01-15","quantity":5,"price":200,"currency":"USD"}',
      'GET https://api.test/v1/portfolio/pf-1',
      'GET https://api.test/v1/portfolio?userId=alice',
      'DELETE https://api.test/v1/portfolio/pf-1',
      'GET https://api.test/v1/portfolio?userId=alice',
    ]);
  });

  it('sends the key and timeout with every request', async () => {
    const api = createFakePortfolioApi(SAMPLE_RECORD);
    const get = vi.spyOn(api.client, 'get');
    await createLiveApiPortfolioProvider(config, { client: api.client }).find();
    expect(get).toHaveBeenCalledWith('https://api.test/v1/portfolio?userId=alice', {
      headers: { Accept: 'application/json', Authorization: 'Bearer k' },
      timeout: 1234,
    });
  });

  it('reads the sample as served', async () => {
    const provider = createLiveApiPortfolioProvider(config, { client: createFakePortfolioApi(SAMPLE_RECORD).client });
    const portfolio = await provider.get('BRlGC0UI');
    expect(portfolio.holdings.map((h) => h.currency)).toEqual(['INR', 'USD']);
    expect(portfolio.lots).toHaveLength(3);
  });

  it('maps a second portfolio (409) to PortfolioExistsError, and a gone one (404) to PortfolioNotFoundError', async () => {
    const provider = createLiveApiPortfolioProvider(config, { client: createFakePortfolioApi(SAMPLE_RECORD).client });
    await expect(provider.create({ cash: {} })).rejects.toBeInstanceOf(PortfolioExistsError);
    const gone = await provider.get('nope').catch((e: unknown) => e);
    expect(gone).toBeInstanceOf(PortfolioNotFoundError);
    expect((gone as PortfolioNotFoundError).id).toBe('nope');
    await expect(provider.addLot('nope', LOT)).rejects.toBeInstanceOf(PortfolioNotFoundError);
    await expect(provider.remove('nope')).rejects.toBeInstanceOf(PortfolioNotFoundError);
  });

  it('maps timeouts, other statuses, unreachable hosts and off-contract bodies like the other APIs', async () => {
    const timeout = createLiveApiPortfolioProvider(config, { client: failing({ code: 'ECONNABORTED' }) });
    await expect(timeout.find()).rejects.toMatchObject({ name: 'LiveApiError', kind: 'timeout' });

    const server = createLiveApiPortfolioProvider(config, { client: failing({ status: 500 }) });
    await expect(server.find()).rejects.toMatchObject({ kind: 'http', status: 500 });
    // A 409 only means "exists" when creating.
    const conflict = createLiveApiPortfolioProvider(config, { client: failing({ status: 409 }) });
    await expect(conflict.addLot('p', LOT)).rejects.toMatchObject({ kind: 'http', status: 409 });

    const down = createLiveApiPortfolioProvider(config, { client: failing({}) });
    await expect(down.find()).rejects.toMatchObject({ kind: 'unreachable' });

    const junk: PortfolioHttpClient = { get: async () => ({ data: { cash: {} } }), post: async () => ({ data: 'ok' }), delete: async () => ({ data: '' }) };
    const malformed = createLiveApiPortfolioProvider(config, { client: junk });
    const err = await malformed.find().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LiveApiError);
    expect((err as LiveApiError).message).toBe('The portfolio API returned an unexpected response for the portfolio of alice: "portfolioId" is missing.');
    await expect(malformed.addLot('p', LOT)).rejects.toMatchObject({ kind: 'malformed' });
  });
});

describe('LocalPortfolioProvider', () => {
  const ids = () => {
    let n = 0;
    return () => `id-${++n}`;
  };

  it('behaves like the API: none, then one per user, lots summed per currency, then gone', async () => {
    const provider = createLocalPortfolioProvider(createMemoryPortfolioStore(), { newId: ids(), userId: 'alice' });
    expect(await provider.find()).toBeNull();

    const created = await provider.create({ cash: { USD: 1500 } });
    expect(created).toEqual({ id: 'id-1', userId: 'alice', cash: { USD: 1500 }, holdings: [], lots: [] });
    await expect(provider.create({ cash: {} })).rejects.toBeInstanceOf(PortfolioExistsError);

    expect(await provider.addLot('id-1', LOT)).toEqual({ id: 'id-2', ...LOT });
    await provider.addLot('id-1', { ...LOT, quantity: 5, price: 100 });
    const read = await provider.get('id-1');
    expect(read.holdings).toEqual([
      { currency: 'USD', costBasis: 1500, positions: [{ symbol: 'AAPL', quantity: 10, averageCost: 150, costBasis: 1500, lotCount: 2 }] },
    ]);
    expect(await provider.find()).toEqual(read);

    await expect(provider.get('other')).rejects.toBeInstanceOf(PortfolioNotFoundError);
    await expect(provider.addLot('other', LOT)).rejects.toBeInstanceOf(PortfolioNotFoundError);
    await provider.remove('id-1');
    expect(await provider.find()).toBeNull();
    await expect(provider.remove('id-1')).rejects.toBeInstanceOf(PortfolioNotFoundError);
  });

  it('keeps the portfolio in localStorage in the API’s shape, and reads it back with the API’s parser', async () => {
    const storage = new Map<string, string>();
    const web = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
    };
    const provider = createLocalPortfolioProvider(createStoragePortfolioStore(web), { newId: ids() });
    await provider.create({ cash: { EUR: 5 } });
    await provider.addLot('id-1', LOT);
    expect(JSON.parse(storage.get(PORTFOLIO_STORAGE_KEY)!)).toEqual({
      portfolioId: 'id-1',
      cash: { EUR: 5 },
      lots: [{ lotId: 'id-2', ...LOT }],
    });

    // A fresh provider over the same storage sees the same portfolio.
    const again = createLocalPortfolioProvider(createStoragePortfolioStore(web));
    expect((await again.find())?.lots).toEqual([{ id: 'id-2', ...LOT }]);

    await again.remove('id-1');
    expect(storage.has(PORTFOLIO_STORAGE_KEY)).toBe(false);
  });

  it('reads unreadable or off-contract storage as no portfolio', async () => {
    for (const raw of ['{not json', JSON.stringify({ cash: {} }), JSON.stringify({ portfolioId: 'x', lots: [{ lotId: 'l' }] })]) {
      const store = createStoragePortfolioStore({ getItem: () => raw, setItem: () => {}, removeItem: () => {} });
      expect(store.load()).toBeNull();
    }
  });

  it('makes ids like the server’s', () => {
    expect(defaultNewPortfolioId()).toMatch(/^[A-Za-z0-9]{8}$/);
    expect(defaultNewPortfolioId()).not.toBe(defaultNewPortfolioId());
  });
});
