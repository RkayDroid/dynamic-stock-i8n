import { useEffect, useState } from 'react';
import { SectorNotFoundError, type SectorProvider } from '../data/providers/SectorProvider.ts';
import { toLookupError, type LookupError } from '../errors/lookupError.ts';
import type { SectorTopPerformers, TopPerformersQuery } from '../types/sector.ts';

/**
 * - `unavailable`: the source has no ranking for the sector (404 / no offline file) — expected,
 *   shown as a quiet note.
 * - `failed`: anything else (unreachable, timeout, malformed) — worth a retry.
 */
export type TopPerformersStatus = 'idle' | 'loading' | 'loaded' | 'unavailable' | 'failed';

export interface TopPerformersState {
  status: TopPerformersStatus;
  /** The sector the state belongs to. */
  sectorKey: string | null;
  data: SectorTopPerformers | null;
  error: LookupError | null;
}

export interface UseTopPerformersResult extends TopPerformersState {
  retry: () => void;
}

/** A settled answer, tagged with the request it answers. */
interface Settled extends TopPerformersState {
  provider: SectorProvider;
  period: TopPerformersQuery['period'];
  market: TopPerformersQuery['market'];
  attempt: number;
}

/**
 * The ranking of `sectorKey` over `query.period` among `query.market` caps
 * (`GET /sector/{key}/top-performers?period=…&market=…`), requested whenever any of them or the
 * provider changes; a `null` key asks for nothing. As in {@link useSectors}, "loading" is derived —
 * an answer only shows for the sector, period, market, provider and attempt it was asked for — so
 * clicking through sectors or periods quickly never shows one ranking under another's name.
 */
export function useTopPerformers(
  provider: SectorProvider,
  sectorKey: string | null,
  { period, market }: TopPerformersQuery,
): UseTopPerformersResult {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    if (sectorKey === null) return;
    let current = true;
    const settle = (answer: Omit<TopPerformersState, 'sectorKey'>) => {
      if (current) setSettled({ provider, attempt, sectorKey, period, market, ...answer });
    };
    provider.getTopPerformers(sectorKey, { period, market }).then(
      (data) => settle({ status: 'loaded', data, error: null }),
      (err: unknown) =>
        settle({ status: err instanceof SectorNotFoundError ? 'unavailable' : 'failed', data: null, error: toLookupError(err) }),
    );
    return () => {
      current = false;
    };
  }, [provider, sectorKey, period, market, attempt]);

  const retry = () => setAttempt((n) => n + 1);
  if (sectorKey === null) return { status: 'idle', sectorKey: null, data: null, error: null, retry };
  const answered =
    settled &&
    settled.provider === provider &&
    settled.sectorKey === sectorKey &&
    settled.period === period &&
    settled.market === market &&
    settled.attempt === attempt;
  if (!answered) return { status: 'loading', sectorKey, data: null, error: null, retry };
  return { status: settled.status, sectorKey, data: settled.data, error: settled.error, retry };
}
