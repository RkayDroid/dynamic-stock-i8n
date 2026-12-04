import type { AlignedSeries, PatternTick } from '../services/patternAnalytics.ts';
import { buildLinePath } from './paths.ts';
import { AXIS_LABEL_FONT_SIZE, AXIS_LABEL_MIN_GAP, type ChartMargin, type TextAnchor, type YTick } from './priceChartLayout.ts';
import { createLinearScale, generateTicks, padDomain } from './scales.ts';
import { estimateTextWidth } from './text.ts';

/** What the y-axis shows: closing prices, or the change from each window's first close. */
export type PatternValueMode = 'price' | 'percent';

export interface PatternChartOptions {
  width: number;
  height: number;
  mode: PatternValueMode;
  /** Shared x-axis ticks (see `patternAxisTicks`). */
  ticks: readonly PatternTick[];
  margin?: Partial<ChartMargin>;
  yTickCount?: number;
}

export interface PatternChartPoint {
  x: number;
  y: number;
  /** Index of the series the point belongs to. */
  series: number;
  index: number;
  /** The plotted value: the price, or the percent change, per `mode`. */
  value: number;
  price: number;
  changePercent: number;
  date: string;
  label: string;
}

export interface PatternSeriesLayout {
  referenceDate: string;
  points: PatternChartPoint[];
  linePath: string;
}

export interface PatternXTick {
  x: number;
  label: string;
  anchor: TextAnchor;
}

export interface PatternChartLayout {
  width: number;
  height: number;
  margin: ChartMargin;
  plot: { left: number; right: number; top: number; bottom: number };
  mode: PatternValueMode;
  series: PatternSeriesLayout[];
  xTicks: PatternXTick[];
  yTicks: YTick[];
  /** Pixel y of value 0 in percent mode (the "unchanged" line), when it falls inside the plot. */
  zeroY?: number;
}

const DEFAULT_MARGIN: ChartMargin = { top: 16, right: 16, bottom: 36, left: 64 };

/**
 * Lays out several aligned windows of one symbol on a shared axis: x from the alignment
 * offsets (the ticks fix the axis extent), y from the prices or the percent changes of all
 * series together. Pure; fully testable without a DOM.
 */
export function computePatternChartLayout(
  seriesList: readonly AlignedSeries[],
  options: PatternChartOptions,
): PatternChartLayout {
  const { width, height, mode, ticks, yTickCount = 5 } = options;
  const margin: ChartMargin = { ...DEFAULT_MARGIN, ...options.margin };
  const plot = { left: margin.left, right: width - margin.right, top: margin.top, bottom: height - margin.bottom };
  const valueOf = (p: { price: number; changePercent: number }) => (mode === 'price' ? p.price : p.changePercent);

  const allPoints = seriesList.flatMap((s) => s.points);
  if (allPoints.length === 0) {
    return { width, height, margin, plot, mode, series: [], xTicks: [], yTicks: [] };
  }

  const xs = [...allPoints.map((p) => p.x), ...ticks.map((t) => t.x)];
  let xMin = Math.min(...xs);
  let xMax = Math.max(...xs);
  if (xMin === xMax) {
    xMin -= 0.5;
    xMax += 0.5;
  }
  const xScale = createLinearScale([xMin, xMax], [plot.left, plot.right]);

  const values = allPoints.map(valueOf);
  const [yMin, yMax] = padDomain(Math.min(...values), Math.max(...values));
  const yScale = createLinearScale([yMin, yMax], [plot.bottom, plot.top]);

  const series: PatternSeriesLayout[] = seriesList.map((s, seriesIndex) => {
    const points = s.points.map((p, index) => ({
      x: xScale(p.x),
      y: yScale(valueOf(p)),
      series: seriesIndex,
      index,
      value: valueOf(p),
      price: p.price,
      changePercent: p.changePercent,
      date: p.date,
      label: p.label,
    }));
    return { referenceDate: s.referenceDate, points, linePath: buildLinePath(points) };
  });

  const shown = everyNthTick(ticks, tickStride(ticks, xScale));
  const xTicks: PatternXTick[] = shown.map((t, i) => ({
    x: xScale(t.x),
    label: t.label,
    anchor: shown.length > 1 && i === 0 && t.x === xMin ? 'start' : shown.length > 1 && i === shown.length - 1 && t.x === xMax ? 'end' : 'middle',
  }));

  const yTicks: YTick[] = generateTicks(yMin, yMax, yTickCount).map((value) => ({ value, y: yScale(value) }));

  const layout: PatternChartLayout = { width, height, margin, plot, mode, series, xTicks, yTicks };
  if (mode === 'percent' && yMin <= 0 && 0 <= yMax) layout.zeroY = yScale(0);
  return layout;
}

/**
 * How many ticks apart the labels must be to not touch: 1 when every tick fits, else 2, 3…
 * A long calendar (several windows spread over the year) on a narrow chart keeps every
 * other or every third month rather than overlapping them all.
 */
export function tickStride(ticks: readonly PatternTick[], xScale: (x: number) => number): number {
  if (ticks.length < 2) return 1;
  const widest = Math.max(...ticks.map((t) => estimateTextWidth(t.label, AXIS_LABEL_FONT_SIZE)));
  const spacing = Math.min(...ticks.slice(1).map((t, i) => xScale(t.x) - xScale(ticks[i].x)));
  return spacing > 0 ? Math.max(1, Math.ceil((widest + AXIS_LABEL_MIN_GAP) / spacing)) : 1;
}

/** The first tick and every `stride`-th after it. */
export function everyNthTick(ticks: readonly PatternTick[], stride: number): PatternTick[] {
  return ticks.filter((_, i) => i % stride === 0);
}

/** A point of the layout together with the series it belongs to. */
export interface PatternHit {
  series: PatternSeriesLayout;
  point: PatternChartPoint;
}

/** How far (in pixels) a cursor may be from a point and still be "on" it. */
export const DEFAULT_HIT_RADIUS = 40;

/**
 * The plotted point nearest to pixel (`x`, `y`) across every series, or `null` when none is
 * within `radius` — what the chart's hover follows. Lines from several windows cross and
 * overlap, so the nearest point in the plane is the one the cursor means, rather than the
 * topmost shape under it.
 */
export function nearestPatternPoint(
  layout: PatternChartLayout,
  x: number,
  y: number,
  radius: number = DEFAULT_HIT_RADIUS,
): PatternHit | null {
  let best: PatternHit | null = null;
  let bestDistance = radius * radius;
  for (const series of layout.series) {
    for (const point of series.points) {
      const dx = point.x - x;
      const dy = point.y - y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { series, point };
      }
    }
  }
  return best;
}
