# Chart labels & Patterns — before / after report

_Scope: everything between the `baseline` commit (`fefdc35`) and the current working tree.
All screenshots were taken with Playwright/Chromium against production builds of both
revisions (`vite build` + `vite preview`), in **Offline mode**, symbol `AAPL`, on the same
day. Images live in `docs/images/`._

---

## 1. Summary

| | Before | After |
| --- | --- | --- |
| Price-chart x-axis | full tooltip text on every tick (`Oct 28, 01:30 PM` ×6, `Oct 22, 2026`…); fixed 6 ticks regardless of width → overlapping labels on Compare cards | per-period short labels (`01:30 PM`, `Oct 22`, `2021`); year shown on the first tick and where it changes; tick count fitted to the chart width |
| Patterns x-axis | ordinals: `Week 1…5`, `Month 1…12`, `Year 1…5`; `Day n` when weeks disagreed | a calendar: `Mon…Fri`, `1 · 8 · 15 · 22 · 29`, `Jan…Dec`; windows from different years overlay by calendar position; axis runs from the earliest start to the latest end |
| Patterns hover | native `<title>` on 3 px circles, painted over by later lines — effectively no hover | nearest-point tooltip across all lines: value, slot, date, the other measure |
| Patterns date picker | one day calendar for every period; any day could be a "reference date" | period-aware: weekday / Monday / month / start month of six / year / first of five; field and legend read the unit (`Week of 2025-10-06`, `Oct 2025`, `2020–2024`) |
| Window definition | API look-back from an arbitrary day (a "month" = the 30 days before the picked day) | exact calendar units, clipped client-side; a unit still running ends today |
| Overlap guard | closed intervals sharing a boundary day → adjacent years/months rejected | exact units: neighbours are free, only true overlaps blocked |
| Tests | 880 | **977** (+97), all passing; `tsc`, `eslint`, `vite build` clean |
| Source | — | +1,245 / −205 lines (non-test); +1,175 / −248 (tests) |

### Bugs fixed on the way

