# Stock insights (`GET /stock/{symbol}/insights`): analysis & design

_Status: **implemented**. This document records the options considered for each part of the ask,
what was chosen and why, and what was left for later._

The ask:

1. Explore ways to modularise / re-use the code.
2. Find the best way to show this information at a high level within the current design.
3. Keep it non-obtrusive and flowing, with a second call to action for more detail.

Plus a housekeeping item: one central place for the package name, app name and the like.

---

## 1. The endpoint

```
GET /stock/{SYMBOL}/insights
{ "ticker": "PYPL", "symbol": "PYPL", "asOf": "2026-11-14T15:00:55Z",
  "currency": "USD", "financialCurrency": "USD",
  "recommendation":  { "recommendationKey": "hold", "recommendationMean": 2.97674, "numberOfAnalystOpinions": 33 },
  "priceTarget":     { "targetHighPrice": 80, "targetLowPrice": 36, "targetMeanPrice": 57.31364, "targetMedianPrice": 58 },
  "financialHealth": { "totalCash": 10279999488, "totalDebt": 14250999808, "revenueGrowth": 0.02, "profitMargins": 0.13783 } }
```

What the payload implies for the UI:

| Field | Reading | Consequence |
| --- | --- | --- |
| `recommendationMean` | 1 = Strong Buy … 5 = Sell (Yahoo-style scale) | Can be placed on a 1–5 scale; validated to that range |
| `recommendationKey` | `strong_buy`, `buy`, `hold`, `underperform`, `sell`, `strong_sell`, `none` | `none` = no consensus; unknown keys shown title-cased, never dropped |
| `priceTarget.*` | in `currency` (trading currency) | Compared with `/stock` → `fulldayPrice` **only if the currencies match** |
| `totalCash` / `totalDebt` | raw units (≈ 10¹⁰), in `financialCurrency` | Compact formatting (`$10.28B`); can differ from `currency` (e.g. ADRs) |
| `revenueGrowth` / `profitMargins` | fractions (0.02 = 2 %) | Converted to percentages once, in the analytics layer |
| everything | may be missing or `null` for funds, young listings, etc. | Every section and field is optional; an empty section is dropped |

---

## 2. Modularisation & re-use (ask 1)

### 2.1 What already existed and was reused as-is

The app already has a clear pipeline per endpoint. Insights went through the same one instead of
adding a side channel:

```
types/            data/ (parser)            data/providers/             services/              hooks/                components/
insights.ts  ──▶  stockInsights.ts  ──▶  StockProvider.getInsights ──▶ stockService.insights ──▶ useStockInsights ──▶ InsightsPanel
                  (payload.ts helpers)    Live: request()+parse          insightsAnalytics.ts                          glyphs, RangeBar
                                          Local: load()+parse            (pure view logic)
```

| Reused piece | How |
| --- | --- |
| `payload.ts` validators (`optionalNumber`, `isRecord`, …) | The insights parser (~150 lines incl. docs) adds no new validation primitives |
| `LiveApiStockProvider.request()` | `getInsights` is **3 lines**: URL builder + existing request/parse/error mapping. 404 → `SymbolNotFoundError`, off-contract → `LiveApiError('malformed')` for free |
| `LocalStockProvider.load()` + `JsonLoader` | Offline insights read `data/insights-{SYMBOL}.json` with the same "missing file → not found" semantics |
| `toLookupError` | Failures become the same `LookupError` titles used everywhere ("Live API timed out", …) |
| `SyntheticBadge` | Marks mock insights, with a `tooltip` prop so it says what is synthetic |
| `utils/format.ts` | `formatPrice`, `formatSignedPercent` (now with optional `digits`) |
| Theme palette | Consensus tone → `success` / `warning` / `error`, the same colours as the change chips |

### 2.2 What was extracted, because insights would otherwise have duplicated it

