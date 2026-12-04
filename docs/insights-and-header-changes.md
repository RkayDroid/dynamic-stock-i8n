# Analyst insights, security header & app identity: before / after analysis

Scope: everything between the `baseline` commit (`3a45451`) and the current working tree of
`dynamic-stock-lite`. All figures were **measured**, not estimated:

- code size with `git` / line counts;
- tests by running Vitest on both trees (the baseline from a `git archive` copy);
- layout with Playwright/Chromium on **production builds of both revisions** (`vite build` +
  `vite preview`), offline mode, symbol AAPL, viewport height 900 px.

Detailed design records: `insights-design.md` (the insights feature and its five revisions) and
`details-presentation-options.md` (tiles vs header for the `/stock` details).

---

## 1. Summary

| | Before | After | Δ |
| --- | ---: | ---: | ---: |
| Source files (`src/**`, non-test) | 91 | 104 | +13 |
| Source LOC (non-test) | 9,562 | 11,195 | **+1,633** |
| Test files | 77 | 83 | +6 |
| Test LOC | 9,357 | 10,416 | **+1,059** |
| Tests | 977 | 1,107 | **+130** |
| Tests passing | 977 / 977 ✅ | **1,107 / 1,107** ✅ | |
| `tsc -b` / ESLint | clean / clean | clean / clean | |
| Main JS bundle (min / gzip) | 712.23 kB / 225.80 kB | 738.96 kB / 234.15 kB | +26.7 kB / +8.4 kB |
| Requests per lookup | 1 (`/stock`) | 2 (`/stock` + `/insights`, **in parallel**) | +1 |
| Browser tab title | `market-watch-ui` | `Market Watch & Analytics` | from `package.json` |
| Places the app's name is spelled in `src/` + `index.html` | 5 | **0** (one source: `package.json`) | |
| README | none | `README.md` (240 lines) | |
| Offline `/insights` data | — | 7 mock responses, flagged as mock | |

**Analysis view: where Past Performance starts** (px from the top; lower = more of the
chart/table on the first screen). "After" shows **more** information (analyst insights) in
less height:

| Width | Before | After | Δ |
| --- | ---: | ---: | ---: |
| 1300 px (desktop) | 283 | **180** | **−103** |
| 1000 px (tablet) | 366 | **253** | **−113** |
| 420 px (phone) | 655 | **470** | **−185** |

| Block | Before | After |
| --- | --- | --- |
| Lookup panel at 1300 px | 87 px (search field only) | 88 px (search + security header + insights) |
| Stock details | 7 tiles: 88 / 171 / 323 px tall at 1300 / 1000 / 420 px | inside the lookup panel: **0 px of its own** on desktop |
| Analyst insights | — | last line of the security header: **0 px of its own** on desktop |

---

## 2. Goals and where they landed

| # | Ask | Status |
| --- | --- | --- |
| 1 | Analyse the project; fill the README gaps | ✅ `README.md` (no README existed, although a previous report said one had been delivered) |
| 2 | Insights endpoint: explore modularisation / re-use | ✅ same pipeline as every endpoint; shared `useLatestRequest` extracted from 4 hooks (§5.3) |
| 3 | Insights: best high-level display in the current design | ✅ one line of glyph-and-words signals (§4) |
| 4 | Insights: non-obtrusive, flowing, a second call to action | ✅ loads with the lookup, never an alert; hover → sentence, click → **Details** popover |
| 5 | App name, package name etc. driven from one file | ✅ `package.json` (§5.4) |
| 6 | Review: don't push sections down | ✅ moved into the lookup panel (revision 2) |
| 7 | Review: offline mocks; insights appeared before other sections; too much clutter | ✅ 7 mock files; revealed with the other results; tiles → one signal line (revision 3) |
| 8 | Are the detail tiles overkill? Options | ✅ yes; options A–D prototyped and measured (`details-presentation-options.md`) |
| 9 | Build option B; swap header and insights | ✅ security header beside Get data (revision 4) |
| 10 | Slide insights into the ticker info, same footprint | ✅ the header's last line; lookup panel no taller than the search form (revision 5) |

---

## 3. Before

![before / after, desktop](images/before-after-desktop.png)

