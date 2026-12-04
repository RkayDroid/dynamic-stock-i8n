import { describe, expect, it } from 'vitest';
import type { TrendPoint } from '../types/stock.ts';
import {
  anchorFor,
  AXIS_LABEL_FONT_SIZE,
  computeDirection,
  computePriceChartLayout,
  DEFAULT_MARGIN,
  fitXTicks,
  fullLabel,
  labelExtent,
  labelTicks,
  MIN_X_TICKS,
  type TickLabeller,
  xLabelsFit,
  Y_LABEL_GAP,
} from './priceChartLayout.ts';
import { estimateTextWidth } from './text.ts';

const h = (price: number, label = `h${price}`): TrendPoint => ({ label, open: price, high: price, low: price, price, trend: 'neutral' });

const options = { width: 200, height: 100, margin: { top: 10, right: 10, bottom: 10, left: 40 } };

describe('anchorFor', () => {
  it('anchors edge labels inward and everything else centred', () => {
    expect(anchorFor(0, 5)).toBe('start');
    expect(anchorFor(4, 5)).toBe('end');
    expect(anchorFor(2, 5)).toBe('middle');
    expect(anchorFor(0, 1)).toBe('middle');
  });
});

describe('labelExtent', () => {
  it('places a label on the side its anchor says', () => {
    expect(labelExtent(100, 40, 'start')).toEqual([100, 140]);
    expect(labelExtent(100, 40, 'end')).toEqual([60, 100]);
    expect(labelExtent(100, 40, 'middle')).toEqual([80, 120]);
  });
});

describe('computeDirection', () => {
  it('compares first and last price', () => {
    expect(computeDirection([h(1), h(5), h(3)])).toBe('up');
    expect(computeDirection([h(5), h(9), h(3)])).toBe('down');
    expect(computeDirection([h(5), h(5)])).toBe('flat');
    expect(computeDirection([h(5)])).toBe('flat');
    expect(computeDirection([])).toBe('flat');
  });
});

/** Points dated daily from 2026-12-20, labelled in full. */
const dated = (count: number): TrendPoint[] =>
  Array.from({ length: count }, (_, i) => {
    const day = 20 + i;
    const date = day <= 31 ? `2026-12-${day}` : `2027-01-${String(day - 31).padStart(2, '0')}`;
    return { ...h(100 + i, `${date} in full`), date };
  });

/** A labeller that says the month-day, plus the year when it differs from the previous tick's. */
const yearOnChange: TickLabeller = (point, previous) => {
  const date = point.date ?? '';
  const short = date.slice(5);
  return !previous || previous.date?.slice(0, 4) !== date.slice(0, 4) ? `${short}, ${date.slice(0, 4)}` : short;
};

describe('labelTicks', () => {
  it('hands every tick the one before it, so a label can show what changed', () => {
    expect(labelTicks(dated(15), [0, 7, 14], yearOnChange)).toEqual(['12-20, 2026', '12-27', '01-03, 2027']);
  });

  it('defaults to the full label', () => {
    expect(labelTicks(dated(3), [0, 2], fullLabel)).toEqual(['2026-12-20 in full', '2026-12-22 in full']);
  });
});

describe('fitXTicks', () => {
  it('keeps the asked-for count when the labels have room', () => {
    expect(fitXTicks(dated(24), 800, 6, yearOnChange).indices).toHaveLength(6);
  });

  it('thins the labels on a narrow plot instead of letting them collide, relabelling as it goes', () => {
    const { indices, labels } = fitXTicks(dated(24), 200, 6, yearOnChange);
    expect(indices.length).toBeLessThan(6);
    expect(labels).toHaveLength(indices.length);
    // The year is still announced where it changes, on whatever tick survived.
    expect(labels.filter((l) => l.endsWith('2027'))).toHaveLength(1);
  });

  it('thins more for wider labels', () => {
    const narrow = fitXTicks(dated(24), 300, 6, yearOnChange).indices.length;
    const wide = fitXTicks(dated(24), 300, 6, fullLabel).indices.length;
    expect(wide).toBeLessThan(narrow);
  });

  it('allows for the edge labels reaching inward, so the first two never touch', () => {
    // Evenly spaced, these would pass a check that treats every label as centred; but the first
    // one is start-anchored, so it reaches a whole label-width towards the second.
    for (const plotWidth of [150, 200, 260, 320, 400, 520]) {
      const { indices, labels } = fitXTicks(dated(24), plotWidth, 6, yearOnChange);
      if (indices.length > MIN_X_TICKS) expect(xLabelsFit(indices, labels, 24, plotWidth)).toBe(true);
    }
  });

  it('never drops below the first and last tick, however cramped', () => {
    const { indices } = fitXTicks(dated(24), 10, 6, fullLabel);
    expect(indices).toEqual([0, 23]);
    expect(indices).toHaveLength(MIN_X_TICKS);
  });
});

