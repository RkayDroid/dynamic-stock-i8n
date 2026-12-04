import type { SymbolDirectoryProvider } from '../data/providers/SymbolDirectoryProvider.ts';
import type { SymbolEntry } from '../types/symbolDirectory.ts';
import { buildSymbolIndex, type SymbolIndex } from './symbolSearch.ts';

/**
 * The app-wide symbol directory: loads the provider's entries once — the first time any
 * symbol field asks — indexes them, and hands the same index to every caller afterwards.
 * A failed load is remembered too: one attempt per page load, so a missing file costs one
 * request, not one per keystroke. The UI treats "no directory" as "no suggestions".
 */
export interface SymbolDirectory {
  /** Loads (once) and indexes the directory; every caller shares the same promise. */
  load(): Promise<SymbolIndex>;
  /** The index when it has already loaded, else `null` — for synchronous consumers. */
  peek(): SymbolIndex | null;
}

export function createSymbolDirectory(provider: SymbolDirectoryProvider): SymbolDirectory {
  let pending: Promise<SymbolIndex> | null = null;
  let loaded: SymbolIndex | null = null;

  return {
    load() {
      if (!pending) {
        pending = provider.load().then((entries) => {
          loaded = buildSymbolIndex(entries);
          return loaded;
        });
      }
      return pending;
    },
    peek: () => loaded,
  };
}

/** A directory over a fixed list, already indexed — for tests and storybook-like previews. */
export function createStaticSymbolDirectory(entries: readonly SymbolEntry[]): SymbolDirectory {
  const index = buildSymbolIndex(entries);
  return { load: () => Promise.resolve(index), peek: () => index };
}
