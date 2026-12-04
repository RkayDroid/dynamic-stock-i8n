import type { TrendPoint, Trend } from '../types/stock.ts';
import { buildAreaPath, buildLinePath } from './paths.ts';
import { createLinearScale, generateTicks, padDomain, selectTickIndices } from './scales.ts';
import { estimateTextWidth } from './text.ts';

export interface ChartMargin {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PriceChartOptions {
  width: number;
  height: number;
  margin?: Partial<ChartMargin>;
  yTickCount?: number;
  maxXTicks?: number;
  /** How the x-axis ticks are labelled; defaults to the points' full labels. */
  tickLabel?: TickLabeller;
  /**
   * How the y-axis values are labelled. When given, the left margin grows to fit the widest
   * label (a six-figure price), so the labels are never drawn outside the chart.
   */
  yLabel?: (value: number) => string;
}

export interface ChartPoint {
  x: number;
  y: number;
  index: number;
  /** Plotted value (the close). */
  price: number;
  open: number;
  high: number;
  low: number;
  label: string;
  trend: Trend;
}

export interface YTick {
  value: number;
  y: number;
}

export type TextAnchor = 'start' | 'middle' | 'end';

export interface XTick {
  index: number;
  label: string;
  x: number;
  /** First/last labels anchor inward so they aren't clipped at the plot edges. */
  anchor: TextAnchor;
}

export interface PriceChartLayout {
  width: number;
  height: number;
  margin: ChartMargin;
  /** Pixel bounds of the plotting area. */
  plot: { left: number; right: number; top: number; bottom: number };
  points: ChartPoint[];
  yTicks: YTick[];
  xTicks: XTick[];
  linePath: string;
  areaPath: string;
  /** Overall direction from first to last point, drives the chart colour. */
  direction: 'up' | 'down' | 'flat';
}

export const DEFAULT_MARGIN: ChartMargin = { top: 16, right: 16, bottom: 36, left: 56 };

/** Font size the x-axis labels are drawn at; the tick count is fitted to it. */
export const AXIS_LABEL_FONT_SIZE = 11;
/** Clear space kept between two neighbouring x-axis labels. */
export const AXIS_LABEL_MIN_GAP = 14;
/** Ticks an axis never goes below, so a chart always shows where it starts and ends. */
export const MIN_X_TICKS = 2;
/** Space between a y-axis label and the plot's left edge (the labels are drawn right-aligned there). */
export const Y_LABEL_GAP = 8;

/**
 * Labels one x-axis tick, given the tick before it (so a label can say what changed since —
 * the year, say). The default is the point's full label.
 */
export type TickLabeller = (point: TrendPoint, previous: TrendPoint | undefined) => string;

export const fullLabel: TickLabeller = (point) => point.label;

/** The labels of the ticks at `indices`, in order, each told about the tick before it. */
export function labelTicks(history: readonly TrendPoint[], indices: readonly number[], label: TickLabeller): string[] {
  return indices.map((index, i) => label(history[index], i === 0 ? undefined : history[indices[i - 1]]));
}

/** Horizontal extent `[from, to]` of a label `width` wide drawn at `x` with the given anchor. */
export function labelExtent(x: number, width: number, anchor: TextAnchor): [number, number] {
  if (anchor === 'start') return [x, x + width];
  if (anchor === 'end') return [x - width, x];
  return [x - width / 2, x + width / 2];
}

/**
 * Whether labels at the given point `indices` (of `count` points spread over `plotWidth`) keep at
 * least {@link AXIS_LABEL_MIN_GAP} between neighbours. Uses each label's real extent: the first
 * and last labels are anchored inward (see {@link anchorFor}), so they reach a whole label-width
 * towards their neighbour rather than half of one.
 */
export function xLabelsFit(indices: readonly number[], labels: readonly string[], count: number, plotWidth: number): boolean {
  const step = count > 1 ? plotWidth / (count - 1) : 0;
  const extents = indices.map((index, i) =>
    labelExtent(index * step, estimateTextWidth(labels[i], AXIS_LABEL_FONT_SIZE), anchorFor(index, count)),
  );
  return extents.every((extent, i) => i === 0 || extent[0] - extents[i - 1][1] >= AXIS_LABEL_MIN_GAP);
}

/**
 * The most x-axis ticks whose labels fit across `plotWidth` without touching — a narrow
 * chart (a comparison card) gets fewer labels rather than overlapping ones. Tries `maxTicks`
 * first and thins from there, relabelling each time since a label can depend on its
 * neighbour; never fewer than {@link MIN_X_TICKS}. Returns the indices and their labels.
 */
export function fitXTicks(
  history: readonly TrendPoint[],
  plotWidth: number,
  maxTicks: number,
  label: TickLabeller,
): { indices: number[]; labels: string[] } {
  let indices = selectTickIndices(history.length, maxTicks);
  let labels = labelTicks(history, indices, label);
  while (indices.length > MIN_X_TICKS && !xLabelsFit(indices, labels, history.length, plotWidth)) {
    indices = selectTickIndices(history.length, indices.length - 1);
    labels = labelTicks(history, indices, label);
  }
  return { indices, labels };
}

/** Edge labels anchor inward; a lone label is centred. */
export function anchorFor(index: number, count: number): TextAnchor {
  if (count <= 1) return 'middle';
  if (index === 0) return 'start';
  if (index === count - 1) return 'end';
  return 'middle';
}

export function computeDirection(history: readonly TrendPoint[]): PriceChartLayout['direction'] {
  if (history.length < 2) return 'flat';
  const first = history[0].price;
  const last = history[history.length - 1].price;
  if (last > first) return 'up';
  if (last < first) return 'down';
  return 'flat';
}

/**
 * Turns an hourly series into everything the SVG needs: scaled points, tick positions
 * and path strings. Pure; fully testable without a DOM.
 */
export function computePriceChartLayout(
  history: readonly TrendPoint[],
  options: PriceChartOptions,
): PriceChartLayout {
  const { width, height, yTickCount = 5, maxXTicks = 6, tickLabel = fullLabel, yLabel } = options;
  const prices = history.map((h) => h.price);
  const [yMin, yMax] = history.length ? padDomain(Math.min(...prices), Math.max(...prices)) : [0, 0];
  // The tick values depend only on the domain, so they are known before the plot is placed.
  const yValues = history.length ? generateTicks(yMin, yMax, yTickCount) : [];

  const margin: ChartMargin = { ...DEFAULT_MARGIN, ...options.margin };
  if (yLabel && yValues.length) {
    const widest = Math.max(...yValues.map((value) => estimateTextWidth(yLabel(value), AXIS_LABEL_FONT_SIZE)));
    margin.left = Math.max(margin.left, Math.ceil(widest + Y_LABEL_GAP + 2));
  }
  const plot = {
    left: margin.left,
    right: width - margin.right,
    top: margin.top,
    bottom: height - margin.bottom,
  };

  if (history.length === 0) {
    return {
      width,
      height,
      margin,
      plot,
      points: [],
      yTicks: [],
      xTicks: [],
      linePath: '',
      areaPath: '',
      direction: 'flat',
    };
  }

  const xScale = createLinearScale([0, history.length - 1], [plot.left, plot.right]);
  const yScale = createLinearScale([yMin, yMax], [plot.bottom, plot.top]); // SVG y grows downward

  const points: ChartPoint[] = history.map((h, index) => ({
    x: xScale(index),
    y: yScale(h.price),
    index,
    price: h.price,
    open: h.open,
    high: h.high,
    low: h.low,
    label: h.label,
    trend: h.trend,
  }));

  const yTicks: YTick[] = yValues.map((value) => ({
    value,
    y: yScale(value),
  }));

  const fitted = fitXTicks(history, plot.right - plot.left, maxXTicks, tickLabel);
  const xTicks: XTick[] = fitted.indices.map((index, i) => ({
    index,
    label: fitted.labels[i],
    x: xScale(index),
    anchor: anchorFor(index, history.length),
  }));

  return {
    width,
    height,
    margin,
    plot,
    points,
    yTicks,
    xTicks,
    linePath: buildLinePath(points),
    areaPath: buildAreaPath(points, plot.bottom),
    direction: computeDirection(history),
  };
}
