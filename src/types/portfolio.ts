/**
 * The user's portfolio, as the portfolio API keeps it (`/portfolio`): one per user, holding cash
 * balances per currency and the lots (purchases) of stocks. The server's `portfolioId` / `lotId`
 * are `id` here. Offline, the same shape is kept in the browser.
 */

/** Cash per ISO-4217 currency code (upper case), e.g. `{ USD: 1500, EUR: 250 }`. */
export type CashBalances = Readonly<Record<string, number>>;

/** One purchase of a stock: how many shares, at what price, on which day, in which currency. */
export interface PortfolioLot {
  /** Server-assigned (client-generated offline), e.g. "JghCPBYC". */
  id: string;
  /** Normalised (upper-case) ticker. */
  symbol: string;
  /** `YYYY-MM-DD`. */
  tradeDate: string;
  /** Shares bought; positive, may be fractional. */
  quantity: number;
  /** Price per share, in {@link currency}. */
  price: number;
  /** ISO-4217 code, upper case. */
  currency: string;
}

/** All the lots of one symbol in one currency, added up (the API's `summary.{CCY}.positions[]`). */
export interface PortfolioPosition {
  symbol: string;
  /** Shares held: the lots' quantities added up. */
  quantity: number;
  /** {@link costBasis} per share. */
  averageCost: number;
  /** What the lots cost: Σ quantity × price. */
  costBasis: number;
  lotCount: number;
}

/** The positions held in one currency (the API's `summary.{CCY}`). */
export interface CurrencyHoldings {
  /** ISO-4217 code, upper case. */
  currency: string;
  /** What the positions cost, in {@link currency}. */
  costBasis: number;
  /** As served (the server's order). */
  positions: PortfolioPosition[];
}

/** `GET /portfolio/{id}` (or `?userId=`): the whole portfolio. */
export interface Portfolio {
  id: string;
  userId?: string;
  cash: CashBalances;
  /** One entry per currency the portfolio holds stocks in, by currency code. */
  holdings: CurrencyHoldings[];
  /** Every lot, as served. */
  lots: PortfolioLot[];
}

/** What `POST /portfolio` sends (plus the user): the opening cash balances. */
export interface NewPortfolio {
  cash: Record<string, number>;
}

/** What `POST /portfolio/{id}/lots` sends, validated and normalised. */
export interface NewLot {
  symbol: string;
  tradeDate: string;
  quantity: number;
  price: number;
  currency: string;
}

/** One cash row of the create form, as typed. */
export interface CashDraftRow {
  currency: string;
  amount: string;
}

/** What the user fills in to create the portfolio. */
export interface PortfolioDraft {
  cash: CashDraftRow[];
}

/** What the user fills in to add a lot, as typed. */
export interface LotDraft {
  symbol: string;
  /** `YYYY-MM-DD`, or `''` until picked. */
  tradeDate: string;
  quantity: string;
  price: string;
  currency: string;
}

/** An ISO-4217 code as the API takes it once normalised: three letters. */
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

/** The currency a new cash row or lot starts with. */
export const DEFAULT_PORTFOLIO_CURRENCY = 'USD';

/** Currencies offered as one-click choices (any other three-letter code can be typed). */
export const COMMON_CURRENCIES: readonly string[] = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CAD', 'CHF', 'AUD'];

/** `" usd "` → `"USD"`. */
export function normalizeCurrency(raw: string): string {
  return raw.trim().toUpperCase();
}
