import type { NewLot, NewPortfolio, Portfolio, PortfolioLot } from '../../types/portfolio.ts';

/**
 * Abstraction over where the user's portfolio lives: the portfolio API, or the browser (offline).
 * Inputs arrive validated and normalised (see `portfolioService.ts`); a provider only stores and
 * retrieves. A user has at most one portfolio.
 */
export interface PortfolioProvider {
  /** The user's portfolio, or `null` when they have none yet — `GET /portfolio?userId=`. */
  find(): Promise<Portfolio | null>;
  /** A portfolio by id — `GET /portfolio/{id}`; rejects with {@link PortfolioNotFoundError} when gone. */
  get(id: string): Promise<Portfolio>;
  /**
   * Creates the user's portfolio with its opening cash — `POST /portfolio`. Rejects with
   * {@link PortfolioExistsError} when the user already has one.
   */
  create(portfolio: NewPortfolio): Promise<Portfolio>;
  /** Records a purchase — `POST /portfolio/{id}/lots`; returns the lot as stored. */
  addLot(id: string, lot: NewLot): Promise<PortfolioLot>;
  /** Deletes the portfolio and every lot in it — `DELETE /portfolio/{id}`. */
  remove(id: string): Promise<void>;
}

export class PortfolioNotFoundError extends Error {
  readonly id: string;

  constructor(id: string, source: string) {
    super(`Portfolio "${id}" was not found in ${source}.`);
    this.name = 'PortfolioNotFoundError';
    this.id = id;
  }
}

/** The user already has a portfolio (one per user). */
export class PortfolioExistsError extends Error {
  constructor(source: string) {
    super(`You already have a portfolio in ${source}.`);
    this.name = 'PortfolioExistsError';
  }
}