1. **Overlapping axis labels on narrow charts** (the original bug 1).
2. **Generic `Month n` / `Week n` / `Year n` labels** on Patterns (the original bug 2).
3. **No usable hover on the Patterns chart.**
4. **Year never shown at a year boundary** (`Dec 29 | Jan 5` with no year anywhere).
5. **Year-over-year comparison blocked by an off-by-one** in the overlap guard (`2025-10-10` vs `2024-10-10` shared the day `2024-10-10`).
6. **A "month" that started on the last day of the previous month** (the API's look-back from 30 September begins 31 August) — now clipped to the calendar month.
7. **Weeks that were not weeks**: a window ending on a Wednesday spanned Thu–Wed across a weekend; a week with a Monday holiday shifted left under `Mon`. Weeks are now Mon–Fri and candles sit on their weekday.
8. **Ticks on the Patterns chart never thinned**, so a long calendar on a narrow chart would have collided (latent; now fitted like the price chart).

---

## 2. Price charts (Analysis & Compare)

### 2.1 Compare cards — the crammed case

Three cards, Past Month. Before, every tick carried the full date and the tick count was
fixed at six, so `Sep 29, 2026` ran into `Oct 5, 2026` and `Oct 22, 2026` into `Oct 28, 2026`.
After, the year is said once, on the first tick, and the remaining ticks are `Oct 5 … Oct 28`.

**Before**

![compare before](images/compare-month-before.png)

**After**

![compare after](images/compare-month-after.png)

### 2.2 One period at a time

Each image is before (top) / after (bottom), same data.

**Day** — the date repeated on every hourly tick → time only (one session).

![day](images/analysis-day-before-after.png)

**Week** — `Oct 22, 2026 | Oct 23, 2026 …` → `Oct 22, 2026 | Oct 23 | …`

![week](images/analysis-week-before-after.png)

**Month**

![month](images/analysis-month-before-after.png)

**Year** — day-of-month is noise at fortnightly sampling; the year is kept where it changes.

![year](images/analysis-year-before-after.png)

**5 Years** — the year alone.

![five years](images/analysis-fiveyear-before-after.png)

The rule behind it (`formatAxisTick`): a tick shows only what varies along its axis, plus the
year on the first tick and on any tick whose year differs from the previous one. Because a
label now depends on its neighbour, `fitXTicks` relabels after each thinning step, so a
narrow card that drops to four ticks still announces the year on the boundary tick.

---

## 3. Patterns — the x-axis

### 3.1 Year: three years overlaid

Before, the axis read `Month 1 … Month 12` and the legend identified each line only by the
day it was picked (`2025-12-31`, `2024-12-30`, `2023-12-29` — a day apart from a year each,
because the overlap guard rejected exact years). After, the picker offers years, the axis is
`Jan … Dec`, and the lines coincide by calendar month.

![patterns year](images/patterns-year-before-after.png)

### 3.2 Month: two Octobers

`Week 1 … Week 5` → day of the month `1 | 8 | 15 | 22 | 29`; the legend says `Oct 2025` /
`Oct 2024` instead of `2025-10-31` / `2024-10-31`.

![patterns month](images/patterns-month-before-after.png)

### 3.3 Week: three weeks

Before, three Fridays were picked and each window was "the five trading days ending on it".
After, weeks are picked by their Monday and plot Monday to Friday.

![patterns week](images/patterns-week-before-after.png)

### 3.4 New: Six Months and 5 Years

A half-year is picked by its start month (`Jan–Jun 2025`, `Jul–Dec 2025`); the axis runs from
the earliest start to the latest end of the windows plotted, so two halves that do not
touch sit side by side on one `Jan … Dec` calendar.

![patterns half-year](images/patterns-halfyear-after.png)

Five-year spans have no repeating calendar unit (years do not come round), so they keep
relative labels `Year 1 … Year 5`, picked by their first year.

![patterns five-year](images/patterns-fiveyear-after.png)

### 3.5 Day

![patterns day](images/patterns-day-after.png)

---

## 4. Patterns — hover

Before, the only affordance was the browser's native `<title>` tooltip on each 3 px circle —
and every later line was painted over the earlier lines' circles, so the hover rarely landed.
(Nothing to screenshot: the cursor over the chart produced no visible change.)

![hover before](images/hover-year-before.png)

After, moving over the chart snaps to the nearest point of **any** line (within 40 px): the
point grows, a guide in the line's colour drops to the axis, and a tooltip gives the plotted
value, the slot and its pick, the point's own date, and the other measure (price ↔ % change
follows the mode toggle).

![hover after](images/hover-year-after.png)

---

## 5. Patterns — the date pickers

### 5.1 Year (and 5 Years)

Before: a day calendar; any day could be a "year" reference date. After: a page of twelve
years ending on the current year (`‹ 2015 – 2026 ›`), future years greyed.

![year picker](images/picker-year-side-by-side.png)

### 5.2 Month (and Six Months)

Before: a day calendar. After: a year of months, `‹ 2025 ›`, the hovered month previewed.

![month picker](images/picker-month-side-by-side.png)

For Six Months the pick is the start month: hovering `Jul` previews `Jul … Dec`; with
`Jan–Jun 2025` already in Date 1, every start from August 2024 to June 2025 is greyed with
the reason ("Its Six Months window would overlap Date 1 (Jan–Jun 2025)"). For 5 Years the
first year is picked and the five are previewed.

![half-year and five-year pickers](images/picker-halfyear-fiveyear-after.png)

### 5.3 Week

