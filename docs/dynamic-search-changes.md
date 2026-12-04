# Symbol search enhancement — before / after analysis

Scope: everything between the `baseline` commit (`b162ef0`) and the current working tree of
`dynamic-stock-lite`. All figures were measured with `git` / `wc` / `vitest`, not estimated.

---

## 1. Summary

| | Before | After | Δ |
| --- | ---: | ---: | ---: |
| Source files (`src/**`, non-test) | 79 | 85 | +6 |
| Source LOC (non-test) | 7,439 | 8,521 | **+1,082** |
| Test files | 66 | 72 | +6 |
| Test LOC | 7,235 | 8,430 | **+1,195** |
| Tests | 774 | 880 | **+106** |
| Tests passing | 773 / 774 ⚠️ | **880 / 880** ✅ | |
| `tsc -b` | clean | clean | |
| `vite build` | ok | ok | |
| ESLint errors | 2 (pre-existing) | **0** | −2 |
| Main JS bundle (minified) | 666 kB | 702 kB | +36 kB (MUI `Autocomplete` + `Popper`; the 751 kB directory is **not** bundled) |
| `public/data/stocks.json` | present, unused, breaking a test | consumed, validated, lazily fetched | |

Test LOC grew slightly more than source LOC: every new module has a co-located test file and
the feature's UI contract (selection, keyboard, gating) is pinned at component and app level.

---

## 2. Goals and where they landed

| Goal (from the original request + review rounds) | Status |
| --- | --- |
| Project overview, implementation analysis, README | ✅ `README.md`, `docs/symbol-search-enhancement.md` |
| Search symbols by **ticker or company name** from `stocks.json` | ✅ all four symbol fields |
| Fixed-width search field (not sized by its content) | ✅ `LAYOUT.symbolInput = 400 px` |
| Hybrid two-step flow: *search for symbol* → *get data* | ✅ "Get data" button, always visible, labelled while loading |
| Leading icon is a control: 🔍 focuses, ✕ clears a selected symbol; style unchanged | ✅ |
| Company-name search actually useful (ranking) | ✅ `micro` → Microsoft/Micron, `american` → American Airlines |
| Picked symbol shown as a **green pill** (watchlist style); typed ≠ selected | ✅ |
| **Get data enabled only for a selected symbol** | ✅ (free text only when no directory is available) |

---

## 3. Before

- A clean, well-layered React 19 / TS 6 / MUI 9 / Vite 8 app: `data/` (parsers + providers) →
  `services/` (pure logic) → `hooks/` (async state) → `components/`.
- **`public/data/stocks.json`** (6,663 US listings, 751 kB) had been added after the last
  build. Nothing in `src/` referenced it, and `localFixtures.test.ts` asserted the data folder
  held *only* the per-symbol fixtures → **1 failing test**.
- Every place a ticker was entered was a plain `TextField`: Analysis lookup, Patterns symbol,
  Create-watchlist free text, Edit-watchlist "Add symbols". Users had to know the ticker.
- A not-found ticker on the live API produced an error with no help.

---

## 4. After — what was built

### 4.1 New modules (all with co-located tests)

| Layer | File | LOC | Purpose |
| --- | --- | ---: | --- |
| types | `types/symbolDirectory.ts` | 14 | `SymbolEntry { symbol, name, shortName, exchange? }` |
| data | `data/symbolDirectory.ts` | 107 | Parser: normalise feed spellings (`BRK/A` → `BRK.A`, trim), drop un-servable tickers (`ABR^D`), de-dupe, sort; `shortenListingName()` strips "Common Stock", "Class A", "American Depositary Shares"… |
| data | `data/providers/SymbolDirectoryProvider.ts` | 66 | Provider interface + local impl over `data/stocks.json` (reuses `JsonLoader`), static impl for tests, `SymbolDirectoryUnavailableError` |
| services | `services/symbolSearch.ts` | 179 | Pure ranked search (`symbol` → `symbol-prefix` → `name-start` → `name-word` → `name`), `editDistance`, `suggestSimilarSymbols` ("did you mean") |
| services | `services/symbolDirectoryService.ts` | 40 | Load-once shared index (`load()` / `peek()`), failure remembered |
| hooks | `hooks/useSymbolDirectory.ts` | 104 | `useSymbolDirectory` (lazy, derived `loading`), `useSymbolSearch`, `useSimilarSymbols` |
| components | `components/SymbolAutocomplete.tsx` | 406 | The one symbol field: MUI `Autocomplete freeSolo`, selection model, pill, leading control icon, helper line, `onSelectionChange` |
| | **Total new source** | **916** | |

### 4.2 Modified files

