import { describe, expect, it } from 'vitest';
import type { AlignedSeries } from '../services/patternAnalytics.ts';
import { computePatternChartLayout, DEFAULT_HIT_RADIUS, everyNthTick, nearestPatternPoint, tickStride } from './patternChartLayout.ts';

const series = (referenceDate: string, closes: number[]): AlignedSeries => ({
  referenceDate,
  window: { start: 'w0', end: referenceDate },
  interval: '1d',
  synthetic: false,
  changePercent: parseFloat((((closes[closes.length - 1] - closes[0]) / closes[0]) * 100).toFixed(2)),
  points: closes.map((price, x) => ({
    x,
    date: `${referenceDate}#${x}`,
    label: `d${x}`,
    price,
    changePercent: parseFloat((((price - closes[0]) / closes[0]) * 100).toFixed(2)),
  })),
});

const ticks = [
  { x: 0, label: 'Mon' },
  { x: 1, label: 'Tue' },
  { x: 2, label: 'Wed' },
];
const size = { width: 400, height: 200, margin: { top: 0, right: 0, bottom: 0, left: 0 } };

describe('computePatternChartLayout', () => {
  it('is empty without points', () => {
    const layout = computePatternChartLayout([], { ...size, mode: 'price', ticks });
    expect(layout.series).toEqual([]);
    expect(layout.xTicks).toEqual([]);
    expect(layout.yTicks).toEqual([]);
    expect(layout.plot).toEqual({ left: 0, right: 400, top: 0, bottom: 200 });
  });

  it('shares one x-axis (from the ticks) and one price domain across series', () => {
    const a = series('2025-10-10', [100, 110, 120]);
    const b = series('2026-02-02', [200, 190]); // shorter: two points only
    const layout = computePatternChartLayout([a, b], { ...size, mode: 'price', ticks });

    expect(layout.series.map((s) => s.referenceDate)).toEqual(['2025-10-10', '2026-02-02']);
    // x: 0 → left edge, 2 → right edge, for both series alike.
    expect(layout.series[0].points.map((p) => p.x)).toEqual([0, 200, 400]);
    expect(layout.series[1].points.map((p) => p.x)).toEqual([0, 200]);
    // y: the domain spans 100..200 padded by 10% → 90..210; 200 px tall, y grows downward.
    expect(layout.series[0].points[0].y).toBeCloseTo(200 - ((100 - 90) / 120) * 200, 5);
    expect(layout.series[1].points[0].y).toBeCloseTo(200 - ((200 - 90) / 120) * 200, 5);
    expect(layout.series[0].points[0]).toMatchObject({ series: 0, index: 0, value: 100, price: 100, changePercent: 0, label: 'd0' });
    expect(layout.series[0].linePath).toBe('M0 183.33 L200 166.67 L400 150');
    expect(layout.zeroY).toBeUndefined();
  });

  it('labels the x ticks, anchoring the first and last inward', () => {
    const layout = computePatternChartLayout([series('a', [1, 2, 3])], { ...size, mode: 'price', ticks });
    expect(layout.xTicks).toEqual([
      { x: 0, label: 'Mon', anchor: 'start' },
      { x: 200, label: 'Tue', anchor: 'middle' },
      { x: 400, label: 'Wed', anchor: 'end' },
    ]);
  });

  it('the ticks extend the axis beyond the points (a short series still spans the week)', () => {
    const layout = computePatternChartLayout([series('a', [1, 2])], { ...size, mode: 'price', ticks });
    expect(layout.series[0].points.map((p) => p.x)).toEqual([0, 200]);
  });

  it('plots percent change in percent mode, marking the zero line', () => {
    const a = series('2025-10-10', [100, 110]); // 0 → +10 %
    const b = series('2026-02-02', [200, 180]); // 0 → -10 %
    const layout = computePatternChartLayout([a, b], { ...size, mode: 'percent', ticks: ticks.slice(0, 2) });
    expect(layout.mode).toBe('percent');
    expect(layout.series[0].points.map((p) => p.value)).toEqual([0, 10]);
    expect(layout.series[1].points.map((p) => p.value)).toEqual([0, -10]);
    // Domain -10..10 padded to -12..12: zero sits in the middle.
    expect(layout.zeroY).toBeCloseTo(100, 5);
    expect(layout.yTicks.map((t) => t.value)).toContain(0);
  });

  it('pads a single point so the scales stay finite', () => {
    const layout = computePatternChartLayout([series('a', [5])], { ...size, mode: 'price', ticks: [{ x: 0, label: 'Mon' }] });
    const [p] = layout.series[0].points;
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    expect(p.x).toBe(200); // centred on the padded -0.5..0.5 axis
  });

  it('applies the default margin', () => {
    const layout = computePatternChartLayout([series('a', [1, 2])], { width: 800, height: 300, mode: 'price', ticks });
    expect(layout.margin).toEqual({ top: 16, right: 16, bottom: 36, left: 64 });
    expect(layout.plot).toEqual({ left: 64, right: 784, top: 16, bottom: 264 });
  });
});