- **Lookup panel**: search field and Get data, with two-thirds of the row empty.
- **Seven detail tiles**, one per `/stock` field: Symbol, Company, Full-day Price, Sector,
  Exchange, Market, Currency.
  - Symbol repeats the search pill, and Currency repeats the price's own "USD".
  - Market is `us_market` for all seven offline symbols, so it shows the same thing every time.
  - Of the seven, one is a number and the rest are text.
- **No analyst insights.**
- Four lookup hooks each carried their own copy of the "only the latest request may update
  state" guard.
- The name was spelled in five places, and the browser tab showed the package slug
  `market-watch-ui`.

---

## 4. After

### 4.1 The Analysis view

```
┌ lookup panel ───────────────────────────────────────────────────────────────────────────────────────┐
│ [Search: AAPL      ] [GET DATA]   Apple Inc. [AAPL]                                        $343.83  │
│ ✓ Apple Inc.                      ⚙ Technology 🏛 NASDAQ Global Select Market (NMS) 🌐 US Market  USD · full-day price │
│                                   ✦ Insights ⚗  ▁▂▅▆█ Buy 👥41  Target $372.50 ▲8.3%  ▬▬ Net debt $36.53B   DETAILS │
└─────────────────────────────────────────────────────────────────────────────────────────────────────┘
┌ Past Performance ───────────────────────────────────────────────────────────────────────────────────┐
```

- **Security header** (replaces the 7 tiles): the company is an `h2` with the ticker as a chip.
  Sector, exchange (name + code) and market sit on one line of icon facts; the full-day price is
  large on the right. Fields the API doesn't send are left out.
