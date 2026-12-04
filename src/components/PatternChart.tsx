import { useMemo, useState, type MouseEvent } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import {
  computePatternChartLayout,
  nearestPatternPoint,
  type PatternHit,
  type PatternValueMode,
} from '../charts/patternChartLayout.ts';
import { estimateTextWidth } from '../charts/text.ts';
import { placeTooltip } from '../charts/tooltip.ts';
import { useElementWidth } from '../hooks/useElementWidth.ts';
import { patternDateLabel, sharePatternAxis, type AlignedSeries } from '../services/patternAnalytics.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import { formatPrice, formatSignedPercent } from '../utils/format.ts';

/** One line of the chart: an aligned window and the colour it is drawn in. */
export interface PatternLine {
  /** Slot the date was picked in (1-based), for the accessible description. */
  slot: number;
  color: string;
  series: AlignedSeries;
}

export interface PatternChartProps {
  lines: readonly PatternLine[];
  period: PerformancePeriod;
  mode: PatternValueMode;
  /** ISO-4217 code used to format prices; defaults to USD. */
  currency?: string;
  /** Fixed pixel width. When omitted the chart measures and fills its container. */
  width?: number;
  height?: number;
}

export const DEFAULT_PATTERN_CHART_WIDTH = 800;
export const DEFAULT_PATTERN_CHART_HEIGHT = 320;

const POINT_RADIUS = 3;
const ACTIVE_POINT_RADIUS = 5;
/* Tooltip geometry. Rows, top to bottom: the plotted value (bold, in the line's colour), the date slot, the timestamp, the other measure. */
const TOOLTIP_PADDING = 6;
const TOOLTIP_HEADLINE_FONT = 13;
const TOOLTIP_ROW_FONT = 11;
const TOOLTIP_HEADLINE_HEIGHT = 16;
const TOOLTIP_ROW_HEIGHT = 14;
const TOOLTIP_MIN_WIDTH = 96;
const TOOLTIP_HEIGHT = TOOLTIP_PADDING * 2 + TOOLTIP_HEADLINE_HEIGHT + TOOLTIP_ROW_HEIGHT * 3;

/** What the tooltip says for a hovered point, as rows of text. */
function tooltipRows(hit: PatternHit, slot: number, mode: PatternValueMode, currency?: string) {
  const { point, series } = hit;
  return {
    headline: mode === 'price' ? formatPrice(point.price, currency) : formatSignedPercent(point.changePercent),
    slot: `${patternDateLabel(slot)} · ${series.referenceDate}`,
    when: point.label,
    other: mode === 'price' ? `${formatSignedPercent(point.changePercent)} from window start` : formatPrice(point.price, currency),
  };
}

/** Tooltip width that fits its widest row. */
function tooltipWidth(rows: ReturnType<typeof tooltipRows>): number {
  const widest = Math.max(
    estimateTextWidth(rows.headline, TOOLTIP_HEADLINE_FONT, true),
    ...[rows.slot, rows.when, rows.other].map((text) => estimateTextWidth(text, TOOLTIP_ROW_FONT)),
  );
  return Math.ceil(Math.max(TOOLTIP_MIN_WIDTH, widest) + TOOLTIP_PADDING * 2);
}

/**
 * Several windows of one symbol overlaid on a shared axis: one coloured line per reference
 * date, x by position in the period (see `sharePatternAxis`), y either the closing price or
 * the change from each window's first close. Dependency-free SVG, responsive, with an SVG
 * `<title>` on every point for assistive tech (and the browser's native hover tooltip).
 */
