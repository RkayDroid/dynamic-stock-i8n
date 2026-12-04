import { describe, expect, it } from 'vitest';
import { parsePortfolio } from '../data/portfolioPayload.ts';
import sample from '../test/portfolio-sample.json';
import type { Portfolio, PortfolioLot } from '../types/portfolio.ts';
import {
  describePortfolio,
  heldSymbols,
  InvalidLotError,
  InvalidPortfolioError,
  isLotDraftValid,
  isPortfolioDraftValid,
  parseAmount,
  prepareLot,
  preparePortfolio,
  summarizeLots,
  validateLotDraft,
  validatePortfolioDraft,
  type HoldingQuote,
} from './portfolioService.ts';

const TODAY = '2026-11-18';
const SAMPLE = parsePortfolio(sample);
const lot = (over: Partial<PortfolioLot>): PortfolioLot => ({
  id: 'l1',
  symbol: 'AAPL',
  tradeDate: '2025-01-15',
  quantity: 1,
  price: 100,
  currency: 'USD',
  ...over,
});

describe('parseAmount', () => {
  it('reads plain and grouped decimals', () => {
    expect(parseAmount('1500')).toBe(1500);
    expect(parseAmount(' 1,500.50 ')).toBe(1500.5);
    expect(parseAmount('0')).toBe(0);
    expect(parseAmount('.5')).toBe(0.5);
    expect(parseAmount('2.')).toBe(2);
  });

  it('refuses signs, exponents, words and blanks', () => {
    for (const text of ['', ' ', '-5', '+5', '1e3', 'ten', '1.2.3', '$5', 'NaN', 'Infinity']) expect(parseAmount(text)).toBeUndefined();
  });
});

describe('creating the portfolio', () => {
  it('turns cash rows into balances per currency, ignoring blank rows', () => {
    expect(
      preparePortfolio({
        cash: [
          { currency: 'usd', amount: '1,500.00' },
          { currency: '', amount: '' },
          { currency: ' EUR ', amount: '250' },
        ],
      }),
    ).toEqual({ cash: { USD: 1500, EUR: 250 } });
  });

  it('may start with no cash at all, or a zero balance', () => {
    expect(preparePortfolio({ cash: [] })).toEqual({ cash: {} });
    expect(preparePortfolio({ cash: [{ currency: 'USD', amount: '0' }] })).toEqual({ cash: { USD: 0 } });
  });

  it('says what is wrong with each row', () => {
    const errors = validatePortfolioDraft({
      cash: [
        { currency: 'USD', amount: '' },
        { currency: 'DOLLARS', amount: '5' },
        { currency: 'usd', amount: '-3' },
        { currency: '', amount: '5' },
      ],
    });
    expect(errors.rows).toEqual([
      { amount: 'Enter an amount (0 is fine).' },
      { currency: 'Use a three-letter code, e.g. USD.' },
      { currency: 'USD is already listed.', amount: 'Enter a positive number, e.g. 1500.00.' },
      { currency: 'Pick a currency.' },
    ]);
    expect(isPortfolioDraftValid(errors)).toBe(false);
    expect(() => preparePortfolio({ cash: [{ currency: 'X', amount: '1' }] })).toThrow(InvalidPortfolioError);
  });
});

describe('adding a lot', () => {
  const draft = { symbol: ' aapl ', tradeDate: '2025-01-15', quantity: '5', price: '200.00', currency: 'usd' };

  it('normalises a valid draft into what POST /portfolio/{id}/lots takes', () => {
    expect(prepareLot(draft, TODAY)).toEqual({ symbol: 'AAPL', tradeDate: '2025-01-15', quantity: 5, price: 200, currency: 'USD' });
    expect(prepareLot({ ...draft, quantity: '2.5', tradeDate: TODAY }, TODAY).quantity).toBe(2.5);
  });

  it('asks for every field', () => {
    expect(validateLotDraft({ symbol: '', tradeDate: '', quantity: '', price: '', currency: '' }, TODAY)).toEqual({
      symbol: 'Pick a symbol.',
      tradeDate: 'Pick the trade date.',
      quantity: 'Enter the number of shares.',
      price: 'Enter the price per share.',
      currency: 'Pick a currency.',
    });
  });

  it('refuses a future date, nothing bought, a free lot, a bad symbol or currency', () => {
    const errors = validateLotDraft(
      { symbol: 'not a ticker', tradeDate: '2026-11-19', quantity: '0', price: '0', currency: 'dollar' },
      TODAY,
    );
    expect(errors).toEqual({
      symbol: '"not a ticker" is not a valid symbol.',
      tradeDate: 'Cannot be after today (2026-11-18).',
      quantity: 'Enter a number of shares above 0.',
      price: 'Enter a price above 0.',
      currency: 'Use a three-letter code, e.g. USD.',
    });
    expect(validateLotDraft({ ...draft, tradeDate: '2026-02-30' }, TODAY).tradeDate).toBe('Not a valid date.');
    expect(validateLotDraft({ ...draft, quantity: '-1' }, TODAY).quantity).toBe('Enter a number of shares above 0.');
    expect(isLotDraftValid(validateLotDraft(draft, TODAY))).toBe(true);
    expect(() => prepareLot({ ...draft, price: '' }, TODAY)).toThrow(InvalidLotError);
  });
});

