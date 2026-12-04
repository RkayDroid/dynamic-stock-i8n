import axios, { isAxiosError } from 'axios';
import type { LiveApiConfig } from '../../config/liveApiConfig.ts';
import type { Sector, SectorTopPerformers, TopPerformersQuery } from '../../types/sector.ts';
import { parseSectorList, parseTopPerformers } from '../sectors.ts';
import {
  LIVE_API_SOURCE_LABEL,
  liveApiHeaders,
  parseLiveApiResponse,
  toLiveApiError,
  type LiveApiProviderOptions,
} from './LiveApiStockProvider.ts';
import { SectorNotFoundError, type SectorProvider } from './SectorProvider.ts';
import { LiveApiError } from './StockProvider.ts';

/* ---------------------------------------------------------------------------
 * API contract (payload shapes are documented next to the parser in src/data/sectors.ts)
 *
 *   GET {baseUrl}/sector                              → the sectors the system ranks
 *   GET {baseUrl}/sector/{KEY}/top-performers?period={PERIOD}&market={MARKET}
 *                                                     → a sector's best performers
 *       PERIOD ∈ today | last-year                    (ranked by changePercent | fiftyTwoWeekChangePercent)
 *       MARKET ∈ small | mid | mid-large | large      (market-cap bucket; bounds echoed in `filters`)
 *       Both are optional server-side; the client always sends both, so the ranking never rests
 *       on a server default (see DEFAULT_TOP_PERFORMERS_QUERY).
 *   Authorization: Bearer {apiKey}                    (only when configured)
 *
 *   404 on top-performers → no ranking for that sector, period and market
 * ------------------------------------------------------------------------- */

function sectorBase(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/sector`;
}

/** `{base}/sector`. */
export function buildSectorsUrl(baseUrl: string): string {
  return sectorBase(baseUrl);
}

/** `{base}/sector/{KEY}/top-performers?period={PERIOD}&market={MARKET}`. */
export function buildTopPerformersUrl(baseUrl: string, sectorKey: string, { period, market }: TopPerformersQuery): string {
  const params = new URLSearchParams({ period, market });
  return `${sectorBase(baseUrl)}/${encodeURIComponent(sectorKey)}/top-performers?${params}`;
}

/** {@link SectorProvider} backed by the live API, with the stock API's base URL, key and timeout. */
export function createLiveApiSectorProvider(
  config: Omit<LiveApiConfig, 'userId'>,
  { client = axios }: LiveApiProviderOptions = {},
): SectorProvider {
  const headers = liveApiHeaders(config);

  /** `what` names the request in error messages ("the sector list", "sector technology"). */
  async function request<T>(
    url: string,
    what: string,
    parse: (payload: unknown) => T,
    notFound?: { sectorKey: string; query: TopPerformersQuery },
  ): Promise<T> {
    try {
      const response = await client.get(url, { headers, timeout: config.timeoutMs });
      return parseLiveApiResponse(parse, response.data, what);
    } catch (err) {
      // A 404 means "no such sector" here, not the stock API's "no such symbol".
      if (isAxiosError(err) && err.response?.status === 404) {
        if (notFound) throw new SectorNotFoundError(notFound.sectorKey, LIVE_API_SOURCE_LABEL, notFound.query);
        throw new LiveApiError('http', `The live API responded with HTTP 404 for ${what}.`, { status: 404, url });
      }
      throw toLiveApiError(err, what, url);
    }
  }

  return {
    getSectors(): Promise<Sector[]> {
      return request(buildSectorsUrl(config.baseUrl), 'the sector list', parseSectorList);
    },
    getTopPerformers(sectorKey, query): Promise<SectorTopPerformers> {
      return request(
        buildTopPerformersUrl(config.baseUrl, sectorKey, query),
        `sector ${sectorKey} (${query.period}, ${query.market})`,
        (payload) => parseTopPerformers(payload, { sectorKey, query }),
        { sectorKey, query },
      );
    },
  };
}
