# Enhancement analysis: symbol directory & search (`stocks.json`)

_Status: **implemented** (Option A below). The analysis is kept as the record of why; §9 lists
what was actually built and where it deviates._

## 1. Where the codebase stands

| Check | Result |
| --- | --- |
| `npm ci` + `tsc -b` + `vite build` | ✅ clean |
| `npm test` | ⚠️ 773 / 774 pass — `localFixtures.test.ts` fails because `public/data/stocks.json` is not an expected fixture |
| `npm run lint` | ⚠️ 2 pre-existing errors (react-hooks v7 rules), unrelated |
| `stocks.json` referenced in `src/`? | ❌ no — and it is absent from `dist/`, so it post-dates the last build |

Everything points at `stocks.json` being the seed for the next feature: **a searchable
directory of symbols** so users can find a ticker by company name instead of knowing it.
The analysis below assumes that; if the intended enhancement is something else, the
"Codebase fit" section still applies.

## 2. What `stocks.json` actually contains

```json
[{ "symbol": "AAPL", "name": "Apple Inc. Common Stock", "exchange": "US" }, …]
```

- **6,663** entries, **751 KB** raw (≈ 90–110 KB gzipped), all `exchange: "US"`, no duplicates, **not sorted**.
- Names are verbose listing names ("Alphabet Inc. Class C Capital Stock", up to 226 chars).
- **370 symbols (5.5 %) fail the app's `SYMBOL_PATTERN`** (`/^[A-Z0-9][A-Z0-9.-]{0,9}$/`):
  - preferred shares use `^` — `ABR^D`, `AGM^E`
  - share classes use `/` — `BRK/A`, `BF/B`, `AKO/A` … while the API and fixtures use **`BRK.A`**
  - at least one has trailing whitespace — `"ECC           "`
  - a few exceed 10 chars (max 14)
- `BRK.A` (an offline fixture symbol) therefore does **not** appear verbatim; it is `BRK/A`.

Consequences: the file must be **normalised at load time** (trim, `/` → `.`, drop or
translate `^`-preferred issues) through a parser in `src/data/`, exactly like every other
untrusted payload — otherwise a user could pick an entry the providers would then reject.

## 3. Where the feature plugs in

There are **four** places a user types a symbol today, all plain `TextField`s:

| Location | Component | Current behaviour |
| --- | --- | --- |
| Analysis lookup | `components/LookupForm.tsx` | controlled text, submit → `service.lookup` |
| Patterns symbol | `components/PatternsPage.tsx` (inline `TextField`) | same, resets results on change |
| Create watchlist | `components/CreateWatchlistDialog.tsx` | multiline free text → `parseSymbolList` |
| Edit watchlist → "Add symbols" | `components/EditWatchlistDialog.tsx` | single-line free text → `parseSymbolList` |

Plus one read-only consumer that would benefit: `ErrorBanner`'s *"Symbol not found"* path
could offer "did you mean…" suggestions from the directory.

## 4. Design options

### Option A — Directory as a new provider-backed service (recommended)

Follow the existing pattern precisely:

```
types/symbolDirectory.ts        SymbolEntry { symbol, name, exchange }
data/symbolDirectory.ts         parseSymbolDirectory(payload): SymbolEntry[]   (trim, normalise, drop invalid)
data/providers/SymbolDirectoryProvider.ts   interface { load(): Promise<SymbolEntry[]> }
  ├─ LocalSymbolDirectoryProvider   fetches data/stocks.json via the existing JsonLoader
  └─ (later) LiveApiSymbolDirectoryProvider  GET {base}/stocks or /search?q=
services/symbolSearch.ts        pure: buildIndex(entries), search(index, query, limit) → ranked matches
hooks/useSymbolDirectory.ts     lazy load-once, cached, { entries, loading, error }
hooks/useSymbolSearch.ts        debounced query → results (pure search over the index)
components/SymbolAutocomplete.tsx  MUI <Autocomplete freeSolo> wrapping the TextField
```

- `SymbolAutocomplete` replaces the `TextField` in `LookupForm` and `PatternsPage`
  (single value), and is used as the *entry* control in the watchlist dialogs (multi-pick
  appending to the existing chip/list model — `toggleSymbolInText` / `appendSymbols` already
  exist for this).
- `freeSolo` keeps today's behaviour intact: a ticker that is not in the directory
  (API-only symbols, or when the directory fails to load) can still be typed and submitted.
