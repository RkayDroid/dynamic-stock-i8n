import { describe, expect, it } from 'vitest';
import historyDay from '../../public/data/historic-AAPL-DAY-1.json';
import historyMonth1 from '../../public/data/historic-AAPL-MONTH-1.json';
import historyMonth2 from '../../public/data/historic-AAPL-MONTH-2.json';
import historyWeek1 from '../../public/data/historic-AAPL-WEEK-1.json';
import historyWeek2 from '../../public/data/historic-AAPL-WEEK-2.json';
import historyYear from '../../public/data/historic-AAPL-YEAR-1.json';
import historyFiveYear from '../../public/data/historic-AAPL-FIVE_YEAR-1.json';
import { parsePriceSeries } from '../data/priceSeries.ts';
import type { PriceSeries } from '../types/stock.ts';
import {
  alignSeries,
  candleOffset,
  candleOffsets,
  clipSeries,
  describeConflict,
  describeOverlap,
  describePatternAxis,
  findConflict,
  findWindowOverlaps,
  formatPatternPick,
  isWeekend,
  mondayOf,
  PATTERN_AXIS_UNITS,
  PATTERN_MAX_DATES,
  patternAxisTicks,
  patternUnitEnd,
  patternUnitStart,
  patternWindow,
  pickedDates,
  sharePatternAxis,
  validatePatternDates,
  validatePatternPick,
  windowsIntersect,
} from './patternAnalytics.ts';

const week1 = parsePriceSeries(historyWeek1, { referenceDate: '2025-10-10' });
const week2 = parsePriceSeries(historyWeek2, { referenceDate: '2026-02-02' });

const TODAY = '2026-03-18'; // a Wednesday

describe('units: patternUnitStart / patternUnitEnd / patternWindow', () => {
  it('snaps a date to the start of the unit it is in', () => {
    expect(patternUnitStart('DAY', '2025-10-10')).toBe('2025-10-10');
    expect(patternUnitStart('WEEK', '2025-10-10')).toBe('2025-10-06'); // Friday → its Monday
    expect(patternUnitStart('WEEK', '2025-10-12')).toBe('2025-10-06'); // Sunday belongs to the week before
    expect(patternUnitStart('MONTH', '2025-10-10')).toBe('2025-10-01');
    expect(patternUnitStart('HALF_YEAR', '2025-10-10')).toBe('2025-10-01');
    expect(patternUnitStart('YEAR', '2025-10-10')).toBe('2025-01-01');
    expect(patternUnitStart('FIVE_YEAR', '2025-10-10')).toBe('2025-01-01');
  });

  it('ends a unit where the calendar does', () => {
    expect(patternUnitEnd('DAY', '2025-10-10')).toBe('2025-10-10');
    expect(patternUnitEnd('WEEK', '2025-10-06')).toBe('2025-10-10'); // Monday → Friday
    expect(patternUnitEnd('MONTH', '2025-09-01')).toBe('2025-09-30');
    expect(patternUnitEnd('MONTH', '2024-02-01')).toBe('2024-02-29');
    expect(patternUnitEnd('HALF_YEAR', '2025-01-01')).toBe('2025-06-30');
    expect(patternUnitEnd('HALF_YEAR', '2025-11-01')).toBe('2026-04-30');
    expect(patternUnitEnd('YEAR', '2025-01-01')).toBe('2025-12-31');
    expect(patternUnitEnd('FIVE_YEAR', '2020-01-01')).toBe('2024-12-31');
  });

  it('cuts a unit that is still running short at today, which is then the reference date', () => {
    expect(patternWindow('WEEK', '2025-10-06', TODAY)).toEqual({ start: '2025-10-06', end: '2025-10-10' });
    expect(patternWindow('WEEK', '2026-03-16', TODAY)).toEqual({ start: '2026-03-16', end: TODAY });
    expect(patternWindow('MONTH', '2026-03-01', TODAY)).toEqual({ start: '2026-03-01', end: TODAY });
    expect(patternWindow('YEAR', '2026-01-01', TODAY)).toEqual({ start: '2026-01-01', end: TODAY });
    expect(patternWindow('FIVE_YEAR', '2025-01-01', TODAY)).toEqual({ start: '2025-01-01', end: TODAY });
    expect(patternWindow('DAY', TODAY, TODAY)).toEqual({ start: TODAY, end: TODAY });
  });

  it('knows Mondays and weekends', () => {
    expect(mondayOf('2025-10-06')).toBe('2025-10-06');
    expect(mondayOf('2025-10-12')).toBe('2025-10-06');
    expect(isWeekend('2025-10-11')).toBe(true);
    expect(isWeekend('2025-10-12')).toBe(true);
    expect(isWeekend('2025-10-10')).toBe(false);
  });
});

