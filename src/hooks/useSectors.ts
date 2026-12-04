import { useEffect, useState } from 'react';
import type { SectorProvider } from '../data/providers/SectorProvider.ts';
import { toLookupError, type LookupError } from '../errors/lookupError.ts';
import type { Sector } from '../types/sector.ts';

export interface SectorsState {
  status: 'loading' | 'loaded' | 'failed';
  /** In the order served. */
  sectors: Sector[];
  error: LookupError | null;
}

export interface UseSectorsResult extends SectorsState {
  /** Asks for the list again (after a failure). */
  retry: () => void;
}

/** A settled answer, tagged with the request it answers. */
interface Settled extends SectorsState {
  provider: SectorProvider;
  attempt: number;
}

const LOADING: SectorsState = { status: 'loading', sectors: [], error: null };

/**
 * The sectors of `GET /sector`, loaded as soon as there is a provider and again whenever it
 * changes (the offline switch). "Loading" is not stored but derived: it is whatever state has no
 * answer yet for the current provider and attempt — so a late answer for a previous provider
 * can never show, and nothing is set synchronously in the effect.
 */
export function useSectors(provider: SectorProvider): UseSectorsResult {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    let current = true;
    provider.getSectors().then(
      (sectors) => current && setSettled({ provider, attempt, status: 'loaded', sectors, error: null }),
      (err: unknown) => current && setSettled({ provider, attempt, status: 'failed', sectors: [], error: toLookupError(err) }),
    );
    return () => {
      current = false;
    };
  }, [provider, attempt]);

  const state = settled && settled.provider === provider && settled.attempt === attempt ? settled : LOADING;
  return { status: state.status, sectors: state.sectors, error: state.error, retry: () => setAttempt((n) => n + 1) };
}