- The directory is **source-independent**: it is a static asset served from `public/`, so it
  works in both online and offline modes. Optionally, in offline mode, rank the seven
  `OFFLINE_SYMBOLS` first / badge them, since they are the only ones that will resolve.

**Pros:** matches layering, fully unit-testable (parser, search ranking, hook, component),
no new dependencies (MUI `Autocomplete` is already in the bundle).
**Cons:** more files than a quick hack; needs a decision on how to treat `^`/`/` symbols.

### Option B — Inline search inside each component

Import `stocks.json` directly (`import stocks from '../../public/data/stocks.json'`) and
filter in `LookupForm`.

**Pros:** fastest to ship.
**Cons:** bundles 751 KB into the main chunk (already 666 KB, warned by Vite); duplicates
logic across four inputs; skips payload validation; untestable ranking. Not recommended.

### Option C — Server-side search endpoint

`GET {base}/stocks?q=` on the live API, no local file.

**Pros:** always current; zero client payload.
**Cons:** the backend endpoint doesn't exist; offline mode would have no search; latency on
every keystroke. Viable as a *future* `LiveApiSymbolDirectoryProvider` behind the same
interface — the provider pattern makes this a drop-in later.

## 5. Key implementation decisions (Option A)

1. **Loading strategy.** Lazy-load on first focus of a symbol field via `JsonLoader`
   (`createHttpJsonLoader(import.meta.env.BASE_URL)` already exists in `LocalStockProvider`)
   and cache in module scope / a `useRef`. Never bundle it. Show a subtle "loading
   directory…" state in the dropdown; on failure, degrade silently to a plain text field.

2. **Normalisation rules (in the parser).**
   - `trim()` + upper-case; `/` → `.` (matches `BRK.A` as the API spells it).
   - Drop entries that still fail `SYMBOL_PATTERN` (preferred `^` issues) **or** keep them
     display-only; recommendation: drop, and unit-test the count.
   - Strip boilerplate suffixes for display (`" Common Stock"`, `" Class A Ordinary Shares"`,
     `" American Depositary Shares"`) into a `shortName`, keep `name` for the tooltip.

3. **Search ranking (pure, in `services/symbolSearch.ts`).** For a query `q` (upper-cased):
   1. exact symbol match
   2. symbol prefix
   3. word-prefix on name ("micro" → Microsoft)
   4. substring on name
   Cap at ~8 results; stable sort by symbol length then alphabetically. Pre-compute an
   upper-cased `haystack` per entry once at index build. 6.6k linear scan per keystroke is
   < 1 ms — no need for a trie or Fuse.js.

4. **Debounce** the query ~100–150 ms in the hook (`utils/timing.ts` has `delay`; add
   `useDebouncedValue`). Guard against out-of-order results with the same request-id
   pattern the other hooks use (not strictly needed for sync search but keeps consistency).

5. **Watchlist dialogs.** Keep the free-text box (power users paste lists); add the
   autocomplete as the way to *append* one symbol at a time. For `CreateWatchlistDialog`
   route picks through `toggleSymbolInText`; for `EditWatchlistDialog` through `add([symbol])`.
   Also replace the hard-coded `QUICK_SYMBOLS` names with directory names where available.

6. **Error-banner suggestions.** In `errors/lookupError.ts` → `SymbolNotFoundError`
   already carries `availableSymbols`; extend `ErrorBanner` (or `App`) to add up to 3
   closest directory matches as clickable chips ("Did you mean MSFT?").

7. **Fixture guard test.** Update `localFixtures.test.ts` to exclude `stocks.json` from the
   "nothing else" assertion and add `symbolDirectory.test.ts` that asserts the real file
   parses, has > 6,000 entries, contains `AAPL`/`GOOG`/`TSLA`/`META`/`NFLX`/`RBLX`, and
   resolves `BRK.A` after normalisation.

8. **Accessibility.** MUI `Autocomplete` gives combobox/listbox ARIA for free; keep the
   existing labels (`Stock Symbol (e.g., AAPL, GOOG)`) and `data-testid`s so current tests
   keep passing; assert `option` roles in new tests.

## 6. Test impact

- Existing tests that type into the symbol fields use `getByLabelText(/stock symbol/i)` and
  `user.type(...)`; an `Autocomplete freeSolo` with the same label keeps those green.
