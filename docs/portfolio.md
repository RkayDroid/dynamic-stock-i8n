# Portfolio (`/portfolio`)

_Status: **implemented.** A new **Portfolio** view, between Watchlist and Patterns in the menu,
online (portfolio API) and offline (`localStorage`). Screenshots: the built app against an
in-memory stand-in for the API that follows the spec, holding the spec's sample portfolio.
Quotes come from the bundled `/stock` captures._

## 1. The API, and the use case it allows

| Call | What it gives |
| --- | --- |
| `POST /portfolio` `{ userId, cash }` | The user's **one** portfolio, with opening cash per currency |
| `GET /portfolio?userId=` · `GET /portfolio/{id}` | Cash, a **summary per currency** (positions: shares, average cost, cost basis, lot count), and every **lot** |
| `POST /portfolio/{id}/lots` | Records one purchase: symbol, trade date, shares, price, currency |
| `DELETE /portfolio/{id}` | Removes the portfolio and all its lots |

There is no call to edit or remove a lot, to sell, or to change cash. So the use case is a **buy
ledger with valuation**:

1. **Start** a portfolio, optionally with the cash held per currency.
2. **Record purchases** as lots.
3. **See** per currency what was spent, what it is worth now, and the gain, holding by holding,
   down to the lots.
4. **Look a holding up** in Analysis (one click), or **add to it** (its row's **+**).
5. **Start over**: delete everything, after a confirmation.

The current value comes from the existing `GET /stock/{symbol}` (`fulldayPrice`, `currency`,
name), so no new endpoint was needed.

## 2. What it looks like

With the spec's sample portfolio: INR (META), USD (AAPL), and EUR with cash only.

![holdings](images/portfolio-holdings.png)

- **One section per currency**, those with holdings first, then cash-only ones, each
  alphabetically.
- **Figures:** Cash · Cost basis (holdings · lots) · Market value · Gain / loss (amount, %) ·
  Cash + holdings.
- **Holdings table:** shares, average cost, cost basis, last price, market value, gain. The columns
  line up from one currency to the next. A row expands to its lots, oldest first.
- **META** was bought in INR but quotes in USD. It is shown unvalued, with the reason under its
  name, and the INR totals say "0 of 1 holdings priced" rather than adding a number that means
  nothing.

Starting a portfolio, and adding a lot (the cost is shown before saving):

![create](images/portfolio-create.png) ![add lot](images/portfolio-add-lot.png)

On a phone the figures wrap and the table scrolls sideways:

![phone](images/portfolio-phone.png)

## 3. Decisions

| Decision | Why |
| --- | --- |
| **No currency conversion, anywhere.** Figures are per currency; there is no grand total. | The API has no exchange rates, and a total in mixed currencies would be wrong. |
| **A holding is valued only when its quote is in the lot's currency.** | The sample's META lot is in INR while `/stock/META` quotes in USD ($612.49). Valuing 10 × 612.49 against ₹400 would show a +1,431 % "gain". |
| **Totals add only what is priced.** *Cash + holdings* waits until every holding is priced. | A partial total would understate silently; "2 of 3 holdings priced" says what it covers. |
| **After adding a lot, the portfolio is read again** (`GET /portfolio/{id}`). | The summary is the server's to compute. The add-lot response only echoes the lot. |
| **Strict parsing** of the portfolio: a malformed lot or position fails the read; `lotCount` must match. | It is money. The rankings and watchlists drop a bad entry and show the rest, but here that would understate holdings without a word. |
| **404 on `GET /portfolio?userId=` means "none yet"**, and shows the create form. **409 on create means "you have one"**, and shows it. | One portfolio per user; another tab or device may have created it meanwhile. |
| **Trade date from a calendar, not after today; shares and price above 0 (fractions allowed); currency a three-letter code.** | Checked in the form, so the server only sees well-formed lots. Symbols and codes are sent upper-case. |
| **Cash is shown "as recorded".** | Whether adding a lot draws on the cash is the server's business (see §5); the UI shows what it is given. |
| **Offline** keeps the portfolio in `localStorage` (`market-watch.portfolio.v1`) **in the API's own shape**. The summary is worked out from the lots as the server does (`summarizeLots`, checked against the sample). | The same parser reads both sources, and offline behaves like online: one per user, 409-style refusal, ids like the server's. |
| **Read only when the view is first opened**, and again after an Offline switch. | As for watchlists. Nothing is requested on the other views. |

## 4. Code

| Layer | Files |
| --- | --- |
| Types | `types/portfolio.ts` |
| Wire format (the only code that knows field names) | `data/portfolioPayload.ts` |
| Providers | `data/providers/PortfolioProvider.ts` (interface, `PortfolioNotFoundError`, `PortfolioExistsError`), `LiveApiPortfolioProvider.ts`, `LocalPortfolioProvider.ts` |
| Rules (pure) | `services/portfolioService.ts`: draft validation, `summarizeLots`, `describePortfolio` (valuation) |
| State | `hooks/usePortfolio.ts` (read / create / add lot → re-read / delete; stale answers ignored), `hooks/usePortfolioQuotes.ts` |
| UI | `PortfolioPage`, `PortfolioCurrencySection`, `CreatePortfolioForm`, `AddLotDialog` |
| Tests | a fake API (`test/fakePortfolioApi.ts`) and the spec's sample (`test/portfolio-sample.json`); parser, rules, both providers, the hook, the page, and App wiring |

## 5. Open questions for the backend

1. **Does adding a lot draw on the cash?** In the sample, USD cash is 10,000 with 1,800 invested.
   The UI shows cash as served either way, but the "Cash + holdings" label assumes cash is what is
   left.
2. **Can lots be sold, edited or removed?** Without that, a mistyped lot can only be fixed by
   deleting the whole portfolio. A `DELETE /portfolio/{id}/lots/{lotId}` would be the smallest fix,
   and the UI has room for it on each lot row.
3. **Can cash be changed after creation?** There is no call for it today.
4. **Are negative quantities (sales) accepted?** The form requires more than 0 for now.
5. **Does the server validate symbols** (e.g. against `/stock`)? The form only checks the ticker
   format, so a typo becomes a lot that can't be priced ("No quote: Symbol not found").
6. **Error bodies:** 400/409/422 responses are shown by status only. A `{ message }` in the body
   would let the UI say what the server objected to.
