import type { Sector, SectorTopPerformers, TopPerformersQuery } from '../../types/sector.ts';
import { InvalidPayloadError } from '../payload.ts';
import { parseSectorList, parseTopPerformers } from '../sectors.ts';
import { createHttpJsonLoader, LOCAL_DATA_DIR, LOCAL_SOURCE_LABEL, type JsonLoader } from './LocalStockProvider.ts';
import { SectorNotFoundError, type SectorProvider } from './SectorProvider.ts';

/** `data/sector.json` — the `/sector` payload. */
export const LOCAL_SECTORS_PATH = `${LOCAL_DATA_DIR}/sector.json`;

/**
 * `data/sector-{key}-{period}-{market}.json` — the `/sector/{key}/top-performers?period=…&market=…`
 * payload, e.g. `data/sector-technology-today-mid-large.json`.
 */
export function localTopPerformersPath(sectorKey: string, { period, market }: TopPerformersQuery): string {
  return `${LOCAL_DATA_DIR}/sector-${encodeURIComponent(sectorKey)}-${period}-${market}.json`;
}

/**
 * The rankings under `public/data/`, as `sector|period|market` (see `topPerformersRequestKey`).
 * Static hosting cannot list a directory, so this is maintained by hand and checked against the
 * folder by `localFixtures.test.ts`. Any other sector, period or market has no ranking offline.
 */
export const OFFLINE_RANKINGS: readonly string[] = ['technology|today|mid-large', 'technology|last-year|large'];

/** Sectors with at least one ranking offline — the ones to open on. */
export const OFFLINE_SECTORS: readonly string[] = [...new Set(OFFLINE_RANKINGS.map((key) => key.split('|')[0]))];

/**
 * Offline {@link SectorProvider} over `public/data/` — captures of the live responses, parsed with
 * the same parsers. A sector, period and market without a file rejects with {@link SectorNotFoundError}.
 */
export function createLocalSectorProvider(loadJson: JsonLoader): SectorProvider {
  async function load<T>(
    path: string,
    parse: (payload: unknown) => T,
    notFound?: { sectorKey: string; query: TopPerformersQuery },
  ): Promise<T> {
    const payload = await loadJson(path);
    if (payload === null) {
      if (notFound) throw new SectorNotFoundError(notFound.sectorKey, LOCAL_SOURCE_LABEL, notFound.query);
      throw new Error(`The offline file ${path} is missing.`);
    }
    try {
      return parse(payload);
    } catch (err) {
      if (err instanceof InvalidPayloadError) {
        throw new Error(`The offline file ${path} is malformed: ${err.reason}.`, { cause: err });
      }
      throw err;
    }
  }

  return {
    getSectors(): Promise<Sector[]> {
      return load(LOCAL_SECTORS_PATH, parseSectorList);
    },
    getTopPerformers(sectorKey, query): Promise<SectorTopPerformers> {
      return load(
        localTopPerformersPath(sectorKey, query),
        (payload) => parseTopPerformers(payload, { sectorKey, query }),
        { sectorKey, query },
      );
    },
  };
}

/** Default offline provider wired to `public/data/`. */
export function createDefaultLocalSectorProvider(baseUrl: string = import.meta.env.BASE_URL): SectorProvider {
  return createLocalSectorProvider(createHttpJsonLoader(baseUrl));
}
