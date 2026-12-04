import { topPerformersRequestKey, type Sector, type SectorTopPerformers, type TopPerformersQuery } from '../../types/sector.ts';

/**
 * Abstraction over a source of sector rankings (live API, offline JSON fixtures). Kept apart from
 * `StockProvider`: it is keyed by sector rather than by symbol, and the Analysis view can run
 * without it. A source that has no ranking for a sector (for the period and market asked for) must
 * reject with {@link SectorNotFoundError}.
 */
export interface SectorProvider {
  /** The sectors the system ranks — `GET /sector`. */
  getSectors(): Promise<Sector[]>;
  /**
   * A sector's best performers over `query.period` among `query.market` caps —
   * `GET /sector/{key}/top-performers?period=…&market=…`.
   */
  getTopPerformers(sectorKey: string, query: TopPerformersQuery): Promise<SectorTopPerformers>;
}

/** No ranking for the sector (period, market) from this source: an unknown key live, or no file offline. */
export class SectorNotFoundError extends Error {
  readonly sectorKey: string;
  readonly query?: TopPerformersQuery;

  constructor(sectorKey: string, source: string, query?: TopPerformersQuery) {
    const asked = query ? ` (period ${query.period}, market ${query.market})` : '';
    super(`No top performers for sector "${sectorKey}"${asked} in ${source}.`);
    this.name = 'SectorNotFoundError';
    this.sectorKey = sectorKey;
    if (query) this.query = query;
  }
}

/** How long a ranking without a `nextRefreshAt` is reused. */
export const DEFAULT_RANKING_TTL_MS = 5 * 60 * 1000;
/**
 * The least time a ranking is reused, even when its `nextRefreshAt` has already passed (a late
 * server, an old offline capture): switching sectors back and forth never re-requests each time.
 */
export const MIN_RANKING_TTL_MS = 60 * 1000;

export interface CachingSectorProviderOptions {
  /** Current time in ms; injectable for tests. */
  now?: () => number;
}

/**
 * Wraps a provider so answers are reused rather than re-requested: the sector list for the life
 * of the wrapper (it rarely changes), each ranking — one per sector, period and market — until its `nextRefreshAt` — the server says
 * when it will have a new one — but at least {@link MIN_RANKING_TTL_MS}, or
 * {@link DEFAULT_RANKING_TTL_MS} without one. Requests in flight
 * are shared, and failures are not kept, so a retry really asks again.
 */
export function createCachingSectorProvider(
  inner: SectorProvider,
  { now = Date.now }: CachingSectorProviderOptions = {},
): SectorProvider {
  let sectors: Promise<Sector[]> | null = null;
  const rankings = new Map<string, { value: Promise<SectorTopPerformers>; expiresAt: number }>();

  return {
    getSectors() {
      if (!sectors) {
        sectors = inner.getSectors();
        sectors.catch(() => {
          sectors = null;
        });
      }
      return sectors;
    },
    getTopPerformers(sectorKey, query) {
      const key = topPerformersRequestKey(sectorKey, query);
      const cached = rankings.get(key);
      if (cached && now() < cached.expiresAt) return cached.value;

      const value = inner.getTopPerformers(sectorKey, query);
      // Until it settles, the request itself is shared; then it lives until the next refresh.
      const entry = { value, expiresAt: Number.POSITIVE_INFINITY };
      rankings.set(key, entry);
      value.then(
        (ranking) => {
          const refresh = ranking.nextRefreshAt ? Date.parse(ranking.nextRefreshAt) : Number.NaN;
          const at = now();
          entry.expiresAt = Number.isNaN(refresh) ? at + DEFAULT_RANKING_TTL_MS : Math.max(refresh, at + MIN_RANKING_TTL_MS);
        },
        () => {
          if (rankings.get(key) === entry) rankings.delete(key);
        },
      );
      return value;
    },
  };
}