describe('summarizeLots', () => {
  it('adds the sample’s lots up exactly as the server summarised them', () => {
    expect(summarizeLots(SAMPLE.lots)).toEqual(SAMPLE.holdings);
  });

  it('keeps a symbol bought in two currencies as two positions, and sorts currencies and symbols', () => {
    const holdings = summarizeLots([
      lot({ id: 'a', symbol: 'MSFT', quantity: 2, price: 10 }),
      lot({ id: 'b', symbol: 'AAPL', quantity: 1, price: 30, currency: 'EUR' }),
      lot({ id: 'c', symbol: 'AAPL', quantity: 3, price: 20 }),
      lot({ id: 'd', symbol: 'AAPL', quantity: 1, price: 40 }),
    ]);
    expect(holdings).toEqual([
      { currency: 'EUR', costBasis: 30, positions: [{ symbol: 'AAPL', quantity: 1, averageCost: 30, costBasis: 30, lotCount: 1 }] },
      {
        currency: 'USD',
        costBasis: 120,
        positions: [
          { symbol: 'AAPL', quantity: 4, averageCost: 25, costBasis: 100, lotCount: 2 },
          { symbol: 'MSFT', quantity: 2, averageCost: 10, costBasis: 20, lotCount: 1 },
        ],
      },
    ]);
    expect(summarizeLots([])).toEqual([]);
  });
});

describe('describePortfolio', () => {
  const quotes: Record<string, HoldingQuote> = {
    AAPL: { status: 'loaded', price: 343.83, currency: 'USD', name: 'Apple Inc.' },
    META: { status: 'loaded', price: 700, currency: 'USD', name: 'Meta Platforms, Inc.' },
  };

  it('values the sample per currency: invested currencies first, then cash-only ones', () => {
    const [inr, usd, eur] = describePortfolio(SAMPLE, quotes);
    expect([inr.currency, usd.currency, eur.currency]).toEqual(['INR', 'USD', 'EUR']);

    // AAPL: 20 shares at $343.83, bought for $1,800.
    expect(usd).toMatchObject({ cash: 10000, costBasis: 1800, pricedCount: 1, pending: false });
    expect(usd.marketValue).toBeCloseTo(6876.6, 6);
    expect(usd.gain).toBeCloseTo(5076.6, 6);
    expect(usd.gainPercent).toBeCloseTo(282.0333, 3);
    expect(usd.total).toBeCloseTo(16876.6, 6);
    expect(usd.positions[0]).toMatchObject({ symbol: 'AAPL', name: 'Apple Inc.', currency: 'USD', lotCount: 2 });
    expect(usd.positions[0].lots.map((l) => l.tradeDate)).toEqual(['2023-11-18', '2025-11-18']);
    expect(usd.positions[0].valuation).toMatchObject({ kind: 'priced', price: 343.83, direction: 'up' });

    // META was bought in INR but quotes in USD: no exchange rate, so no value — and no totals that pretend otherwise.
    expect(inr.positions[0].valuation).toEqual({
      kind: 'unpriced',
      reason: 'Quoted in USD, bought in INR: without an exchange rate it can\'t be valued.',
    });
    expect(inr).toMatchObject({ cash: 300000, costBasis: 400, pricedCount: 0 });
    expect(inr.marketValue).toBeUndefined();
    expect(inr.gain).toBeUndefined();
    expect(inr.total).toBeUndefined();

    // Cash only: its total is the cash.
    expect(eur).toMatchObject({ currency: 'EUR', cash: 20000, costBasis: 0, positions: [], total: 20000 });
  });

  it('waits for quotes still on their way, and says why one could not be had', () => {
    const [, usd] = describePortfolio(SAMPLE, { AAPL: { status: 'loading' } });
    expect(usd.positions[0].valuation).toEqual({ kind: 'pending' });
    expect(usd.pending).toBe(true);
    expect(usd.total).toBeUndefined();

    const [, failed] = describePortfolio(SAMPLE, { AAPL: { status: 'failed', message: 'Live API unreachable' } });
    expect(failed.positions[0].valuation).toEqual({ kind: 'unpriced', reason: 'No quote: Live API unreachable' });
    expect(failed.pending).toBe(false);

    const [, priceless] = describePortfolio(SAMPLE, { AAPL: { status: 'loaded', currency: 'USD' } });
    expect(priceless.positions[0].valuation).toEqual({ kind: 'unpriced', reason: 'The quote has no price.' });
  });

  it('adds up only the priced holdings, and leaves the total out until all are priced', () => {
    const portfolio: Portfolio = {
      id: 'p',
      cash: { USD: 100 },
      lots: [],
      holdings: summarizeLots([lot({ symbol: 'AAPL', quantity: 2, price: 50 }), lot({ id: 'l2', symbol: 'MSFT', quantity: 1, price: 300 })]),
    };
    const [usd] = describePortfolio(portfolio, { AAPL: { status: 'loaded', price: 40 }, MSFT: { status: 'failed', message: 'x' } });
    expect(usd).toMatchObject({ pricedCount: 1, marketValue: 80, gain: -20, gainPercent: -20 });
    expect(usd.total).toBeUndefined();
    expect(usd.positions[0].valuation).toMatchObject({ kind: 'priced', direction: 'down' });
  });

  it('takes a quote without a currency as in the holding’s own', () => {
    const [, usd] = describePortfolio(SAMPLE, { AAPL: { status: 'loaded', price: 90 } });
    expect(usd.positions[0].valuation).toMatchObject({ kind: 'priced', marketValue: 1800, gain: 0, gainPercent: 0, direction: 'flat' });
  });

  it('lists the held symbols once each', () => {
    expect(heldSymbols(SAMPLE)).toEqual(['AAPL', 'META']);
    expect(heldSymbols({ ...SAMPLE, holdings: summarizeLots([lot({ currency: 'EUR' }), lot({ id: 'x' })]) })).toEqual(['AAPL']);
  });
});
