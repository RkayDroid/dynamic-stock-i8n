import type { SymbolEntry } from '../../types/symbolDirectory.ts';
import { InvalidPayloadError } from '../payload.ts';
import { parseSymbolDirectory } from '../symbolDirectory.ts';
import { createHttpJsonLoader, LOCAL_DATA_DIR, type JsonLoader } from './LocalStockProvider.ts';

/**
 * Abstraction over where the list of searchable symbols comes from. Today that is the
 * bundled `public/data/stocks.json`; a live `GET /stocks` (or `/search?q=`) can stand behind
 * the same interface later. The directory is independent of the stock data source: it only
 * helps find a ticker, which the chosen source then resolves (or not).
 */
export interface SymbolDirectoryProvider {
  /** Every entry the user can search, normalised (see `data/symbolDirectory.ts`). */
  load(): Promise<SymbolEntry[]>;
}

/** Raised when the directory cannot be read at all; the UI then simply offers no suggestions. */
export class SymbolDirectoryUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'SymbolDirectoryUnavailableError';
  }
}

/** `data/stocks.json`, relative to the Vite base URL. */
export const LOCAL_SYMBOL_DIRECTORY_PATH = `${LOCAL_DATA_DIR}/stocks.json`;

/** {@link SymbolDirectoryProvider} over the bundled `public/data/stocks.json`. */
export function createLocalSymbolDirectoryProvider(loadJson: JsonLoader): SymbolDirectoryProvider {
  return {
    async load() {
      let payload: unknown;
      try {
        payload = await loadJson(LOCAL_SYMBOL_DIRECTORY_PATH);
      } catch (err) {
        throw new SymbolDirectoryUnavailableError(`Could not load ${LOCAL_SYMBOL_DIRECTORY_PATH}.`, { cause: err });
      }
      if (payload === null) {
        throw new SymbolDirectoryUnavailableError(`The symbol directory ${LOCAL_SYMBOL_DIRECTORY_PATH} is missing.`);
      }
      try {
        return parseSymbolDirectory(payload);
      } catch (err) {
        if (err instanceof InvalidPayloadError) {
          throw new SymbolDirectoryUnavailableError(
            `The symbol directory ${LOCAL_SYMBOL_DIRECTORY_PATH} is malformed: ${err.reason}.`,
            { cause: err },
          );
        }
        throw err;
      }
    },
  };
}

/** Default directory provider wired to `public/data/`. */
export function createDefaultLocalSymbolDirectoryProvider(
  baseUrl: string = import.meta.env.BASE_URL,
): SymbolDirectoryProvider {
  return createLocalSymbolDirectoryProvider(createHttpJsonLoader(baseUrl));
}

/** A provider over a fixed list — for tests and for callers that already hold the entries. */
export function createStaticSymbolDirectoryProvider(entries: readonly SymbolEntry[]): SymbolDirectoryProvider {
  return { load: async () => [...entries] };
}
