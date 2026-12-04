import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import type { StockService } from '../services/stockService.ts';
import { openCalendar, pickDate, pickUnit, showUnitOf, unitButton } from '../test/calendar.ts';
import type { PriceSeries, StockData } from '../types/stock.ts';
import { addCalendarDays } from '../utils/date.ts';
import PatternsPage from './PatternsPage.tsx';

const TODAY = '2026-10-28';

const series = (symbol: string, period: PriceSeries['period'], referenceDate: string): PriceSeries => ({
  symbol,
  period,
  interval: '1d',
  referenceDate,
  window: { start: addCalendarDays(referenceDate, -2), end: referenceDate },
  ...(referenceDate < '2025-01-01' ? { synthetic: true } : {}),
  // Three daily candles ending on the reference date, so they fall inside whatever unit was picked.
  records: [100, 104, 99].map((close, i) => ({ date: addCalendarDays(referenceDate, i - 2), open: close, high: close, low: close, close })),
});

function fakeService(): StockService {
  const notFound = (symbol: string) => {
    if (symbol === 'NOPE') throw new SymbolNotFoundError(symbol, { source: 'the offline data' });
  };
  return {
    lookup: vi.fn(async (symbol): Promise<StockData> => {
      notFound(symbol);
      return { symbol, details: { symbol, displayName: `${symbol} Inc.`, currency: 'USD' } };
    }),
    performance: vi.fn(),
    history: vi.fn(async (symbol, period, _source, referenceDate) => {
      notFound(symbol);
      if (referenceDate === '2023-03-10') throw new Error('nothing captured that far back');
      return series(symbol, period, referenceDate!);
    }),
    insights: vi.fn(),
  };
}

function renderPage(props: { initialSymbol?: string; source?: 'api' | 'local' } = {}) {
  const service = fakeService();
  render(
    <PatternsPage
      service={service}
      source={props.source ?? 'local'}
      today={TODAY}
      initialSymbol={props.initialSymbol}
      lookupOptions={{ minLoadingMs: 0 }}
    />,
  );
  return { service };
}

const pick = (slot: number, date: string) => pickDate(date, `pattern-date-${slot}`);
const pickMonth = (slot: number, start: string) => pickUnit(start, `pattern-date-${slot}`);
const findButton = () => screen.getByRole('button', { name: 'Find patterns' });