describe('computePriceChartLayout', () => {
  it('returns an empty layout with plot bounds for no data', () => {
    const layout = computePriceChartLayout([], options);
    expect(layout.points).toEqual([]);
    expect(layout.linePath).toBe('');
    expect(layout.areaPath).toBe('');
    expect(layout.plot).toEqual({ left: 40, right: 190, top: 10, bottom: 90 });
  });

  it('uses default margins when none given', () => {
    const layout = computePriceChartLayout([h(1)], { width: 800, height: 300 });
    expect(layout.margin).toEqual(DEFAULT_MARGIN);
    expect(layout.plot.right).toBe(800 - DEFAULT_MARGIN.right);
  });

  it('scales x across the plot width and y with min at bottom / max at top (after padding)', () => {
    // prices 100..200 → padded domain 90..210 → 120 units over 80px
    const layout = computePriceChartLayout([h(100), h(150), h(200)], options);

    expect(layout.points.map((p) => p.x)).toEqual([40, 115, 190]);
    expect(layout.points[0].y).toBeCloseTo(90 - (10 / 120) * 80); // 100 sits 10 above 90
    expect(layout.points[1].y).toBeCloseTo(50); // midpoint
    expect(layout.points[2].y).toBeCloseTo(10 + (10 / 120) * 80);
    expect(layout.direction).toBe('up');
  });

  it('carries through label, price, open/high/low, trend and index for each point', () => {
    const layout = computePriceChartLayout([{ ...h(1, '3pm'), open: 0.9, high: 1.2, low: 0.8, trend: 'up' }], options);
    expect(layout.points[0]).toMatchObject({ index: 0, label: '3pm', price: 1, open: 0.9, high: 1.2, low: 0.8, trend: 'up' });
    // single point sits in the middle of the plot
    expect(layout.points[0].x).toBe(115);
  });

  it('produces y ticks inside the padded domain and x ticks from selected indices', () => {
    const history = Array.from({ length: 24 }, (_, i) => h(100 + i, `H${i}`));
    const layout = computePriceChartLayout(history, { ...options, maxXTicks: 3, yTickCount: 4 });

    expect(layout.xTicks.map((t) => t.label)).toEqual(['H0', 'H12', 'H23']);
    expect(layout.xTicks.map((t) => t.anchor)).toEqual(['start', 'middle', 'end']);
    expect(layout.xTicks[0].x).toBe(40);
    expect(layout.xTicks[2].x).toBe(190);

    expect(layout.yTicks.length).toBeGreaterThanOrEqual(3);
    for (const t of layout.yTicks) {
      expect(t.value).toBeGreaterThanOrEqual(100 - 2.3);
      expect(t.value).toBeLessThanOrEqual(123 + 2.3);
      expect(t.y).toBeGreaterThanOrEqual(10);
      expect(t.y).toBeLessThanOrEqual(90);
    }
  });

  it('labels the x axis with the tick labeller, keeping the full labels on the points for the tooltip', () => {
    const layout = computePriceChartLayout(dated(15), { ...options, width: 300, maxXTicks: 3, tickLabel: yearOnChange });

    expect(layout.xTicks.map((t) => t.label)).toEqual(['12-20, 2026', '12-27', '01-03, 2027']);
    expect(layout.points.map((p) => p.label).slice(0, 2)).toEqual(['2026-12-20 in full', '2026-12-21 in full']);
  });

  it('shows fewer x labels on a narrow chart than a wide one, for the same series', () => {
    const wide = computePriceChartLayout(dated(24), { width: 800, height: 280, tickLabel: yearOnChange });
    const narrow = computePriceChartLayout(dated(24), { width: 240, height: 160, tickLabel: yearOnChange });

    expect(narrow.xTicks.length).toBeLessThan(wide.xTicks.length);
    expect(narrow.xTicks.length).toBeGreaterThanOrEqual(MIN_X_TICKS);
  });

  it('widens the left margin to fit the widest y label, and only when told how they read', () => {
    const history = [h(698000), h(824765)];
    const price = (value: number) => `$${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

    expect(computePriceChartLayout(history, { width: 400, height: 200 }).margin.left).toBe(DEFAULT_MARGIN.left);

    const layout = computePriceChartLayout(history, { width: 400, height: 200, yLabel: price });
    const widest = Math.max(...layout.yTicks.map((t) => estimateTextWidth(price(t.value), AXIS_LABEL_FONT_SIZE)));
    expect(layout.margin.left).toBeGreaterThanOrEqual(widest + Y_LABEL_GAP);
    expect(layout.plot.left).toBe(layout.margin.left);
  });

  it('keeps the default left margin when the y labels are short', () => {
    const layout = computePriceChartLayout([h(61.5), h(116.7)], { width: 400, height: 200, yLabel: (v) => `$${v.toFixed(2)}` });
    expect(layout.margin.left).toBe(DEFAULT_MARGIN.left);
  });

  it('builds line and area paths from the scaled points', () => {
    const layout = computePriceChartLayout([h(1), h(2)], options);
    expect(layout.linePath).toMatch(/^M40 [\d.]+ L190 [\d.]+$/);
    expect(layout.areaPath).toMatch(/ L190 90 L40 90 Z$/);
  });
});