describe('validatePatternPick', () => {
  it('accepts a unit start no later than today', () => {
    expect(validatePatternPick('DAY', '2025-10-10', TODAY)).toBeNull();
    expect(validatePatternPick('WEEK', '2026-03-16', TODAY)).toBeNull(); // this week
    expect(validatePatternPick('MONTH', '2026-03-01', TODAY)).toBeNull(); // this month
    expect(validatePatternPick('HALF_YEAR', '2025-11-01', TODAY)).toBeNull();
    expect(validatePatternPick('YEAR', '2026-01-01', TODAY)).toBeNull(); // year to date
    expect(validatePatternPick('FIVE_YEAR', '2023-01-01', TODAY)).toBeNull();
    expect(validatePatternPick('DAY', '', TODAY)).toBeNull(); // blank is "nothing picked", not a mistake
  });

  it('rejects what the reference-date rules reject, then what is not a unit of the period', () => {
    expect(validatePatternPick('DAY', '2026-03-19', TODAY)).toBe('Cannot be after today (2026-03-18).');
    expect(validatePatternPick('MONTH', '2026-02-30', TODAY)).toBe('Not a valid calendar date.');
    expect(validatePatternPick('DAY', '2025-10-11', TODAY)).toBe('Pick a weekday: markets are closed at the weekend.');
    expect(validatePatternPick('WEEK', '2025-10-10', TODAY)).toBe('Pick a week by its Monday.');
    expect(validatePatternPick('MONTH', '2025-10-10', TODAY)).toBe('Pick a month.');
    expect(validatePatternPick('HALF_YEAR', '2025-10-10', TODAY)).toBe('Pick a month.');
    expect(validatePatternPick('YEAR', '2025-10-01', TODAY)).toBe('Pick a year.');
    expect(validatePatternPick('FIVE_YEAR', '2025-10-01', TODAY)).toBe('Pick a year.');
  });
});

describe('formatPatternPick', () => {
  it('reads as the unit, not a date', () => {
    expect(formatPatternPick('DAY', '2025-10-10')).toBe('2025-10-10');
    expect(formatPatternPick('WEEK', '2025-10-06')).toBe('Week of 2025-10-06');
    expect(formatPatternPick('MONTH', '2025-10-01')).toBe('Oct 2025');
    expect(formatPatternPick('HALF_YEAR', '2025-01-01')).toBe('Jan–Jun 2025');
    expect(formatPatternPick('HALF_YEAR', '2025-08-01')).toBe('Aug 2025–Jan 2026');
    expect(formatPatternPick('YEAR', '2025-01-01')).toBe('2025');
    expect(formatPatternPick('FIVE_YEAR', '2020-01-01')).toBe('2020–2024');
    expect(formatPatternPick('YEAR', '')).toBe('');
  });
});

