# Before / after analysis: Top performers (period & market), Portfolio, Add-lot price

_Prepared 2026-11-18. **Before** = the baseline commit `0ee4cc8` ("baseline"). **After** = the
current working tree. Every figure below was measured on both trees, not estimated (how: §7)._

The work covered three pieces:

| # | Workstream | What it was |
| --- | --- | --- |
| 1 | **Top performers: API overhaul** | `GET /sector/{key}/top-performers` gained `period` (`today` / `last-year`) and `market` (`small` / `mid` / `mid-large` / `large`), plus new response fields. The UI was broken against it. Fixed, with period and market toggles (option **B + 1** of `top-performers-period-market-options.md`). |
| 2 | **Portfolio (new feature)** | A new view over `POST/GET/DELETE /portfolio` and `POST /portfolio/{id}/lots`: start a portfolio, record lots, value holdings per currency, delete. Online and offline. See `portfolio.md`. |
| 3 | **Add lot: latest price** | The Add lot dialog shows the chosen stock's latest price, with **Use this price**. |

---

## 1. Summary

| Metric | Before | After | Change |
| --- | ---: | ---: | ---: |
| Production code, non-blank lines (`src/**/*.ts(x)`, not tests) | 12,133 | 14,735 | **+2,602 (+21.4 %)** |
| Production files | 116 | 130 | +14 |
| Test code, non-blank lines (`*.test.ts(x)`) | 10,441 | 11,896 | **+1,455 (+13.9 %)** |
| Test files | 91 | 97 | +6 |
| **Test cases** (as run) | **1,216** | **1,319** | **+103 (+8.5 %)** |
| Test cases passing | 1,216 (100 %) | 1,319 (100 %) | — |
| `describe` blocks | 323 | 356 | +33 |
| Line coverage of the 29 new/changed production files | — | **98.4 %** (branches 92.7 %) | — |
| Top-level views | 4 | 5 (+ Portfolio) | +1 |
| **Use cases** — Top performers | 5 | 11 | **+6** |
| **Use cases** — Portfolio | 0 | 11 | **+11** |
| **Defects fixed** — in the baseline, against the new API | — | 9 | **9** |
| **Defects fixed** — found during the work, before hand-over | — | 7 | **7** |
| Open issues / gaps recorded | — | 9 | (§5.3) |
| `tsc -b` / ESLint | clean / clean | clean / clean | — |
| Production bundle (JS, min / gzip) | 763.25 / 241.62 kB | 809.40 / 253.99 kB | +46.15 kB (+6.0 %) / +12.37 kB (+5.1 %) |
| Design docs (`docs/*.md` + README) | 7 | 9 (+12 screenshots) | +2 |

---

## 2. Lines of code

### 2.1 By category

Non-blank lines (physical lines in brackets).

| Category | Files before | Files after | Lines before | Lines after | Change |
| --- | ---: | ---: | ---: | ---: | ---: |
| Production (`src`, not tests) | 116 | 130 | 12,133 (13,224) | 14,735 (16,047) | **+2,602** |
| Tests (`*.test.ts(x)`) | 91 | 97 | 10,441 (11,973) | 11,896 (13,616) | **+1,455** |
| Test support (`src/test/*.ts`) | 4 | 5 | 140 (156) | 225 (248) | +85 |
| Test fixtures (`src/test/*.json`) | 0 | 2 | 0 | 228 | +228 ¹ |
| Offline ranking data (`public/data/sector*.json`) | 2 | 3 | 215 | 409 | +194 |
| Docs (`docs/*.md`, README) | 7 | 9 | 1,406 (1,811) | 1,716 (2,207) | +310 |

¹ 166 of these lines are the baseline's `public/data/sector-technology.json`, **moved** to
`src/test/sector-technology-otc.json`. It still backs the thin-volume / stale-quote tests. The other
62 are the spec's portfolio sample.

### 2.2 By workstream

| Workstream | Production before → after (non-blank) | Change | Prod files (new / modified) | Tests before → after (non-blank) | Change | Test files (new / modified) |
| --- | ---: | ---: | :---: | ---: | ---: | :---: |
| Top performers (API overhaul) | 1,173 → 1,600 | **+427** | 1 / 10 | 844 → 1,381 | +537 ² | 1 / 7 |
| Portfolio + Add-lot price | 305 → 2,444 | **+2,139** | 13 / 4 | 702 → 1,810 | +1,108 | 8 / 4 |
| Shared (App wiring) | 372 → 408 | +36 | 0 / 1 | 906 → 1,029 | +123 | 0 / 2 |
| **Total** | 1,850 → 4,452 | **+2,602** | **14 / 15** | 2,452 → 4,220 | **+1,768** | **9 / 13** |

