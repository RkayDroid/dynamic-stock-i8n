import {
  normalizeCurrency,
  type CashBalances,
  type CurrencyHoldings,
  type NewLot,
  type NewPortfolio,
  type Portfolio,
  type PortfolioLot,
  type PortfolioPosition,
} from '../types/portfolio.ts';
import { normalizeSymbol } from '../utils/symbol.ts';
import { InvalidPayloadError, isRecord, optionalNumber, optionalString, requiredDate, requiredNumber, requiredString } from './payload.ts';

/* ---------------------------------------------------------------------------
 * Portfolio API contract (one portfolio per user)
 *
 *   POST   /portfolio                 { userId, cash: { USD: 1500.00, EUR: 250 } }
 *                                     → 201 { portfolioId, userId, cash }
 *   GET    /portfolio/{portfolioId}   → the portfolio (below)
 *   GET    /portfolio?userId={userId} → the user's portfolio (404: none yet)
 *   DELETE /portfolio/{portfolioId}   → the portfolio and all its lots are gone
 *   POST   /portfolio/{portfolioId}/lots
 *                                     { symbol: "aapl", tradeDate: "2025-01-15", quantity: 5, price: 200.00, currency: "usd" }
 *                                     → 201 { lotId, portfolioId, symbol: "AAPL", tradeDate, quantity, price, currency: "USD" }
 *
 *   The portfolio:
 *   { "portfolioId": "BRlGC0UI", "userId": "anonymous",
 *     "cash": { "EUR": 20000, "INR": 300000, "USD": 10000 },
 *     "summary": {
 *       "USD": { "costBasis": 1800,
 *                "positions": [ { "symbol": "AAPL", "quantity": 20, "averageCost": 90, "costBasis": 1800, "lotCount": 2 } ] },
 *       "INR": { … } },
 *     "lotCount": 3,
 *     "lots": [ { "lotId": "yMMslUJD", "symbol": "AAPL", "tradeDate": "2023-11-18", "quantity": 10, "price": 80, "currency": "USD" }, … ] }
 *
 * Unlike the rankings and watchlists, a portfolio is parsed strictly: it is money, so a malformed
 * lot or position fails the whole response rather than being dropped (which would understate the
 * holdings without a word). `lotCount`, when present, must match the lots served. Currency codes
 * and symbols are normalised to upper case; `summary` and `lots` may be missing on a new portfolio.
 * ------------------------------------------------------------------------- */

const SUBJECT = 'portfolio';
const SUBJECT_LOT = 'portfolio lot';

export interface CreatePortfolioRequest {
  userId: string;
  cash: Record<string, number>;
}

/** Body of `POST /portfolio`. */
export function buildCreatePortfolioRequest(userId: string, portfolio: NewPortfolio): CreatePortfolioRequest {
  return { userId, cash: { ...portfolio.cash } };
}

/** Body of `POST /portfolio/{id}/lots`: already normalised, so the server's own casing cannot differ. */
export function buildAddLotRequest(lot: NewLot): NewLot {
  return { symbol: lot.symbol, tradeDate: lot.tradeDate, quantity: lot.quantity, price: lot.price, currency: lot.currency };
}

function parseCash(subject: string, value: unknown): CashBalances {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) throw new InvalidPayloadError(subject, '"cash" is not an object');
  const cash: Record<string, number> = {};
  for (const [code, amount] of Object.entries(value)) {
    const currency = normalizeCurrency(code);
    if (currency in cash) throw new InvalidPayloadError(subject, `"cash" lists ${currency} twice`);
    cash[currency] = requiredNumber(subject, amount, `cash.${code}`);
  }
  return cash;
}

export interface CreatedPortfolio {
  id: string;
  userId?: string;
  cash: CashBalances;
}

/** `POST /portfolio` response → the id the server assigned, and the cash as it stored it. */
export function parseCreatePortfolioResponse(payload: unknown): CreatedPortfolio {
  if (!isRecord(payload)) throw new InvalidPayloadError(SUBJECT, 'not an object');
  const created: CreatedPortfolio = {
    id: requiredString(SUBJECT, payload.portfolioId, 'portfolioId'),
    cash: parseCash(SUBJECT, payload.cash),
  };
  const userId = optionalString(SUBJECT, payload.userId, 'userId');
  if (userId !== undefined) created.userId = userId;
  return created;
}