describe('findWindowOverlaps / describeOverlap', () => {
  it('finds nothing for units that sit apart — neighbours included — ignoring blank picks', () => {
    expect(findWindowOverlaps(['2025-10-06', '', '2025-10-13', '2026-01-26'], 'WEEK', TODAY)).toEqual([]);
    expect(findWindowOverlaps(['2025-10-10', '2025-10-13'], 'DAY', TODAY)).toEqual([]);
    expect(findWindowOverlaps(['2025-09-01', '2025-10-01'], 'MONTH', TODAY)).toEqual([]);
    expect(findWindowOverlaps(['2025-01-01', '2025-07-01'], 'HALF_YEAR', TODAY)).toEqual([]);
    expect(findWindowOverlaps(['2024-01-01', '2025-01-01', '2026-01-01'], 'YEAR', TODAY)).toEqual([]);
    expect(findWindowOverlaps(['2015-01-01', '2020-01-01', '2025-01-01'], 'FIVE_YEAR', TODAY)).toEqual([]);
    expect(findWindowOverlaps([], 'DAY', TODAY)).toEqual([]);
  });

  it('reports each overlapping pair in pick order with the shared span', () => {
    expect(findWindowOverlaps(['2025-01-01', '2025-04-01'], 'HALF_YEAR', TODAY)).toEqual([
      { first: '2025-01-01', second: '2025-04-01', shared: { start: '2025-04-01', end: '2025-06-30' } },
    ]);
    expect(findWindowOverlaps(['2020-01-01', '2022-01-01', '2027-01-01'], 'FIVE_YEAR', TODAY).map((o) => [o.first, o.second])).toEqual([
      ['2020-01-01', '2022-01-01'],
    ]);
  });

  it('treats the same unit twice as an overlap and says so', () => {
    const [overlap] = findWindowOverlaps(['2025-10-01', '2025-10-01'], 'MONTH', TODAY);
    expect(overlap.shared).toEqual({ start: '2025-10-01', end: '2025-10-31' });
    expect(describeOverlap(overlap, 'MONTH')).toBe('Oct 2025 is picked twice.');
  });

  it('describes an overlap with both units, the period and the shared span', () => {
    const [overlap] = findWindowOverlaps(['2025-01-01', '2025-04-01'], 'HALF_YEAR', TODAY);
    expect(describeOverlap(overlap, 'HALF_YEAR')).toBe(
      'Jan–Jun 2025 and Apr–Sep 2025 overlap: both Six Months windows cover 2025-04-01 – 2025-06-30.',
    );
  });
});

describe('calendar availability (findConflict / describeConflict)', () => {
  const others = pickedDates(['2025-01-01', '', '2025-07-01', '']); // two half-years

  it('lists the filled-in picks with their slots', () => {
    expect(others).toEqual([
      { slot: 1, date: '2025-01-01' },
      { slot: 3, date: '2025-07-01' },
    ]);
    expect(pickedDates([' 2025-10-10 ', '   '])).toEqual([{ slot: 1, date: '2025-10-10' }]);
  });

  it('windowsIntersect is inclusive at both ends', () => {
    expect(windowsIntersect({ start: '2025-10-04', end: '2025-10-10' }, { start: '2025-10-10', end: '2025-10-16' })).toBe(true);
    expect(windowsIntersect({ start: '2025-10-04', end: '2025-10-10' }, { start: '2025-10-11', end: '2025-10-17' })).toBe(false);
  });

  it('for Six Months, blocks every start month whose six months would reach into a pick', () => {
    expect(findConflict('2024-07-01', 'HALF_YEAR', others, TODAY)).toBeNull(); // Jul–Dec 2024 sits just before
    expect(findConflict('2024-08-01', 'HALF_YEAR', others, TODAY)).toEqual({ slot: 1, date: '2025-01-01' }); // reaches January
    expect(findConflict('2025-03-01', 'HALF_YEAR', others, TODAY)).toEqual({ slot: 1, date: '2025-01-01' });
    expect(findConflict('2025-12-01', 'HALF_YEAR', others, TODAY)).toEqual({ slot: 3, date: '2025-07-01' });
    expect(findConflict('2026-01-01', 'HALF_YEAR', others, TODAY)).toBeNull();
  });

  it('for Week, blocks only the picked weeks themselves', () => {
    const weeks = pickedDates(['2025-10-06']);
    expect(findConflict('2025-10-06', 'WEEK', weeks, TODAY)).toEqual({ slot: 1, date: '2025-10-06' });
    expect(findConflict('2025-09-29', 'WEEK', weeks, TODAY)).toBeNull();
    expect(findConflict('2025-10-13', 'WEEK', weeks, TODAY)).toBeNull();
  });

  it('for Year, neighbouring years are free', () => {
    const years = pickedDates(['2025-01-01']);
    expect(findConflict('2025-01-01', 'YEAR', years, TODAY)).toEqual({ slot: 1, date: '2025-01-01' });
    expect(findConflict('2024-01-01', 'YEAR', years, TODAY)).toBeNull();
    expect(findConflict('2026-01-01', 'YEAR', years, TODAY)).toBeNull();
  });

  it('never conflicts without other picks, and agrees with the set validation', () => {
    expect(findConflict('2025-01-01', 'FIVE_YEAR', [], TODAY)).toBeNull();
    for (const candidate of ['2024-07-01', '2024-08-01', '2025-12-01', '2026-01-01']) {
      const free = findConflict(candidate, 'HALF_YEAR', others, TODAY) === null;
      expect(validatePatternDates(['2025-01-01', candidate, '2025-07-01'], 'HALF_YEAR', TODAY) === null).toBe(free);
    }
  });

  it('says which slot a unit would clash with', () => {
    expect(describeConflict({ slot: 3, date: '2025-10-01' }, 'MONTH')).toBe('Its Month window would overlap Date 3 (Oct 2025).');
    expect(describeConflict({ slot: 1, date: '2025-10-06' }, 'WEEK')).toBe('Its Week window would overlap Date 1 (Week of 2025-10-06).');
  });
});

