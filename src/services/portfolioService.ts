import {
  CURRENCY_PATTERN,
  normalizeCurrency,
  type CurrencyHoldings,
  type LotDraft,
  type NewLot,
  type NewPortfolio,
  type Portfolio,
  type PortfolioDraft,
  type PortfolioLot,
  type PortfolioPosition,
} from '../types/portfolio.ts';
import { directionOf, type MoveDirection } from '../types/stock.ts';
import { SYMBOL_PATTERN } from '../types/watchlist.ts';
import { isIsoDate } from '../utils/date.ts';
import { normalizeSymbol } from '../utils/symbol.ts';

/**
 * Pure portfolio rules: what makes the create form and a new lot valid, how lots add up to
 * positions (as the server sums them — the offline provider uses this), and what the holdings are
 * worth at the latest prices. No state, no I/O.
 *
 * Money is kept per currency throughout: the API has no exchange rates, so amounts in different
 * currencies are never added together, and a holding is only valued when its quote is in the
 * currency its lots were bought in.
 */

/* ---- Amounts as typed ---------------------------------------------------------------------- */

/**
 * A non-negative decimal as typed (`"1,500.50"`, `" 20 "`) → the number, or `undefined` when it is
 * not one. Thousands separators are allowed; signs, exponents and other text are not.
 */
export function parseAmount(text: string): number | undefined {
  const cleaned = text.trim().replace(/,/g, '');
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : undefined;
}

/* ---- Creating the portfolio ---------------------------------------------------------------- */

export interface CashRowErrors {
  currency?: string;
  amount?: string;
}

export interface PortfolioDraftErrors {
  /** One entry per draft row (blank rows have none). */
  rows: CashRowErrors[];
}

const isBlankRow = (row: { currency: string; amount: string }) => !row.currency.trim() && !row.amount.trim();

/**
 * Field-level messages for the create form. Rows left entirely blank are ignored; a portfolio may
 * start with no cash at all (lots can still be added).
 */
export function validatePortfolioDraft(draft: PortfolioDraft): PortfolioDraftErrors {
  const seen = new Set<string>();
  const rows = draft.cash.map((row): CashRowErrors => {
    if (isBlankRow(row)) return {};
    const errors: CashRowErrors = {};
    const currency = normalizeCurrency(row.currency);
    if (!currency) errors.currency = 'Pick a currency.';
    else if (!CURRENCY_PATTERN.test(currency)) errors.currency = 'Use a three-letter code, e.g. USD.';
    else if (seen.has(currency)) errors.currency = `${currency} is already listed.`;
    if (currency) seen.add(currency);

    if (!row.amount.trim()) errors.amount = 'Enter an amount (0 is fine).';
    else if (parseAmount(row.amount) === undefined) errors.amount = 'Enter a positive number, e.g. 1500.00.';
    return errors;
  });
  return { rows };
}

export function isPortfolioDraftValid(errors: PortfolioDraftErrors): boolean {
  return errors.rows.every((row) => !row.currency && !row.amount);
}

export class InvalidPortfolioError extends Error {
  readonly errors: PortfolioDraftErrors;

  constructor(errors: PortfolioDraftErrors) {
    super('Check the cash balances.');
    this.name = 'InvalidPortfolioError';
    this.errors = errors;
  }
}

/** A valid draft as `POST /portfolio` takes it; throws {@link InvalidPortfolioError} otherwise. */
export function preparePortfolio(draft: PortfolioDraft): NewPortfolio {
  const errors = validatePortfolioDraft(draft);
  if (!isPortfolioDraftValid(errors)) throw new InvalidPortfolioError(errors);
  const cash: Record<string, number> = {};
  for (const row of draft.cash) {
    if (isBlankRow(row)) continue;
    cash[normalizeCurrency(row.currency)] = parseAmount(row.amount)!;
  }
  return { cash };
}

/* ---- Adding a lot -------------------------------------------------------------------------- */

export interface LotDraftErrors {
  symbol?: string;
  tradeDate?: string;
  quantity?: string;
  price?: string;
  currency?: string;
}

