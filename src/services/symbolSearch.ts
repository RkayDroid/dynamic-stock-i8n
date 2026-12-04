import type { SymbolEntry } from '../types/symbolDirectory.ts';
import { normalizeSymbol } from '../utils/symbol.ts';

/**
 * Pure rules of the symbol search: how a typed query ranks the directory's entries, and
 * which tickers count as "close to" one that was not found. No state, no I/O.
 *
 * The directory is a few thousand entries, so a linear scan per keystroke is well under a
 * millisecond; the index only pre-computes the upper-cased text so the scan allocates nothing.
 */

/** An entry with the upper-cased text the search matches against. */
interface IndexedEntry {
  entry: SymbolEntry;
  /**
   * Upper-cased `shortName`, blank-padded so word starts are `" X"`. The listing boilerplate
   * ("Common Stock", "American Depositary Shares") is deliberately not searched: "american"
   * should find American Airlines, not every ADR.
   */
  haystack: string;
}

export interface SymbolIndex {
  entries: readonly SymbolEntry[];
  /** @internal */
  indexed: readonly IndexedEntry[];
  /** Symbol → entry, for exact look-ups. */
  bySymbol: ReadonlyMap<string, SymbolEntry>;
}

export function buildSymbolIndex(entries: readonly SymbolEntry[]): SymbolIndex {
  const indexed = entries.map((entry) => ({
    entry,
    haystack: ` ${entry.shortName} `.toUpperCase().replace(/\s+/g, ' '),
  }));
  return { entries, indexed, bySymbol: new Map(entries.map((e) => [e.symbol, e])) };
}

/**
 * Why an entry matched, in rank order: the ticker itself, a ticker starting with the query, a
 * company name starting with it ("micro" → Microsoft), a later word of the name starting with
 * it ("micro" → Advanced Micro Devices), or the name merely containing it ("pine" → Alpine).
 * The dropdown underlines the matching part accordingly.
 */
export type SymbolMatchKind = 'symbol' | 'symbol-prefix' | 'name-start' | 'name-word' | 'name';

export interface SymbolMatch {
  entry: SymbolEntry;
  kind: SymbolMatchKind;
}

const KIND_RANK: Readonly<Record<SymbolMatchKind, number>> = {
  symbol: 0,
  'symbol-prefix': 1,
  'name-start': 2,
  'name-word': 3,
  name: 4,
};

/** Whether a match kind is about the ticker (ordered by ticker) or the name (ordered by name). */
const isSymbolKind = (kind: SymbolMatchKind) => kind === 'symbol' || kind === 'symbol-prefix';

export interface SymbolSearchOptions {
  /** Most matches returned; the dropdown has no room for more. */
  limit?: number;
  /**
   * Symbols to list before the others within the same rank — e.g. the ones with offline
   * fixtures while Offline mode is on, since only they will resolve there.
   */
  preferred?: readonly string[];
}

export const DEFAULT_SYMBOL_SEARCH_LIMIT = 8;

/** The query as it is matched: trimmed, single-spaced, upper-case. */
export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ').toUpperCase();
}

function classify(indexed: IndexedEntry, query: string): SymbolMatchKind | null {
  const { symbol } = indexed.entry;
  if (symbol === query) return 'symbol';
  if (symbol.startsWith(query)) return 'symbol-prefix';
  const at = indexed.haystack.indexOf(query);
  if (at < 0) return null;
  if (at === 1) return 'name-start';
  return indexed.haystack[at - 1] === ' ' ? 'name-word' : 'name';
}

/**
 * Entries matching `query`, best first, by {@link SymbolMatchKind}. Within a kind, preferred
 * symbols lead; then ticker matches go by shorter ticker and name matches by shorter company
 * name (the closest to a whole-name hit), then alphabetically. Blank → nothing.
 */
export function searchSymbols(
  index: SymbolIndex,
  query: string,
  { limit = DEFAULT_SYMBOL_SEARCH_LIMIT, preferred = [] }: SymbolSearchOptions = {},
): SymbolMatch[] {
  const q = normalizeQuery(query);
  if (!q || limit <= 0) return [];
  const preferredSet = new Set(preferred.map(normalizeSymbol));

  const matches: { match: SymbolMatch; rank: number; preferred: number; length: number; text: string }[] = [];
  for (const indexed of index.indexed) {
    const kind = classify(indexed, q);
    if (!kind) continue;
    const { entry } = indexed;
    const text = isSymbolKind(kind) ? entry.symbol : `${indexed.haystack}${entry.symbol}`;
    matches.push({
      match: { entry, kind },
      rank: KIND_RANK[kind],
      preferred: preferredSet.has(entry.symbol) ? 0 : 1,
      length: isSymbolKind(kind) ? entry.symbol.length : entry.shortName.length,
      text,
    });
  }
  matches.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.preferred - b.preferred ||
      a.length - b.length ||
      (a.text < b.text ? -1 : a.text > b.text ? 1 : 0),
  );
  return matches.slice(0, limit).map((m) => m.match);
}

/** Levenshtein distance, abandoned (returning `max + 1`) once it is known to exceed `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(prev[j] + 1, next[j - 1] + 1, prev[j - 1] + cost);
      if (next[j] < rowMin) rowMin = next[j];
    }
    if (rowMin > max) return max + 1;
    prev = next;
  }
  return prev[b.length];
}

export const DEFAULT_SIMILAR_SYMBOLS_LIMIT = 3;

/**
 * "Did you mean…" candidates for a ticker that was not found: directory symbols one edit
 * away (two for tickers of five characters or more) or starting with it, closest and
 * shortest first. A longer ticker that starts with the typed one counts as slightly closer
 * than an edit — a truncated ticker is likelier than a mistyped one ("AAP" → AAPL before AA).
 * The ticker itself is never suggested — it is the one that failed.
 */
export function suggestSimilarSymbols(
  index: SymbolIndex,
  symbol: string,
  limit: number = DEFAULT_SIMILAR_SYMBOLS_LIMIT,
): SymbolEntry[] {
  const target = normalizeSymbol(symbol);
  if (!target || limit <= 0) return [];
  const maxDistance = target.length >= 5 ? 2 : 1;

  const scored: { entry: SymbolEntry; distance: number }[] = [];
  for (const entry of index.entries) {
    if (entry.symbol === target) continue;
    const distance = entry.symbol.startsWith(target)
      ? Math.min(entry.symbol.length - target.length, maxDistance) - 0.5
      : editDistance(entry.symbol, target, maxDistance);
    if (distance <= maxDistance) scored.push({ entry, distance });
  }
  scored.sort(
    (a, b) =>
      a.distance - b.distance ||
      a.entry.symbol.length - b.entry.symbol.length ||
      (a.entry.symbol < b.entry.symbol ? -1 : a.entry.symbol > b.entry.symbol ? 1 : 0),
  );
  return scored.slice(0, limit).map((s) => s.entry);
}