describe('PatternsPage', () => {
  it('shows the symbol box, the four-date toolbar and a hint; nothing can be fetched without a symbol', async () => {
    renderPage();
    const main = screen.getByRole('main', { name: 'Patterns' });
    expect(within(main).getByLabelText(/stock symbol/i)).toHaveValue('');
    expect(within(main).getAllByRole('textbox', { name: /^date \d/i })).toHaveLength(4);
    expect(within(main).getByRole('radio', { name: 'Day' })).toBeChecked();
    expect(within(main).getByTestId('patterns-hint')).toBeInTheDocument();
    await pick(1, '2025-10-10');
    expect(findButton()).toBeDisabled();
  });

  it('starts from the given symbol', () => {
    renderPage({ initialSymbol: 'AAPL' });
    expect(screen.getByLabelText(/stock symbol/i)).toHaveValue('AAPL');
  });

  it('fetches one window per picked date for the period and overlays them, synthetic ones badged', async () => {
    const { service } = renderPage({ initialSymbol: 'AAPL' });
    await userEvent.click(screen.getByRole('radio', { name: 'Week' }));
    await pick(1, '2025-10-06'); // Mondays: the weeks end on the Fridays the API is asked for
    await pick(3, '2024-06-10');
    await userEvent.click(findButton());

    const results = await screen.findByTestId('pattern-results');
    expect(screen.getByTestId('pattern-symbol-caption')).toHaveTextContent('AAPL · AAPL Inc.');
    expect(within(results).getByTestId('pattern-title')).toHaveTextContent('Price Patterns — Past Week by day of the week');
    const legend = within(results).getAllByRole('listitem');
    expect(legend.map((l) => l.textContent)).toEqual([
      expect.stringContaining('Date 1 · Week of 2025-10-06'),
      expect.stringContaining('Date 2 · Week of 2024-06-10'),
    ]);
    expect(within(legend[0]).queryByTestId('synthetic-badge')).not.toBeInTheDocument();
    expect(within(legend[1]).getByTestId('synthetic-badge')).toBeInTheDocument();
    expect(screen.getAllByTestId('pattern-line')).toHaveLength(2);
    expect(screen.queryByTestId('patterns-hint')).not.toBeInTheDocument();

    expect(service.lookup).toHaveBeenCalledTimes(1);
    expect(service.lookup).toHaveBeenCalledWith('AAPL', 'local');
    expect(service.history).toHaveBeenCalledTimes(2);
    expect(service.history).toHaveBeenNthCalledWith(1, 'AAPL', 'WEEK', 'local', '2025-10-10');
    expect(service.history).toHaveBeenNthCalledWith(2, 'AAPL', 'WEEK', 'local', '2024-06-14');
  });

  it('uses the app-wide source', async () => {
    const { service } = renderPage({ initialSymbol: 'GOOG', source: 'api' });
    await pick(1, '2026-02-02');
    await userEvent.click(findButton());
    await screen.findByTestId('pattern-results');
    expect(service.history).toHaveBeenCalledWith('GOOG', 'DAY', 'api', '2026-02-02');
  });

  it('switches the y-axis between price and percent change', async () => {
    renderPage({ initialSymbol: 'AAPL' });
    await pick(1, '2025-10-10');
    await userEvent.click(findButton());
    await screen.findByTestId('pattern-results');
    expect(screen.getByTestId('pattern-chart')).toHaveAttribute('data-mode', 'price');
    await userEvent.click(screen.getByRole('button', { name: '% change' }));
    expect(screen.getByTestId('pattern-chart')).toHaveAttribute('data-mode', 'percent');
  });

  it('results belong to what they were fetched for: a new date, period or symbol hides them', async () => {
    renderPage({ initialSymbol: 'AAPL' });
    await pick(1, '2025-10-10');
    await userEvent.click(findButton());
    await screen.findByTestId('pattern-results');

    await pick(2, '2026-02-02');
    expect(screen.queryByTestId('pattern-results')).not.toBeInTheDocument();
    expect(screen.getByTestId('patterns-hint')).toBeInTheDocument();

    await userEvent.click(findButton());
    await screen.findByTestId('pattern-results');
    // A period is made of other units, so its picks start afresh too.
    await userEvent.click(screen.getByRole('radio', { name: 'Month' }));
    expect(screen.queryByTestId('pattern-results')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^date 1/i })).toHaveValue('');
    expect(findButton()).toBeDisabled();

    await pickMonth(1, '2025-10-01');
    await userEvent.click(findButton());
    await screen.findByTestId('pattern-results');
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'X');
    expect(screen.queryByTestId('pattern-results')).not.toBeInTheDocument();
  });

  it('prevents overlapping windows up front: the other calendars grey out the clashing units', async () => {
    const { service } = renderPage({ initialSymbol: 'AAPL' });
    await userEvent.click(screen.getByRole('radio', { name: 'Month' }));
    await pickMonth(1, '2025-10-01');

    const dialog = await openCalendar('pattern-date-2');
    await showUnitOf(dialog, '2025-10-01');
    expect(unitButton(dialog, '2025-10-01')).toHaveAttribute('aria-disabled', 'true');
    expect(unitButton(dialog, '2025-09-01')).not.toHaveAttribute('aria-disabled');
    await userEvent.click(unitButton(dialog, '2025-10-01'));
    await userEvent.keyboard('{Escape}');
    expect(await screen.findByRole('textbox', { name: /^date 2/i })).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(service.history).not.toHaveBeenCalled();
  });

  it('reports an unknown symbol as a banner, and a failing date inside the legend', async () => {
    renderPage({ initialSymbol: 'NOPE' });
    await pick(1, '2025-10-10');
    await userEvent.click(findButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Symbol not found');
    expect(screen.queryByTestId('pattern-results')).not.toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText(/stock symbol/i));
    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'AAPL');
    await pick(2, '2023-03-10');
    await userEvent.click(findButton());
    const results = await screen.findByTestId('pattern-results');
    const legend = within(results).getAllByRole('listitem');
    expect(within(legend[1]).getByTestId('pattern-legend-error')).toHaveTextContent('nothing captured that far back');
    expect(screen.getAllByTestId('pattern-line')).toHaveLength(1);
  });

  it('shows a loading indicator naming the symbol and the number of dates while fetching', async () => {
    let release!: () => void;
    const service = fakeService();
    service.history = () => new Promise((resolve) => (release = () => resolve(series('AAPL', 'DAY', '2025-10-10'))));
    render(<PatternsPage service={service} source="local" today={TODAY} initialSymbol="aapl" lookupOptions={{ minLoadingMs: 0 }} />);
    await pick(1, '2025-10-10');
    await userEvent.click(findButton());
    expect(screen.getByRole('status')).toHaveTextContent('AAPL');
    expect(screen.getByRole('status')).toHaveTextContent('past day for 1 reference date');
    expect(findButton()).toBeDisabled();
    release();
    await screen.findByTestId('pattern-results');
  });
});