export default function PatternChart({
  lines,
  period,
  mode,
  currency,
  width: fixedWidth,
  height = DEFAULT_PATTERN_CHART_HEIGHT,
}: PatternChartProps) {
  const theme = useTheme();
  const [containerRef, measuredWidth] = useElementWidth<HTMLDivElement>(DEFAULT_PATTERN_CHART_WIDTH);
  const width = fixedWidth ?? measuredWidth;
  /** The hovered point (nearest to the cursor), if any. */
  const [active, setActive] = useState<PatternHit | null>(null);

  const axis = useMemo(() => sharePatternAxis(period, lines.map((l) => l.series)), [period, lines]);
  const { series: seriesList, ticks } = axis;
  const layout = useMemo(
    () => computePatternChartLayout(seriesList, { width, height, mode, ticks }),
    [seriesList, width, height, mode, ticks],
  );

  const gridColor = theme.palette.divider;
  const textColor = theme.palette.text.secondary;
  const { plot } = layout;
  const formatValue = (value: number) => (mode === 'price' ? formatPrice(value, currency) : formatSignedPercent(value));

  /**
   * Follows the cursor to the nearest plotted point. Client pixels are mapped to viewBox
   * units in case the SVG is scaled by CSS (jsdom reports no size: then they are the same).
   */
  const follow = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = rect.width > 0 ? width / rect.width : 1;
    const scaleY = rect.height > 0 ? height / rect.height : 1;
    const hit = nearestPatternPoint(layout, (e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    setActive((current) => (current?.point === hit?.point ? current : hit));
  };
  const activeLine = active ? lines[active.point.series] : undefined;

  return (
    <Box ref={containerRef} sx={{ width: '100%' }}>
      {layout.series.length === 0 ? (
        <Typography color="textSecondary" data-testid="pattern-chart-empty">
          No price data to plot.
        </Typography>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          style={{ display: 'block', overflow: 'visible' }}
          role="img"
          aria-label={`Price patterns: ${layout.series.length} ${layout.series.length === 1 ? 'line' : 'lines'}, ${
            mode === 'price' ? 'closing prices' : 'percent change'
          } by ${ticks.length > 0 ? 'position in the period' : 'time'}`}
          data-testid="pattern-chart"
          data-mode={mode}
          onMouseMove={follow}
          onMouseLeave={() => setActive(null)}
        >
          {layout.yTicks.map((tick) => (
            <g key={`y-${tick.value}`} data-testid="pattern-y-tick">
              <line x1={plot.left} x2={plot.right} y1={tick.y} y2={tick.y} stroke={gridColor} strokeDasharray="4 4" />
              <text x={plot.left - 8} y={tick.y} dy="0.35em" textAnchor="end" fontSize={11} fill={textColor}>
                {formatValue(tick.value)}
              </text>
            </g>
          ))}

          {layout.xTicks.map((tick) => (
            <g key={`x-${tick.label}-${tick.x}`} data-testid="pattern-x-tick">
              <line x1={tick.x} x2={tick.x} y1={plot.top} y2={plot.bottom} stroke={gridColor} strokeDasharray="2 6" />
              <text x={tick.x} y={plot.bottom + 20} textAnchor={tick.anchor} fontSize={11} fill={textColor}>
                {tick.label}
              </text>
            </g>
          ))}

          <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} stroke={gridColor} />
          <line x1={plot.left} x2={plot.left} y1={plot.top} y2={plot.bottom} stroke={gridColor} />

          {layout.zeroY !== undefined && (
            <line
              x1={plot.left}
              x2={plot.right}
              y1={layout.zeroY}
              y2={layout.zeroY}
              stroke={theme.palette.text.primary}
              strokeOpacity={0.5}
              data-testid="pattern-zero-line"
            />
          )}

          {layout.series.map((s, i) => {
            const { color, slot } = lines[i];
            return (
              <g key={s.referenceDate} data-testid="pattern-line" data-reference-date={s.referenceDate} data-color={color}>
                <path d={s.linePath} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {s.points.map((p) => (
                  <circle
                    key={p.index}
                    cx={p.x}
                    cy={p.y}
                    r={active?.point === p ? ACTIVE_POINT_RADIUS : POINT_RADIUS}
                    fill={theme.palette.background.paper}
                    stroke={color}
                    strokeWidth={1.5}
                    data-testid="pattern-point"
                    data-active={active?.point === p ? 'true' : undefined}
                  >
                    <title>
                      {`${patternDateLabel(slot)} (${s.referenceDate}) — ${p.label}: ${formatPrice(p.price, currency)} (${formatSignedPercent(
                        p.changePercent,
                      )} from the start of the window)`}
                    </title>
                  </circle>
                ))}
              </g>
            );
          })}

          {active && activeLine && (
            <g data-testid="pattern-tooltip" pointerEvents="none">
              <line x1={active.point.x} x2={active.point.x} y1={plot.top} y2={plot.bottom} stroke={activeLine.color} strokeOpacity={0.4} />
              {(() => {
                const rows = tooltipRows(active, activeLine.slot, mode, currency);
                const boxWidth = tooltipWidth(rows);
                const { tx, ty } = placeTooltip(plot, height, active.point.x, active.point.y, boxWidth, TOOLTIP_HEIGHT);
                const left = tx + TOOLTIP_PADDING;
                const headlineY = ty + TOOLTIP_PADDING + TOOLTIP_HEADLINE_HEIGHT - 4;
                const rowY = (row: number) => headlineY + TOOLTIP_ROW_HEIGHT * (row + 1);
                return (
                  <>
                    <rect x={tx} y={ty} width={boxWidth} height={TOOLTIP_HEIGHT} rx={4} fill={theme.palette.background.paper} stroke={gridColor} />
                    <text x={left} y={headlineY} fontSize={TOOLTIP_HEADLINE_FONT} fontWeight="bold" fill={activeLine.color} data-testid="pattern-tooltip-value">
                      {rows.headline}
                    </text>
                    <text x={left} y={rowY(0)} fontSize={TOOLTIP_ROW_FONT} fontWeight="bold" fill={theme.palette.text.primary} data-testid="pattern-tooltip-slot">
                      {rows.slot}
                    </text>
                    <text x={left} y={rowY(1)} fontSize={TOOLTIP_ROW_FONT} fill={textColor} data-testid="pattern-tooltip-when">
                      {rows.when}
                    </text>
                    <text x={left} y={rowY(2)} fontSize={TOOLTIP_ROW_FONT} fill={textColor} data-testid="pattern-tooltip-other">
                      {rows.other}
                    </text>
                  </>
                );
              })()}
            </g>
          )}
        </svg>
      )}
    </Box>
  );
}
