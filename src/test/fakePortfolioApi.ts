import { AxiosError, type AxiosResponse } from 'axios';
import type { PortfolioHttpClient } from '../data/providers/LiveApiPortfolioProvider.ts';

export interface FakeLot {
  lotId: string;
  symbol: string;
  tradeDate: string;
  quantity: number;
  price: number;
  currency: string;
}

export interface FakePortfolioRecord {
  portfolioId: string;
  userId: string;
  cash: Record<string, number>;
  lots: FakeLot[];
}

const httpError = (status: number) => new AxiosError(`HTTP ${status}`, undefined, undefined, undefined, { status } as AxiosResponse);

/**
 * In-memory stand-in for the portfolio API, speaking the documented contract: one portfolio per
 * user (`POST` again → 409), `GET /portfolio?userId=` → 404 until one exists, lots normalised on
 * the way in (`aapl`/`usd` → `AAPL`/`USD`), and the `summary` worked out per currency and symbol on
 * every read. Ids are `pf-N` / `lot-N`; unknown portfolio ids 404.
 */
export function createFakePortfolioApi(initial: FakePortfolioRecord | null = null) {
  let portfolio: FakePortfolioRecord | null = initial && (JSON.parse(JSON.stringify(initial)) as FakePortfolioRecord);
  let next = 0;
  const calls: string[] = [];
  const path = (url: string) => new URL(url).pathname.replace(/^\/v1/, '');

  function view(p: FakePortfolioRecord) {
    const summary: Record<string, { costBasis: number; positions: Record<string, unknown>[] }> = {};
    for (const lot of p.lots) {
      const bucket = (summary[lot.currency] ??= { costBasis: 0, positions: [] });
      let position = bucket.positions.find((x) => x.symbol === lot.symbol) as
        | { symbol: string; quantity: number; costBasis: number; averageCost: number; lotCount: number }
        | undefined;
      if (!position) {
        position = { symbol: lot.symbol, quantity: 0, costBasis: 0, averageCost: 0, lotCount: 0 };
        bucket.positions.push(position);
      }
      position.quantity += lot.quantity;
      position.costBasis += lot.quantity * lot.price;
      position.lotCount += 1;
      position.averageCost = position.costBasis / position.quantity;
      bucket.costBasis += lot.quantity * lot.price;
    }
    return { portfolioId: p.portfolioId, userId: p.userId, cash: p.cash, summary, lotCount: p.lots.length, lots: p.lots };
  }

  /** The portfolio a `/portfolio/{id}…` path addresses, or a 404. */
  function addressed(url: string): FakePortfolioRecord {
    const id = decodeURIComponent(path(url).split('/')[2] ?? '');
    if (!portfolio || portfolio.portfolioId !== id) throw httpError(404);
    return portfolio;
  }

  const client: PortfolioHttpClient = {
    async get(url) {
      calls.push(`GET ${url}`);
      if (path(url) === '/portfolio') {
        if (!portfolio || portfolio.userId !== new URL(url).searchParams.get('userId')) throw httpError(404);
        return { data: view(portfolio) };
      }
      return { data: view(addressed(url)) };
    },
    async post(url, body) {
      calls.push(`POST ${url} ${JSON.stringify(body)}`);
      if (path(url) === '/portfolio') {
        if (portfolio) throw httpError(409);
        const { userId, cash } = body as { userId: string; cash: Record<string, number> };
        portfolio = { portfolioId: `pf-${++next}`, userId, cash: { ...cash }, lots: [] };
        return { data: { portfolioId: portfolio.portfolioId, userId, cash } };
      }
      const target = addressed(url);
      const raw = body as Omit<FakeLot, 'lotId'>;
      const lot: FakeLot = { ...raw, lotId: `lot-${++next}`, symbol: raw.symbol.toUpperCase(), currency: raw.currency.toUpperCase() };
      target.lots.push(lot);
      return { data: { ...lot, portfolioId: target.portfolioId } };
    },
    async delete(url) {
      calls.push(`DELETE ${url}`);
      addressed(url);
      portfolio = null;
      return { data: '' };
    },
  };
  return { client, calls, current: () => portfolio };
}