describe('validatePatternDates', () => {
  it('needs at least one pick and at most four', () => {
    expect(validatePatternDates(['', '', '', ''], 'WEEK', TODAY)).toBe('Pick at least one reference date.');
    expect(validatePatternDates(['2025-01-06', '2025-02-03', '2025-03-03', '2025-04-07', '2025-05-05'], 'WEEK', TODAY)).toBe(
      `Pick at most ${PATTERN_MAX_DATES} reference dates.`,
    );
    expect(PATTERN_MAX_DATES).toBe(4);
  });

  it('accepts non-overlapping valid picks, blanks included', () => {
    expect(validatePatternDates(['2025-10-06', '', '2026-01-26', ''], 'WEEK', TODAY)).toBeNull();
    expect(validatePatternDates([TODAY], 'DAY', TODAY)).toBeNull();
    expect(validatePatternDates(['2024-01-01', '2025-01-01', '2026-01-01'], 'YEAR', TODAY)).toBeNull();
  });

  it('rejects a pick the picker would reject, naming it', () => {
    expect(validatePatternDates(['2025-10-06', '2026-12-28'], 'WEEK', TODAY)).toBe('Week of 2026-12-28: Cannot be after today (2026-03-18).');
    expect(validatePatternDates(['2025-10-10'], 'WEEK', TODAY)).toBe('Week of 2025-10-10: Pick a week by its Monday.');
    expect(validatePatternDates(['2025-10-10'], 'YEAR', TODAY)).toBe('2025: Pick a year.');
  });

  it('rejects the first overlap', () => {
    expect(validatePatternDates(['2025-01-01', '2025-04-01'], 'HALF_YEAR', TODAY)).toBe(
      'Jan–Jun 2025 and Apr–Sep 2025 overlap: both Six Months windows cover 2025-04-01 – 2025-06-30.',
    );
    expect(validatePatternDates(['2025-10-01', '2025-10-01'], 'MONTH', TODAY)).toBe('Oct 2025 is picked twice.');
  });
});

describe('clipSeries', () => {
  const series = parsePriceSeries(historyMonth1, { referenceDate: '2025-10-10' }); // 2025-09-11 → 2025-10-10

  it('keeps only the candles inside the window and makes the window the series\' own', () => {
    const clipped = clipSeries(series, { start: '2025-10-01', end: '2025-10-10' });
    expect(clipped.records.every((r) => r.date >= '2025-10-01')).toBe(true);
    expect(clipped.records.length).toBeLessThan(series.records.length);
    expect(clipped.window).toEqual({ start: '2025-10-01', end: '2025-10-10' });
    expect(clipped.referenceDate).toBe('2025-10-10');
    expect(series.records.length).toBe(22); // the input is untouched
  });

  it('compares by calendar day, so hourly candles of the day survive', () => {
    const day = parsePriceSeries(historyDay, { referenceDate: '2025-10-10' });
    expect(clipSeries(day, { start: '2025-10-10', end: '2025-10-10' }).records).toHaveLength(7);
  });

  it('refuses a window with nothing in it', () => {
    expect(() => clipSeries(series, { start: '2025-11-01', end: '2025-11-30' })).toThrow('No price data between 2025-11-01 and 2025-11-30.');
  });
});

