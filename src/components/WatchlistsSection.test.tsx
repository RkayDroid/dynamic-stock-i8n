import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import type { StockService } from '../services/stockService.ts';
import { ALL_WATCHLISTS_ID } from '../services/watchlistService.ts';
import type { PastPerformance, StockDetails } from '../types/stock.ts';
import type { Watchlist } from '../types/watchlist.ts';
import WatchlistsSection, { type WatchlistsSectionProps } from './WatchlistsSection.tsx';

const lists: Watchlist[] = [
  { id: 'a', name: 'Alpha', symbols: ['AAPL'] },
  { id: 'b', name: 'Beta', symbols: ['GOOG', 'META', 'NOPE'] },
];

const DETAILS: Record<string, StockDetails> = {
  AAPL: { symbol: 'AAPL', longName: 'Apple Inc.', exchange: 'NMS', currency: 'USD' },
  GOOG: { symbol: 'GOOG', longName: 'Alphabet Inc.', exchange: 'NMS', currency: 'USD' },
  META: { symbol: 'META', displayName: 'Meta', exchange: 'NMS', currency: 'USD' },
};

/** A session from `open` to `close`, with its low and high. */
function session(symbol: string, open: number, close: number, low: number, high: number): PastPerformance {
  const point = (price: number) => ({ label: 'x', open: price, high, low, price, trend: 'neutral' as const });
  return {
    symbol,
    period: 'DAY',
    interval: '1h',
    latestPrice: close,
    changePercent: Math.round(((close - open) / open) * 10000) / 100,
    points: [point(open), point(close)],
    high: { price: high, occurredAt: '2026-10-28T10:30:00-04:00' },
    low: { price: low, occurredAt: '2026-10-28T14:30:00-04:00' },
  };
}
const SESSIONS: Record<string, PastPerformance> = {
  AAPL: session('AAPL', 344.66, 343.86, 343.53, 347.18),
  GOOG: session('GOOG', 320.99, 322.35, 319.68, 323.13),
  META: session('META', 614.8, 612.49, 609, 624.42),
};

function fakeService(): StockService {
  return {
    lookup: vi.fn(async (symbol: string) => {
      if (!DETAILS[symbol]) throw new SymbolNotFoundError(symbol, { source: 'the offline data' });
      return { symbol, details: DETAILS[symbol] };
    }),
    performance: vi.fn(async (symbol: string) => {
      if (!SESSIONS[symbol]) throw new SymbolNotFoundError(symbol, { source: 'the offline data' });
      return SESSIONS[symbol];
    }),
    history: vi.fn(),
    insights: vi.fn(),
  };
}

type Props = Partial<WatchlistsSectionProps>;

/** The section with the shown list held in state, as App holds it. */
function Harness(props: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(props.selectedId ?? null);
  // Made once: a new service every render would start the quotes over every render.
  const [service] = useState(() => props.service ?? fakeService());
  return (
    <WatchlistsSection
      watchlists={lists}
      sourceCaption="Saved in this browser."
      source="local"
      onCreate={vi.fn()}
      onUpdate={vi.fn()}
      onRemove={vi.fn()}
      onPickSymbol={vi.fn()}
      onCompare={vi.fn()}
      {...props}
      service={service}
      selectedId={selectedId}
      onSelect={(id) => {
        props.onSelect?.(id);
        setSelectedId(id);
      }}
    />
  );
}