| File | + | − | Change |
| --- | ---: | ---: | --- |
| `App.tsx` | 57 | 4 | Creates the directory once; per-source `SymbolSearchConfig` (offline → fixture symbols preferred + badged); "did you mean" on live 404s; `symbolDirectory` prop (`null` disables) |
| `components/LookupForm.tsx` | 39 | 16 | Search field + **Get data** button gated on `SymbolSelection` |
| `components/PatternsPage.tsx` | 20 | 10 | Same search field |
| `components/CreateWatchlistDialog.tsx` | 31 | 1 | "Find a symbol" field appending via `addSymbolToText` |
| `components/EditWatchlistDialog.tsx` | 28 | 15 | "Add symbols" box became the type-ahead (comma list + Add kept) |
| `components/WatchlistPage.tsx`, `WatchlistsSection.tsx` | 11 | 0 | Pass `symbolSearch` through |
| `errors/lookupError.ts` | 16 | 0 | `LookupError.symbol`, `withSimilarSymbols()` |
| `services/watchlistService.ts` | 11 | 0 | `addSymbolToText()` (append-only, text preserved) |
| `layout.ts` | 9 | 4 | `symbolInput: '30%'` → `400` px |

### 4.3 Behaviour, end to end

```
 type "micro"  ──▶  🔍 [micro        ]   Ticker or company name          [Get data] (disabled)
                      ├ MSFT  Microsoft Corporation
                      ├ MU    Micron Technology
                      └ …
 pick MSFT     ──▶  ✕ [ (MSFT) |     ]   ✓ Microsoft Corporation        [Get data] (enabled)
 Get data      ──▶  fetch /stock/MSFT …  (button keeps its label, spinner as icon)
 type "aapl"   ──▶  🔍 [aapl         ]   Apple Inc. — press Enter to select   (disabled)
 Enter         ──▶  ✕ [ (AAPL) |     ]   ✓ Apple Inc.                   (enabled)
 Backspace / ✕ ──▶  🔍 [             ]   Ticker or company name          (disabled)
```

- A **selection** comes only from: picking a row, Enter/blur on an exact ticker, or the app
  filling the field (watchlist click, error-banner chip, Patterns pre-fill). Typing alone never
  selects — `GOOGL` does not snap to `GOOG` on the way.
- Offline mode: the seven fixture symbols rank first among equal matches and carry an `offline`
  badge (ranked and badged, not filtered, so API-only coverage stays discoverable).
- Directory missing / failed to load → fields are plain text boxes and free text is accepted
  (`resolvable: false`), so a missing `stocks.json` can never make the app un-searchable.
- The directory is fetched **once**, lazily (first focus, or a pre-filled field), shared by
  every field, never bundled.

---

## 5. Tests introduced

### 5.1 New test files (63 tests)

| File | Tests | Covers |
| --- | ---: | --- |
| `data/symbolDirectory.test.ts` | 11 | Short-name stripping cases, normalisation (`BRK/A`, blanks), rejected entries (preferred `^`, over-long, blank, wrong type), de-dupe/sort, non-array body |
| `data/providers/SymbolDirectoryProvider.test.ts` | 5 | Path, parse, missing file, malformed file (reason), transport failure (cause), static provider |
| `services/symbolSearch.test.ts` | 17 | Query normalisation, rank tiers, name-start vs name-word, boilerplate not searched, tie-breaks, preferred-first, limits, `editDistance` (+ early exit), "did you mean" rules |
| `services/symbolDirectoryService.test.ts` | 3 | Load-once for concurrent callers, failure remembered, static directory |
| `hooks/useSymbolDirectory.test.tsx` | 7 | Lazy on `enabled`, adopt already-loaded, failure stops retries, inert without directory, search + preferred, loading state, similar symbols on demand |
| `components/SymbolAutocomplete.test.tsx` | 20 | Suggestions & highlighting, pick by click/keyboard, pill (text, title, colour), Enter semantics (submit / select / `onEnterText`), preferred badge, lazy load + loading text, degrade on failure, no-search mode, leading 🔍/✕ control, `onSelectionChange` (mount/pick/clear/failure), no-snap while typing, Backspace, blur-selects |

### 5.2 Tests added to existing files (43 tests)

| File | Before → After | What was added |
| --- | --- | --- |
| `App.test.tsx` | 23 → 32 | Pick → pill → Get data fetches (and nothing before); `BRK.A` spelling; offline ranking/badge vs online; live-404 "did you mean" (click → lookup); offline 404 keeps fixture list; Patterns shares directory; Get data gated on selection; watchlist click arrives selected; `symbolDirectory={null}` |
| `App.default.test.tsx` | 4 → 6 | Exactly one `/data/stocks.json` fetch on first focus, shared by Patterns; lookups still work when it 404s |
| `components/LookupForm.test.tsx` | 7 → 12 | Hint → "press Enter to select" → "✓ Company"; Get data disabled for free text; pre-filled symbol selected at once; directory-failure fallback; fixed pixel width; labelled loading state |
| `components/CreateWatchlistDialog.test.tsx` | 12 → 15 | Field absent without directory; pick appends & clears; Enter adds without submitting |
| `components/EditWatchlistDialog.test.tsx` | 15 → 16 | Pick / ↓+Enter adds to the list without submitting |
| `errors/lookupError.test.ts` | 5 → 7 | `withSimilarSymbols` adds / leaves alone |
| `data/localFixtures.test.ts` | 4 → 8 | `stocks.json`: > 6,000 entries, unique & sorted, every offline symbol incl. `BRK.A`, readable short names, nothing a provider would reject |
| `layout.test.ts` | 2 → 3 | Pixel width, minimum comfortable size |
| `services/watchlistService.test.ts` | 30 → 31 | `addSymbolToText` |

