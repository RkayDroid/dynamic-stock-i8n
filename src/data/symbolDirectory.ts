import type { SymbolEntry } from '../types/symbolDirectory.ts';
import { SYMBOL_PATTERN } from '../types/watchlist.ts';
import { normalizeSymbol } from '../utils/symbol.ts';
import { InvalidPayloadError, isRecord, optionalString } from './payload.ts';

/* ---------------------------------------------------------------------------
 * Payload of the symbol directory (`public/data/stocks.json`):
 *
 *   [ { "symbol": "AAPL", "name": "Apple Inc. Common Stock", "exchange": "US" }, … ]
 *
 * A flat export of a US listing feed, so it is not in the shape the stock endpoints want:
 *
 *   - share classes are written with a slash ("BRK/A") where the API spells "BRK.A";
 *   - preferred issues carry a caret ("ABR^D"), which no endpoint of ours accepts;
 *   - a few symbols have trailing blanks ("ECC   ") or exceed the ticker length.
 *
 * The parser normalises what it can (trim, upper-case, "/" → "."), drops what still fails
 * {@link SYMBOL_PATTERN} — an entry the user could pick but no provider would resolve is worse
 * than no entry — skips duplicates and sorts by symbol. Entries without a usable symbol or
 * name are skipped too; only a body that is not an array at all is rejected.
 * ------------------------------------------------------------------------- */

export const SYMBOL_DIRECTORY_SUBJECT = 'symbol directory';

/**
 * Listing boilerplate trimmed off the end of a name for display, longest first so
 * "Class A Common Stock" goes before "Common Stock". Case-insensitive.
 */
const NAME_SUFFIXES: readonly string[] = [
  'American Depositary Shares',
  'American Depository Shares',
  'Depositary Shares',
  'Ordinary Shares',
  'Ordinary Share',
  'Common Shares',
  'Common Stock',
  'Capital Stock',
  'Class A',
  'Class B',
  'Class C',
  'Units',
  'Unit',
  'Warrants',
  'Warrant',
  'Rights',
];

const SUFFIX_PATTERN = new RegExp(
  `(?:[\\s,]+(?:${NAME_SUFFIXES.map((s) => s.replace(/\s+/g, '\\s+')).join('|')}))+\\s*$`,
  'i',
);

/**
 * "Apple Inc. Common Stock" → "Apple Inc."; "Alphabet Inc. Class C Capital Stock" → "Alphabet Inc.".
 * Falls back to the full name when stripping would leave nothing.
 */
export function shortenListingName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const short = trimmed.replace(SUFFIX_PATTERN, '').replace(/[\s,-]+$/, '').trim();
  return short || trimmed;
}

/** The directory's spelling of a ticker as the providers want it: trimmed, upper-case, "/" → ".". */
export function normalizeDirectorySymbol(raw: string): string {
  return normalizeSymbol(raw).replace(/\//g, '.');
}

/** Parses one entry, or returns `null` for one that cannot be offered (bad symbol, no name). */
export function parseSymbolEntry(payload: unknown): SymbolEntry | null {
  if (!isRecord(payload)) return null;
  const rawSymbol = optionalString(SYMBOL_DIRECTORY_SUBJECT, payload.symbol, 'symbol');
  const name = optionalString(SYMBOL_DIRECTORY_SUBJECT, payload.name, 'name');
  if (!rawSymbol || !name) return null;

  const symbol = normalizeDirectorySymbol(rawSymbol);
  if (!SYMBOL_PATTERN.test(symbol)) return null;

  const entry: SymbolEntry = { symbol, name: name.replace(/\s+/g, ' '), shortName: shortenListingName(name) };
  const exchange = optionalString(SYMBOL_DIRECTORY_SUBJECT, payload.exchange, 'exchange');
  if (exchange !== undefined) entry.exchange = exchange;
  return entry;
}

/**
 * Validates a raw directory payload and maps it to usable {@link SymbolEntry}s, sorted by
 * symbol, first occurrence of a symbol winning. Throws {@link InvalidPayloadError} when the
 * body is not an array; individual bad entries are skipped (see the contract above).
 */
export function parseSymbolDirectory(payload: unknown): SymbolEntry[] {
  if (!Array.isArray(payload)) throw new InvalidPayloadError(SYMBOL_DIRECTORY_SUBJECT, 'body is not an array');
  const seen = new Set<string>();
  const entries: SymbolEntry[] = [];
  for (const item of payload) {
    let entry: SymbolEntry | null;
    try {
      entry = parseSymbolEntry(item);
    } catch (err) {
      if (err instanceof InvalidPayloadError) continue; // a non-string field: skip the entry, not the file
      throw err;
    }
    if (!entry || seen.has(entry.symbol)) continue;
    seen.add(entry.symbol);
    entries.push(entry);
  }
  entries.sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  return entries;
}
