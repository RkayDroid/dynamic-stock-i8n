# Top performers by period and market cap (`?period=…&market=…`): presentation options

_Status: **implemented: option B + 1** (§7), with session warnings for `Today` only and the
market-cap hints taken from Yahoo's screens as yfinance defines them. §1–§6 are the analysis as
presented. Their screenshots come from throwaway prototypes (a scratch copy of the app in offline
mode, Technology sector), and the "Past year" ones use a **mock** ranking: the `today / mid-large`
sample's ten stocks re-ranked by their real `fiftyTwoWeekChangePercent`. §7 shows the real
`last-year` sample in the built app._

## 1. What the new response says

Sample: `GET /sector/technology/top-performers?period=today&market=mid-large`
(`public/data/sector-technology-today-mid-large.json`). Compared with the capture the app was built on:

| Field | New? | Value in the sample | What it means for the UI |
| --- | --- | --- | --- |
| `period` | new | `"today"` | Echo of the query. `today` ranks by the day's move, `last-year` by the 52-week move. |
| `market` | new | `"mid-large"` | Echo of the query: the market-cap bucket. `mid-large` is mid and large caps together, a superset of `mid` and of `large`. |
| `rankedBy` | new | `"changePercent"` | **The figure the list is ordered by.** For `last-year` it is presumably `fiftyTwoWeekChangePercent`. |
| `filters.maxMarketCap` | new | `null` | Upper bound of the bucket. `null` means no upper bound. `mid-large` is "≥ $2B". |
| `filters.minMarketCap` | | `2000000000` | Same "≥ $2B" as the old capture, so the old default ranking was effectively `mid-large`. |
| `performers[].fiftyTwoWeekChangePercent` | new | `49.612404` (TENB) | The 52-week move, on every stock, **whatever the period**. |
| everything else | | | Unchanged. |

Observations:

- **Why the old UI is wrong for `last-year`.** The old parser silently dropped every new field,
  and the cards showed `changePercent` (today's move) as the headline and the bar. In a list
  ranked by the 52-week move, the cards would look out of order, and the badge would show the
  wrong figure.
- **Both moves are served on every stock**, so a card can always show the other one as context.
  In the sample, that context matters: AKAM is #10 at **+9.12 %** today but **−2.17 %** over 52
  weeks, while OKTA's +10.61 % day comes on top of **+117.93 %** for the year.
- **`mid-large` overlaps `mid` and `large`.** A control that lists the four values side by side
  should make that clear. A label like "Mid + Large" does that.
- The sample has no thinly traded OTC quotes (all NASDAQ/NYSE, volume ≥ 708K), unlike the old
  capture. The thin-volume and stale-quote cautions still matter for `small`, and were written for
  a single session.

## 2. Already changed (needed whatever the UI)

| Layer | Change |
| --- | --- |
| `types/sector.ts` | `TopPerformersPeriod`, `MarketSize`, `TopPerformersQuery`, `RankingMetric`; `DEFAULT_TOP_PERFORMERS_QUERY = { period: 'today', market: 'mid-large' }` (the old ranking's ≥ $2B). `SectorTopPerformers` gains `period`, `market`, `rankedBy` and `filters.maxMarketCap`. Each stock gains `fiftyTwoWeekChangePercent`. |
| `data/sectors.ts` (parser) | Reads the new fields. **Rejects** a response whose echoed `period`/`market` is not the one asked for (as it already did for the sector). `rankedBy` falls back to the period's figure when missing or unknown. A stock must carry **the figure it is ranked by**; the other one is optional. Responses from before the parameters still parse (ranked by `changePercent`). |
| `LiveApiSectorProvider` | Always sends `?period=…&market=…`, so the ranking never depends on a server default. A 404 means "no ranking for this sector, period and market". |
| `createCachingSectorProvider` | Cache key is sector + period + market (it was the sector only, which would have served the cached "today" list for "past year"). |
| `LocalSectorProvider` | Offline files are `sector-{key}-{period}-{market}.json`. `OFFLINE_RANKINGS` lists them and is checked against the folder by `localFixtures.test.ts`. The sample is the only one bundled. |
| `useTopPerformers` | Takes the query, asks again when it changes, and never shows an answer under a period or market chosen after it was asked for. |
| `describePerformers` / `PerformerCard` | The headline % and the bar are **the ranked figure**, and its hover text says what it measures ("Change since the previous close" / "Change over the past 52 weeks"). Today's `+$` amount only sits beside the price when the headline is today's. Both moves are kept on the view (`dayChangePercent`, `yearChangePercent`). |
| Fixtures | The new sample is bundled offline. The old OTC capture moves to `src/test/sector-technology-otc.json`, where it still backs the caution tests and the "older response" test. |

Until a UI option is picked, the panel always asks for `today / mid-large`, so the app behaves as
before, against the new API.

## 3. Options

Two independent choices: **where the period and market are picked** (A–C), and **how a card
shows the second figure** (1–2).

### Controls

#### A. Two more chip rows

"Period" and "Market cap" as labelled rows of chips under the sectors, styled like the sector
chips.

![A](images/tp-period-market-A.png)

- ✅ Same control everywhere. Every choice is visible and one click away.
- ❌ Three rows of identical chips. The sector (*what* you look at) and the filters (*how* it is
  ranked) look like the same kind of choice.
- ❌ The most space on desktop: +64 px before the first card.

#### B. Segmented toggles *(recommended)*

One compact row under the sectors: `[Today | Past year]` and `Market cap [Small | Mid | Mid + Large | Large]`.

![B, today](images/tp-period-market-B-today.png)

- ✅ Looks like a filter, not like another sector: the usual finance-site idiom for a time range
  and a bucket.
- ✅ Every choice is visible and one click away. The checked value stands out.
- ✅ One row on desktop: +37 px.
- ❌ On a phone it wraps into two rows of taller buttons (+72 px, slightly more than A).

#### C. Dropdowns in the title

The title reads as a sentence: **Top performers** `today ▾` among `mid & large caps ▾`.

![C](images/tp-period-market-C.png)

- ✅ No extra space on desktop. The title states exactly what is shown.
- ❌ The choices are hidden: two clicks to change, and nothing hints that "Past year" or "Small"
  exist.
- ❌ On a phone the sentence wraps under the title (+26 px) and the menus are small tap targets.

### Cards

#### 1. Ranked figure as the headline, the other one beneath it *(recommended)*

The badge and the bar show the figure the list is ranked by. A small second figure sits under the
badge: **52W** on a "Today" card, **Today** on a "Past year" card. See the B screenshots above and
the past-year view:

![B, past year](images/tp-period-market-B-year.png)

- ✅ A day's jump is read next to the year's run, and the other way round (AKAM, OKTA in §1).
- ✅ The cards read in rank order: the badge and the bar always match the ranking.
- ❌ The company name shares its line with the second figure and is cut sooner ("Tenable Holding…"). The full name
  stays on hover and in the accessible name.

#### 2. Ranked figure only

The badge and the bar show the ranked figure and nothing else. This is what the data layer does
now (§2).

![card 2, past year](images/tp-period-market-card2-year.png)

- ✅ Simplest. Full-width names.
- ❌ The second figure is served but not shown. The "Past year" cards lose today's move
  altogether.

Considered and dropped: a fourth footer fact (52W / TODAY). The footer is sized for three facts
(about 190 px at five cards a row), and `$13.32B`-style values no longer fit. Replacing VENUE
would hide the OTC mark that the cautions rely on.

### Phone (420 px): A, B, C

![phone](images/tp-period-market-phone.png)

### A period or market with no ranking (any option)

A quiet note, as for a sector with no ranking, naming what was asked for:

![unavailable](images/tp-period-market-unavailable.png)

## 4. Comparison

Distance from the top of the panel to the first card, in px (lower is better), measured on the
prototypes in Chromium. "None" is the panel without controls, i.e. the app today.

| Width | None | A | B | C |
| --- | --- | --- | --- | --- |
| 1300 px | 100 | 164 (+64) | 137 (+37) | 100 (±0) |
| 1000 px | 130 | 194 (+64) | 167 (+37) | 130 (±0) |
| 420 px | 163 | 227 (+64) | 235 (+72) | 189 (+26) |

| | A | B | C |
| --- | --- | --- | --- |
| Choices visible, one click | ✅ | ✅ | ❌ |
| Filters look different from sectors | ❌ | ✅ | ✅ |
| Space on desktop | most | moderate | none |
| Space on a phone | +64 | +72 | +26 |
| Effort | small (reuses `ChoiceChips`) | small | moderate (menus, a11y of an inline sentence) |

## 5. Recommendation

**B + 1**, with:

- **Labels:** `Today` / `Past year`. The badge's hover text says "past 52 weeks", which is what
  `fiftyTwoWeekChangePercent` is. Market: `Small` / `Mid` / `Mid + Large` / `Large`.
- **Default:** `Today` + `Mid + Large`, the ranking the app showed before. Both are kept across
  views, like the sector, and the app always sends both parameters.
- **The caption says what was asked and what it means:** `Technology · Mid & large caps (≥ $2B)
  · price ≥ $5.00 · US · ranked by today's change`. The bounds come from the response's `filters`,
  never hard-coded.
- **Cautions by period:** the thin-volume (< 10K shares) and stale-quote marks describe *one
  session*, so they should apply to `Today` only. Under `Past year`, the volume stays as a plain
  fact and the bar is never faded. This is not implemented yet and needs your confirmation.
- **Notes** name the period and market: "No top performers for Technology today among small caps
  in the offline data."
- **Offline** has only `today / mid-large`. The other combinations show the note above. More
  captures can be dropped in as `sector-{key}-{period}-{market}.json` plus an `OFFLINE_RANKINGS`
  entry.

## 6. Open questions for the backend (as asked; answered in §7)

1. **A `last-year` sample**, to confirm `rankedBy: "fiftyTwoWeekChangePercent"`, and that
   `changePercent`/`change` are still served (card 1 shows them as "Today").
2. **The bounds of `small`, `mid` and `large`.** The UI only shows what `filters` says, but a
   hover hint on the buttons ("$2B–$10B") would need them before the request.
3. **Server defaults when a parameter is omitted.** The client always sends both, so this only
   matters to other clients.
4. Can a `last-year` ranking include **losers** when a bucket has few stocks? The mock shows how
   a negative headline renders (red badge, short red bar), so the UI copes either way.

## 7. What was built

Chosen: **B + 1**. API values, as confirmed: period `today` | `last-year`, market `small` | `mid` | `large` | `mid-large`. Answers to §6: (1) a `last-year / large` sample came; (2) the buckets' bounds
come from Yahoo's screens as yfinance defines them (below); warnings are **`Today` only**.

![built, past year, large](images/tp-period-market-built-year.png)

### The `last-year` sample

`GET /sector/technology/top-performers?period=last-year&market=large`
(`public/data/sector-technology-last-year-large.json`):

- `rankedBy: "fiftyTwoWeekChangePercent"`, and `changePercent`/`change` are still served, so card 1
  shows them as "Today".
- The period value is **`last-year`** (hyphen), in the query and in the echo alike. The market
  values are `small`, `mid`, `large` and `mid-large`. Echoes are matched exactly, so a response
  spelled differently is rejected as off-contract.
- `large` reports `minMarketCap: 10000000000, maxMarketCap: null`, so large is **≥ $10B**.
- The top is OTC quotes: YZOFF (+2,109.71 %, 178 shares, last traded the day before), KGBLY (71
  shares) and YAGOY (193 shares), all `PNK` with `changePercent: 0`. Under `Past year` they carry no
  warning, as decided. Their footer still says **OTC Pink** and shows the volume.

### Market-cap bounds (hover hints on the toggles)

Yahoo's predefined screens, as yfinance 1.7 defines them (`yfinance/screener/screener.py`,
`PREDEFINED_SCREENER_QUERIES`):

| Screen | Market-cap condition | Relation to the API |
| --- | --- | --- |
| `day_gainers` | `intradaymarketcap ≥ 2,000,000,000`, price ≥ 5, region `us`, sorted by `percentchange` | Exactly what the API reports for `today / mid-large` |
| `small_cap_gainers` | `intradaymarketcap < 2,000,000,000` | small |
| `undervalued_large_caps` | `intradaymarketcap` between 10B and 100B | large starts at $10B, as the API reports for `large` (no upper bound) |

| Toggle | Hint | Source |
| --- | --- | --- |
| Small | under $2B | `small_cap_gainers` (yfinance gives no lower bound, so none is shown) |
| Mid | $2B–$10B | between the two known lower bounds |
| Mid + Large | $2B and up | `day_gainers`, and the API's `mid-large` filters |
| Large | $10B and up | the large-cap screens, and the API's `large` filters |

The hints are only hints. The caption above the cards always shows the bounds the response reports
(`Large caps (≥ $10B)`), so a server change shows up there at once.

### Behaviour

- **Controls:** `[Today | Past year]` and `Market cap [Small | Mid | Mid + Large | Large]`, in one
  row under the sector chips (`TopPerformersFilters`). A checked toggle cannot be unchecked. The
  default is `Today` + `Mid + Large`. The choice is kept in `App` across views and source switches,
  like the sector.
- **Cards:** the badge and bar show the ranked figure, with the other period's figure beneath
  (`52W …` / `Today …`). The accessible name says both: "up 2109.71% over 52 weeks at $22.76.
  Unchanged today." Today's `+$` amount beside the price is only shown when the headline is
  today's move.
- **Warnings:** thin volume and a last trade before the latest session are only judged when the
  ranking is by today's move.
- **Caption:** `Technology · Large caps (≥ $10B) · price ≥ $5.00 · US · ranked by 52-week change`.
- **Notes and list name** say what was asked: "No top performers for Technology over the past year
  among mid & large caps in the offline data."
- **Offline:** `today / mid-large` and `last-year / large` are bundled (`OFFLINE_RANKINGS`).

### Seen in the sample, not acted on

- **An outlier flattens the bars.** The bar is the move against the list's biggest, and YZOFF's
  +2,109 % leaves every other bar at about 5–11 %. Options: cap the scale at a multiple of the
  median, or use a log scale. Not changed without a decision.
- **`Past year` has no warnings by design**, yet its #1 rests on an OTC quote with 178 shares
  traded. If that proves misleading, a year-specific caution (e.g. OTC venue with thin *average*
  volume) would need a field the API does not send yet.

