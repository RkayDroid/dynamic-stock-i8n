import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { QUICK_SYMBOLS } from '../config/quickLinks.ts';
import type { StockService } from '../services/stockService.ts';
import type { Watchlist } from '../types/watchlist.ts';
import WatchlistPage from './WatchlistPage.tsx';

const list: Watchlist = { id: 'a', name: 'Alpha', symbols: ['AAPL'] };

/** Serves AAPL's details and a one-hour session. */
const service: StockService = {
  lookup: vi.fn(async (symbol: string) => ({ symbol, details: { symbol, longName: 'Apple Inc.' } })),
  performance: vi.fn(async (symbol: string) => ({
    symbol,
    period: 'DAY' as const,
    interval: '1h',
    latestPrice: 343.86,
    changePercent: -0.23,
    points: [{ label: '9:30', open: 344.66, high: 347.18, low: 343.53, price: 344.66, trend: 'neutral' as const }],
    high: { price: 347.18, occurredAt: '9:30' },
    low: { price: 343.53, occurredAt: '9:30' },
  })),
  history: vi.fn(),
  insights: vi.fn(),
};

const selection = { selectedId: null, onSelect: vi.fn(), service, source: 'local' as const };

describe('WatchlistPage', () => {
  it('is nothing but the watchlists section', () => {
    render(
      <WatchlistPage
        watchlists={[]}
        sourceCaption="Saved in this browser."
        {...selection}
        onPickSymbol={vi.fn()}
        onCompare={vi.fn()}
        onCreateWatchlist={vi.fn()}
        onUpdateWatchlist={vi.fn()}
        onRemoveWatchlist={vi.fn()}
        suggestions={QUICK_SYMBOLS}
      />,
    );
    const main = screen.getByRole('main', { name: 'Watchlist' });
    expect(main.children).toHaveLength(1);
    expect(within(main).getByRole('region', { name: 'Watchlists' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('forwards symbol picks and offers the suggestions in the create dialog', async () => {
    const onPickSymbol = vi.fn();
    render(
      <WatchlistPage
        watchlists={[list]}
        sourceCaption="Saved in this browser."
        {...selection}
        onPickSymbol={onPickSymbol}
        onCompare={vi.fn()}
        onCreateWatchlist={vi.fn()}
        onUpdateWatchlist={vi.fn()}
        onRemoveWatchlist={vi.fn()}
        suggestions={QUICK_SYMBOLS}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: /^#1 AAPL, Apple Inc\.: down 0\.23% at \$343\.86/ }));
    expect(onPickSymbol).toHaveBeenCalledWith('AAPL');

    await userEvent.click(screen.getByRole('button', { name: 'Create watchlist' }));
    expect(within(screen.getByTestId('watchlist-suggestions')).getAllByRole('button')).toHaveLength(
      QUICK_SYMBOLS.length,
    );
  });
});