² Includes the 166-line moved fixture.

**Churn** (lines added / removed, all files): **+5,787 / −411 across 57 files**: 27 added, 29
modified, 1 moved.

| Workstream | Production | Tests | Data | Docs |
| --- | ---: | ---: | ---: | ---: |
| Top performers | +559 / −100 | +669 / −92 | +360 / −166 | +256 |
| Portfolio + Add-lot price | +2,328 / −2 | +1,252 / −5 | — | +97 |
| Shared | +39 / −1 | +155 / −16 | — | README +72 / −29 |

### 2.3 Files

**Added, production (14):** `types/portfolio.ts` (106 lines), `data/portfolioPayload.ts` (164),
`data/providers/PortfolioProvider.ts` (40), `LiveApiPortfolioProvider.ts` (159),
`LocalPortfolioProvider.ts` (162), `services/portfolioService.ts` (326), `hooks/usePortfolio.ts`
(145), `hooks/usePortfolioQuotes.ts` (55), `hooks/useStockQuote.ts` (62),
`components/PortfolioPage.tsx` (238), `PortfolioCurrencySection.tsx` (317),
`CreatePortfolioForm.tsx` (159), `AddLotDialog.tsx` (356), `TopPerformersFilters.tsx` (74).

**Modified, production (15):** `types/sector.ts` (+75 / −3), `data/sectors.ts` (+67 / −17),
`data/providers/SectorProvider.ts` (+21 / −13), `LiveApiSectorProvider.ts` (+24 / −13),
`LocalSectorProvider.ts` (+27 / −13), `hooks/useTopPerformers.ts` (+23 / −10),
`services/sectorAnalytics.ts` (+147 / −14), `components/TopPerformersPanel.tsx` (+30 / −10),
`PerformerCard.tsx` (+28 / −4), `StockCard.tsx` (+43 / −3), `App.tsx` (+39 / −1), `types/view.ts`
(+3 / −1), `components/AppNav.tsx` (+3 / −1), `errors/lookupError.ts` (+22), `utils/format.ts` (+11).

**Added, tests (9):** `PortfolioPage.test.tsx`, `portfolioPayload.test.ts`,
`PortfolioProviders.test.ts`, `usePortfolio.test.tsx`, `useStockQuote.test.tsx`,
`portfolioService.test.ts`, `test/fakePortfolioApi.ts`, `test/portfolio-sample.json`,
`test/sector-technology-otc.json` (moved).

**Data:** `public/data/sector-technology.json` was replaced by
`sector-technology-today-mid-large.json` and `sector-technology-last-year-large.json`, the two
samples supplied.

---

## 3. Use cases

### 3.1 Top performers

| # | Use case | Before | After |
| --- | --- | :---: | :---: |
| T1 | See a sector's leaders (server default: today, ≥ $2B) | ✅ | ✅ |
| T2 | Switch sector | ✅ | ✅ |
| T3 | Open a leader in Analysis with one click | ✅ | ✅ |
| T4 | Be warned about moves on thin or stale trades | ✅ (any ranking) | ✅ **Today only** (by decision) |
| T5 | Offline: see the bundled ranking | ✅ (1 file) | ✅ (2 files) |
| T6 | **Choose the period:** Today / Past year | ❌ | ✅ |
| T7 | **Choose the market-cap bucket:** Small / Mid / Mid + Large / Large, with each bucket's usual range on hover | ❌ | ✅ |
| T8 | **See the ranked figure as the headline** (today's or the 52-week move), and the other one beneath it | ❌ (always today's) | ✅ |
| T9 | **See what qualified and how it is ranked:** bucket with both bounds, price, region, "ranked by …" | ⚠️ (lower bound only) | ✅ |
| T10 | **Keep the period and market** across views and an offline switch | ❌ | ✅ |
| T11 | **Offline rankings per period and market** (`sector-{key}-{period}-{market}.json`) | ❌ | ✅ |

**5 → 11 supported** (T9 was partial before).

### 3.2 Portfolio (new)

