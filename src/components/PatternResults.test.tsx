import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PatternWindowResult } from '../hooks/usePatternLookup.ts';
import type { AlignedSeries } from '../services/patternAnalytics.ts';
import { PATTERN_COLORS } from './patternColors.ts';
import PatternResults from './PatternResults.tsx';

const aligned = (referenceDate: string, start: string, closes: number[], synthetic = false): AlignedSeries => ({
  referenceDate,
  window: { start, end: referenceDate },
  interval: '1d',
  synthetic,
  changePercent: parseFloat((((closes[closes.length - 1] - closes[0]) / closes[0]) * 100).toFixed(2)),
  points: closes.map((price, x) => ({ x, date: `${referenceDate}+${x}`, label: `d${x}`, price, changePercent: 0 })),
});

const results: PatternWindowResult[] = [
  { referenceDate: '2025-10-10', window: { start: '2025-10-06', end: '2025-10-10' }, series: aligned('2025-10-10', '2025-10-06', [100, 110]) },
  {
    referenceDate: '2024-06-14',
    window: { start: '2024-06-10', end: '2024-06-14' },
    error: { title: 'Live API unreachable', message: 'Could not reach the live API at x.' },
  },
  { referenceDate: '2026-01-30', window: { start: '2026-01-26', end: '2026-01-30' }, series: aligned('2026-01-30', '2026-01-26', [200, 190], true) },
];

describe('PatternResults', () => {
  it('titles the pattern by period and axis, and lists one legend entry per date in slot order', () => {
    render(<PatternResults results={results} period="WEEK" currency="USD" mode="price" onModeChange={vi.fn()} />);
    expect(screen.getByTestId('pattern-title')).toHaveTextContent('Price Patterns — Past Week by day of the week');

    const legend = within(screen.getByTestId('pattern-legend')).getAllByRole('listitem');
    expect(legend).toHaveLength(3);
    expect(legend[0]).toHaveTextContent('Date 1 · Week of 2025-10-06');
    expect(legend[0]).toHaveTextContent('2025-10-06 → 2025-10-10 · ends $110.00');
    expect(within(legend[0]).getByTestId('pattern-change')).toHaveTextContent('+10.00%');
    expect(within(legend[0]).queryByTestId('synthetic-badge')).not.toBeInTheDocument();

    expect(legend[2]).toHaveTextContent('Date 3 · Week of 2026-01-26');
    expect(within(legend[2]).getByTestId('pattern-change')).toHaveTextContent('-5.00%');
    expect(within(legend[2]).getByTestId('synthetic-badge')).toBeInTheDocument();
  });

  it('shows a failed date as its error in the legend, and leaves its colour to its slot', () => {
    render(<PatternResults results={results} period="WEEK" mode="price" onModeChange={vi.fn()} />);
    const legend = within(screen.getByTestId('pattern-legend')).getAllByRole('listitem');
    expect(within(legend[1]).getByTestId('pattern-legend-error')).toHaveTextContent(
      'Live API unreachable: Could not reach the live API at x.',
    );
    // Only the two fetched dates are drawn, each in the colour of its own slot (1 and 3).
    const drawn = screen.getAllByTestId('pattern-line');
    expect(drawn.map((g) => g.getAttribute('data-reference-date'))).toEqual(['2025-10-10', '2026-01-30']);
    expect(drawn.map((g) => g.getAttribute('data-color'))).toEqual([PATTERN_COLORS[0], PATTERN_COLORS[2]]);
  });

  it('offers the price / percent toggle and reports the choice', async () => {
    const onModeChange = vi.fn();
    render(<PatternResults results={results} period="DAY" mode="price" onModeChange={onModeChange} />);
    expect(screen.getByRole('button', { name: 'Price' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: '% change' }));
    expect(onModeChange).toHaveBeenCalledWith('percent');
    // Re-clicking the selected one is not "no mode".
    await userEvent.click(screen.getByRole('button', { name: 'Price' }));
    expect(onModeChange).toHaveBeenCalledTimes(1);
  });

  it('plots in the chosen mode', () => {
    render(<PatternResults results={results} period="MONTH" mode="percent" onModeChange={vi.fn()} />);
    expect(screen.getByTestId('pattern-chart')).toHaveAttribute('data-mode', 'percent');
    expect(screen.getByTestId('pattern-title')).toHaveTextContent('Past Month by day of the month');
  });
});