Before: any day; hovering Wednesday 8 October previewed `Oct 2 – Oct 8`, a "week" that crossed
a weekend. After: Mondays only (every other day is struck through — "A week is picked by its
Monday."); hovering Monday 6 October previews `Mon 6 – Fri 10`.

![week picker](images/picker-week-side-by-side.png)

### 5.4 Day

Weekends are greyed ("Weekend — markets are closed."); anything after today is greyed as
before.

![day picker](images/picker-day-after.png)

### 5.5 The toolbar

The field reads the unit, not a date, and the same wording is used in the legend and in
every conflict message.

![toolbar year](images/toolbar-year-before-after.png)

![toolbar week](images/toolbar-week-before-after.png)

---

## 6. Rules, as implemented

| Period | Picker offers | Slot stores | Window sent to the API (`referenceDate` = end) | Axis |
| --- | --- | --- | --- | --- |
| Day | weekdays ≤ today | the day | that day | `09:30 … 15:30` (wall-clock) |
| Week | Mondays ≤ today | the Monday | Mon → Fri | `Mon … Fri` (by weekday) |
| Month | months ≤ today | the 1st | 1st → last day | `1 · 8 · 15 · 22 · 29` (day of month) |
| Six Months | start months ≤ today | the 1st | start → end of the 6th month | `Jan … Dec` (month of year) |
| Year | years ≤ today | Jan 1 | Jan 1 → Dec 31 | `Jan … Dec` |
| 5 Years | first years ≤ today | Jan 1 | Jan 1 → Dec 31 four years on | `Year 1 … Year 5` |

- A unit still running (this week, this month, the year to date) is allowed and ends today.
- Fetched candles are **clipped** to the unit (`clipSeries`): the API looks back a whole
  period from the reference date, which can reach a day or two before the unit.
- Windows overlay by **calendar position**; the shared axis starts at the earliest start
  among the windows and ends at the latest end, laid out as short as the calendar allows.
  Same-season windows coincide; windows that do not touch sit side by side.
- **Changing the period clears the picks** (its units differ) as well as the results.
- Day-of-month alignment uses a 31-day cycle: a candle on the 1st after a 30-day month sits
  one position right of where elapsed time would put it — the price of "the 28th of every
  month is one position", which is the point of the view.

---

## 7. Code map

| Area | Files | What |
| --- | --- | --- |
| Axis labels (price chart) | `services/stockAnalytics.ts`, `charts/priceChartLayout.ts`, `components/PriceChart.tsx`, `types/stock.ts` | `formatAxisLabel` / `formatAxisTick` / `axisTickFormatter`; `TrendPoint.date`; `TickLabeller`, `labelTicks`, `fitXTicks`; `PriceChart` takes `period` |
| Shared chart helpers | `charts/text.ts`, `charts/tooltip.ts` | `estimateTextWidth` (de-duplicated out of `PriceChart`), `placeTooltip` |
| Patterns alignment & axis | `services/patternAnalytics.ts` | `CalendarCycle` (`MONTH_OF_YEAR`, `DAY_OF_MONTH`), `candleOffset(s)`, `sharePatternAxis`, `patternAxisTicks` |
| Patterns picks & windows | `services/patternAnalytics.ts`, `hooks/usePatternLookup.ts`, `components/PatternsPage.tsx` | `patternUnitStart/End`, `patternWindow`, `validatePatternPick`, `formatPatternPick`, `findConflict`/`findWindowOverlaps` on units, `clipSeries`; `find(symbol, windows, …)` |
| Patterns chart | `components/PatternChart.tsx`, `charts/patternChartLayout.ts` | hover (`nearestPatternPoint`), tooltip, tick thinning (`tickStride`, `everyNthTick`) |
| Pickers | `calendar/unitGrid.ts`, `components/UnitCalendar.tsx`, `components/PatternDatePicker.tsx`, `components/ReferenceDatePicker.tsx`, `components/CalendarLegend.tsx`, `components/PatternToolbar.tsx`, `components/PatternResults.tsx` | month/year grids (geometry + keyboard), the period-aware picker, `renderCalendar`/`displayValue`/`fieldWidth` on the field shell |
| Dates | `utils/date.ts` | `MONTH_NAMES`, `monthIndex`, `dayOfMonth`, `daysInMonth`, `yearOf` |
| Test helpers | `src/test/calendar.ts` | `pickUnit`, `showUnitOf`, `unitButton` |

## 8. Verification

```
npx tsc -b            → clean
npx eslint .          → clean
npx vitest run        → 77 files, 977 tests, all passing
npm run build         → ok (bundle size unchanged; no new dependencies)
```

Screenshots: `docs/images/` (generated by a Playwright script against `vite preview` of the
baseline and the current tree).