| # | Use case | Before | After |
| --- | --- | :---: | :---: |
| P1 | Start a portfolio with opening cash per currency (optional) | ❌ | ✅ |
| P2 | See each currency's cash, cost basis, market value, gain / loss and cash + holdings | ❌ | ✅ |
| P3 | See a holding's shares, average cost, cost basis, last price, market value and gain | ❌ | ✅ |
| P4 | Expand a holding to its lots (trade date, shares, price, cost, lot id) | ❌ | ✅ |
| P5 | Know why a holding is not valued (quoted in another currency, no quote) | ❌ | ✅ |
| P6 | Record a purchase (lot) with validation and a cost preview | ❌ | ✅ |
| P7 | **See the stock's latest price while adding a lot**, and use it in one click | ❌ | ✅ |
| P8 | Add to an existing holding in its own currency (the row's **+**) | ❌ | ✅ |
| P9 | Delete the portfolio and all its lots, after a confirmation | ❌ | ✅ |
| P10 | Open a holding in Analysis | ❌ | ✅ |
| P11 | Use it offline, kept in this browser (survives a reload) | ❌ | ✅ |

**0 → 11.** The other views (Analysis, Watchlist, Compare, Patterns) are unchanged; their use cases
are not counted here.

---

## 4. Test cases

### 4.1 Totals (measured by running the suites)

| | Before | After | Change |
| --- | ---: | ---: | ---: |
| Test files | 91 | 97 | +6 |
| Test cases | 1,216 | 1,319 | **+103** |
| Passed / failed | 1,216 / 0 | 1,319 / 0 | — |
| Suite duration (same machine, indicative) | 126 s | 131 s | +5 s |

The README said "1,211 tests" for the baseline. A run of the baseline gives **1,216**, and that
measured figure is used throughout.

### 4.2 By workstream

| Workstream | New test cases | Existing tests renamed (behaviour changed) |
| --- | ---: | ---: |
| Top performers | **30** | 8 |
| Portfolio + Add-lot price | **73** | 2 (the menu now lists Portfolio) |
| **Total** | **103** | **10** |

Beyond the renames, assertions were updated inside 13 existing test files, e.g. new card
accessible names ("up 6.78% **today** at …"), the new caption, and request URLs with
`?period=&market=`.

### 4.3 By file

| Test file | Before | After | Change |
| --- | ---: | ---: | ---: |
| `components/PortfolioPage.test.tsx` | — | 16 | +16 |
| `services/portfolioService.test.ts` | — | 15 | +15 |
| `data/portfolioPayload.test.ts` | — | 12 | +12 |
| `data/providers/PortfolioProviders.test.ts` | — | 10 | +10 |
| `hooks/usePortfolio.test.tsx` | — | 8 | +8 |
| `hooks/useStockQuote.test.tsx` | — | 5 | +5 |
| `services/sectorAnalytics.test.ts` | 13 | 23 | +10 |
| `data/sectors.test.ts` | 9 | 16 | +7 |
| `components/TopPerformersPanel.test.tsx` | 11 | 16 | +5 |
| `App.test.tsx` | 44 | 49 | +5 (1 Top performers, 4 Portfolio) |
| `components/PerformerCard.test.tsx` | 7 | 10 | +3 |
| `App.default.test.tsx` | 8 | 10 | +2 (1 each) |
| `utils/format.test.ts` | 20 | 22 | +2 |
| `data/providers/SectorProviders.test.ts` | 12 | 13 | +1 |
| `hooks/useSectorRankings.test.tsx` | 7 | 8 | +1 |
| `data/localFixtures.test.ts` | 151 | 152 | +1 |

### 4.4 What the new tests check

| Area | Examples |
| --- | --- |
| API contract | URL built with `?period=…&market=…`; the supplied samples parsed field by field; a response for another period or market is rejected; `last-year` spelled exactly as the API does; the portfolio parsed strictly (a bad lot fails the read); `lotCount` checked |
| Server parity | Offline `summarizeLots` reproduces the spec sample's `summary` exactly |
| Caching & races | Cache keyed by sector + period + market; a late answer for an old period, market, provider or symbol is never shown |
| Money rules | No valuation across currencies; totals only over priced holdings; cash + holdings only when all are priced |
| Error mapping | 404 → "no portfolio yet" / "gone"; 409 → "already exists"; timeouts, 5xx, unreachable, malformed |
| UI flows | Toggles (checked, un-checkable, hover hints); create → add lot → refresh → delete; latest price + **Use this price**; currency follows the quote until chosen; warnings; Retry |
| App wiring | Real default providers hit `/portfolio?userId=anonymous` and `/sector/…?period=…&market=…`; choices survive views and the offline switch; only a *picked* symbol is quoted |

### 4.5 Coverage of the new and changed production code

V8 coverage over the 29 new or changed production files, from their own tests and the App tests:
**statements 96.9 %, branches 92.7 %, functions 99.1 %, lines 98.4 %.** No baseline figure exists
for these files.

Files below 95 % lines, or below 80 % branches:

| File | Lines | Branches | Note |
| --- | ---: | ---: | --- |
| `errors/lookupError.ts` | 80 % | 85 % | **Gap:** the four new portfolio error messages (not found, already exists, invalid portfolio, invalid lot) have no direct test (§5.3, K3) |
| `data/providers/LocalPortfolioProvider.ts` | 94 % | 87 % | Fallbacks for a browser without Web Storage or Web Crypto, and re-throwing an unexpected storage error |
| `data/providers/LocalSectorProvider.ts` | 94 % | 86 % | Re-throwing an error that is not a payload error (pre-existing path) |
| `hooks/usePortfolio.ts` | 100 % | 73 % | The "answer no longer current" branches (after unmount or a newer read), and the "no portfolio" guards of add-lot and delete |

---

## 5. Defects

### 5.1 Fixed: baseline defects against the overhauled top-performers API

| ID | Severity | Defect (symptom) | Root cause | Fix | Guarded by (test) |
| --- | --- | --- | --- | --- | --- |
| D1 | **High** | The app could not ask for a period or market; only the server's default ranking could ever be shown | `buildTopPerformersUrl` had no query string; `getTopPerformers(sectorKey)` took no query | Always send `period` and `market` (default `today` / `mid-large`, the old ≥ $2B list); toggles in the panel | `SectorProviders` "builds the two urls … always sending period and market"; `App.default` "asks the live API for the period and market picked, and reuses each ranking" |
| D2 | **High** | A 52-week ranking would show **today's** % as its headline and bar, so the cards looked out of order and the figure was wrong | Cards always used `changePercent`; `rankedBy` was unknown | Headline and bar use the ranked figure; the badge's hover text says which | `sectorAnalytics` "heads each card, and sizes its bar, with the 52-week move"; `PerformerCard` "says what the headline measures…" |
| D3 | **High** | Once period and market existed, a second request for the same sector returned the **first cached ranking** until `nextRefreshAt` (up to an hour) | Cache key was the sector only | Key is sector + period + market | `SectorProviders` "reuses a ranking until the server's next refresh, per sector, period and market" |
| D4 | Medium | New response fields were silently dropped (`period`, `market`, `rankedBy`, `filters.maxMarketCap`, `fiftyTwoWeekChangePercent`), and nothing checked that an answer matched its request | Parser written for the old contract | Fields parsed; echoed period and market must match the request | `sectors` "reads the sample: … the query it answers…", "rejects a ranking that says it is for another period or market…" |
| D5 | Medium | Switching period or market quickly could show a late answer under the new choice | The hook's stale-answer guard compared sector and provider only | Guard includes period and market | `useSectorRankings` "asks again for a new period or market, and never shows a slow answer under one picked after it" |
| D6 | Medium | A 52-week ranking whose stocks lack `changePercent` would silently lose them | `changePercent` was required on every stock (the parser drops malformed entries) | Only the **ranked** figure is required | `sectors` "needs the figure the ranking is by, and only that one" |
| D7 | Medium | Session warnings (under 10K shares, last trade before the session) would fade **52-week** moves, e.g. YZOFF at 178 shares | Warnings were computed for any ranking | Judged only for rankings by today's move (product decision) | `sectorAnalytics` "judges no session warnings…"; `PerformerCard` "heads a past-year card… without the session's warnings" |
| D8 | Low | A bucket with an upper bound (e.g. mid, $2B–$10B) would be described as "≥ $2B" | Caption formatted `minMarketCap` only | Bounds shown from `filters` (min, max or both) | `sectorAnalytics` "words a bucket by the bounds it has", "says the bucket with the bounds the response reports…" |
| D9 | Low | Offline mode could not hold a ranking per period and market | Offline files were keyed `sector-{key}.json` | `sector-{key}-{period}-{market}.json`, with a manifest checked against the folder | `localFixtures` "hold a ranking for exactly what OFFLINE_RANKINGS names…"; `SectorProviders` "reads data/sector.json and data/sector-{key}-{period}-{market}.json" |

### 5.2 Fixed: found during the work, before hand-over

| ID | Severity | Defect | How found | Fix | Guarded by |
| --- | --- | --- | --- | --- | --- |
| F1 | **High** | The client used `last_year`; the API uses `last-year`. **Every past-year response would have been rejected** as off-contract. A first workaround matched separators loosely. | The `last-year` sample, then your confirmation of the values | Canonical `last-year` everywhere; the loose matching removed (exact match again); offline file renamed | `sectors` "takes the echoed period and market exactly as the API spells them", "reads the last-year sample…" |
| F2 | Medium | Add lot from the title bar defaulted to the portfolio's first currency (INR), so an AAPL lot would be stored in INR and never valued | Browser check after adding the latest price | The currency follows the stock's quote until the user chooses one; a warning for a lot in another currency | `PortfolioPage` "takes the currency the stock quotes in, until one is chosen — and warns about a lot in another" |
| F3 | Medium | A symbol picked in Add lot was still quoted via `setTimeout(0)`: a needless "Fetching…" flash | Hook tests | Picked symbols are asked for at once; only typed ones wait 400 ms | `useStockQuote` "quotes the symbol…", "waits for the symbol to hold still…" |
| F4 | Low | Portfolio: a cash-only currency was listed first (alphabetical order), and the holdings tables' columns did not line up between currencies | Browser check | Invested currencies first; fixed table layout with shared column widths | `PortfolioPage` "shows each currency — invested ones first…"; `portfolioService` "values the sample per currency: invested currencies first…" |
| F5 | Low | A cash-only currency's total read "At latest prices" | Browser check | Reads "Cash only" | `PortfolioPage` "offers to start one, with cash per currency, and then shows it" |
| F6 | Low | An off-contract add-lot response produced the message `"" is not an object` | Code review | Reads "not an object" | `portfolioPayload` "rejects an incomplete lot, naming the field" |
| F7 | Low | Two ESLint errors: a constant and two formatters exported from component files (`react-refresh/only-export-components`) | `eslint` | Moved to `services/sectorAnalytics.ts` and `utils/format.ts` | `npm run lint`; `format` "signs an amount…", "shows whole and fractional shares…" |

### 5.3 Open issues and gaps (not fixed)

| ID | Kind | Issue | Suggested next step |
| --- | --- | --- | --- |
| K1 | UI | One outlier flattens the bars: YZOFF's +2,109 % leaves the other past-year bars at 5–11 % | Cap the scale at a multiple of the median, or use a log scale (needs a decision) |
| K2 | By decision | Past-year rankings show no warning, although the sample's #1 rests on 178 OTC shares. "OTC Pink" and the volume still show as facts. | A 52-week caution would need e.g. average volume from the API |
| K3 | Test gap | The four new portfolio error messages in `errors/lookupError.ts` have no direct test | Add four cases to `lookupError.test.ts` |
| K4 | By design | No totals across currencies: the API has no exchange rates | An FX endpoint, then a grand total |
| K5 | API | Lots can't be edited, removed or sold; cash can't be changed; sales (negative quantities) not specified | `DELETE /portfolio/{id}/lots/{lotId}` at minimum (see `portfolio.md` §5) |
| K6 | API | 400/409/422 are shown by status only | A `{ message }` in error bodies |
| K7 | Pre-existing docs | The README links `docs/sector-top-performers-options.md` and `docs/before-after-summary.md`, which are not in the repository | Restore or remove the links |
| K8 | Dev only | Under `npm run dev` (React StrictMode), opening Add lot from a holding's row shows "Enter the number of shares" at once. The production build does not. | None needed; noted to avoid a false report |
| K9 | Build | Bundle +46 kB; the single-chunk > 500 kB warning is pre-existing | Code-split the views (`import()`) |

---

## 6. Quality gates

| Gate | Before | After |
| --- | --- | --- |
| `tsc -b` | ✅ clean | ✅ clean |
| `eslint .` | ✅ clean | ✅ clean |
| `vitest run` | ✅ 1,216 / 1,216 | ✅ 1,319 / 1,319 |
| `vite build` | ✅ 763.25 kB (gzip 241.62 kB) | ✅ 809.40 kB (gzip 253.99 kB) |
| Checked in a browser (Playwright) | — | Top performers: both samples, toggles, phone. Portfolio: stand-in API following the spec (create → add lot → refresh → delete), offline persistence across a reload, latest price in Add lot. |

---

## 7. How the figures were measured

- **Trees:** `git worktree add /tmp/baseline HEAD` (commit `0ee4cc8`) against the working tree,
  sharing `node_modules`.
- **Lines:** every file under `src/`, `docs/`, `README.md` and `public/data/sector*` was read and
  counted, non-blank and physical. Tests are `*.test.ts(x)`; `src/test/*` is support or fixture.
  Churn is a line diff (`difflib`) per file, so it includes untracked new files.
- **Tests:** `vitest run --reporter=json` on each tree, counting test cases as run. `vitest list`
  under-reports parameterised cases (932 before), so it was not used. Test names were compared per
  file to find new and renamed tests.
- **Coverage:** `vitest run --coverage` (V8) with `coverage.include` = the 29 new or changed
  production files.
- **Bundle:** `vite build` on each tree.
