import { useEffect, useMemo, useState } from 'react';
import type { SymbolDirectory } from '../services/symbolDirectoryService.ts';
import {
  searchSymbols,
  suggestSimilarSymbols,
  type SymbolIndex,
  type SymbolMatch,
  type SymbolSearchOptions,
} from '../services/symbolSearch.ts';
import type { SymbolEntry } from '../types/symbolDirectory.ts';

export interface SymbolDirectoryState {
  /** The indexed directory once loaded; `null` before that and when loading failed. */
  index: SymbolIndex | null;
  /** True from the first request until it settles. */
  loading: boolean;
  /** True once a load has failed; the directory stays unavailable for this page load. */
  failed: boolean;
}

export interface UseSymbolDirectoryOptions {
  /** Whether the directory is wanted yet — typically once a symbol field is focused. */
  enabled?: boolean;
}

type Outcome = { index: SymbolIndex } | { failed: true } | null;

/**
 * Subscribes a component to the shared {@link SymbolDirectory}: requests the load when first
 * enabled and reflects its outcome. Several components can use it at once; the directory
 * itself makes sure only one request goes out. `loading` is derived, not stored, so nothing
 * is set synchronously inside the effect.
 */
export function useSymbolDirectory(
  directory: SymbolDirectory | undefined,
  { enabled = true }: UseSymbolDirectoryOptions = {},
): SymbolDirectoryState {
  const [outcome, setOutcome] = useState<Outcome>(null);
  // A directory another field already loaded is adopted at once, without a render in "loading".
  const index = outcome && 'index' in outcome ? outcome.index : (directory?.peek() ?? null);
  const failed = outcome !== null && 'failed' in outcome;

  useEffect(() => {
    if (!directory || !enabled || index || failed) return;
    let cancelled = false;
    directory.load().then(
      (loaded) => !cancelled && setOutcome({ index: loaded }),
      () => !cancelled && setOutcome({ failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [directory, enabled, index, failed]);

  return { index, loading: Boolean(directory) && enabled && !index && !failed, failed };
}

export interface UseSymbolSearchOptions extends SymbolSearchOptions, UseSymbolDirectoryOptions {}

export interface SymbolSearchResult {
  /** Best matches for the query, best first; empty while the directory is unavailable. */
  matches: SymbolMatch[];
  /** True while the directory is being fetched for the first time. */
  loading: boolean;
  /** True when a directory is there to search. */
  ready: boolean;
  /** True once loading the directory has failed: free text is all there is. */
  failed: boolean;
  /** The loaded index, for exact look-ups (`bySymbol`); `null` until ready. */
  index: SymbolIndex | null;
}

/**
 * Live search of the directory for `query`. The scan is synchronous and cheap (a few
 * thousand entries), so there is no debounce: every keystroke sees fresh results.
 */
export function useSymbolSearch(
  directory: SymbolDirectory | undefined,
  query: string,
  { enabled = true, limit, preferred }: UseSymbolSearchOptions = {},
): SymbolSearchResult {
  const { index, loading, failed } = useSymbolDirectory(directory, { enabled });
  // Callers tend to pass a fresh array each render; key on its content so the memo holds.
  const preferredKey = preferred?.join(' ') ?? '';
  const matches = useMemo(
    () => (index ? searchSymbols(index, query, { limit, preferred: preferredKey ? preferredKey.split(' ') : [] }) : []),
    [index, query, limit, preferredKey],
  );
  return { matches, loading, ready: index !== null, failed, index };
}

/**
 * "Did you mean…" candidates for a symbol that was not found (`undefined`/blank → none).
 * Loads the directory on demand, so a failed lookup alone is enough to get suggestions.
 */
export function useSimilarSymbols(
  directory: SymbolDirectory | undefined,
  symbol: string | undefined,
  limit?: number,
): SymbolEntry[] {
  const target = symbol?.trim() ?? '';
  const { index } = useSymbolDirectory(directory, { enabled: target.length > 0 });
  return useMemo(() => (index && target ? suggestSimilarSymbols(index, target, limit) : []), [index, target, limit]);
}
