import axios, { isAxiosError, type AxiosRequestConfig } from 'axios';
import type { LiveApiConfig } from '../../config/liveApiConfig.ts';
import type { NewLot, NewPortfolio, Portfolio, PortfolioLot } from '../../types/portfolio.ts';
import { InvalidPayloadError } from '../payload.ts';
import {
  buildAddLotRequest,
  buildCreatePortfolioRequest,
  parseAddLotResponse,
  parseCreatePortfolioResponse,
  parsePortfolio,
} from '../portfolioPayload.ts';
import { PortfolioExistsError, PortfolioNotFoundError, type PortfolioProvider } from './PortfolioProvider.ts';
import { LiveApiError } from './StockProvider.ts';

/* ---------------------------------------------------------------------------
 * Portfolio API (shapes documented in src/data/portfolioPayload.ts)
 *
 *   GET    {baseUrl}/portfolio?userId={userId}   the user's portfolio (404 → none yet)
 *   GET    {baseUrl}/portfolio/{id}              a portfolio (404 → gone)
 *   POST   {baseUrl}/portfolio                   create → 201 { portfolioId, … } (409 → the user has one)
 *   POST   {baseUrl}/portfolio/{id}/lots         add a lot → 201 { lotId, … }
 *   DELETE {baseUrl}/portfolio/{id}              the portfolio and its lots
 *   Authorization: Bearer {apiKey}               (only when configured)
 * ------------------------------------------------------------------------- */

export const LIVE_PORTFOLIO_SOURCE_LABEL = 'the portfolio API';

/** The HTTP verbs the provider needs; axios satisfies it. */
export interface PortfolioHttpClient {
  get(url: string, config?: AxiosRequestConfig): Promise<{ data: unknown }>;
  post(url: string, body: unknown, config?: AxiosRequestConfig): Promise<{ data: unknown }>;
  delete(url: string, config?: AxiosRequestConfig): Promise<{ data: unknown }>;
}

const trimBase = (baseUrl: string) => baseUrl.replace(/\/+$/, '');

/** `{base}/portfolio`. */
export function buildPortfolioCollectionUrl(baseUrl: string): string {
  return `${trimBase(baseUrl)}/portfolio`;
}

/** `{base}/portfolio?userId={userId}`. */
export function buildUserPortfolioUrl(baseUrl: string, userId: string): string {
  return `${buildPortfolioCollectionUrl(baseUrl)}?${new URLSearchParams({ userId })}`;
}

/** `{base}/portfolio/{id}`. */
export function buildPortfolioUrl(baseUrl: string, id: string): string {
  return `${buildPortfolioCollectionUrl(baseUrl)}/${encodeURIComponent(id)}`;
}

/** `{base}/portfolio/{id}/lots`. */
export function buildPortfolioLotsUrl(baseUrl: string, id: string): string {
  return `${buildPortfolioUrl(baseUrl, id)}/lots`;
}

interface ErrorContext {
  /** Names the request in messages: "the portfolio of alice", "adding AAPL to portfolio X". */
  what: string;
  url: string;
  /** The portfolio addressed: a 404 then means it is gone. */
  id?: string;
  /** A 409 means the user already has a portfolio (creating). */
  conflictMeansExists?: boolean;
}

/** Converts any thrown value from the HTTP layer into a typed, user-presentable error. */
export function toPortfolioApiError(err: unknown, { what, url, id, conflictMeansExists }: ErrorContext): Error {
  if (err instanceof LiveApiError || err instanceof PortfolioNotFoundError || err instanceof PortfolioExistsError) return err;

  if (err instanceof InvalidPayloadError) {
    return new LiveApiError('malformed', `The portfolio API returned an unexpected response for ${what}: ${err.reason}.`, { url });
  }

  if (isAxiosError(err)) {
    const status = err.response?.status;
    if (status === 404 && id !== undefined) return new PortfolioNotFoundError(id, LIVE_PORTFOLIO_SOURCE_LABEL);
    if (status === 409 && conflictMeansExists) return new PortfolioExistsError(LIVE_PORTFOLIO_SOURCE_LABEL);
    if (status !== undefined) {
      return new LiveApiError('http', `The portfolio API responded with HTTP ${status} for ${what}.`, { status, url });
    }
    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
      return new LiveApiError('timeout', `The portfolio API timed out for ${what}.`, { url });
    }
    return new LiveApiError('unreachable', `Could not reach the portfolio API at ${url}.`, { url });
  }

  return new LiveApiError('unreachable', `The portfolio API request for ${what} failed.`, { url });
}

export interface LiveApiPortfolioProviderOptions {
  /** Injected for tests; defaults to the global axios instance. */
  client?: PortfolioHttpClient;
}

/** {@link PortfolioProvider} over the portfolio API, for `config.userId`; configured like the stock API (`.env`). */
export function createLiveApiPortfolioProvider(
  config: LiveApiConfig,
  { client = axios }: LiveApiPortfolioProviderOptions = {},
): PortfolioProvider {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const requestConfig: AxiosRequestConfig = { headers, timeout: config.timeoutMs };

  return {
    async find(): Promise<Portfolio | null> {
      const url = buildUserPortfolioUrl(config.baseUrl, config.userId);
      try {
        const response = await client.get(url, requestConfig);
        return parsePortfolio(response.data);
      } catch (err) {
        // No portfolio yet is an answer, not a failure.
        if (isAxiosError(err) && err.response?.status === 404) return null;
        throw toPortfolioApiError(err, { what: `the portfolio of ${config.userId}`, url });
      }
    },

    async get(id): Promise<Portfolio> {
      const url = buildPortfolioUrl(config.baseUrl, id);
      try {
        const response = await client.get(url, requestConfig);
        return parsePortfolio(response.data);
      } catch (err) {
        throw toPortfolioApiError(err, { what: `portfolio ${id}`, url, id });
      }
    },

    async create(portfolio: NewPortfolio): Promise<Portfolio> {
      const url = buildPortfolioCollectionUrl(config.baseUrl);
      try {
        const response = await client.post(url, buildCreatePortfolioRequest(config.userId, portfolio), requestConfig);
        const created = parseCreatePortfolioResponse(response.data);
        // A new portfolio holds no lots yet: nothing more to read back.
        return { id: created.id, userId: created.userId ?? config.userId, cash: created.cash, holdings: [], lots: [] };
      } catch (err) {
        throw toPortfolioApiError(err, { what: 'creating the portfolio', url, conflictMeansExists: true });
      }
    },

    async addLot(id, lot: NewLot): Promise<PortfolioLot> {
      const url = buildPortfolioLotsUrl(config.baseUrl, id);
      try {
        const response = await client.post(url, buildAddLotRequest(lot), requestConfig);
        return parseAddLotResponse(response.data);
      } catch (err) {
        throw toPortfolioApiError(err, { what: `adding ${lot.symbol} to portfolio ${id}`, url, id });
      }
    },

    async remove(id) {
      const url = buildPortfolioUrl(config.baseUrl, id);
      try {
        await client.delete(url, requestConfig);
      } catch (err) {
        throw toPortfolioApiError(err, { what: `deleting portfolio ${id}`, url, id });
      }
    },
  };
}
