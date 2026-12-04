import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PastPerformance } from '../types/stock.ts';
import { pickDate } from '../test/calendar.ts';
import PastPerformanceSection, { type PastPerformanceSectionProps } from './PastPerformanceSection.tsx';

const details = { symbol: 'AAPL', currency: 'USD' };
const TODAY = '2026-10-28';

const performance: PastPerformance = {
  symbol: 'AAPL',
  period: 'HALF_YEAR',
  interval: '2wk',
  latestPrice: 110,
  changePercent: 10,
  points: [
    { label: 'May 8, 2026', open: 99, high: 101, low: 98, price: 100, trend: 'neutral' },
    { label: 'Oct 23, 2026', open: 100, high: 112, low: 99, price: 110, trend: 'up' },
  ],
  high: { price: 112, occurredAt: '2026-10-23' },
  low: { price: 98, occurredAt: '2026-05-08' },
};

function renderSection(overrides: Partial<PastPerformanceSectionProps> = {}) {
  const props: PastPerformanceSectionProps = {
    details,
    referenceDate: '',
    onReferenceDateChange: vi.fn(),
    maxReferenceDate: TODAY,
    period: 'DAY',
    onPeriodChange: vi.fn(),
    onFetch: vi.fn(),
    performance: null,
    loading: false,
    pendingPeriod: null,
    error: null,
    ...overrides,
  };
  render(<PastPerformanceSection {...props} />);
  return props;
}

describe('PastPerformanceSection', () => {
  it('is just a toolbar (reference date, period selector, Performance button) before anything is fetched', () => {
    renderSection();

    const section = screen.getByRole('region', { name: 'Past Performance' });
    expect(within(section).queryByRole('heading')).not.toBeInTheDocument(); // no visible title
    expect(within(section).getByRole('textbox', { name: /reference date/i })).toHaveValue(''); // optional: blank until picked
    expect(within(section).getByRole('radiogroup', { name: 'Period:' })).toBeInTheDocument();
    expect(within(section).getByRole('radio', { name: 'Day' })).toBeChecked();
    expect(within(section).getByRole('button', { name: 'Performance' })).toBeEnabled();
    expect(within(section).queryByText('Fetch')).not.toBeInTheDocument();

    expect(within(section).queryByTestId('price-chart-panel')).not.toBeInTheDocument();
    expect(within(section).queryByTestId('price-table-panel')).not.toBeInTheDocument();
    expect(within(section).queryByTestId('overview-row')).not.toBeInTheDocument();
    expect(within(section).queryByTestId('summary-tiles')).not.toBeInTheDocument();
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
  });

  it('forwards period changes and Performance clicks', async () => {
    const { onPeriodChange, onFetch } = renderSection();

    await userEvent.click(screen.getByRole('radio', { name: 'Week' }));
    expect(onPeriodChange).toHaveBeenCalledWith('WEEK');

    await userEvent.click(screen.getByRole('button', { name: 'Performance' }));
    expect(onFetch).toHaveBeenCalledTimes(1);
  });

  it('places the reference date before the period radios on the toolbar and forwards picks', async () => {
    const { onReferenceDateChange } = renderSection();
    const toolbar = screen.getByTestId('past-performance-toolbar');
    const date = within(toolbar).getByTestId('reference-date');
    const periods = within(toolbar).getByTestId('period-selector');
    expect(date.compareDocumentPosition(periods) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await pickDate('2026-10-20');
    expect(onReferenceDateChange).toHaveBeenLastCalledWith('2026-10-20');
  });

  it('shows the picked date and is happy to fetch with or without one', () => {
    renderSection({ referenceDate: '2026-10-20' });
    expect(screen.getByRole('textbox', { name: /reference date/i })).toHaveValue('2026-10-20');
    expect(screen.getByRole('button', { name: 'Performance' })).toBeEnabled();
  });

  it('blocks Performance and explains why while the reference date is invalid', () => {
    renderSection({ referenceDate: '2026-10-29' });
    expect(screen.getByRole('button', { name: 'Performance' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /reference date/i })).toBeInvalid();
    expect(screen.getByText('Cannot be after today (2026-10-28).')).toBeInTheDocument();
  });

  it('shows a loading indicator and disables the controls while fetching', () => {
    renderSection({ loading: true, pendingPeriod: 'FIVE_YEAR' });

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Fetching past performance for AAPL…');
    expect(status).toHaveTextContent('for the past 5 years');
    expect(screen.getByTestId('fetch-performance')).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Day' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /reference date/i })).toBeDisabled();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('price-chart-panel')).not.toBeInTheDocument();
  });

  it('renders the error banner inside the section', () => {
    renderSection({ error: { title: 'Live API timed out', message: 'The live API timed out for AAPL.' } });
    const section = screen.getByRole('region', { name: 'Past Performance' });
    expect(within(section).getByRole('alert')).toHaveTextContent('Live API timed out');
    expect(within(section).getByRole('button', { name: 'Performance' })).toBeEnabled();
    expect(within(section).queryByTestId('price-chart-panel')).not.toBeInTheDocument();
  });

  it('populates the summary tiles, chart and table from the loaded performance, titled by its period', () => {
    renderSection({ performance, period: 'DAY' });

    const section = screen.getByRole('region', { name: 'Past Performance' });
    expect(within(section).getByTestId('summary-price')).toHaveTextContent('$110.00');
    expect(within(section).getByTestId('summary-change')).toHaveTextContent('+10.00%');
    expect(within(section).getByTestId('summary-high')).toHaveTextContent('$112.00');
    expect(within(section).getByTestId('summary-low')).toHaveTextContent('$98.00');
    // The figures head the chart (under its title) rather than sitting in a column of cards beside it.
    expect(within(section).getByTestId('price-chart-summary')).toContainElement(within(section).getByTestId('summary-tiles'));

    expect(within(section).getByTestId('price-chart')).toHaveAttribute('data-direction', 'up');
    expect(within(section).getByText('Price Trend — Past Six Months')).toBeInTheDocument();
    expect(within(section).getByText('Price Intervals — Past Six Months (every 2 weeks)')).toBeInTheDocument();
    expect(within(section).getAllByRole('row')).toHaveLength(3);
    expect(within(section).getAllByRole('row')[2]).toHaveTextContent('Oct 23, 2026');
  });

  it('names the date the served window ends on in the chart title', () => {
    renderSection({ performance: { ...performance, referenceDate: '2026-02-02' }, referenceDate: '2026-02-02' });
    expect(screen.getByText('Price Trend — Past Six Months to 2026-02-02')).toBeInTheDocument();
  });

  it('badges synthetic performance data on the chart, and only then', () => {
    renderSection({ performance: { ...performance, synthetic: true } });
    expect(within(screen.getByTestId('price-chart-panel')).getByTestId('synthetic-badge')).toBeInTheDocument();
  });

  it('shows no synthetic badge for captured data', () => {
    renderSection({ performance });
    expect(screen.queryByTestId('synthetic-badge')).not.toBeInTheDocument();
  });
});

describe('PastPerformanceSection toolbar styling', () => {
  it('uses a dark toolbar with white, bold period labels', () => {
    renderSection();
    const toolbar = screen.getByTestId('past-performance-toolbar');
    const style = getComputedStyle(toolbar);
    expect(style.backgroundColor).toBe('rgb(33, 33, 33)'); // theme grey.900
    expect(style.color).toBe('rgb(255, 255, 255)');
    const label = screen.getByText('Period:');
    expect(getComputedStyle(label).color).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(label).fontWeight).toBe('700');
  });
});