- **Insights line** (the header's last row, 22 px): each signal is a glyph plus a few words.
  - **Consensus:** a 5-bar meter with the consensus step lit, the rating (coloured) and the
    analyst count.
  - **Mean price target:** with ▲/▼ against the full-day price.
  - **Balance sheet:** a cash|debt split bar with net cash or net debt.
- **Three levels of detail:** glance at the line → hover a signal for a sentence → click it (or
  **Details**) for a popover with the 1–5 scale, the target range (mean, median, today's price)
  and cash-vs-debt bars. Esc, a click outside or ✕ closes it. Nothing on the page moves.
- **Timing:** the header, the insights and Past Performance appear in the **same render**.
  Insights that arrive first wait; later ones show placeholders in the line.
- **States:** loading (skeletons), no coverage ("No analyst insights for GOOG from the live
  API."), failure (muted note + **Retry**). **Never an alert**, and never blocks the lookup.
  After a failed lookup, none of it shows; the error banner covers that.
- **Mock data:** offline insights come from mock files. They are marked with a ⚗ on the line, a
  **Synthetic** badge and a mock disclaimer in the popover.

### 4.2 Phone, and the first screen with Performance loaded

![phone](images/before-after-phone.png)

On a phone the seven tiles took four rows (323 px). The header and insights now wrap inside the
lookup panel, and Past Performance starts **185 px higher**.

![performance loaded](images/before-after-performance.png)

At 1300 × 900 with Performance loaded, the whole price-intervals table now fits on the first
screen. Before, it was cut off after six rows.

---

## 5. What was built

### 5.1 New modules

| Layer | File | LOC | Purpose |
| --- | --- | ---: | --- |
| types | `types/insights.ts` | 54 | `StockInsights`, recommendation / target / health, `synthetic` |
| data | `data/stockInsights.ts` | 147 | Parser for `/insights`; the only code that knows its wire names |
| services | `services/insightsAnalytics.ts` | 199 | Pure view logic: rating label/tone/step, upside (currency-guarded), net cash, positions |
| hooks | `hooks/useLatestRequest.ts` | 43 | The shared "latest request wins" guard (§5.3) |
| hooks | `hooks/useStockInsights.ts` | 75 | Insights state: loaded / **unavailable** (404, no file) / **failed** (+ retry) |
| components | `components/SecurityHeader.tsx` | 113 | The stock's header; `footer` slot for the insights |
| components | `components/InsightsPanel.tsx` | 398 | The signal line, its states, the Details popover |
| components | `components/InsightsDetails.tsx` | 226 | Popover content: scale, target range, cash vs debt |
| components | `components/RangeBar.tsx` | 146 | Track + markers + ticks, used twice in the popover |
| components | `components/InsightGlyphs.tsx` | 56 | `RatingMeter`, `BalanceBar` micro-visuals |
| components | `components/insightColors.ts` | 14 | One colour scale for the meter and the popover |
| config | `config/appManifest.ts` | 83 | Reads and validates the identity from `package.json`; fills `index.html` |
| config | `config/appIdentity.ts` | 9 | `APP_IDENTITY` for the code |
| test support | `test/insights.ts` | 22 | The API's sample response as a shared fixture |
| data files | `public/data/insights-{SYMBOL}.json` × 7 | | Mock responses for offline mode (§6) |

Removed: `components/StockDetailCards.tsx` (72 lines) and its test.

### 5.2 Modified files

| File | + | − | Change |
| --- | ---: | ---: | --- |
| `App.tsx` | 36 | 4 | Insights fetched in parallel with the lookup; header + insights passed to the lookup panel; title from `APP_IDENTITY` |
| `components/LookupForm.tsx` | 32 | 3 | Generic `aside` slot beside Get data; wraps under the field when space is short |
| `data/providers/StockProvider.ts` | 6 | 0 | `getInsights(symbol)` on the provider interface |
| `data/providers/LiveApiStockProvider.ts` | 11 | 0 | `GET {base}/stock/{SYMBOL}/insights` through the existing request/parse/error path |
| `data/providers/LocalStockProvider.ts` | 13 | 0 | `data/insights-{SYMBOL}.json` through the existing loader |
| `services/stockService.ts` | 7 | 0 | `insights(symbol, source)` |
| `hooks/use{Stock,Performance,Pattern}Lookup.ts`, `useWatchlistComparison.ts` | 26 | 58 | Use `useLatestRequest` instead of four copies of the guard |
| `utils/format.ts` | 45 | 3 | `formatCompactPrice` ($10.28B), `formatFractionPercent`, `formatUtcTimestamp`; optional digits on `formatSignedPercent` |
| `components/SyntheticBadge.tsx` | 7 | 2 | `tooltip` prop, so the badge can say *mock analyst data* |
| `data/watchlistStore.ts`, `data/synthetic/syntheticHistoric.ts`, `components/darkToolbar.ts` | 9 | 5 | Name and storage key from `APP_IDENTITY` |
| `vite-env.d.ts` | 3 | 0 | `__APP_IDENTITY__` declaration |
| `package.json` | 6 | 0 | `description` + `"app": { title, shortTitle, storageNamespace }` |
| `vite.config.ts` | 18 | 2 | Reads `package.json`, injects the identity, fills `index.html` placeholders |
| `index.html` | 3 | 1 | `%APP_TITLE%`, `%APP_DESCRIPTION%` |

### 5.3 Re-use and modularisation

- **Same pipeline as every endpoint.** `/insights` follows the existing
  types → parser → provider → service → hook → component route.
  - The live provider's `getInsights` is three lines on the existing `request()`, so 404 and
    malformed responses are handled the established way.
  - The offline provider reuses `load()` and `JsonLoader`.
- **`useLatestRequest`** replaces ≈ 12 duplicated lines in each of `useStockLookup`,
  `usePerformanceLookup`, `usePatternLookup` and `useWatchlistComparison`, and serves the new
  `useStockInsights`. All existing hook tests pass unchanged.
- **Slots, not coupling.**
  - `LookupForm` has an `aside` slot, `SecurityHeader` a `footer` slot. `App` composes them;
    neither component knows about insights.
  - The same slot held the insights (revisions 2–3) and now the header, without touching the form.
- **Reused as is:** `payload.ts` validators, `toLookupError`, `SyntheticBadge`, the theme
  palette, `formatPrice`.

### 5.4 App identity from one file

`package.json` holds `name`, `version`, `description` and an `"app"` block (`title`,
`shortTitle`, `storageNamespace`).

- `vite.config.ts` validates it (`readAppIdentity`), injects `__APP_IDENTITY__`, and fills
  `<title>` / `<meta name="description">`.
- `appIdentity.test.ts` fails if any file in `src/` or `index.html` spells the name.
- The watchlist storage key is pinned (`market-watch.watchlists.v1`), because changing the
  namespace would orphan users' saved lists.
- A trial rename (title → `Stock Pulse <Beta>`) flowed through to the HTML (escaped), the bundle
  and the tests.

---

## 6. Data

### 6.1 API contract added

```
GET {base}/stock/{SYMBOL}/insights
→ { ticker, symbol, asOf, currency, financialCurrency,
    recommendation:  { recommendationKey, recommendationMean, numberOfAnalystOpinions },
    priceTarget:     { targetHighPrice, targetLowPrice, targetMeanPrice, targetMedianPrice },
    financialHealth: { totalCash, totalDebt, revenueGrowth, profitMargins } }
```

- **Optional fields:** every section and field may be missing or `null`.
- **Rejected as off-contract:** a mean outside 1–5, a low target above the high one, negative
  targets, wrong types.
- **Special values:** `recommendationKey: "none"` means no consensus. A 404 means "no insights"
  and is shown quietly.
- **Currencies:** the upside is only computed when the target and price currencies match.

### 6.2 Offline mock responses

Each file carries `"synthetic": true` and a `"note": "MOCK DATA — …"`, and each covers a case
the UI distinguishes:

| Symbol | Case |
| --- | --- |
| AAPL | buy, upside, net debt |
| GOOG | strong buy, net cash |
| META | large upside (▲29.0 %) |
| NFLX | hold |
| RBLX | negative profit margin |
| TSLA | target **below** price (▼4.8 %), shrinking revenue |
| BRK.A | partial coverage: no consensus, no targets |

`localFixtures.test.ts` requires one file per offline symbol, checks each is flagged mock, and
pins these cases.

---

## 7. Tests

Baseline: 77 files, 977 tests, all passing. Now: 83 files, 1,107 tests, all passing (≈ 3 min).

### 7.1 New test files (+104)

| File | Tests | Covers |
| --- | ---: | --- |
| `data/stockInsights.test.ts` | 26 | The API sample verbatim; ticker precedence; nulls / empty sections dropped; `none`; mock flag; 13 off-contract cases |
| `services/insightsAnalytics.test.ts` | 21 | Mean → step; labels/tones (known, unknown, strong sell); upside; currency guard; net cash; coverage |
| `components/InsightsPanel.test.tsx` | 25 | The three signals; line height and wrapping; meter and balance glyphs; full-sentence accessible names; hover; popover open/close; all states; partial coverage; ▼ target; mock flagging; popover visuals |
| `components/SecurityHeader.test.tsx` | 10 | Heading + ticker + facts + price; not tiles; hover labels; fallbacks; missing fields; currency; footer slot |
| `config/appIdentity.test.ts` | 12 | Identity = `package.json`; nothing hard-codes the name; `index.html` placeholders; storage key pinned; validation |
| `hooks/useStockInsights.test.tsx` | 6 | loading → loaded / unavailable / failed; retry; latest request wins; reset |
| `hooks/useLatestRequest.test.tsx` | 4 | Supersede, cancel, unmount, stable identity |

### 7.2 Tests added to existing files (+32) and removed (−6)

| File | Before → After | What changed |
| --- | --- | --- |
| `App.test.tsx` | 32 → 38 | Header beside Get data (live + offline); insights as its last line; parallel requests; offline mock insights; revealed together with the results; quiet note without coverage; hidden after a failed lookup; independent of the Offline switch. Request-list expectations now include `/insights` |
| `data/localFixtures.test.ts` | 138 → 147 | One mock insights file per offline symbol, each flagged mock, the cases covered |
| `data/providers/LiveApiStockProvider.test.ts` | 20 → 24 | URL builder; GET + auth header; 404 → not found; malformed |
| `data/providers/LocalStockProvider.test.ts` | 19 → 22 | Path; served file; missing file; malformed file |
| `services/stockService.test.ts` | 10 → 12 | Routing + normalisation; blank symbol |
| `utils/format.test.ts` | 14 → 20 | Compact prices, fraction percentages, UTC timestamps, digits |
| `components/LookupForm.test.tsx` | 12 → 14 | `aside` slot layout; none without one |
| `components/StockDetailCards.test.tsx` | 6 → removed | Replaced by `SecurityHeader.test.tsx` |

Existing tests changed only where they pinned exact request lists (now including `/insights`),
built `StockService` fakes (now with `insights`), or asserted the tile grid.

---

## 8. How the design evolved (review rounds)

| Rev | Insights | Details | Feedback that led to the next |
| --- | --- | --- | --- |
| 1 | Full-width strip of tiles between details and Past Performance; inline expand | 7 tiles | Pushes sections down |
| 2 | Dense tiles in the lookup panel beside Get data; Details popover | 7 tiles | No offline data; appeared before other sections; tiles cluttered |
| 3 | One line of signals beside Get data; mock files; revealed with the results | 7 tiles | Are the detail tiles overkill? |
| 4 | Full-width slim line where the tiles were | **Security header** beside Get data (option B, swapped) | Slide insights into the ticker info |
| 5 | **Last line of the security header** | Security header, tightened to the form's height | ✅ accepted |

---

## 9. Issues found and fixed along the way

Pre-existing issues (1–3), issues in intermediate revisions caught while building (4–10), and a
measurement error in earlier docs (11).

| # | Issue | Fix |
| --- | --- | --- |
| 1 | No README, although a previous report listed it as delivered | Written |
| 2 | Browser tab showed the package slug `market-watch-ui` | Title from `package.json` |
| 3 | Four copies of the request guard | `useLatestRequest` |
| 4 | Compact currency rendered `$523.00K` (Intl forces two decimals for currency) | `minimumFractionDigits: 0` (caught by a unit test) |
| 5 | Scale labels were not where their values are (5 evenly spaced labels vs positions 0, ¼, ½…) | Ticks placed at `i / (n − 1)`; later only 1, 3, 5 labelled |
| 6 | Dense tiles truncated headline values ("$57.…") | Values never truncate; only supporting text ellipsises (superseded by the signal line) |
| 7 | Signal line clipped *Details* at 1200–1250 px | The line wraps rather than clips; tighter spacing |
| 8 | Insights showed while the lookup's spinner was still up | Revealed in the same render as the results |
| 9 | Loading placeholder shorter than the loaded line (layout jump) | Same heights |
| 10 | Popover anchor read from a ref during render, in a draft (lint rule `react-hooks/refs`) | Callback ref into state, as `ReferenceDatePicker` already does |
| 11 | Earlier docs quoted 418 / 745 px as the "before" at 1000 / 420 px | Re-measured on the baseline build: 366 / 655; docs corrected |

---

## 10. Trade-offs and open items

- **One more request per lookup** (`/insights`, in parallel). There's no caching; insights change
  at most daily (`asOf`), so a per-session cache is a cheap follow-up.
- **Insights belong to the lookup.** Like the header, they don't refetch when the Offline switch
  flips; Past Performance does, because it is fetched on demand.
- **Offline insights are made up** (clearly flagged). Replacing them with captures from the real
  API means dropping the fixture test's "flagged mock" expectation.
- **The company name shows twice, side by side:** "✓ Apple Inc." under the field is the search
  *selection*; the header is the *looked-up* stock. Hiding the hint while it names the shown
  stock is an option.
- **Market** stays on the fact line, though it is always "US Market" offline.
- **Bundle +26.7 kB** (Popover, Skeleton and the new components); the single-chunk warning
  predates this work.
- **Not done:** the security header and signals on Compare cards (both are reusable); a shared
  HTTP helper for the live stock and watchlist providers; renaming the repo folder
  `dynamic-stock-lite` (a `git mv`; nothing depends on it).

---

## 11. Verification

```
npx tsc -b            → clean
npx eslint .          → clean (0 problems)
npx vitest run        → 83 files, 1,107 tests, all passing     (baseline: 77 files, 977 tests)
npm run build         → dist/assets/index-*.js 738.96 kB (234.15 kB gzip)   (baseline: 712.23 / 225.80)
```

Screenshots in `docs/images/before-after-*.png` come from production builds of both revisions,
served side by side.