| Extraction | Before | After |
| --- | --- | --- |
| **`hooks/useLatestRequest.ts`**: the "only the latest request may update state" guard | Copy-pasted in 4 hooks (`useStockLookup`, `usePerformanceLookup`, `usePatternLookup`, `useWatchlistComparison`): request-id ref, mounted ref, effect, `isCurrent` closure, ≈ 12 lines each | One hook (`begin()` → `isCurrent`, `cancel()`); the 4 hooks and the new `useStockInsights` use it. Behaviour unchanged (all their tests pass untouched) |
| **`components/RangeBar.tsx`**: track + positioned markers + scale ticks | — | Used twice in the details: the 1–5 consensus scale and the price-target range. Purely visual; positions come from `insightsAnalytics` |
| **`LookupForm`'s `aside` slot** | — | The form stays a form. It lays out whatever it is given beside Get data (wrapping when space is short). It held the insights in revisions 2–3 and holds the security header now, without a change to the form |
| **`InsightGlyphs.tsx`** (`RatingMeter`, `BalanceBar`) + **`insightColors.ts`** | — | Inline micro-visuals, and one colour scale shared by the meter and the details' scale. Ready to reuse on Compare cards |
| **`services/insightsAnalytics.ts`**: pure view logic | — | Rating label/tone, mean → step, upside vs price (currency-guarded), net cash, range positions. Unit-tested without React |
| `formatCompactPrice`, `formatFractionPercent`, `formatUtcTimestamp` | — | General formatters in `utils/format.ts`, not buried in a component |

### 2.3 Considered and not done (yet)

| Option | Why not now |
| --- | --- |
| A generic `useAsyncResource<T>(fetcher)` replacing all lookup hooks | Each hook has a distinct state shape (pending period, pending symbol, per-window errors). `useLatestRequest` takes the genuinely shared part without forcing one shape on all of them |
| A shared `createHttpProvider` for `LiveApiStockProvider` + `LiveApiWatchlistProvider` (headers, timeout, error mapping) | Real duplication (header setup and a ~25-line error mapper in each), but unrelated to this feature; touching the watchlist provider would widen the change. Good next refactor |
| Fetching insights inside `stockService.lookup` (one `StockData` with everything) | Couples failure domains: an insights outage would fail the lookup. Kept separate on purpose |
| Insights on Compare cards (consensus chip per symbol) | `describeRecommendation` + a chip would make this small, but it adds N requests per comparison. Left as a product decision (see §6) |

---

## 3. Where and how to show it (ask 2)

### 3.1 Placement options

| Option | Verdict |
| --- | --- |
| **A. The last line of the security header, beside *Get data*** | ✅ **Current** (revision 5, see §3.4). A 22 px pill under the stock's name and facts. The lookup panel keeps exactly the height of the search field and its hint, so the insights take **no space of their own** |
| A‴. One slim line between the lookup panel and Past Performance | Revision 4. Where the detail tiles used to be; cost a 40 px bar plus spacing |
| A″. The same line beside *Get data* | Revision 3. Fitted well, but the stock's identity (name, price) belongs next to the search that found it, so the two swapped places |
| A′. Dense tiles in the same space | Revision 2. Right place, but five labelled tiles were cluttered and used a lot of space for a glance |
| B. A slim strip between the detail tiles and Past Performance | Revision 1. Added a row and pushed Past Performance further down on every lookup |
| C. More tiles in the detail grid | Dilutes the reference data; consensus and targets would look like static facts rather than dated opinions |
| D. A fourth top-level view ("Insights") | Too heavy for a few numbers; breaks the lookup → analyse flow |

### 3.2 The signal line

![the security header beside Get data, insights under it](images/analysis-header-and-insights.png)

```
 PayPal Holdings, Inc. [PYPL]                                                        $51.20
 ⚙ Financial Services  🏛 NASDAQ Global Select Market (NMS)  🌐 US Market        USD · full-day price
 ✦ Insights   ▁▂▅▆█ Hold 👥33   Target $57.31 ▲11.9%   ▬▬ Net debt $3.97B                  DETAILS
 label        consensus          price target          balance sheet                   2nd CTA →
```

Instead of a labelled tile per figure, each signal is **a glyph plus a few words**. The glyph
stands in for the label:

