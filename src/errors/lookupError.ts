import { SectorNotFoundError } from '../data/providers/SectorProvider.ts';
import { LiveApiError, SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import { PortfolioExistsError, PortfolioNotFoundError } from '../data/providers/PortfolioProvider.ts';
import { WatchlistNotFoundError } from '../data/providers/WatchlistProvider.ts';
import { InvalidLotError, InvalidPortfolioError } from '../services/portfolioService.ts';
import { InvalidSymbolError } from '../services/stockService.ts';
import { InvalidWatchlistError } from '../services/watchlistService.ts';
import type { SymbolEntry } from '../types/symbolDirectory.ts';

/** A user-presentable description of why a lookup failed. */
export interface LookupError {
  title: string;
  message: string;
  /** Optional remediation advice shown beneath the message. */
  hint?: string;
  /** Symbols the user could try instead (e.g. the offline fixtures). */
  suggestedSymbols?: readonly string[];
  /** The symbol that could not be found, when that is what went wrong. */
  symbol?: string;
}

export const GENERIC_LOOKUP_ERROR: LookupError = {
  title: 'Lookup failed',
  message: 'Failed to retrieve stock data.',
  hint: 'Please try again.',
};

const LIVE_API_TITLES: Record<LiveApiError['kind'], string> = {
  unreachable: 'Live API unreachable',
  timeout: 'Live API timed out',
  http: 'Live API error',
  malformed: 'Unexpected API response',
};

/** Maps any thrown value from the service layer into a {@link LookupError}. */
export function toLookupError(err: unknown): LookupError {
  if (err instanceof SymbolNotFoundError) {
    return {
      symbol: err.symbol,
      title: 'Symbol not found',
      message: `"${err.symbol}" is not available from this data source.`,
      hint: err.availableSymbols.length ? 'Try one of the available symbols:' : undefined,
      suggestedSymbols: err.availableSymbols.length ? err.availableSymbols : undefined,
    };
  }

  if (err instanceof LiveApiError) {
    return {
      title: err.status ? `${LIVE_API_TITLES[err.kind]} (HTTP ${err.status})` : LIVE_API_TITLES[err.kind],
      message: err.message,
      hint:
        err.kind === 'unreachable' || err.kind === 'timeout'
          ? 'Check VITE_LIVE_API_BASE_URL and your network connection, or switch to the local JSON source.'
          : undefined,
    };
  }

  if (err instanceof SectorNotFoundError) {
    return { title: 'No ranking for this sector', message: err.message };
  }

  if (err instanceof InvalidSymbolError) {
    return { title: 'Symbol required', message: err.message };
  }

  if (err instanceof WatchlistNotFoundError) {
    return {
      title: 'Watchlist not found',
      message: err.message,
      hint: 'It may have been deleted elsewhere. Reload the list to see what is still there.',
    };
  }

  if (err instanceof InvalidWatchlistError) {
    return { title: 'Watchlist not saved', message: err.message };
  }

  if (err instanceof PortfolioNotFoundError) {
    return {
      title: 'Portfolio not found',
      message: err.message,
      hint: 'It may have been deleted elsewhere. Reload to see whether you still have one.',
    };
  }

  if (err instanceof PortfolioExistsError) {
    return { title: 'Portfolio already exists', message: err.message, hint: 'There is one portfolio per user.' };
  }

  if (err instanceof InvalidPortfolioError) {
    return { title: 'Portfolio not created', message: err.message };
  }

  if (err instanceof InvalidLotError) {
    return { title: 'Lot not added', message: err.message };
  }

  if (err instanceof Error && err.message) {
    return { ...GENERIC_LOOKUP_ERROR, message: err.message };
  }

  return GENERIC_LOOKUP_ERROR;
}

export const DID_YOU_MEAN_HINT = 'Did you mean one of these?';

/**
 * A "symbol not found" error with directory look-alikes offered as suggestions — only when it
 * has none yet: a source that lists what it does have (the offline fixtures) already gives
 * the better advice, since a look-alike would not resolve there either.
 */
export function withSimilarSymbols(error: LookupError, similar: readonly SymbolEntry[]): LookupError {
  if (!error.symbol || similar.length === 0 || error.suggestedSymbols?.length) return error;
  return { ...error, hint: error.hint ?? DID_YOU_MEAN_HINT, suggestedSymbols: similar.map((e) => e.symbol) };
}