/** Field-level messages for a new lot; `today` (`YYYY-MM-DD`) is the latest trade date allowed. */
export function validateLotDraft(draft: LotDraft, today: string): LotDraftErrors {
  const errors: LotDraftErrors = {};

  const symbol = normalizeSymbol(draft.symbol);
  if (!symbol) errors.symbol = 'Pick a symbol.';
  else if (!SYMBOL_PATTERN.test(symbol)) errors.symbol = `"${draft.symbol.trim()}" is not a valid symbol.`;

  const date = draft.tradeDate.trim();
  if (!date) errors.tradeDate = 'Pick the trade date.';
  else if (!isIsoDate(date)) errors.tradeDate = 'Not a valid date.';
  else if (date > today) errors.tradeDate = `Cannot be after today (${today}).`;

  const quantity = parseAmount(draft.quantity);
  if (!draft.quantity.trim()) errors.quantity = 'Enter the number of shares.';
  else if (quantity === undefined || quantity <= 0) errors.quantity = 'Enter a number of shares above 0.';

  const price = parseAmount(draft.price);
  if (!draft.price.trim()) errors.price = 'Enter the price per share.';
  else if (price === undefined || price <= 0) errors.price = 'Enter a price above 0.';

  const currency = normalizeCurrency(draft.currency);
  if (!currency) errors.currency = 'Pick a currency.';
  else if (!CURRENCY_PATTERN.test(currency)) errors.currency = 'Use a three-letter code, e.g. USD.';

  return errors;
}

export function isLotDraftValid(errors: LotDraftErrors): boolean {
  return Object.values(errors).every((message) => !message);
}

export class InvalidLotError extends Error {
  readonly errors: LotDraftErrors;

  constructor(errors: LotDraftErrors) {
    super(Object.values(errors).filter(Boolean).join(' '));
    this.name = 'InvalidLotError';
    this.errors = errors;
  }
}

/** A valid lot as `POST /portfolio/{id}/lots` takes it; throws {@link InvalidLotError} otherwise. */
export function prepareLot(draft: LotDraft, today: string): NewLot {
  const errors = validateLotDraft(draft, today);
  if (!isLotDraftValid(errors)) throw new InvalidLotError(errors);
  return {
    symbol: normalizeSymbol(draft.symbol),
    tradeDate: draft.tradeDate.trim(),
    quantity: parseAmount(draft.quantity)!,
    price: parseAmount(draft.price)!,
    currency: normalizeCurrency(draft.currency),
  };
}

/* ---- Lots → positions (as the server sums them) -------------------------------------------- */

/**
 * The lots added up per currency, then per symbol — the API's `summary`: a position's quantity and
 * cost basis (Σ quantity × price) are its lots' totals, its average cost the one over the other.
 * Currencies and symbols in alphabetical order.
 */
export function summarizeLots(lots: readonly PortfolioLot[]): CurrencyHoldings[] {
  const byCurrency = new Map<string, Map<string, PortfolioPosition>>();
  for (const lot of lots) {
    const positions = byCurrency.get(lot.currency) ?? new Map<string, PortfolioPosition>();
    byCurrency.set(lot.currency, positions);
    const position = positions.get(lot.symbol) ?? { symbol: lot.symbol, quantity: 0, averageCost: 0, costBasis: 0, lotCount: 0 };
    position.quantity += lot.quantity;
    position.costBasis += lot.quantity * lot.price;
    position.lotCount += 1;
    position.averageCost = position.quantity > 0 ? position.costBasis / position.quantity : 0;
    positions.set(lot.symbol, position);
  }
  return [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, positions]) => {
      const sorted = [...positions.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
      return { currency, costBasis: sorted.reduce((sum, p) => sum + p.costBasis, 0), positions: sorted };
    });
}

/* ---- What the holdings are worth ------------------------------------------------------------ */

/** The latest quote of a held symbol (from `GET /stock/{symbol}`), or where it stands. */
export type HoldingQuote =
  | { status: 'loading' }
  | { status: 'loaded'; price?: number; currency?: string; name?: string }
  | { status: 'failed'; message: string };

/** How a position is valued: at the latest price, not yet, or not at all (and why). */
export type PositionValuation =
  | {
      kind: 'priced';
      price: number;
      marketValue: number;
      /** Market value − cost basis, in the position's currency. */
      gain: number;
      /** {@link gain} against the cost basis, in percent (`12.5` = +12.5 %); `undefined` for a zero cost. */
      gainPercent?: number;
      direction: MoveDirection;
    }
  | { kind: 'pending' }
  | { kind: 'unpriced'; reason: string };

export interface PositionView extends PortfolioPosition {
  currency: string;
  /** Company name, from the quote. */
  name?: string;
  /** The lots behind the position, oldest first. */
  lots: PortfolioLot[];
  valuation: PositionValuation;
}

