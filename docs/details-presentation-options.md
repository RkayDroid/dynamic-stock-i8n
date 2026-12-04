# Stock details (`GET /stock/{symbol}`): presentation options

_Status: **implemented: option B**, with two changes requested in review: the security header
and the analyst insights **swapped places**, and then the insights line **slid into the header**
as its last row (see §5). §1–§4 are the analysis as presented; their
screenshots are from throwaway prototypes (a scratch copy of the app, offline mode, AAPL)._

## 1. What the tiles show today

Seven tiles, one per field of `/stock/{symbol}`:

| Tile | Value (AAPL) | Also shown elsewhere on the same screen? | Verdict |
| --- | --- | --- | --- |
| Symbol | AAPL | Search pill, insights line | **Redundant** |
| Company | Apple / Apple Inc. | "✓ Apple Inc." under the search field | Identity: keep, once |
| Full-day Price | $343.83 / USD | | **The only metric**: keep, prominent |
| Sector | Technology | | Keep, as a fact |
| Exchange | NMS / NASDAQ Global Select Market | | Keep, as a fact (the code means little without the name) |
| Market | US Market / us_market | | Low value: all seven offline symbols are `us_market`, and the raw code is noise |
| Currency | USD / US Dollar | Price tile's own "USD" | **Redundant** |

So 7 tiles carry **one number and four facts**. Tiles suit figures you scan and compare (the
Latest / High / Low tiles in Past Performance, the Compare cards). Here, five of the seven are
text attributes, and each tile's chrome (border, label, padding, ~88 px tall) outweighs its one
or two words.

**Cost in vertical space:** the Past Performance toolbar, where the user's next action is, gets
pushed down:

| Width | Tiles block | Rows |
| --- | --- | --- |
| 1300 px | 88 px | 1 |
| 1000 px | 171 px | 2 |
| 420 px (phone) | **323 px** | 4 |

**Conclusion: individual tiles are overkill for this data.**

## 2. Options

![desktop](images/details-options-desktop.png)

![phone](images/details-options-phone.png)

### A. Keep tiles, trim to four

Company (ticker and legal name beneath), Full-day Price (currency beneath), Sector, Exchange
(full name and market beneath). Symbol, Currency and Market tiles are dropped; their facts are
folded into the others.

- ✅ Smallest change; same visual language.
- ❌ Still a tile per text fact. Still two rows on a phone.

### B. Security header card *(recommended)*

The finance-site convention: the name as a heading with the ticker as a chip, one line of facts
with small icons (sector · exchange · market), and the price big on the right.

```
 Apple Inc.  [AAPL]                                                    $343.83
 ⚙ Technology   🏛 NASDAQ Global Select Market (NMS)   🌐 US Market     USD · full-day price
```