| Signal | Glyph | Words | Tooltip (hover) |
| --- | --- | --- | --- |
| Label | insights icon (⚗ flask when mock) | **Insights** (it sits in the stock's header; "Analyst insights" is its accessible name) | "Analyst insights for PYPL · as of Nov 14, 2026, 15:00 UTC" (+ mock notice) |
| Consensus | **5-bar meter**, green → red, the consensus step lit | **Hold** (coloured) · 👥 33 | "Analyst consensus · 2.98 of 5 from 33 analysts" |
| Price target | — | Target **$57.31** **▲11.9%** (green up / red down vs today's price) | "Mean 12-month target · range $36.00 – $80.00 · 11.9% above the latest $51.20" |
| Balance sheet | **cash \| debt split bar** | Net debt **$3.97B** (or Net cash; falls back to revenue growth, then margin) | "Cash $10.28B · Debt $14.25B · Revenue +2.0% YoY · Margin 13.8%" |

The line keeps the faint brand-purple wash (4 % tint, 16 % border), so it reads as a companion
to the lookup. It spans the header's width, signals on the left and Details at the right end.
Signals are separated by spacing rather than rules, for less visual noise.

Three levels of detail, each one step away:

1. **Glance:** the line.
2. **Hover:** one sentence more per signal.
3. **Click:** any signal, or **Details**, opens the popover (§4.2).

Each signal is a button named with a full sentence for assistive tech (e.g. "Analyst consensus:
Hold, 2.98 of 5 from 33 analysts. Show details.").

### 3.3 Fitting the space

- **Never clips.** The line wraps its own content when it doesn't fit the width it gets. Full
  width, it stays on one line down to tablet sizes; on a phone its signals wrap over two short lines.

![1000 px and 420 px](images/insights-narrow.png)

### 3.4 Revision history

- **Revision 1:** a full-width strip between the detail tiles and Past Performance, Details
  expanding inline. Feedback: it pushed the sections below further down.
- **Revision 2:** the same tiles, made dense, in the lookup panel's free space; Details as a
  popover. Feedback: a tile per figure is clutter and wastes space.
- **Revision 3:** one line of glyph-and-words signals beside Get data, the height of the field,
  with hover tooltips and the popover. Insights are also held back until the lookup's other
  results show (§4.1), and mock responses make them testable offline (§4.4).
- **Revision 4:** the detail tiles became a security header (see
  `details-presentation-options.md`, option B), and the two swapped places: the header beside
  Get data, the insights as a full-width slim line where the tiles were.
- **Revision 5 (current):** the insights line slid into the security header as its last row
  (`SecurityHeader`'s `footer` slot), 22 px tall, labelled "Insights". The header was tightened
  (name 1.05 rem; facts at 0.8 rem like the insights text; price and caption exactly as tall as
  name and facts) so name + facts + insights = 62 px, the height of the search field and its
  hint. **The lookup panel is as tall as the form alone** (88 px at 1300 px wide), and the
  separate insights bar is gone.

---

## 4. Non-obtrusive, flowing, second call to action (ask 3)

### 4.1 Flow

- **No extra click to see the headline.** Insights are requested **in parallel** with
  `/stock/{symbol}` when the user clicks *Get data*.
- **Revealed together with the rest.** The line appears in the same render as the detail tiles,
  never ahead of them while the lookup's spinner is still up. If insights arrive first they wait;
  if they arrive later, skeletons hold the line until they do. (Before, the line showed during
  the lookup, so it "populated earlier than the other sections".)
- **No space of its own** on desktop: the line is the header's last row, and the header is no
  taller than the search form beside it. Past Performance starts at y = 180 / 253 / 470 at
  1300 / 1000 / 420 px, against 283 / 366 / 655 in the original app (detail tiles, no insights).
- **Never blocks or fails the lookup.** Separate hook and state; the details render regardless.
- **Nothing is an alert.** Missing coverage and failures are a muted note in the same line.
  After a **failed lookup** the line isn't shown at all; the error banner says all there is to say.

![states](images/insights-states.png)

| State | What the user sees (in the line) |
| --- | --- |
| loading (details already shown) | symbol + three skeleton pills |
| loaded | the signals + Details |
| unavailable (404 / no file / empty snapshot) | "No analyst insights for GOOG from the live API." (or "in the offline data") |
| failed (unreachable / timeout / 5xx / malformed) | "Insights for TSLA couldn't be loaded — Live API error (HTTP 500)." + **Retry** |

### 4.2 The second call to action: **Details**

**Details** (or a click on any signal) opens a **popover under the line**, i.e. under the lookup panel. It floats over the
page, so opening it moves nothing, and it closes with Esc, a click outside, or ✕:

![details](images/insights-details.png)

| Block | Visual | Plain-language line |
| --- | --- | --- |
| Analyst consensus | 1–5 scale (same colours as the meter), pointer at the mean; 1, 3 and 5 labelled | "33 analyst opinions, averaging 2.98 — Hold. 1 = Strong Buy, 5 = Sell." |
| 12-month price target | Low–high track with mean (dot), median and latest price (lines). Widened with a "Now" end when today's price is outside the range | "The mean target is 11.9% above the latest full-day price of $51.20." |
| Financial health | Cash vs debt bars on a shared scale | "Debt exceeds cash by $3.97B. Revenue +2.0% year over year. Profit margin 13.8%." |

The title carries the symbol and the full "as of" timestamp (and a **Synthetic** badge for mock
data). The footer reads "Analyst figures are third-party opinions and estimates, not investment
advice", or "Mock figures for offline testing — not real analyst data".

### 4.3 Source semantics

Insights are fetched from the source the **lookup** used (the Offline switch at *Get data* time)
and, like the detail tiles, stay when the switch is flipped afterwards. Past Performance differs:
it is fetched on demand, so it follows the switch. Retry repeats the original request (same
symbol, same source).

### 4.4 Offline: mock responses

`public/data/insights-{SYMBOL}.json` holds a **mock** `/insights` response for each of the seven
offline symbols, so the feature can be exercised without a backend. They follow the convention
of the synthetic price history: a top-level `"synthetic": true` and a `"note": "MOCK DATA — …"`.
The parser carries the flag onto the model, and the UI shows it: a ⚗ on the line, a
**Synthetic** badge and a mock disclaimer in the details.

![offline, mock](images/insights-offline-mock.png)

The figures are made up, but plausible against each symbol's captured full-day price. Each file
covers a case the UI distinguishes:

| Symbol | Consensus | Target vs price | Balance / income | Exercises |
| --- | --- | --- | --- | --- |
| AAPL | Buy (1.95, 41) | $372.50, ▲8.3 % | net debt | the common case |
| GOOG | Strong Buy (1.45, 56) | ▲12.6 % | **net cash** | green balance bar, Strong Buy step |
| META | Buy (1.62, 62) | ▲29.0 % | net cash | large upside |
| NFLX | **Hold** (2.55, 38) | ▲7.1 % | net debt | amber consensus |
| RBLX | Buy (2.1, 27) | ▲35.1 % | **negative margin** | a loss-making company |
| TSLA | Hold (2.85, 45) | **▼4.8 %** (target below price) | **shrinking revenue** | red ▼ upside |
| BRK.A | **none** (2 analysts) | **no targets** | net cash | partial coverage: balance sheet only |

`localFixtures.test.ts` requires one per offline symbol, checks each parses for its symbol and is
flagged mock, and pins the cases above, so the set can't silently lose a case.

---

## 5. App name in one place (housekeeping)

| Before | After |
| --- | --- |
| `package.json` name `market-watch-ui`; `<title>market-watch-ui</title>` (the browser tab showed the package slug); header hard-coded `Market Watch &amp; Analytics`; synthetic note said "Market Watch UI"; storage key literal `'market-watch.watchlists.v1'` | **`package.json` is the single source**: `name`, `version`, `description` plus an `"app"` block (`title`, `shortTitle`, `storageNamespace`). `vite.config.ts` reads it (`readAppIdentity`), injects `__APP_IDENTITY__` and fills `%APP_TITLE%` / `%APP_DESCRIPTION%` in `index.html`. Code reads `APP_IDENTITY` from `src/config/appIdentity.ts` |

Why `package.json` rather than a new `app.config.json`: the package name *must* live in
`package.json`, so any other "central" file would need a sync step or a check that they agree.
With `package.json` as the source there is nothing to keep in sync.

Guards (`src/config/appIdentity.test.ts`):
- `APP_IDENTITY` equals what `package.json` says;
- **no file under `src/` nor `index.html` spells the title, short title or package name**, so a
  hard-coded copy can't creep back in;
- the watchlist storage key is pinned to `market-watch.watchlists.v1`. Changing
  `app.storageNamespace` would orphan every user's saved watchlists, so that test fails until
  someone writes a migration.

Not file-driven: the **folder name** `dynamic-stock-lite` (a repo path, not something a file can set).
Renaming it is a `git mv`; nothing in the code depends on it.

---

## 6. Open questions / follow-ups

1. **Real offline captures.** The offline files are mocks (§4.4). Replacing them with captures
   from the real API (e.g. `curl {base}/stock/AAPL/insights > public/data/insights-AAPL.json`)
   would make offline insights real. The fixture test's "flagged mock" expectation would then be
   dropped.
2. **Caching.** Insights are refetched on every lookup. They change at most daily (`asOf`), so a
   per-session cache keyed by symbol + source would save requests when flipping between symbols.
3. **Compare view.** A consensus chip + upside per card is cheap to build from
   `describeRecommendation` / `describePriceTarget`. The cost is one more request per symbol.
4. **Price used for upside.** `fulldayPrice` from `/stock` is the only "current" price the app has.
   If the API exposes a live quote later, swap it in `describePriceTarget`.
5. **Shared live-HTTP helper** for the stock and watchlist providers (§2.3).

---

## 7. Code map & verification

| Layer | File | Purpose |
| --- | --- | --- |
| types | `types/insights.ts` | `StockInsights`, `AnalystRecommendation`, `PriceTarget`, `FinancialHealth` |
| data | `data/stockInsights.ts` | Parser; the only place that knows the wire names |
| providers | `StockProvider.getInsights`; `LiveApiStockProvider` (`buildInsightsUrl`); `LocalStockProvider` (`localInsightsPath`) | |
| services | `stockService.insights`; `services/insightsAnalytics.ts` | Routing; pure view logic |
| hooks | `hooks/useLatestRequest.ts` (new, shared), `hooks/useStockInsights.ts` | |
| components | `InsightsPanel.tsx` (signal line + Details popover), `InsightGlyphs.tsx`, `insightColors.ts`, `InsightsDetails.tsx`, `RangeBar.tsx`; `LookupForm` gains `aside`; `SyntheticBadge` gains `tooltip` | |
| data files | `public/data/insights-{SYMBOL}.json` × 7 (mock) | |
| app | `App.tsx`: fetch alongside the lookup; `InsightsPanel` passed as `LookupForm`'s aside once the lookup's results show | |
| identity | `package.json` `"app"`, `src/config/appManifest.ts`, `src/config/appIdentity.ts`, `vite.config.ts`, `index.html` | |

```
npx tsc -b            → clean
npx eslint .          → clean
npx vitest run        → 83 files, 1,107 tests, all passing (was 77 / 977 before the feature; includes the security header)
npm run build         → ok; main chunk 712 → 739 kB minified (234 kB gzip)
```

New tests (+126): parser (26), analytics (21), formatters (+6), providers (+7), service (+2),
`useLatestRequest` (4), `useStockInsights` (6), `InsightsPanel` (25: signals, line height and
wrapping, meter and balance glyphs, accessible names, hover, popover open/close from Details or
any signal, states, partial coverage, down-arrow target, mock flagging, details visuals),
`LookupForm` aside (+2), App end-to-end (+6: parallel request & placement, offline mock insights,
revealed together with the details, quiet note without coverage, hidden beside a failed lookup,
independence from the switch), app identity (12), fixture guard (+9: one mock per offline symbol,
each flagged, the cases covered). Existing tests changed only where they pinned exact request
lists (now including `/insights`) or built `StockService` fakes (now with `insights`).
