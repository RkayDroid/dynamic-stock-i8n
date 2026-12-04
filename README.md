# Dynamic Stock I8n (`dynamic-stock-i8n`)

A single-page React app for looking up US stocks, charting their past performance, seeing analyst
insights, keeping watchlists, tracking a portfolio, and overlaying the same calendar window (week, month, year…) from
several dates to spot seasonal patterns.

It can run against a **live stock/watchlist/portfolio API** or fully **offline**. Offline, it uses
JSON captures bundled under `public/data/`, and watchlists and the portfolio are stored in
`localStorage`.

> Naming: the app's title (*Dynamic Stock i8n*), package name (`dynamic-stock-i8n`),
> description and storage namespace are all defined once, in `package.json`
> (see [Renaming the app](#renaming-the-app)). The repo folder `dynamic-stock-i8n` is just a path.

---

## Quick start

Requires **Node 20.19+ or 22.12+** (Vite 8). Tested with Node 22.21 / npm 10.9.

```bash
cd dynamic-stock-i8n
npm ci
npm run dev          # http://localhost:5173
```

**No backend? Turn on _Offline mode_** (switch in the header). The app starts in **online** mode
and calls the URL in `VITE_LIVE_API_BASE_URL`. Without a backend there, every lookup shows
*"Live API unreachable"*. In offline mode, these seven symbols resolve:
`AAPL, BRK.A, GOOG, META, NFLX, RBLX, TSLA`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with HMR |
| `npm run build` | Type-check (`tsc -b`) then production build to `dist/` |
| `npm run preview` | Serve the built `dist/` |
| `npm test` | Run the Vitest suite once (jsdom) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:coverage` | Tests with V8 coverage → `coverage/` |
| `npm run lint` | ESLint (typescript-eslint, react-hooks v7, react-refresh) |

Current state: `tsc` clean, ESLint clean, **97 test files / 1,319 tests passing** (about 3–5 min
on a small VM; the App-level tests are slow), and the build succeeds. Vite warns that the single JS
chunk is over 500 kB (≈739 kB min / 234 kB gzip). This is known and harmless.

## Configuration

All settings are optional Vite env vars. Copy `.env.example` to `.env.local` (gitignored) and
edit it. Defaults are in `src/config/liveApiConfig.ts`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_LIVE_API_BASE_URL` | `https://api.market-watch.example/v1` (placeholder) | Base URL for the stock, watchlist **and** portfolio APIs |
| `VITE_LIVE_API_KEY` | unset | Sent as `Authorization: Bearer <key>` when set |
| `VITE_LIVE_API_TIMEOUT_MS` | `10000` | Per-request timeout |
| `VITE_USER_ID` | `anonymous` | Owner of watchlists and of the portfolio on the server (placeholder until sign-in exists) |

The `.env.local` that ships in the archive points at `http://localhost:8000`, so it expects a
locally running backend. The backend is **not part of this repository**.

Env vars are inlined at build time. Changing them means rebuilding (or restarting `npm run dev`).

---

## Features

The header has five views (Analysis, Watchlist, Portfolio, Patterns, Top performers), plus the
**Offline mode** switch. The app opens on **Top performers**. The switch applies to everything,
including stock data, watchlists and the portfolio. Switching source hides results fetched from the other source.

### Analysis
- **Symbol search.** A type-ahead over ~6,300 US listings (`public/data/stocks.json`) that matches
  by ticker or company name. A picked symbol becomes a green pill. **Get data** is enabled only
  for a selected symbol, except when the directory fails to load: then free text is accepted.
  Offline, the seven fixture symbols rank first and carry an `offline` badge.
- **Security header** beside Get data: the company as a heading with its ticker, a line of facts
  (sector, exchange, market), the full-day price, and the analyst insights as its last line, set
  a little apart from the facts. It is about as tall as the search form beside it. See
  `docs/details-presentation-options.md`.
- **Insights** (`/stock/{symbol}/insights`): **one slim line** inside the security header, on a
  faint tint. A 5-bar consensus meter with the rating, the mean price target with ▲/▼ vs the full-day
  price, and a cash|debt bar with net cash or debt. Hover a signal for a sentence more; click
  anywhere on the line (or press Enter on a signal) for a popover with the consensus scale, target
  range and balance-sheet bars.
  It appears together with the header, wraps rather than clips on narrow screens, and missing
  coverage or a failure is one muted note (with Retry), never an alert. See
  `docs/insights-design.md`.
- **Past performance**: pick a period (Day / Week / Month / Six Months / Year / 5 Years) and an
  optional reference date. The result is a price chart, the period's high/low, and an interval
  table.
- **Unknown symbols.** Online, a 404 offers *"Did you mean…"* chips built from the directory.
  Offline, the error lists the symbols that do exist.
### Watchlist
- **Laid out like Top performers.** The lists are chips (name and symbol count); the chosen list's
  stocks are cards. Each card has its place in the list, symbol, name, the move over the latest
  session (`/historic?period=DAY`), price and change, a bar for the move against the list's
  biggest, and the session's low / high and the venue.
- Cards arrive one by one, as each symbol's data does. A symbol that can't be fetched keeps its
  place as a plain card saying why. Click a card to open the stock in Analysis.
- **All** (first chip, from two lists up) shows every list's stocks together, each once, in order
  of first appearance. Each card says which lists hold the stock ("In Big Tech · Value"). It is
  worked out from the lists rather than stored, so it offers **Compare** only, with no Edit or
  Delete. Compare then covers every distinct stock.
- **Compare**, **Edit** and **Delete** sit beside the chosen list's name. **Create watchlist** is
  in the title bar, and a new list is shown straight away. The chosen list is kept through Compare,
  a lookup, or another view, and back.
- Create, rename, edit and delete lists: up to **20 symbols** each, names up to **40 chars**.
  Symbols can be added by search, by pasting a comma/space-separated list, or with the quick-add
  chips.
- Storage: online via the watchlist API, offline in `localStorage`
  (`market-watch.watchlists.v1`).
- **Compare** gives one chart card per symbol for a shared period/reference date.

### Portfolio
- **One portfolio per user** (`/portfolio`). Without one, the view offers to start it, with opening
  cash per currency (optional; blank rows are ignored).
- **A section per currency**, invested currencies first: Cash · Cost basis · Market value ·
  Gain / loss (amount and %) · Cash + holdings. Below it, a holdings table: shares, average cost,
  cost basis, last price, market value and gain per symbol. Each row expands to its **lots**
  (trade date, shares, price, cost, lot id), oldest first.
- **Valued at each stock's latest full-day price** (`/stock/{symbol}`), fetched per symbol in
  parallel. **Nothing is converted between currencies** (the API has no exchange rates): a holding
  quoted in another currency than it was bought in (e.g. META bought in INR, quoted in USD) is
  shown unvalued, with the reason. Totals add up only what is priced, and *Cash + holdings* waits
  until every holding is.
- **Add lot** (title bar, or **+** on a holding's row for its symbol and currency): symbol
  (type-ahead), trade date (calendar, not after today), shares (fractions allowed), price per share,
  currency. Once a symbol is picked, its **latest price** shows beneath it, with **Use this price**;
  the currency follows the stock's until one is chosen, with a warning for a lot in another. The
  cost is shown before saving. After a lot is stored, the portfolio is read again, so
  the figures are the server's.
- **Delete** removes the portfolio with every lot, after a confirmation that says what goes.
- Click a symbol to look it up in Analysis. Storage: online via the portfolio API, offline in
  `localStorage` (`market-watch.portfolio.v1`, in the API's own shape). See `docs/portfolio.md`.

### Patterns
- Pick a period and up to **4** calendar units of it: days, weeks (by Monday), months,
  half-years (by start month), years, or 5-year spans. The app overlays them on one
  calendar-aligned axis (`Mon…Fri`, day-of-month, `Jan…Dec`, `Year 1…5`), in price or % change,
  with a nearest-point hover tooltip.
- Overlapping units are rejected. A unit still in progress (this week, the year to date) ends today.

### Top performers
- **Where the app opens** (`/sector`, `/sector/{key}/top-performers?period=…&market=…`): the
  symbol search, then a sector's leaders. Searching, or clicking a card, moves to **Analysis** and
  looks the stock up. The leaders don't show in Analysis, Watchlist or Patterns; the menu brings
  them back, with the stock last looked up outlined if it is among them.
- The sectors are chips (Technology first). Under them, toggles pick the **period**
  (`Today` / `Past year`) and **market cap** (`Small` / `Mid` / `Mid + Large` / `Large`; hover for the
  usual bounds). The default is Today + Mid + Large, and all three choices are kept across views.
  A caption states what qualified, with the bounds the response reports, and how the list is
  ranked.
- The ranking is a set of cards: rank, symbol, name, the ranked % move (today's, or the 52-week
  one) with the other period's beneath it, price (and today's change), a bar for the move against
  the list's biggest, and market cap / volume / venue.
- Ranked by today's move, a move resting on a thin trade (under 10K shares) or a last trade before
  the latest session gets a fainter bar, and the doubtful fact is marked in place. Past-year
  rankings carry no session warnings.
- Offline, only cards for bundled symbols are clickable. Rankings are cached per sector, period
  and market until the server's `nextRefreshAt`. A grid from tablet width up, a swipeable row on a
  phone. See `docs/top-performers-period-market-options.md` (§7) and
  `docs/sector-top-performers-options.md` (§8).

---

## Data sources

### Live API (contract the client expects)

Documented in full next to the parsers in `src/data/`.

```
GET    {base}/stock/{SYMBOL}                                     stock details          (404 → unknown symbol)
GET    {base}/stock/{SYMBOL}/historic?period={P}[&referenceDate=YYYY-MM-DD]
                                                                 OHLC candles; high/low derived client-side
       P ∈ DAY | WEEK | MONTH | HALF_YEAR | YEAR | FIVE_YEAR
GET    {base}/stock/{SYMBOL}/insights                            analyst consensus, price targets, financial health
                                                                 (every section optional; 404 → "no insights")

GET    {base}/sector                                             sectors the system ranks ({ key, name })
GET    {base}/sector/{KEY}/top-performers?period={P}&market={M}  a sector's best performers (404 → "no ranking")
       P ∈ today | last-year          (ranked by changePercent | fiftyTwoWeekChangePercent, echoed as rankedBy)
       M ∈ small | mid | mid-large | large   (market-cap bucket; bounds echoed in filters)
       Both optional server-side; the client always sends both (default today / mid-large)

GET    {base}/user/{userId}/watchlists                           list ids + names
GET    {base}/watchlist/{id}                                     one list, symbols resolved to details
POST   {base}/watchlist      { userId, watchListName, symbols }  → { watchListId, … }
PUT    {base}/watchlist      { watchListId, watchListName, symbols }
DELETE {base}/watchlist/{id}

GET    {base}/portfolio?userId={userId}                          the user's portfolio (404 → none yet)
GET    {base}/portfolio/{id}                                     cash, summary per currency, lots
POST   {base}/portfolio      { userId, cash: { USD: 1500 } }     → 201 { portfolioId, userId, cash } (409 → has one)
POST   {base}/portfolio/{id}/lots  { symbol, tradeDate, quantity, price, currency }
                                                                 → 201 { lotId, portfolioId, … }
DELETE {base}/portfolio/{id}                                     the portfolio and all its lots
```

Every response is validated by a parser (`src/data/*.ts`) before the UI sees it. Off-contract
payloads surface as a typed "malformed response" error instead of crashing the app.

### Offline fixtures (`public/data/`)

| File | Content |
| --- | --- |
| `detail-{SYMBOL}.json` | `/stock/{SYMBOL}` captures for the 7 offline symbols |
| `historic-{SYMBOL}-{PERIOD}.json` | `/historic` captures with no reference date (as of **2026-10-28**) |
| `historic-{SYMBOL}-{PERIOD}-1.json` / `-2.json` | Captures for reference dates **2025-10-10** / **2026-02-02** |
| `insights-{SYMBOL}.json` | **Mock** `/insights` responses for the 7 offline symbols (`"synthetic": true` + a `MOCK DATA` note; flagged ⚗ / **Synthetic** in the UI). Made up, each covering a case: AAPL buy/net debt, GOOG strong buy/net cash, META big upside, NFLX hold, RBLX negative margin, TSLA target *below* price and shrinking revenue, BRK.A partial coverage (balance sheet only) |
| `sector.json` / `sector-{KEY}-{PERIOD}-{MARKET}.json` | `/sector` and `/sector/{KEY}/top-performers?period=…&market=…` captures. Only `technology` `today / mid-large` and `last-year / large` have a ranking offline (`OFFLINE_RANKINGS`); anything else shows a quiet "no top performers in the offline data" note |
| `stocks.json` | Symbol directory (6,663 raw entries). Normalised at load: `BRK/A`→`BRK.A`, trimmed, `^`-preferred issues dropped |

Offline lookups for **any other reference date** (e.g. most Patterns picks) use a deterministic
**synthetic** series (`src/data/synthetic/`). It is anchored on the symbol's real price and
flagged with a *synthetic* badge in the UI. **It is not market data.**

`OFFLINE_SYMBOLS` (in `LocalStockProvider.ts`) is maintained by hand. `localFixtures.test.ts`
fails if it drifts from the files. To add an offline symbol, add its `detail-` and `historic-`
files, add it to `OFFLINE_SYMBOLS`, and add it to `QUICK_SYMBOLS` (`src/config/quickLinks.ts`).
Likewise `OFFLINE_RANKINGS` (in `LocalSectorProvider.ts`): to add a ranking offline, add
`sector-{KEY}-{PERIOD}-{MARKET}.json` and `'{KEY}|{PERIOD}|{MARKET}'` there.

---

## Architecture

Layered: production code only imports from folders listed above it (tests are exempt).

```
src/
  types/        Domain types and small pure helpers (StockDetails, PriceSeries, Watchlist, periods, views)
  config/       App identity (from package.json), env config (liveApiConfig), quick-add symbols
  utils/        Calendar dates as `YYYY-MM-DD` strings (no time zone), formatting, timing
  data/         Payload parsers (the only code that knows wire field names), localStorage store,
                synthetic generator
    providers/  StockProvider, WatchlistProvider, PortfolioProvider and SectorProvider interfaces, each with a LiveApi*
                and a Local* implementation (sectors also a caching wrapper); SymbolDirectoryProvider
                (local file only, or static for tests)
  services/     Pure logic: stockService (source routing), stockAnalytics (high/low, axis labels),
                patternAnalytics (units, windows, alignment), insightsAnalytics, sectorAnalytics
                (what a ranked stock's card shows and warns about), symbolSearch,
                watchlistService, portfolioService (draft rules, lots → positions, valuation)
  errors/       Maps provider errors → user-facing LookupError (title, message, hint, suggestions)
  calendar/     Month/year/unit grid geometry and keyboard navigation for the pickers
  charts/       Hand-rolled SVG chart maths: scales, paths, tick fitting, tooltip placement
  hooks/        Async state (useStockLookup, usePerformanceLookup, usePatternLookup, useWatchlists, usePortfolio,
                usePortfolioQuotes,
                useStockInsights, useWatchlistComparison, useSymbolDirectory, useSectors,
                useTopPerformers, …). Stale out-of-order responses are ignored: most share
                useLatestRequest; the sector hooks tag each answer with the request it answers
  components/   MUI 9 UI. App.tsx wires the providers and owns view/source state. StockCard,
                ChoiceChips and CardGrid are shared by Top performers and Watchlist.
  test/         Vitest setup and shared fakes
```

Key conventions:
- **Providers are swappable.** `App` takes injectable `service`, `watchlistProviders`,
  `portfolioProviders`, `sectorProviders`, `symbolDirectory` and `today` props. Tests use these instead of mocking modules.
- **Source is explicit.** Every lookup is called with a `DataSource` (`'api' | 'local'`), and
  `stockService` routes it to the matching provider.
- **Charts are plain SVG** (no chart library). Layout maths in `src/charts/` is unit-tested
  separately from the components.
- **Tests sit next to their code** (`*.test.ts(x)`). Keep `tsc`, `eslint` and `vitest` green.

Stack: React 19, TypeScript 6, MUI 9 (+ Emotion), axios, Vite 8, Vitest 5 + Testing Library, jsdom.

---

## Renaming the app

Everything name-like comes from **`package.json`**:

```jsonc
{
  "name": "market-watch-ui",                 // npm package name
  "version": "0.0.0",
  "description": "…",                        // <meta name="description">
  "app": {
    "title": "Market Watch & Analytics",     // page heading + browser tab
    "shortTitle": "Market Watch",
    "storageNamespace": "market-watch"       // localStorage prefix: see the warning below
  }
}
```

`vite.config.ts` reads it (`src/config/appManifest.ts`), injects it as `APP_IDENTITY`
(`src/config/appIdentity.ts`), and fills the `%APP_TITLE%` / `%APP_DESCRIPTION%` placeholders in
`index.html`. Restart `npm run dev` after editing. After changing `name`, run `npm install` to
update `package-lock.json`.

`src/config/appIdentity.test.ts` fails if any file under `src/` or `index.html` hard-codes the
title, short title or package name. **Changing `app.storageNamespace` orphans every user's saved
watchlists and offline portfolio.** A test pins the current key (`market-watch.watchlists.v1`) until a migration is written.

## Known limitations

- **No backend in this repo.** Online mode needs an API that implements the contract above.
- **No authentication.** Watchlists are keyed by `VITE_USER_ID`, and the API key is a build-time
  constant that ends up visible in the client bundle.
- **Unlisted tickers can't be looked up from Analysis** while the directory is loaded (Get data
  requires a selection). This includes the 370 dropped `^`-preferred issues and any non-US
  symbols.
- `stocks.json` is a static snapshot with no refresh mechanism.
- **Offline insights are mock data** (made up for testing, and labelled as such), not captures.
- The synthetic data's trading calendar skips weekends only, not market holidays.
- One large JS chunk (no code-splitting yet).

## Further docs

Design notes and before/after reports from earlier iterations:

- `docs/before-after-summary.md`: **before / after summary** of the latest round (period strip, charts, header and insights, Top performers, Watchlist), measured against the baseline, with screenshots
- `docs/insights-and-header-changes.md`: **before / after summary** of the insights, security header and app-identity work (measured)
- `docs/insights-design.md`: the insights feature: reuse options, placement, flow, app-identity centralisation
- `docs/details-presentation-options.md`: tiles vs header for the `/stock` details (option B built)
- `docs/symbol-search-enhancement.md`: design analysis for the symbol directory & search
- `docs/dynamic-search-changes.md`: what the search work changed, with test inventory
- `docs/before-after-analysis.md`: **before / after analysis** of the Top performers API overhaul, the Portfolio feature and the Add-lot latest price: LOC, use cases, test cases, coverage, defects fixed and open issues, all measured against the baseline commit
- `docs/portfolio.md`: the portfolio feature: the use case built on `/portfolio`, decisions (per-currency money, valuation, strict parsing, offline), screenshots, and open questions for the backend
- `docs/top-performers-period-market-options.md`: the `period` / `market` parameters of top-performers: what the responses say, UI options with prototype screenshots, market-cap bounds from yfinance, and what was built (option B + 1, §7)
- `docs/sector-top-performers-options.md`: UI options for sector top performers (`/sector`, `/sector/{key}/top-performers`), with prototype screenshots, open questions for the backend, and what was built (option D1, §8)
- `docs/chart-and-patterns-report.md`: chart axis labels, Patterns calendar/hover/pickers, with screenshots (`docs/images/`)
