import { describe, expect, it } from 'vitest';
import sample from '../test/portfolio-sample.json';
import { InvalidPayloadError } from './payload.ts';
import {
  buildAddLotRequest,
  buildCreatePortfolioRequest,
  parseAddLotResponse,
  parseCreatePortfolioResponse,
  parsePortfolio,
} from './portfolioPayload.ts';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('portfolio requests', () => {
  it('POST /portfolio sends the user and the cash per currency', () => {
    expect(buildCreatePortfolioRequest('alice', { cash: { USD: 1500, EUR: 250 } })).toEqual({ userId: 'alice', cash: { USD: 1500, EUR: 250 } });
  });

  it('POST /portfolio/{id}/lots sends the lot as given (already normalised)', () => {
    const lot = { symbol: 'AAPL', tradeDate: '2025-01-15', quantity: 5, price: 200, currency: 'USD' };
    expect(buildAddLotRequest(lot)).toEqual(lot);
    expect(buildAddLotRequest(lot)).not.toBe(lot);
  });
});

describe('parseCreatePortfolioResponse', () => {
  it('reads the spec’s example', () => {
    expect(parseCreatePortfolioResponse({ portfolioId: 'Pf3kQ9xZ', userId: 'alice', cash: { EUR: 250.0, USD: 1500.0 } })).toEqual({
      id: 'Pf3kQ9xZ',
      userId: 'alice',
      cash: { EUR: 250, USD: 1500 },
    });
  });

  it('needs an id, and takes cash codes in any case', () => {
    expect(() => parseCreatePortfolioResponse({ userId: 'alice' })).toThrow(InvalidPayloadError);
    expect(parseCreatePortfolioResponse({ portfolioId: 'x', cash: { usd: '10.5' } })).toEqual({ id: 'x', cash: { USD: 10.5 } });
    expect(parseCreatePortfolioResponse({ portfolioId: 'x' })).toEqual({ id: 'x', cash: {} });
  });
});

describe('parseAddLotResponse', () => {
  it('reads the spec’s example, as the server normalised it', () => {
    const lot = parseAddLotResponse({
      lotId: 'e5F6g7H8',
      portfolioId: 'Pf3kQ9xZ',
      symbol: 'AAPL',
      tradeDate: '2025-01-15',
      quantity: 5,
      price: 200.0,
      currency: 'USD',
    });
    expect(lot).toEqual({ id: 'e5F6g7H8', symbol: 'AAPL', tradeDate: '2025-01-15', quantity: 5, price: 200, currency: 'USD' });
  });

  it('rejects an incomplete lot, naming the field', () => {
    expect(() => parseAddLotResponse({ lotId: 'x', symbol: 'AAPL', tradeDate: '2025-01-15', quantity: 5, currency: 'USD' })).toThrow(/"price" is missing/);
    expect(() => parseAddLotResponse('nope')).toThrow(/not an object/);
  });
});

describe('parsePortfolio', () => {
  it('reads the sample: cash, holdings per currency (by code) and every lot', () => {
    const portfolio = parsePortfolio(sample);
    expect(portfolio.id).toBe('BRlGC0UI');
    expect(portfolio.userId).toBe('anonymous');
    expect(portfolio.cash).toEqual({ EUR: 20000, INR: 300000, USD: 10000 });
    expect(portfolio.holdings).toEqual([
      { currency: 'INR', costBasis: 400, positions: [{ symbol: 'META', quantity: 10, averageCost: 40, costBasis: 400, lotCount: 1 }] },
      { currency: 'USD', costBasis: 1800, positions: [{ symbol: 'AAPL', quantity: 20, averageCost: 90, costBasis: 1800, lotCount: 2 }] },
    ]);
    expect(portfolio.lots.map((l) => l.id)).toEqual(['JghCPBYC', 'yMMslUJD', 'kUTZt8S0']);
    expect(portfolio.lots[0]).toEqual({ id: 'JghCPBYC', symbol: 'META', tradeDate: '2023-01-18', quantity: 10, price: 40, currency: 'INR' });
  });

  it('reads a new portfolio, with no summary or lots yet', () => {
    expect(parsePortfolio({ portfolioId: 'x', userId: 'alice', cash: { USD: 1 } })).toEqual({
      id: 'x',
      userId: 'alice',
      cash: { USD: 1 },
      holdings: [],
      lots: [],
    });
  });

  it('normalises symbols and currency codes', () => {
    const raw = clone(sample);
    raw.lots[1].symbol = 'aapl';
    raw.lots[1].currency = 'usd';
    const portfolio = parsePortfolio(raw);
    expect(portfolio.lots[1]).toMatchObject({ symbol: 'AAPL', currency: 'USD' });
  });

  it('is strict: a malformed lot or position fails the whole portfolio, rather than understating it', () => {
    const badLot = clone(sample) as Record<string, unknown> & { lots: Record<string, unknown>[] };
    badLot.lots[2].quantity = 'ten';
    expect(() => parsePortfolio(badLot)).toThrow(/"lots\[2\].quantity" is not a number/);

    const badPosition = clone(sample) as unknown as { summary: { USD: { positions: Record<string, unknown>[] } } };
    delete badPosition.summary.USD.positions[0].costBasis;
    expect(() => parsePortfolio(badPosition)).toThrow(/"summary.USD.positions\[0\].costBasis" is missing/);

    expect(() => parsePortfolio({ ...sample, lots: {} })).toThrow(/"lots" is not an array/);
    expect(() => parsePortfolio({ ...sample, cash: { USD: 'lots' } })).toThrow(/"cash.USD" is not a number/);
    expect(() => parsePortfolio({ ...sample, summary: [] })).toThrow(/"summary" is not an object/);
    expect(() => parsePortfolio({ ...sample, summary: 'none' })).toThrow(/"summary" is not an object/);
    expect(() => parsePortfolio({ ...sample, lots: [sample.lots[0], sample.lots[0]], lotCount: 2 })).toThrow(/lot "JghCPBYC" is listed twice/);
  });

  it('checks lotCount against the lots served', () => {
    expect(() => parsePortfolio({ ...sample, lotCount: 4 })).toThrow(/"lotCount" is 4 but 3 lots were served/);
    const withoutCount: Record<string, unknown> = { ...sample };
    delete withoutCount.lotCount;
    expect(parsePortfolio(withoutCount).lots).toHaveLength(3);
  });

  it('rejects a payload without an id, or one listing a currency twice', () => {
    expect(() => parsePortfolio({ cash: {} })).toThrow(/"portfolioId" is missing/);
    expect(() => parsePortfolio({ portfolioId: 'x', cash: { usd: 1, USD: 2 } })).toThrow(/lists USD twice/);
  });
});