describe('candleOffset', () => {
  it('DAY: the wall-clock hour of the exchange-local timestamp, whatever the offset', () => {
    expect(candleOffset('DAY', '2025-10-10T09:30:00-04:00', '2025-10-10', 0)).toBe(9.5);
    expect(candleOffset('DAY', '2026-02-02T15:30:00-05:00', '2026-02-02', 6)).toBe(15.5);
    expect(candleOffset('DAY', '2026-02-02', '2026-02-02', 3)).toBe(3); // no time: falls back to the index
  });

  it('WEEK: the weekday, Monday first', () => {
    expect(candleOffset('WEEK', '2025-10-06', '2025-10-06', 0)).toBe(0); // Monday
    expect(candleOffset('WEEK', '2025-10-08', '2025-10-06', 2)).toBe(2); // Wednesday
    expect(candleOffset('WEEK', '2025-10-10', '2025-10-06', 4)).toBe(4); // Friday
    expect(candleOffset('WEEK', '2025-10-08', '2025-10-06', 0)).toBe(2); // a Wednesday is a Wednesday whatever its index
  });

  it('MONTH: the day of the month, counted from the day the window starts on', () => {
    expect(candleOffset('MONTH', '2025-09-11', '2025-09-11', 0)).toBe(0);
    expect(candleOffset('MONTH', '2025-09-30', '2025-09-11', 13)).toBe(19);
    // The 1st of the next month wraps round the 31-day cycle: 0 − 10 → 21 (September's 31st is a phantom day).
    expect(candleOffset('MONTH', '2025-10-01', '2025-09-11', 14)).toBe(21);
  });

  it('HALF_YEAR / YEAR: the month of the year, fractional within the month, from the window\'s start month', () => {
    expect(candleOffset('YEAR', '2024-10-11', '2024-10-11', 0)).toBeCloseTo(10 / 31, 5);
    expect(candleOffset('YEAR', '2024-12-01', '2024-10-11', 3)).toBe(2);
    expect(candleOffset('HALF_YEAR', '2025-07-12', '2025-04-12', 6)).toBeCloseTo(3 + 11 / 31, 5);
    // Past the end of the year the cycle wraps: January of the next year is 0 − 9 → 3.
    expect(candleOffset('YEAR', '2025-01-01', '2024-10-11', 6)).toBe(3);
  });

  it('FIVE_YEAR: elapsed years', () => {
    expect(candleOffset('FIVE_YEAR', '2025-10-10', '2020-10-10', 60)).toBeCloseTo(1826 / 365.25, 5);
  });
});