export interface CurrencyView {
  currency: string;
  /** Cash in this currency, when the portfolio lists any. */
  cash?: number;
  /** What the positions cost (the server's figure). */
  costBasis: number;
  positions: PositionView[];
  /** How many positions have a market value. */
  pricedCount: number;
  /** True while any position's quote is still on its way. */
  pending: boolean;
  /** Market value of the priced positions; `undefined` when none is priced. */
  marketValue?: number;
  /** Gain of the priced positions (market value − their cost basis). */
  gain?: number;
  /** {@link gain} against the priced positions' cost basis, in percent. */
  gainPercent?: number;
  /** Cash + market value — only when every position is priced (else it would understate). */
  total?: number;
}

function valuePosition(position: PortfolioPosition, currency: string, quote: HoldingQuote | undefined): PositionValuation {
  if (!quote || quote.status === 'loading') return { kind: 'pending' };
  if (quote.status === 'failed') return { kind: 'unpriced', reason: `No quote: ${quote.message}` };
  if (quote.price === undefined) return { kind: 'unpriced', reason: 'The quote has no price.' };
  if (quote.currency && quote.currency !== currency) {
    return {
      kind: 'unpriced',
      reason: `Quoted in ${quote.currency}, bought in ${currency}: without an exchange rate it can't be valued.`,
    };
  }
  const marketValue = position.quantity * quote.price;
  const gain = marketValue - position.costBasis;
  const valuation: PositionValuation = { kind: 'priced', price: quote.price, marketValue, gain, direction: directionOf(gain) };
  if (position.costBasis > 0) valuation.gainPercent = (gain / position.costBasis) * 100;
  return valuation;
}

/**
 * The portfolio per currency — every currency it holds stocks in, then those it only holds cash
 * in, each group alphabetically — with
 * each position valued at its latest quote (`quotes` by symbol). Totals only add up what can be
 * added: the priced positions, and cash + market value only once every position is priced.
 */
export function describePortfolio(portfolio: Portfolio, quotes: Readonly<Record<string, HoldingQuote | undefined>>): CurrencyView[] {
  const invested = portfolio.holdings.filter((h) => h.positions.length > 0).map((h) => h.currency).sort();
  const cashOnly = Object.keys(portfolio.cash).filter((c) => !invested.includes(c)).sort();
  const currencies = [...new Set([...invested, ...cashOnly, ...portfolio.holdings.map((h) => h.currency)])];
  return currencies.map((currency): CurrencyView => {
    const holdings = portfolio.holdings.find((h) => h.currency === currency);
    const positions = (holdings?.positions ?? []).map((position): PositionView => {
      const quote = quotes[position.symbol];
      const view: PositionView = {
        ...position,
        currency,
        lots: portfolio.lots
          .filter((lot) => lot.symbol === position.symbol && lot.currency === currency)
          .sort((a, b) => a.tradeDate.localeCompare(b.tradeDate)),
        valuation: valuePosition(position, currency, quote),
      };
      if (quote?.status === 'loaded' && quote.name) view.name = quote.name;
      return view;
    });

    const priced = positions.flatMap((p) => (p.valuation.kind === 'priced' ? [{ position: p, valuation: p.valuation }] : []));
    const view: CurrencyView = {
      currency,
      costBasis: holdings?.costBasis ?? 0,
      positions,
      pricedCount: priced.length,
      pending: positions.some((p) => p.valuation.kind === 'pending'),
    };
    const cash = portfolio.cash[currency];
    if (cash !== undefined) view.cash = cash;
    if (priced.length > 0) {
      const marketValue = priced.reduce((sum, { valuation }) => sum + valuation.marketValue, 0);
      const pricedCost = priced.reduce((sum, { position }) => sum + position.costBasis, 0);
      view.marketValue = marketValue;
      view.gain = marketValue - pricedCost;
      if (pricedCost > 0) view.gainPercent = (view.gain / pricedCost) * 100;
    }
    if (priced.length === positions.length) view.total = (cash ?? 0) + (view.marketValue ?? 0);
    return view;
  });
}

/** The symbols a portfolio holds, each once, alphabetically — what to fetch quotes for. */
export function heldSymbols(portfolio: Portfolio): string[] {
  return [...new Set(portfolio.holdings.flatMap((h) => h.positions.map((p) => p.symbol)))].sort();
}
