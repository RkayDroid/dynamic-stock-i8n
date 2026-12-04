import { useEffect, useMemo, useRef } from 'react';

/** Tells an async request whether it may still update state. */
export type IsCurrent = () => boolean;

export interface LatestRequest {
  /**
   * Starts a request, superseding any in flight. The returned predicate stays true while this
   * is the most recent request and the component is mounted — check it before every `setState`.
   */
  begin(): IsCurrent;
  /** Supersedes any request in flight without starting a new one (e.g. on reset). */
  cancel(): void;
}

/**
 * The "only the latest request may update state" guard shared by every lookup hook. Rapid
 * successive lookups can't race, and nothing is set after unmount. Stable across renders.
 */
export function useLatestRequest(): LatestRequest {
  const requestId = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return useMemo(
    () => ({
      begin() {
        const id = ++requestId.current;
        return () => mounted.current && id === requestId.current;
      },
      cancel() {
        requestId.current++;
      },
    }),
    [],
  );
}
