import {
  isRankingMetric,
  MARKET_SIZES,
  metricOfPeriod,
  TOP_PERFORMERS_PERIODS,
  type RankingMetric,
  type Sector,
  type SectorFilters,
  type SectorPerformer,
  type SectorTopPerformers,
  type TopPerformersQuery,
} from '../types/sector.ts';
import { normalizeSymbol } from '../utils/symbol.ts';
import {
  InvalidPayloadError,
  isRecord,
  optionalDate,
  optionalNumber,
  optionalString,
  requiredNumber,
  requiredString,
} from './payload.ts';

/* ---------------------------------------------------------------------------
 * Payload of `GET /sector`:
 *
 *   { "count": 11,
 *     "sectors": [ { "key": "basic-materials", "name": "Basic Materials" }, … ] }
 *
 * Payload of `GET /sector/{key}/top-performers?period={today|last-year}&market={small|mid|mid-large|large}`:
 *
 *   { "sector": { "key": "technology", "name": "Technology" },
 *     "period": "today", "market": "mid-large", "rankedBy": "changePercent", "region": "us",
 *     (a last-year ranking has "period": "last-year" and "rankedBy": "fiftyTwoWeekChangePercent")
 *     "filters": { "minMarketCap": 2000000000, "maxMarketCap": null, "minPrice": 5 },
 *     "asOf": "2026-11-18T20:02:27Z", "nextRefreshAt": "2026-11-18T21:00:00Z", "count": 10,
 *     "performers": [
 *       { "rank": 1, "symbol": "TENB", "name": "Tenable Holdings, Inc.",
 *         "price": 44.37, "change": 5.7700005, "changePercent": 14.948189, "previousClose": 38.6,
 *         "fiftyTwoWeekChangePercent": 49.612404,
 *         "marketCap": 4637003264, "volume": 2945224, "currency": "USD", "exchange": "NMS",
 *         "marketState": "REGULAR", "marketTime": "2026-11-18T20:02:01Z" }, … ] }
 *
 * `count` is not trusted: it is what the arrays hold. Both lists are tolerant per entry — a
 * malformed sector or performer is dropped rather than hiding the rest — but the envelope is
 * strict: a missing array, or a ranking for another sector, period or market than the one asked
 * for, is an error. `rankedBy` names the performer field the ranking is ordered by; a performer
 * without that figure is malformed (the other figure is optional). Without `rankedBy` (older
 * responses, which had no `period`/`market` either) it follows from the period: `changePercent`
 * for `today`, `fiftyTwoWeekChangePercent` for `last-year`. A `rankedBy` the client does not know
 * is treated the same way. `maxMarketCap: null` means no upper bound.
 * Figures are kept as served (`22.707424`); rounding is the UI's business.
 *
 * Offline, the same shapes are read from public/data/sector.json and sector-{key}.json.
 * ------------------------------------------------------------------------- */

export const SECTOR_LIST_SUBJECT = 'sector list';
export const TOP_PERFORMERS_SUBJECT = 'top performers';

/** Parses one `{ key, name }`; throws {@link InvalidPayloadError} when either is missing. */
export function parseSector(subject: string, value: unknown, field = 'sector'): Sector {
  if (!isRecord(value)) throw new InvalidPayloadError(subject, `"${field}" is not an object`);
  return {
    key: requiredString(subject, value.key, `${field}.key`),
    name: requiredString(subject, value.name, `${field}.name`),
  };
}

/** Runs `parse` on every entry, keeping the ones that parse. */
function tolerant<T>(entries: unknown[], parse: (entry: unknown, index: number) => T): T[] {
  const kept: T[] = [];
  entries.forEach((entry, index) => {
    try {
      kept.push(parse(entry, index));
    } catch (err) {
      if (!(err instanceof InvalidPayloadError)) throw err;
    }
  });
  return kept;
}

/** `GET /sector` → the sectors in the order served, without malformed or repeated entries. */
export function parseSectorList(payload: unknown): Sector[] {
  const subject = SECTOR_LIST_SUBJECT;
  if (!isRecord(payload)) throw new InvalidPayloadError(subject, 'not an object');
  if (!Array.isArray(payload.sectors)) throw new InvalidPayloadError(subject, '"sectors" is not an array');
  const seen = new Set<string>();
  return tolerant(payload.sectors, (entry, i) => parseSector(subject, entry, `sectors[${i}]`)).filter((sector) => {
    if (seen.has(sector.key)) return false;
    seen.add(sector.key);
    return true;
  });
}