describe('nearestPatternPoint', () => {
  const layout = computePatternChartLayout([series('a', [100, 110, 105]), series('b', [200, 190, 195])], {
    ...size,
    mode: 'price',
    ticks,
  });
  const [a, b] = layout.series;

  it('finds the point nearest the cursor across every series', () => {
    expect(nearestPatternPoint(layout, a.points[1].x + 3, a.points[1].y - 2)).toEqual({ series: a, point: a.points[1] });
    expect(nearestPatternPoint(layout, b.points[2].x - 5, b.points[2].y + 4)).toEqual({ series: b, point: b.points[2] });
  });

  it('is not fooled by which line is drawn on top: the closer point wins', () => {
    // Between the two series at x of the middle point, nearer the lower line (series a: lower prices → lower on screen… higher y).
    const midX = a.points[1].x;
    const nearA = a.points[1].y - 5;
    expect(nearestPatternPoint(layout, midX, nearA)?.series).toBe(a);
    const nearB = b.points[1].y + 5;
    expect(nearestPatternPoint(layout, midX, nearB)?.series).toBe(b);
  });

  it('finds nothing far from every point', () => {
    const farX = a.points[0].x - DEFAULT_HIT_RADIUS - 1;
    expect(nearestPatternPoint(layout, farX, a.points[0].y)).toBeNull();
    expect(nearestPatternPoint(layout, a.points[0].x, a.points[0].y, 0)).toBeNull();
  });

  it('is empty for an empty layout', () => {
    expect(nearestPatternPoint(computePatternChartLayout([], { ...size, mode: 'price', ticks }), 0, 0)).toBeNull();
  });
});

describe('tick thinning', () => {
  const months = Array.from({ length: 22 }, (_, i) => ({ x: i, label: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i % 12] }));

  it('shows every tick when they fit', () => {
    expect(tickStride(months, (x) => x * 40)).toBe(1);
    expect(tickStride([months[0]], (x) => x)).toBe(1);
  });

  it('keeps every other, then every third tick as the chart narrows', () => {
    expect(tickStride(months, (x) => x * 20)).toBe(2);
    expect(tickStride(months, (x) => x * 12)).toBe(3);
  });

  it('always keeps the first tick', () => {
    expect(everyNthTick(months, 3).map((t) => t.label)).toEqual(['Jan', 'Apr', 'Jul', 'Oct', 'Jan', 'Apr', 'Jul', 'Oct']);
  });

  it('thins the ticks of a narrow layout but not a wide one', () => {
    const long = series('a', Array.from({ length: 22 }, (_, i) => 100 + i));
    const wide = computePatternChartLayout([long], { ...size, width: 900, mode: 'price', ticks: months });
    const narrow = computePatternChartLayout([long], { ...size, width: 300, mode: 'price', ticks: months });
    expect(wide.xTicks).toHaveLength(22);
    expect(narrow.xTicks.length).toBeLessThan(22);
    expect(narrow.xTicks[0].label).toBe('Jan');
  });
});