- ✅ Reads as "what this stock is" at a glance; the price gets the emphasis.
- ✅ A real heading (`h2`) for the stock; the tiles gave the page none.
- ✅ Stays one card at any width; wraps its fact line instead of adding rows.
- ✅ Reusable as the header of Compare cards (they show symbol + name today).
- ❌ Moderate test churn (tile test IDs and the App tests' tile expectations).

### C. Header of the Past Performance panel

Option B's header, placed inside the Past Performance panel above its dark toolbar, so details
and analysis become one "this stock" panel.

- ✅ Saves the most space: one card fewer.
- ❌ Ties identity to one section. If another per-stock section is added (news, filings…), the
  header would be in the wrong place.
- ❌ Only ~17 px better than B at any width.

### D. Fold into the lookup panel (not prototyped)

Extend the "✓ Apple Inc." helper under the search field into the fact line, like the insights.

- ✅ No block at all.
- ❌ Mixes *search state* with *looked-up data*. Once the user types the next symbol, the panel
  would show one symbol's search next to another's facts. The lookup panel also already carries
  the insights line.

## 3. Comparison

Where the Past Performance toolbar starts (px from the top of the page; lower is better). Measured
on the app as it was then, with the insights line in the lookup panel. At 1000 and 420 px that
line wrapped under the search field, which is why "Current" here is higher than the original app's
366 / 655 (see `insights-and-header-changes.md`). The differences between the options hold either way.

| Width | Current | A | B | C |
| --- | --- | --- | --- | --- |
| 1300 px | 283 | 269 (−14) | 265 (−18) | 248 (−35) |
| 1000 px | 418 | 335 (−83) | 317 (−101) | 300 (−118) |
| 420 px | 745 | 593 (−152) | 573 (−172) | 555 (−190) |

| | A | B | C | D |
| --- | --- | --- | --- | --- |
| Redundancy removed | yes | yes | yes | yes |
| Text facts no longer in tiles | — | ✅ | ✅ | ✅ |
| Clear hierarchy (name → facts → price) | — | ✅ | ✅ | partial |
| Independent of other sections | ✅ | ✅ | ❌ | ❌ (coupled to search) |
| Reusable (Compare cards) | — | ✅ | ✅ | — |
| Effort | small | moderate | moderate+ | moderate |

## 4. Recommendation

**B**, implemented as a `SecurityHeader` component:

- Keep `language` hidden as today.
- Keep **Market** on the fact line for now. Drop it if the app stays US-only (it's always "US
  Market" today).
- Degrade gracefully: no `longName` → `displayName` → the ticker; facts omitted when missing.
- Reuse it (compact variant) as the Compare card header for consistency.

Optional follow-up: the header is the natural home for a day-change figure if `/stock` ever
returns one.

## 5. What was built

Option B as `components/SecurityHeader.tsx`, replacing `StockDetailCards` (the tiles), placed
**in the lookup panel beside Get data**. The analyst insights line is the header's last row
(its `footer` slot), so the stock's identity, price and analyst view read as one unit:

![built](images/analysis-header-and-insights.png)

```
 [Search: AAPL] [GET DATA]   Apple Inc. [AAPL]                                              $343.83
 ✓ Apple Inc.                ⚙ Technology 🏛 NASDAQ Global Select Market (NMS) 🌐 US Market  USD · full-day price
                             ✦ Insights ▁▂▅▆█ Buy 👥41  Target $372.50 ▲8.3%  ▬▬ Net debt $36.53B   DETAILS
 ─────────────────────────────────────────────────────────────────────────────────────────────────
 [ Reference date | Period … | PERFORMANCE ]
```

- **Header:** the company (`longName`, else `displayName`, else the ticker) is an `h2`, and the
  section is labelled "Apple Inc. (AAPL)". The ticker is a chip. Sector, exchange (full name +
  code) and market are icon facts with hover labels, and the raw market code is in the tooltip.
  The price is large on the right with "USD · full-day price" beneath. Anything missing is left
  out; `language` stays hidden. **Market** is kept for now.
- **Placement:** through `LookupForm`'s existing `aside` slot. It wraps under the field when
  there's less than ~520 px beside the form, and on a phone the price drops under the facts.
- **Timing:** the header, the insights line and Past Performance appear in the same render,
  after the lookup.
- **Insights line:** a 22 px pill across the header under the facts, Details at the right end,
  labelled "Insights". The header is sized so name + facts + insights (62 px) equal the search
  field plus its hint: **the lookup panel is no taller than the form alone**.
- **Tests:** `SecurityHeader.test.tsx` (10, incl. the footer slot) replaces `StockDetailCards.test.tsx` (6). The App
  tests now check the header beside Get data (live and offline), the insights as its last line,
  and Past Performance after the panel. Test IDs that still mean something were kept (`summary-symbol`
  on the ticker chip, `detail-company`, `detail-sector`, `detail-exchange`, `detail-market`,
  `detail-fullday-price`); the tile-only ones (`detail-tiles`, `detail-currency`) went.

Where Past Performance starts now (px from the top, insights included):

| Width | Original app (tiles, no insights) | Header + separate insights bar | Now (insights in the header) |
| --- | --- | --- | --- |
| 1300 px | 283 | 235 | **180** |
| 1000 px | 366 | 295 | **253** |
| 420 px | 655 | 539 | **470** |

_(Original-app figures measured on a production build of the `baseline` commit.)_

Observation: with the header beside the search field, the company appears twice next to each
other: "✓ Apple Inc." under the field (the *selection*, which changes as soon as the user types
another symbol) and the header (the *looked-up* stock). They mean different things, but they
match most of the time. If that reads as repetition, the helper line could be hidden while it
names the stock already shown.