describe('candleOffsets', () => {
  it('unwinds a calendar cycle so a window that crosses the end of it keeps climbing', () => {
    const dates = ['2024-10-11', '2024-12-01', '2025-01-01', '2025-09-26', '2025-10-10'];
    const xs = candleOffsets('YEAR', dates, '2024-10-11');
    expect(xs[0]).toBeCloseTo(10 / 31, 5);
    expect(xs[1]).toBe(2);
    expect(xs[2]).toBe(3); // not 0 − 9 + … = −9: pushed a turn forward
    expect(xs[3]).toBeCloseTo(11 + 25 / 30, 5);
    expect(xs[4]).toBeCloseTo(12 + 9 / 31, 5); // the closing October lands after September, not on the opening one
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  it('does the same by day of the month', () => {
    expect(candleOffsets('MONTH', ['2026-02-11', '2026-02-28', '2026-03-01', '2026-03-10'], '2026-02-11')).toEqual([0, 17, 21, 30]);
  });

  it('treats a candle exactly one cycle on as a turn later, not the same position', () => {
    expect(candleOffsets('YEAR', ['2022-05-01', '2023-05-01'], '2022-05-01')).toEqual([0, 12]);
    expect(candleOffsets('MONTH', ['2026-01-04', '2026-02-04'], '2026-01-04')).toEqual([0, 31]);
  });

  it('leaves the periods without a cycle alone', () => {
    expect(candleOffsets('WEEK', ['2025-10-06', '2025-10-07'], '2025-10-06')).toEqual([0, 1]);
    expect(candleOffsets('WEEK', ['2025-10-07', '2025-10-08'], '2025-10-06')).toEqual([1, 2]); // no Monday candle: still Tue, Wed
    expect(candleOffsets('FIVE_YEAR', ['2020-10-10', '2025-10-10'], '2020-10-10')).toEqual([0, 1826 / 365.25]);
  });
});

describe('alignSeries', () => {
  it('maps a captured week onto day indexes with closes and change from the first close', () => {
    const aligned = alignSeries(week1, (d) => d);
    expect(aligned).toMatchObject({
      referenceDate: '2025-10-10',
      window: { start: '2025-10-06', end: '2025-10-10' },
      interval: '1d',
      synthetic: false,
      changePercent: -4.45,
    });
    expect(aligned.points.map((p) => p.x)).toEqual([0, 1, 2, 3, 4]);
    expect(aligned.points[0]).toEqual({ x: 0, date: '2025-10-06', label: '2025-10-06', price: 255.7453, changePercent: 0 });
    expect(aligned.points[4].price).toBe(244.3673);
    expect(aligned.points[4].changePercent).toBe(-4.45);
  });

  it('maps the hourly day onto clock hours', () => {
    const aligned = alignSeries(parsePriceSeries(historyDay, { referenceDate: '2025-10-10' }));
    expect(aligned.points.map((p) => p.x)).toEqual([9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5]);
  });

  it('falls back to the candles for the window and reference date when the series has none, and keeps the synthetic flag', () => {
    const bare: PriceSeries = {
      symbol: 'X',
      period: 'WEEK',
      interval: '1d',
      synthetic: true,
      records: [
        { date: '2026-03-02', open: 1, high: 1, low: 1, close: 10 },
        { date: '2026-03-03', open: 1, high: 1, low: 1, close: 11 },
      ],
    };
    const aligned = alignSeries(bare, (d) => d);
    expect(aligned).toMatchObject({
      referenceDate: '2026-03-03',
      window: { start: '2026-03-02', end: '2026-03-03' },
      synthetic: true,
      changePercent: 10,
    });
  });
});

/** A minimal YEAR series spanning `start` → `referenceDate`, for axis-label cases. */
function yearSeriesFrom(start: string, referenceDate: string): PriceSeries {
  return {
    symbol: 'AAPL',
    period: 'YEAR',
    interval: '2wk',
    referenceDate,
    window: { start, end: referenceDate },
    records: [
      { date: start, open: 1, high: 1, low: 1, close: 1 },
      { date: referenceDate, open: 2, high: 2, low: 2, close: 2 },
    ],
  };
}

describe('patternAxisTicks', () => {
  it('DAY: one tick per distinct candle time, labelled as a clock time', () => {
    const ticks = patternAxisTicks('DAY', [alignSeries(parsePriceSeries(historyDay, { referenceDate: '2025-10-10' }))]);
    expect(ticks.map((t) => t.label)).toEqual(['09:30', '10:30', '11:30', '12:30', '13:30', '14:30', '15:30']);
    expect(ticks[0].x).toBe(9.5);
  });

  it('WEEK: Monday to Friday, whatever days the windows hold — a Tuesday candle sits under "Tue"', () => {
    expect(patternAxisTicks('WEEK', [alignSeries(week1)]).map((t) => t.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    // The 2026-02-02 capture runs Tuesday → Monday: its points land on their weekdays, the axis is unchanged.
    const axis = sharePatternAxis('WEEK', [alignSeries(week1), alignSeries(week2)]);
    expect(axis.ticks.map((t) => t.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    expect(axis.series[0].points.map((p) => p.x)).toEqual([0, 1, 2, 3, 4]);
    expect(axis.series[1].points.map((p) => p.x)).toEqual([1, 2, 3, 4, 0]);
  });

  it('MONTH: days of the month at weekly ticks; windows from different months line up by day', () => {
    const sep = alignSeries(parsePriceSeries(historyMonth1, { referenceDate: '2025-10-10' })); // 2025-09-11 → 2025-10-10
    const jan = alignSeries(parsePriceSeries(historyMonth2, { referenceDate: '2026-02-02' })); // 2026-01-04 → 2026-02-02
    expect(patternAxisTicks('MONTH', [sep]).map((t) => t.label)).toEqual(['11', '18', '25', '1', '8']);
    // Together the axis starts on the earliest day, the 4th; the September window is shifted seven days along it.
    const axis = sharePatternAxis('MONTH', [sep, jan]);
    expect(axis.ticks.map((t) => t.label)).toEqual(['4', '11', '18', '25', '1', '8']);
    expect(axis.series[0].points[0].x).toBe(7);
    expect(axis.series[1].points[0].x).toBe(1); // Jan 4 was a Sunday; the first candle is the 5th
  });

  it('YEAR: months of the year, from the month the window starts in to the one it ends in', () => {
    const year = patternAxisTicks('YEAR', [alignSeries(parsePriceSeries(historyYear, { referenceDate: '2025-10-10' }))]);
    expect(year.map((t) => t.label)).toEqual(['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
  });

  it('FIVE_YEAR: "Year n" — years do not come round, so no calendar name is true of every window', () => {
    const five = patternAxisTicks('FIVE_YEAR', [alignSeries(parsePriceSeries(historyFiveYear, { referenceDate: '2025-10-10' }))]);
    expect(five.map((t) => t.label)).toEqual(['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5']);
  });

  it('same-season windows from different years coincide', () => {
    const axis = sharePatternAxis(
      'YEAR',
      [['2024-10-11', '2025-10-10'], ['2023-10-09', '2024-10-09'], ['2022-10-08', '2023-10-08']].map(([start, end]) =>
        alignSeries(yearSeriesFrom(start, end)),
      ),
    );
    expect(axis.ticks.map((t) => t.label).slice(0, 3)).toEqual(['Oct', 'Nov', 'Dec']);
    for (const s of axis.series) expect(s.points[0].x).toBeLessThan(1); // every window starts in the first month
  });

  it('runs from the earliest start to the latest end when the windows only partly overlap', () => {
    const novApr = alignSeries({ ...yearSeriesFrom('2024-11-10', '2025-04-10'), period: 'HALF_YEAR' });
    const decMay = alignSeries({ ...yearSeriesFrom('2023-12-10', '2024-05-10'), period: 'HALF_YEAR' });
    const axis = sharePatternAxis('HALF_YEAR', [novApr, decMay]);
    expect(axis.ticks.map((t) => t.label)).toEqual(['Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May']);
    expect(axis.series[0].points[0].x).toBeCloseTo(9 / 30, 5); // Nov 10
    expect(axis.series[1].points[0].x).toBeCloseTo(1 + 9 / 31, 5); // Dec 10, one month along
    // Slot order does not matter: the calendar decides.
    expect(sharePatternAxis('HALF_YEAR', [decMay, novApr]).ticks.map((t) => t.label)).toEqual(['Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May']);
  });

  it('lays windows that do not touch side by side on one calendar', () => {
    const h1 = alignSeries({ ...yearSeriesFrom('2024-10-01', '2025-04-01'), period: 'HALF_YEAR' });
    const h2 = alignSeries({ ...yearSeriesFrom('2025-04-12', '2025-10-10'), period: 'HALF_YEAR' });
    const axis = sharePatternAxis('HALF_YEAR', [h2, h1]);
    expect(axis.ticks.map((t) => t.label)).toEqual(['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr']);
    const [second, first] = axis.series;
    expect(Math.min(...first.points.map((p) => p.x))).toBe(6); // Oct 1, in the seventh month of the axis
    expect(Math.max(...second.points.map((p) => p.x))).toBeCloseTo(6 + 9 / 31, 5); // Oct 10: the ten days of October they share
  });

  it('packs the windows as tightly as the calendar allows', () => {
    // An October→October window and a May→May one share their months; the shorter layout starts in May (17 months, not 19).
    const oct = alignSeries(yearSeriesFrom('2024-10-11', '2025-10-10'));
    const may = alignSeries(yearSeriesFrom('2022-05-01', '2023-05-01'));
    const axis = sharePatternAxis('YEAR', [oct, may]);
    expect(axis.ticks[0].label).toBe('May');
    expect(axis.ticks).toHaveLength(18);
  });

  it('never labels a year beyond the five, even when a leap day stretches the window', () => {
    const leap: PriceSeries = {
      symbol: 'X',
      period: 'FIVE_YEAR',
      interval: '1mo',
      window: { start: '2019-10-10', end: '2024-10-10' },
      records: [
        { date: '2019-10-10', open: 1, high: 1, low: 1, close: 1 },
        { date: '2024-10-10', open: 1, high: 1, low: 1, close: 1 },
      ],
    };
    expect(patternAxisTicks('FIVE_YEAR', [alignSeries(leap)])).toHaveLength(5);
  });

  it('has no ticks without series', () => {
    expect(patternAxisTicks('WEEK', [])).toEqual([]);
  });
});

describe('axis descriptions', () => {
  it('name the unit of every period', () => {
    expect(PATTERN_AXIS_UNITS).toEqual({
      DAY: 'hour',
      WEEK: 'day',
      MONTH: 'day-of-month',
      HALF_YEAR: 'month',
      YEAR: 'month',
      FIVE_YEAR: 'year',
    });
    expect(describePatternAxis('DAY')).toBe('hour of the day');
    expect(describePatternAxis('WEEK')).toBe('day of the week');
    expect(describePatternAxis('MONTH')).toBe('day of the month');
    expect(describePatternAxis('YEAR')).toBe('month of the year');
    expect(describePatternAxis('FIVE_YEAR')).toBe('year of the period');
  });
});
