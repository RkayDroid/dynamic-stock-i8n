import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AlignedSeries } from '../services/patternAnalytics.ts';
import PatternChart, { type PatternLine } from './PatternChart.tsx';
import { PATTERN_COLORS } from './patternColors.ts';

const aligned = (referenceDate: string, closes: number[], synthetic = false): AlignedSeries => ({
  referenceDate,
  window: { start: 'start', end: referenceDate },
  interval: '1d',
  synthetic,
  changePercent: parseFloat((((closes[closes.length - 1] - closes[0]) / closes[0]) * 100).toFixed(2)),
  points: closes.map((price, x) => ({
    x,
    date: `${referenceDate}+${x}`,
    label: `day ${x + 1}`,
    price,
    changePercent: parseFloat((((price - closes[0]) / closes[0]) * 100).toFixed(2)),
  })),
});

const lines: PatternLine[] = [
  { slot: 1, color: PATTERN_COLORS[0], series: aligned('2025-10-10', [100, 110, 105]) },
  { slot: 3, color: PATTERN_COLORS[2], series: aligned('2026-02-02', [200, 190, 195]) },
];

describe('PatternChart', () => {
  /** Pixel position of a drawn point, read back from the SVG. */
  const pointAt = (line: HTMLElement, index: number) => {
    const circle = within(line).getAllByTestId('pattern-point')[index];
    return { x: Number(circle.getAttribute('cx')), y: Number(circle.getAttribute('cy')) };
  };

  it('follows the cursor to the nearest point, of whichever line, and describes it in a tooltip', () => {
    render(<PatternChart lines={lines} period="WEEK" mode="price" />);
    const svg = screen.getByTestId('pattern-chart');
    expect(screen.queryByTestId('pattern-tooltip')).not.toBeInTheDocument();

    const [first, third] = within(svg).getAllByTestId('pattern-line');
    const near = pointAt(third, 1); // jsdom has no layout, so client pixels are viewBox units
    fireEvent.mouseMove(svg, { clientX: near.x + 4, clientY: near.y - 3 });

    const tooltip = screen.getByTestId('pattern-tooltip');
    expect(within(tooltip).getByTestId('pattern-tooltip-value')).toHaveTextContent('$190.00');
    expect(within(tooltip).getByTestId('pattern-tooltip-value')).toHaveAttribute('fill', PATTERN_COLORS[2]);
    expect(within(tooltip).getByTestId('pattern-tooltip-slot')).toHaveTextContent('Date 3 · 2026-02-02');
    expect(within(tooltip).getByTestId('pattern-tooltip-when')).toHaveTextContent('day 2');
    expect(within(tooltip).getByTestId('pattern-tooltip-other')).toHaveTextContent('-5.00% from window start');
    expect(within(third).getAllByTestId('pattern-point')[1]).toHaveAttribute('data-active', 'true');
    expect(within(third).getAllByTestId('pattern-point')[1]).toHaveAttribute('r', '5');

    // Over to the other line.
    const other = pointAt(first, 0);
    fireEvent.mouseMove(svg, { clientX: other.x, clientY: other.y });
    expect(within(screen.getByTestId('pattern-tooltip')).getByTestId('pattern-tooltip-slot')).toHaveTextContent('Date 1 · 2025-10-10');
    expect(within(first).getAllByTestId('pattern-point')[0]).toHaveAttribute('data-active', 'true');
    expect(within(third).getAllByTestId('pattern-point')[1]).not.toHaveAttribute('data-active');

    fireEvent.mouseLeave(svg);
    expect(screen.queryByTestId('pattern-tooltip')).not.toBeInTheDocument();
  });

  it('leads with the percent change in percent mode and gives the price beneath', () => {
    render(<PatternChart lines={lines} period="WEEK" mode="percent" />);
    const svg = screen.getByTestId('pattern-chart');
    const near = pointAt(within(svg).getAllByTestId('pattern-line')[0], 1);
    fireEvent.mouseMove(svg, { clientX: near.x, clientY: near.y });
    const tooltip = screen.getByTestId('pattern-tooltip');
    expect(within(tooltip).getByTestId('pattern-tooltip-value')).toHaveTextContent('+10.00%');
    expect(within(tooltip).getByTestId('pattern-tooltip-other')).toHaveTextContent('$110.00');
  });

  it('shows no tooltip when the cursor is far from every point', () => {
    render(<PatternChart lines={lines} period="WEEK" mode="price" />);
    const svg = screen.getByTestId('pattern-chart');
    fireEvent.mouseMove(svg, { clientX: 2, clientY: 2 }); // the corner, outside the plot
    expect(screen.queryByTestId('pattern-tooltip')).not.toBeInTheDocument();
  });

  it('draws one coloured line per window with a described point per candle', () => {
    render(<PatternChart lines={lines} period="WEEK" mode="price" />);
    const svg = screen.getByRole('img', { name: /Price patterns: 2 lines, closing prices/ });
    expect(svg).toHaveAttribute('data-mode', 'price');

    const drawn = within(svg).getAllByTestId('pattern-line');
    expect(drawn.map((g) => g.getAttribute('data-reference-date'))).toEqual(['2025-10-10', '2026-02-02']);
    expect(drawn.map((g) => g.getAttribute('data-color'))).toEqual([PATTERN_COLORS[0], PATTERN_COLORS[2]]);
    expect(drawn[0].querySelector('path')).toHaveAttribute('stroke', PATTERN_COLORS[0]);

    const points = within(drawn[1]).getAllByTestId('pattern-point');
    expect(points).toHaveLength(3);
    expect(points[1].querySelector('title')).toHaveTextContent(
      'Date 3 (2026-02-02) — day 2: $190.00 (-5.00% from the start of the window)',
    );
  });

  it('labels the x-axis by position in the period and the y-axis in the currency', () => {
    render(<PatternChart lines={lines} period="WEEK" mode="price" currency="EUR" />);
    expect(screen.getAllByTestId('pattern-x-tick').map((t) => t.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    const yLabels = screen.getAllByTestId('pattern-y-tick').map((t) => t.textContent ?? '');
    expect(yLabels.length).toBeGreaterThan(1);
    for (const label of yLabels) expect(label).toMatch(/^€/);
    expect(screen.queryByTestId('pattern-zero-line')).not.toBeInTheDocument();
  });

  it('plots percent change with a zero line in percent mode', () => {
    render(<PatternChart lines={lines} period="WEEK" mode="percent" />);
    expect(screen.getByRole('img', { name: /percent change/ })).toHaveAttribute('data-mode', 'percent');
    for (const label of screen.getAllByTestId('pattern-y-tick').map((t) => t.textContent ?? '')) expect(label).toMatch(/%$/);
    expect(screen.getByTestId('pattern-zero-line')).toBeInTheDocument();
  });

  it('renders a placeholder without lines', () => {
    render(<PatternChart lines={[]} period="DAY" mode="price" />);
    expect(screen.getByTestId('pattern-chart-empty')).toHaveTextContent('No price data to plot.');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('honours a fixed size', () => {
    render(<PatternChart lines={lines} period="WEEK" mode="price" width={500} height={200} />);
    expect(screen.getByRole('img')).toHaveAttribute('viewBox', '0 0 500 200');
  });

  it('has four distinct colours, one per date slot', () => {
    expect(new Set(PATTERN_COLORS).size).toBe(4);
  });
});