/** One lot; `subject`/`field` name it in errors. The portfolio id, when served, is not kept. */
function parseLot(subject: string, value: unknown, field: string): PortfolioLot {
  if (!isRecord(value)) throw new InvalidPayloadError(subject, field ? `"${field}" is not an object` : 'not an object');
  const at = (name: string) => (field ? `${field}.${name}` : name);
  return {
    id: requiredString(subject, value.lotId, at('lotId')),
    symbol: normalizeSymbol(requiredString(subject, value.symbol, at('symbol'))),
    tradeDate: requiredDate(subject, value.tradeDate, at('tradeDate')),
    quantity: requiredNumber(subject, value.quantity, at('quantity')),
    price: requiredNumber(subject, value.price, at('price')),
    currency: normalizeCurrency(requiredString(subject, value.currency, at('currency'))),
  };
}

/** `POST /portfolio/{id}/lots` response → the stored lot (symbol and currency as the server normalised them). */
export function parseAddLotResponse(payload: unknown): PortfolioLot {
  return parseLot(SUBJECT_LOT, payload, '');
}

function parsePosition(value: unknown, field: string): PortfolioPosition {
  if (!isRecord(value)) throw new InvalidPayloadError(SUBJECT, `"${field}" is not an object`);
  return {
    symbol: normalizeSymbol(requiredString(SUBJECT, value.symbol, `${field}.symbol`)),
    quantity: requiredNumber(SUBJECT, value.quantity, `${field}.quantity`),
    averageCost: requiredNumber(SUBJECT, value.averageCost, `${field}.averageCost`),
    costBasis: requiredNumber(SUBJECT, value.costBasis, `${field}.costBasis`),
    lotCount: requiredNumber(SUBJECT, value.lotCount, `${field}.lotCount`),
  };
}

function parseSummary(value: unknown): CurrencyHoldings[] {
  if (value === undefined || value === null) return [];
  if (!isRecord(value)) throw new InvalidPayloadError(SUBJECT, '"summary" is not an object');
  const seen = new Set<string>();
  return Object.entries(value)
    .map(([code, entry]): CurrencyHoldings => {
      const currency = normalizeCurrency(code);
      if (seen.has(currency)) throw new InvalidPayloadError(SUBJECT, `"summary" lists ${currency} twice`);
      seen.add(currency);
      const field = `summary.${code}`;
      if (!isRecord(entry)) throw new InvalidPayloadError(SUBJECT, `"${field}" is not an object`);
      const raw = entry.positions ?? [];
      if (!Array.isArray(raw)) throw new InvalidPayloadError(SUBJECT, `"${field}.positions" is not an array`);
      return {
        currency,
        costBasis: requiredNumber(SUBJECT, entry.costBasis, `${field}.costBasis`),
        positions: raw.map((position, i) => parsePosition(position, `${field}.positions[${i}]`)),
      };
    })
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** `GET /portfolio/{id}` (or `?userId=`) response → {@link Portfolio}. Strict: see the contract above. */
export function parsePortfolio(payload: unknown): Portfolio {
  if (!isRecord(payload)) throw new InvalidPayloadError(SUBJECT, 'not an object');
  const id = requiredString(SUBJECT, payload.portfolioId, 'portfolioId');
  const rawLots = payload.lots ?? [];
  if (!Array.isArray(rawLots)) throw new InvalidPayloadError(SUBJECT, '"lots" is not an array');
  const lots = rawLots.map((lot, i) => parseLot(SUBJECT, lot, `lots[${i}]`));
  const seen = new Set<string>();
  for (const lot of lots) {
    if (seen.has(lot.id)) throw new InvalidPayloadError(SUBJECT, `lot "${lot.id}" is listed twice`);
    seen.add(lot.id);
  }

  const lotCount = optionalNumber(SUBJECT, payload.lotCount, 'lotCount');
  if (lotCount !== undefined && lotCount !== lots.length) {
    throw new InvalidPayloadError(SUBJECT, `"lotCount" is ${lotCount} but ${lots.length} lots were served`);
  }

  const portfolio: Portfolio = { id, cash: parseCash(SUBJECT, payload.cash), holdings: parseSummary(payload.summary), lots };
  const userId = optionalString(SUBJECT, payload.userId, 'userId');
  if (userId !== undefined) portfolio.userId = userId;
  return portfolio;
}
