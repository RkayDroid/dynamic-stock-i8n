import { APP_IDENTITY } from '../../config/appIdentity.ts';
import { summarizeLots } from '../../services/portfolioService.ts';
import type { NewLot, NewPortfolio, Portfolio, PortfolioLot } from '../../types/portfolio.ts';
import { InvalidPayloadError } from '../payload.ts';
import { parsePortfolio } from '../portfolioPayload.ts';
import { PortfolioExistsError, PortfolioNotFoundError, type PortfolioProvider } from './PortfolioProvider.ts';

export const LOCAL_PORTFOLIO_SOURCE_LABEL = 'this browser';

/**
 * `localStorage` key, under the app's storage namespace. Bump the suffix if the stored shape ever
 * changes incompatibly.
 */
export const PORTFOLIO_STORAGE_KEY = `${APP_IDENTITY.storageNamespace}.portfolio.v1`;

/**
 * What is stored: the portfolio in the API's own shape, without the `summary` (worked out from the
 * lots on every read, as the server does) — so it is read back with the API's strict parser.
 */
export interface StoredPortfolio {
  portfolioId: string;
  userId?: string;
  cash: Record<string, number>;
  lots: { lotId: string; symbol: string; tradeDate: string; quantity: number; price: number; currency: string }[];
}

/** Synchronous persistence of the one offline portfolio. */
export interface PortfolioStore {
  load(): StoredPortfolio | null;
  save(portfolio: StoredPortfolio | null): void;
}

/** Store over a Web Storage object; an unreadable or off-contract record reads as "no portfolio". */
export function createStoragePortfolioStore(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  key: string = PORTFOLIO_STORAGE_KEY,
): PortfolioStore {
  return {
    load() {
      const raw = storage.getItem(key);
      if (!raw) return null;
      try {
        return toStored(parsePortfolio(JSON.parse(raw)));
      } catch (err) {
        if (err instanceof SyntaxError || err instanceof InvalidPayloadError) return null;
        throw err;
      }
    },
    save(portfolio) {
      if (portfolio) storage.setItem(key, JSON.stringify(portfolio));
      else storage.removeItem(key);
    },
  };
}

/** A deep copy of plain JSON data, so callers never share the stored object. */
const copy = (stored: StoredPortfolio): StoredPortfolio => JSON.parse(JSON.stringify(stored)) as StoredPortfolio;

/** In-memory store for tests and for environments without Web Storage. */
export function createMemoryPortfolioStore(initial: StoredPortfolio | null = null): PortfolioStore {
  let stored = initial && copy(initial);
  return {
    load: () => stored && copy(stored),
    save(next) {
      stored = next && copy(next);
    },
  };
}

/** `localStorage` when the browser allows it (private mode and sandboxed frames may not), else memory. */
export function createDefaultPortfolioStore(): PortfolioStore {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return createMemoryPortfolioStore();
    storage.getItem(PORTFOLIO_STORAGE_KEY);
    return createStoragePortfolioStore(storage);
  } catch {
    return createMemoryPortfolioStore();
  }
}

function toStored(portfolio: Portfolio): StoredPortfolio {
  const stored: StoredPortfolio = {
    portfolioId: portfolio.id,
    cash: { ...portfolio.cash },
    lots: portfolio.lots.map(({ id, ...lot }) => ({ lotId: id, ...lot })),
  };
  if (portfolio.userId !== undefined) stored.userId = portfolio.userId;
  return stored;
}

/** The stored record as the app reads a served portfolio: with the summary worked out from the lots. */
function fromStored(stored: StoredPortfolio): Portfolio {
  const portfolio = parsePortfolio(stored);
  return { ...portfolio, holdings: summarizeLots(portfolio.lots) };
}

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** An 8-character id like the server's (`Pf3kQ9xZ`), from Web Crypto when available. */
export function defaultNewPortfolioId(): string {
  const bytes = new Uint8Array(8);
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('');
}

export interface LocalPortfolioProviderOptions {
  /** Produces ids for the portfolio and its lots (the server does this online). Injectable for tests. */
  newId?: () => string;
  /** Owner recorded on the portfolio, like the server's `userId`. */
  userId?: string;
}

/**
 * Offline {@link PortfolioProvider}: the one portfolio lives in a {@link PortfolioStore}
 * (`localStorage` by default) and behaves like the API — one per user, lots normalised and
 * summed into positions per currency.
 */
export function createLocalPortfolioProvider(
  store: PortfolioStore,
  { newId = defaultNewPortfolioId, userId }: LocalPortfolioProviderOptions = {},
): PortfolioProvider {
  function load(id: string): StoredPortfolio {
    const stored = store.load();
    if (!stored || stored.portfolioId !== id) throw new PortfolioNotFoundError(id, LOCAL_PORTFOLIO_SOURCE_LABEL);
    return stored;
  }

  return {
    async find() {
      const stored = store.load();
      return stored ? fromStored(stored) : null;
    },
    async get(id) {
      return fromStored(load(id));
    },
    async create(portfolio: NewPortfolio) {
      if (store.load()) throw new PortfolioExistsError(LOCAL_PORTFOLIO_SOURCE_LABEL);
      const stored: StoredPortfolio = { portfolioId: newId(), cash: { ...portfolio.cash }, lots: [] };
      if (userId !== undefined) stored.userId = userId;
      store.save(stored);
      return fromStored(stored);
    },
    async addLot(id, lot: NewLot): Promise<PortfolioLot> {
      const stored = load(id);
      const added: PortfolioLot = { id: newId(), ...lot };
      store.save({ ...stored, lots: [...stored.lots, { lotId: added.id, ...lot }] });
      return added;
    },
    async remove(id) {
      load(id);
      store.save(null);
    },
  };
}

/** Default offline provider wired to `localStorage` (memory when unavailable). */
export function createDefaultLocalPortfolioProvider(userId?: string): PortfolioProvider {
  return createLocalPortfolioProvider(createDefaultPortfolioStore(), userId === undefined ? {} : { userId });
}