describe('WatchlistsSection', () => {
  it('invites the user to create a first watchlist when there are none', async () => {
    render(<Harness watchlists={[]} />);
    const section = screen.getByRole('region', { name: 'Watchlists' });
    expect(section).toHaveTextContent('Create your first watchlist');
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId('create-watchlist'));
    expect(screen.getByRole('dialog', { name: 'Create watchlist' })).toBeInTheDocument();
  });

  it('shows the lists as chips with their counts, the first one shown', () => {
    render(<Harness />);
    const chips = within(screen.getByRole('radiogroup', { name: 'Watchlist' })).getAllByRole('radio');
    expect(chips.map((chip) => chip.getAttribute('aria-label'))).toEqual(['All watchlists', 'Alpha', 'Beta']);
    expect(chips.map((chip) => chip.textContent)).toEqual(['All4', 'Alpha1', 'Beta3']);
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('article', { name: 'Watchlist Alpha' })).toBeInTheDocument();
  });

  it('shows each stock of the list as a card: the session’s move, price, low, high and venue', async () => {
    const service = fakeService();
    render(<Harness service={service} selectedId="b" />);
    const list = screen.getByRole('list', { name: 'Stocks in Beta' });

    const goog = await within(list).findByTestId('watch-GOOG');
    expect(within(goog).getByTestId('watch-rank')).toHaveTextContent('1');
    expect(within(goog).getByTestId('watch-name')).toHaveTextContent('Alphabet Inc.');
    expect(within(goog).getByTestId('watch-change')).toHaveTextContent('+0.42%');
    expect(within(goog).getByTestId('watch-price')).toHaveTextContent('$322.35');
    expect(within(goog).getByTestId('watch-change-amount')).toHaveTextContent('+$1.36');
    expect(within(goog).getByTestId('watch-day-low')).toHaveTextContent('$319.68');
    expect(within(goog).getByTestId('watch-day-high')).toHaveTextContent('$323.13');
    expect(within(goog).getByTestId('watch-venue')).toHaveTextContent('NASDAQ');
    expect(await within(list).findByTestId('watch-META')).toHaveTextContent('Meta');

    // In list order, for the latest session, from the section's source.
    expect(service.performance).toHaveBeenCalledWith('GOOG', 'DAY', 'local', undefined);
    expect(service.lookup).toHaveBeenCalledWith('NOPE', 'local');
  });

  it('keeps a symbol that could not be fetched in its place, saying why, without a lookup', async () => {
    render(<Harness selectedId="b" />);
    const nope = await screen.findByRole('article', { name: '#3 NOPE: Symbol not found.' });
    expect(within(nope).getByTestId('watch-unavailable')).toHaveTextContent('Symbol not found — "NOPE" is not available');
    expect(screen.queryByRole('button', { name: /NOPE/ })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^#1 GOOG/ })).toBeInTheDocument();
  });

  it('holds a card’s place while its symbol is on its way', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const service = fakeService();
    const fast = service.performance;
    service.performance = vi.fn<StockService['performance']>(async (symbol, period, source, referenceDate) => {
      if (symbol === 'META') await gate;
      return fast(symbol, period, source, referenceDate);
    });
    render(<Harness service={service} selectedId="b" />);

    expect(await screen.findByTestId('watch-GOOG')).toBeInTheDocument(); // not held back by META
    expect(screen.getByTestId('watch-loading-META')).toBeInTheDocument();
    release();
    expect(await screen.findByTestId('watch-META')).toBeInTheDocument();
  });

  it('switches list from its chip', async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Beta' }));
    expect(onSelect).toHaveBeenCalledWith('b');
    expect(screen.getByRole('article', { name: 'Watchlist Beta' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Watchlist Alpha' })).not.toBeInTheDocument();
  });

  it('looks a stock up from its card, and marks the one looked up', async () => {
    const onPickSymbol = vi.fn();
    render(<Harness selectedId="b" onPickSymbol={onPickSymbol} activeSymbol="META" />);
    expect(await screen.findByRole('button', { name: /^#2 META, Meta: down 0\.38% at \$612\.49/ })).toHaveAttribute('aria-current', 'true');
    await userEvent.click(screen.getByRole('button', { name: /^#1 GOOG/ }));
    expect(onPickSymbol).toHaveBeenCalledWith('GOOG');
  });

  it('offers Compare, Edit and Delete for the list shown', async () => {
    const onCompare = vi.fn();
    const onRemove = vi.fn();
    const onUpdate = vi.fn(async () => {});
    render(<Harness selectedId="b" onCompare={onCompare} onRemove={onRemove} onUpdate={onUpdate} />);
    // Only the list shown has them.
    expect(screen.queryByRole('button', { name: 'Compare Alpha' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Compare Beta' }));
    expect(onCompare).toHaveBeenCalledWith('b');

    await userEvent.click(screen.getByRole('button', { name: 'Delete watchlist Beta' }));
    expect(onRemove).toHaveBeenCalledWith('b');

    await userEvent.click(screen.getByRole('button', { name: 'Edit watchlist Beta' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit watchlist' });
    expect(within(dialog).getByTestId('edit-watchlist-name-input')).toHaveValue('Beta');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move META up' }));
    await userEvent.click(within(dialog).getByTestId('save-watchlist-edit'));
    expect(onUpdate).toHaveBeenCalledWith('b', { name: 'Beta', symbols: ['META', 'GOOG', 'NOPE'] });
  });

  it('shows the first list when the one chosen is gone (deleted, or from the other source)', () => {
    render(<Harness selectedId="gone" />);
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveAttribute('aria-checked', 'true');
  });

  it('creates through the dialog, and shows the new list', async () => {
    const created: Watchlist = { id: 'c', name: 'Gamma', symbols: ['V'] };
    const onCreate = vi.fn(async () => created);
    const onSelect = vi.fn();
    render(<Harness onCreate={onCreate} onSelect={onSelect} />);

    await userEvent.click(screen.getByRole('button', { name: 'Create watchlist' }));
    await userEvent.type(screen.getByTestId('watchlist-name-input'), 'Gamma');
    await userEvent.type(screen.getByTestId('watchlist-symbols-input'), 'V');
    await userEvent.click(screen.getByTestId('save-watchlist'));
    expect(onCreate).toHaveBeenCalledWith({ name: 'Gamma', symbolsText: 'V' });
    expect(onSelect).toHaveBeenCalledWith('c');
  });

  describe('All watchlists', () => {
    it('leads the chips once there are two lists, counting each symbol once', () => {
      render(<Harness watchlists={[...lists, { id: 'c', name: 'Gamma', symbols: ['AAPL', 'META'] }]} />);
      const chips = within(screen.getByRole('radiogroup', { name: 'Watchlist' })).getAllByRole('radio');
      expect(chips.map((chip) => chip.getAttribute('aria-label'))).toEqual(['All watchlists', 'Alpha', 'Beta', 'Gamma']);
      expect(chips[0]).toHaveTextContent('All4'); // AAPL, GOOG, META, NOPE — Gamma's AAPL and META count once
      // Not where the view opens: the first list still is.
      expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveAttribute('aria-checked', 'true');
    });

    it('is not offered for a single list', () => {
      render(<Harness watchlists={[lists[0]]} selectedId={ALL_WATCHLISTS_ID} />);
      expect(screen.queryByRole('radio', { name: 'All watchlists' })).not.toBeInTheDocument();
      expect(screen.getByRole('article', { name: 'Watchlist Alpha' })).toBeInTheDocument(); // falls back
    });

    it('shows every stock once, in order of first appearance, saying which lists hold it', async () => {
      const two = [lists[0], { id: 'c', name: 'Gamma', symbols: ['META', 'AAPL'] }];
      const onSelect = vi.fn();
      render(<Harness watchlists={two} onSelect={onSelect} />);
      await userEvent.click(screen.getByRole('radio', { name: 'All watchlists' }));
      expect(onSelect).toHaveBeenCalledWith(ALL_WATCHLISTS_ID);

      const all = screen.getByRole('article', { name: 'All watchlists' });
      expect(within(all).getByTestId('watchlist-caption')).toHaveTextContent('2 symbols from 2 watchlists, each once');
      const aapl = await within(all).findByRole('button', { name: /^#1 AAPL, Apple Inc\.:.* In Alpha · Gamma\. Look up AAPL\.$/ });
      expect(within(aapl).getByTestId('watch-footnote')).toHaveTextContent('In Alpha · Gamma');
      expect(within(await within(all).findByTestId('watch-META')).getByTestId('watch-footnote')).toHaveTextContent('In Gamma');
      expect(within(all).getByTestId('watch-META')).toHaveAccessibleName(/^#2 META/);
    });

    it('can be compared, but not edited or deleted', async () => {
      const onCompare = vi.fn();
      render(<Harness selectedId={ALL_WATCHLISTS_ID} onCompare={onCompare} />);
      const all = screen.getByRole('article', { name: 'All watchlists' });
      expect(within(all).queryByRole('button', { name: /^Edit watchlist/ })).not.toBeInTheDocument();
      expect(within(all).queryByRole('button', { name: /^Delete watchlist/ })).not.toBeInTheDocument();
      await userEvent.click(within(all).getByRole('button', { name: 'Compare All watchlists' }));
      expect(onCompare).toHaveBeenCalledWith(ALL_WATCHLISTS_ID);
    });

    it('leaves the single lists’ cards without a footnote', async () => {
      render(<Harness selectedId="b" />);
      expect(within(await screen.findByTestId('watch-GOOG')).queryByTestId('watch-footnote')).not.toBeInTheDocument();
    });
  });

  it('shows the source caption, a loading indicator, and a load error', () => {
    const { rerender } = render(<Harness watchlists={[]} loading />);
    expect(screen.getByRole('region', { name: 'Watchlists' })).toHaveTextContent('Saved in this browser.');
    expect(screen.getByRole('status')).toHaveTextContent('Fetching watchlists');
    expect(screen.queryByTestId('create-watchlist')).not.toBeInTheDocument();

    rerender(
      <Harness
        watchlists={[]}
        sourceCaption="Saved on the server."
        error={{ title: 'Live API unreachable', message: 'Could not reach the watchlist API.' }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Live API unreachable');
    expect(screen.getByRole('region', { name: 'Watchlists' })).toHaveTextContent('Saved on the server.');
    expect(screen.getByTestId('create-watchlist')).toBeInTheDocument();
  });
});