Total: **+106 tests** (774 → 880). Existing tests that covered the old plain `TextField`
(label, typing, Enter-submits) kept passing against the new field in plain mode, which is
what guaranteed the "degrade to a text box" contract.

---

## 6. Gaps found and fixed

### 6.1 In the baseline
| # | Gap | Fix |
| --- | --- | --- |
| 1 | `stocks.json` broke the fixture-guard test | Guard excludes it and validates it separately |
| 2 | No way to find a ticker without knowing it | Type-ahead on all four symbol fields |
| 3 | Live-API "not found" gave no help | "Did you mean…" look-alikes (prefix-extension preferred over edits) |
| 4 | `QUICK_SYMBOLS` / fixture names were the only company names in the app | Directory short names throughout |

### 6.2 In the data (`stocks.json`)
| # | Gap | Fix |
| --- | --- | --- |
| 5 | 370 symbols (5.5 %) not accepted by any endpoint: `ABR^D` preferred issues, `BRK/A` share classes, trailing blanks (`"ECC   "`), > 10 chars | Parser normalises `/`→`.` and trims; drops the rest (tested: nothing offered fails `SYMBOL_PATTERN`) |
| 6 | `BRK.A` (an offline fixture symbol) did not appear verbatim | Found as `BRK.A` after normalisation (tested) |
| 7 | Verbose listing names ("Alphabet Inc. Class C Capital Stock") | `shortName` for display, full name in tooltip |
| 8 | Unsorted | Sorted at parse time |

### 6.3 Found during review rounds
| # | Gap | Root cause | Fix |
| --- | --- | --- | --- |
| 9 | Search box shrank to its content | MUI `renderInput` passes `fullWidth ?? true` to the inner `TextField`; `fullWidth={false}` on the Autocomplete switched it off | Inner field always `fullWidth`; root fixed at 400 px |
| 10 | "Find" button vanished into a spinner; search and fetch blurred together | Pick auto-ran the lookup | Two explicit steps; "Get data" keeps its label while loading |
| 11 | Name search felt broken (`micro` → MU, AMD, RMT…; `american` → Chinese ADRs) | Full listing name incl. "American Depositary Shares" was searched; name matches ordered by *ticker* length | Search `shortName` only; new `name-start` rank; order name matches by name length |
| 12 | Search icon was decoration | — | 🔍 focuses; ✕ clears once a symbol is selected; MUI's trailing clear hidden (one clear control) |
| 13 | Typed text that spelled a ticker was indistinguishable from a deliberate pick; typos could be submitted | "resolved" was derived from text alone | Explicit selection model (`typing` state, commit on pick/Enter/blur/programmatic), green pill, Get data gated |
| 14 | Enter on an exact ticker submitted the form instead of selecting | MUI handles Enter on the root (bubbling), after the input's keydown, so a flag set in its callback was too late | Decision made at the input keydown from current state |
| 15 | Get data would be permanently disabled if `stocks.json` failed to load | — | `resolvable: false` → free text accepted |

### 6.4 Pre-existing lint errors (fixed in the final round)
| # | Rule | Where | Fix |
| --- | --- | --- | --- |
| 16 | `react-hooks/set-state-in-effect` | `App.tsx` — an effect that left the compare view once the compared list had gone | State adjusted *during render* (React's documented pattern for state derived from other state): no frame is committed with the stale view, and the scenario test "falls back to the watchlists when the compared list is not in the other source" still passes |
| 17 | `react-hooks/refs` | `ReferenceDatePicker.tsx` — `anchorEl={fieldRef.current}` read a ref during render | Anchor held in state via a callback ref (`ref={setAnchorEl}`), so the Popover re-renders when the element mounts |

---

## 7. Deliberately not changed / known trade-offs

- **The two pre-existing ESLint errors were fixed in the final round** (see §6.4); the feature
  work itself added none.
- **Unlisted tickers can't be looked up from the Analysis form** while a directory is present
  (the 370 `^`-preferred issues, non-US / API-only symbols) — a direct consequence of gating
  Get data on a selection. A "look up anyway" escape hatch would be the natural follow-up if
  it is ever needed.
- **"Find patterns" is not gated on a selection** (only on a non-empty symbol plus valid dates);
  it was not requested, and it already is a distinct second step.
- **Directory is a snapshot.** A live `/stocks` endpoint can replace the file behind
  `SymbolDirectoryProvider` without UI changes.
- Bundle grew 36 kB (MUI Autocomplete/Popper); the directory itself is served as a static
  asset (~100 kB gzipped) and fetched on demand.

---

## 8. Verification (final state)

```
npx tsc -b            → clean
npx eslint .          → clean (0 problems)
npx vitest run        → 72 files, 880 tests, all passing
npm run build         → dist/assets/index-*.js 702 kB (stocks.json served from dist/data/, not bundled)
```