- New unit tests: parser (normalisation cases above), search ranking, hook (lazy load,
  cache, failure → empty), component (open on type, pick with keyboard, freeSolo submit).
- `localFixtures.test.ts` — one-line change to the expectation.

## 7. Suggested phasing

| Phase | Scope | Effort |
| --- | --- | --- |
| 0 | Fix the failing fixture test (exclude `stocks.json`) so `main` is green | 15 min |
| 1 | Types + parser + local provider + pure search + tests | ½ day |
| 2 | `useSymbolDirectory` / `useSymbolSearch` + `SymbolAutocomplete`; wire into `LookupForm` and `PatternsPage` | ½–1 day |
| 3 | Watchlist dialogs (append via autocomplete), "did you mean" in `ErrorBanner` | ½ day |
| 4 | Polish: offline badge/ranking of fixture symbols, short names, README/docs update | ¼ day |

## 8. Risks & open questions

- **Which symbols to show offline?** Only 7 resolve. Options: rank them first, badge them,
  or filter the dropdown to them while Offline mode is on. (Recommend: rank + badge; don't
  hide, so users learn the API-only coverage.)
- **Preferred shares / `^` tickers** — does the live API accept them at all? If yes under a
  different spelling (e.g. `ABR-PD`), add a mapping; if unknown, drop them for now.
- **Staleness** — the file is a snapshot; a later `LiveApiSymbolDirectoryProvider` or a
  build-time refresh script keeps it current without code changes.
- **Bundle/network** — 751 KB uncompressed is fine lazily; ensure the host serves gzip/brotli.
  If it ever matters, pre-process to a compact `[["AAPL","Apple Inc."],…]` array at build time
  (≈ 40 % smaller).

## 9. What was implemented

Option A, as proposed, with these specifics:

| Layer | Files |
| --- | --- |
| types | `types/symbolDirectory.ts` — `SymbolEntry { symbol, name, shortName, exchange? }` |
| data | `data/symbolDirectory.ts` — parser: trim, upper-case, `/`→`.`, drop anything failing `SYMBOL_PATTERN`, de-dupe, sort; `shortenListingName()` strips "Common Stock", "Class A", "American Depositary Shares"… |
| data/providers | `SymbolDirectoryProvider.ts` — interface + `createLocalSymbolDirectoryProvider(JsonLoader)` over `data/stocks.json`, `createStaticSymbolDirectoryProvider` for tests, `SymbolDirectoryUnavailableError` |
| services | `symbolSearch.ts` — `buildSymbolIndex`, `searchSymbols` (exact → symbol-prefix → name-word → name; ties: preferred, shorter, alphabetical; limit 8), `editDistance`, `suggestSimilarSymbols`; `symbolDirectoryService.ts` — load-once shared index (`load()` / `peek()`), failure remembered |
| hooks | `useSymbolDirectory.ts` — `useSymbolDirectory` (lazy on `enabled`, `loading` derived not stored), `useSymbolSearch`, `useSimilarSymbols` |
| components | `SymbolAutocomplete.tsx` — MUI `Autocomplete freeSolo`; `SymbolSearchConfig` bundle prop; `onPick`, `onEnterText`; underlines the matched text; `offline` badge. Wired into `LookupForm`, `PatternsPage`, `CreateWatchlistDialog` (new "Find a symbol" field appending via `addSymbolToText`), `EditWatchlistDialog` (the "Add symbols" box itself) via `WatchlistPage`/`WatchlistsSection` |
| errors | `LookupError.symbol`, `withSimilarSymbols()` + `DID_YOU_MEAN_HINT`; `App` applies it for the live source only |
| app | `App` prop `symbolDirectory?: SymbolDirectory \| null`; builds one `SymbolSearchConfig` per source (`preferredSymbols: OFFLINE_SYMBOLS`, badge `offline` when offline) |
| tests | unit tests for every new module; `localFixtures.test.ts` now excludes and separately validates `stocks.json`; App tests cover pick→lookup, BRK.A spelling, offline ranking/badge, did-you-mean (live only), Patterns sharing, `null` directory; `App.default.test.tsx` asserts a single `/data/stocks.json` fetch on first focus |

Deviations from the proposal:

- **No debounce.** A scan of 6.6k pre-upper-cased strings is sub-millisecond; results update per keystroke.
- **Edit dialog:** the existing "Add symbols" box *became* the type-ahead (rather than adding a second field), keeping the comma-list + Add-button behaviour. The create dialog gained a separate search field above the free-text area, since that area is multiline.
- **`^` preferred issues are dropped** (370 entries) rather than mapped — the API's spelling for them is unknown.
- **Offline suggestions are ranked and badged, not filtered**, so users still discover API-only coverage.
- `App` accepts `symbolDirectory={null}` to switch the feature off (used by navigation tests).

## 10. Review follow-ups

After local testing, two adjustments:

1. **Fixed width.** MUI's `renderInput` hands the inner `TextField` `fullWidth: props.fullWidth ?? true`,
   so passing `fullWidth={false}` to the Autocomplete made the inner field shrink to its content.
   The inner field is now always `fullWidth` (it fills the Autocomplete root) and the root takes a
   fixed `LAYOUT.symbolInput = 400` px from the `md` breakpoint (100 % below it). `layout.test.ts`
   and a `LookupForm` test pin this.
2. **Hybrid two-step lookup.** Picking a suggestion used to run the lookup at once, so the "Find"
   button turned into a bare spinner and search-for-symbol blurred into fetch-its-data. Now:
   - the field reads as a search: 🔍 adornment, label "Search stock symbol or company", and a
     helper line that says "Ticker or company name" until the text is a known ticker, then
     "✓ Apple Inc." (the directory's short name) — the search has found its symbol;
   - a pick only fills the field (`onPick` → `onSymbolChange`);
   - the button is labelled **Get data**, always visible, and keeps its label while loading
     (spinner as its icon). Enter still submits, as before.
   The Patterns field shares the same search/hint treatment; its "Find patterns" button was already
   a distinct second step.

### Second review round

1. **Leading icon is a control.** The magnifier is an `IconButton` that focuses the field
   (`tabIndex={-1}`, so Tab order is unchanged). When the text is a known ticker it is replaced by
   a ✕ (`aria-label "Clear symbol"`, title "Clear AAPL") that clears the field and keeps focus.
   MUI's own trailing clear indicator is hidden so there is one clear control. The button's
   padding is cancelled by a negative margin, so the icon sits exactly where the plain icon did.
2. **Name search ranking.** Name search existed but ranked badly against the real file ("micro" →
   MU, AMD, RMT…; "american" → Chinese ADRs). Two causes, both fixed in `symbolSearch.ts`:
   the full listing name (with "American Depositary Shares" etc.) was searched — now only the
   stripped `shortName` is; and name matches were ordered by *ticker* length — now a new
   `name-start` kind ranks names beginning with the query above later-word matches, and name
   matches order by company-name length then alphabetically.

### Third review round — selection vs. text

A symbol is now a *selection* (green `success` pill, like a watchlist chip) only when it was
picked from the list, confirmed with Enter / by leaving the field while spelling an exact ticker,
or filled in by the app (watchlist click, error-banner chip, Patterns pre-fill). Text being typed
is never a selection, even if it momentarily spells a ticker — so typing `GOOGL` never snaps to
`GOOG`. Implementation (`SymbolAutocomplete`):

- `typing` state holds the uncommitted text; the field is *editing* while `typing === value`.
  A pick / Enter / blur commits (`typing = null`) and normalises the parent's value to the
  canonical ticker; a parent-driven value change is committed by construction.
- With a selection the text lives in the pill and the `<input>` is empty, so typing starts a
  fresh search that replaces the pill; Backspace or the leading ✕ clears it.
- Enter is decided at the input (before MUI's root handler): `onEnterText` → never submit;
  exact ticker while editing → select, don't submit; otherwise the form decides.
- `onSelectionChange({ entry, resolvable })` reports the selection (and on mount). `LookupForm`
  enables **Get data** only with an `entry`, unless `resolvable` is false (no directory, or it
  failed to load), in which case free text is accepted as before.
- Helper line: hint → "Apple Inc. — press Enter to select" (typed, not selected) → "✓ Apple Inc.".
- "Did you mean" now ranks a longer ticker starting with the typed one ahead of same-distance
  edits (`AAP` → AAPL before AA/AP): truncation is likelier than a typo.

Consequence to be aware of: with a directory present, a ticker it does not list cannot be looked
up from the Analysis form (Get data stays disabled). The 370 `^`-preferred issues and any
non-US/API-only tickers are therefore unreachable there until the directory covers them.