function parsePerformer(value: unknown, index: number, rankedBy: RankingMetric): SectorPerformer {
  const subject = TOP_PERFORMERS_SUBJECT;
  const at = (field: string) => `performers[${index}].${field}`;
  if (!isRecord(value)) throw new InvalidPayloadError(subject, `"performers[${index}]" is not an object`);

  const performer: SectorPerformer = {
    // A missing rank falls back to the position in the list, which is the ranking anyway.
    rank: optionalNumber(subject, value.rank, at('rank')) ?? index + 1,
    symbol: normalizeSymbol(requiredString(subject, value.symbol, at('symbol'))),
    price: requiredNumber(subject, value.price, at('price')),
    // The figure the ranking is by must be there; the other one may not be.
    [rankedBy]: requiredNumber(subject, value[rankedBy], at(rankedBy)),
  };
  const optional = {
    changePercent: optionalNumber(subject, value.changePercent, at('changePercent')),
    fiftyTwoWeekChangePercent: optionalNumber(subject, value.fiftyTwoWeekChangePercent, at('fiftyTwoWeekChangePercent')),
    name: optionalString(subject, value.name, at('name')),
    change: optionalNumber(subject, value.change, at('change')),
    previousClose: optionalNumber(subject, value.previousClose, at('previousClose')),
    marketCap: optionalNumber(subject, value.marketCap, at('marketCap')),
    volume: optionalNumber(subject, value.volume, at('volume')),
    currency: optionalString(subject, value.currency, at('currency'))?.toUpperCase(),
    exchange: optionalString(subject, value.exchange, at('exchange'))?.toUpperCase(),
    marketState: optionalString(subject, value.marketState, at('marketState'))?.toUpperCase(),
    marketTime: optionalDate(subject, value.marketTime, at('marketTime')),
  };
  for (const [field, v] of Object.entries(optional)) {
    if (v !== undefined && !(field in performer)) (performer as unknown as Record<string, unknown>)[field] = v;
  }
  return performer;
}

function parseFilters(value: unknown): SectorFilters | undefined {
  if (value === undefined || value === null) return undefined;
  const subject = TOP_PERFORMERS_SUBJECT;
  if (!isRecord(value)) throw new InvalidPayloadError(subject, '"filters" is not an object');
  const filters: SectorFilters = {};
  const minMarketCap = optionalNumber(subject, value.minMarketCap, 'filters.minMarketCap');
  const maxMarketCap = optionalNumber(subject, value.maxMarketCap, 'filters.maxMarketCap');
  const minPrice = optionalNumber(subject, value.minPrice, 'filters.minPrice');
  if (minMarketCap !== undefined) filters.minMarketCap = minMarketCap;
  if (maxMarketCap !== undefined) filters.maxMarketCap = maxMarketCap;
  if (minPrice !== undefined) filters.minPrice = minPrice;
  return Object.keys(filters).length ? filters : undefined;
}

export interface TopPerformersContext {
  /** The sector that was asked for; a ranking for any other is rejected. */
  sectorKey?: string;
  /** The period and market that were asked for; a ranking that says it is for others is rejected. */
  query?: TopPerformersQuery;
}

/**
 * An echoed query value: `undefined` when not served, else one the client knows. A value it does
 * not know cannot be the one asked for, so it is an error rather than dropped.
 */
function echoed<T extends string>(value: unknown, field: string, known: readonly T[]): T | undefined {
  const str = optionalString(TOP_PERFORMERS_SUBJECT, value, field);
  if (str === undefined) return undefined;
  const match = known.find((candidate) => candidate === str);
  if (match === undefined) throw new InvalidPayloadError(TOP_PERFORMERS_SUBJECT, `"${field}" is not a known value ("${str}")`);
  return match;
}

/** `GET /sector/{key}/top-performers` → the ranking, best first, one entry per symbol. */
export function parseTopPerformers(payload: unknown, { sectorKey, query }: TopPerformersContext = {}): SectorTopPerformers {
  const subject = TOP_PERFORMERS_SUBJECT;
  if (!isRecord(payload)) throw new InvalidPayloadError(subject, 'not an object');
  const sector = parseSector(subject, payload.sector);
  if (sectorKey !== undefined && sector.key !== sectorKey) {
    throw new InvalidPayloadError(subject, `ranking is for "${sector.key}", not "${sectorKey}"`);
  }
  const period = echoed(payload.period, 'period', TOP_PERFORMERS_PERIODS);
  const market = echoed(payload.market, 'market', MARKET_SIZES);
  if (query && period !== undefined && period !== query.period) {
    throw new InvalidPayloadError(subject, `ranking is for period "${period}", not "${query.period}"`);
  }
  if (query && market !== undefined && market !== query.market) {
    throw new InvalidPayloadError(subject, `ranking is for market "${market}", not "${query.market}"`);
  }
  const servedMetric = optionalString(subject, payload.rankedBy, 'rankedBy');
  const rankedBy = isRankingMetric(servedMetric) ? servedMetric : metricOfPeriod(period ?? query?.period);
  if (!Array.isArray(payload.performers)) throw new InvalidPayloadError(subject, '"performers" is not an array');

  const seen = new Set<string>();
  const performers = tolerant(payload.performers, (entry, index) => parsePerformer(entry, index, rankedBy))
    .sort((a, b) => a.rank - b.rank)
    .filter((p) => {
      if (seen.has(p.symbol)) return false;
      seen.add(p.symbol);
      return true;
    });

  const result: SectorTopPerformers = { sector, rankedBy, performers };
  if (period !== undefined) result.period = period;
  if (market !== undefined) result.market = market;
  const region = optionalString(subject, payload.region, 'region');
  const filters = parseFilters(payload.filters);
  const asOf = optionalDate(subject, payload.asOf, 'asOf');
  const nextRefreshAt = optionalDate(subject, payload.nextRefreshAt, 'nextRefreshAt');
  if (region !== undefined) result.region = region;
  if (filters !== undefined) result.filters = filters;
  if (asOf !== undefined) result.asOf = asOf;
  if (nextRefreshAt !== undefined) result.nextRefreshAt = nextRefreshAt;
  return result;
}
