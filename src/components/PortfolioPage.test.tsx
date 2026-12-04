import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import detailAapl from '../../public/data/detail-AAPL.json';
import detailMeta from '../../public/data/detail-META.json';
import { parseStockDetails } from '../data/stockDetails.ts';
import {
  createLocalPortfolioProvider,
  createMemoryPortfolioStore,
  type StoredPortfolio,
} from '../data/providers/LocalPortfolioProvider.ts';
import type { PortfolioProvider } from '../data/providers/PortfolioProvider.ts';
import { LiveApiError, SymbolNotFoundError } from '../data/providers/StockProvider.ts';
import { usePortfolio } from '../hooks/usePortfolio.ts';
import type { StockService } from '../services/stockService.ts';
import { pickDate } from '../test/calendar.ts';
import sample from '../test/portfolio-sample.json';
import PortfolioPage from './PortfolioPage.tsx';

const TODAY = '2026-11-18';
const DETAILS: Record<string, unknown> = { AAPL: detailAapl, META: detailMeta };

/** Quotes AAPL ($343.83) and META (in USD) from the captures; anything else is unknown. */
const stockService = {
  lookup: vi.fn(async (symbol: string) => {
    if (!DETAILS[symbol]) throw new SymbolNotFoundError(symbol, { source: 'the live API' });
    return { symbol, details: parseStockDetails(DETAILS[symbol]) };
  }),
} as unknown as StockService;

const SAMPLE_STORED: StoredPortfolio = { portfolioId: sample.portfolioId, userId: sample.userId, cash: sample.cash, lots: sample.lots };

function provider(initial: StoredPortfolio | null = null): PortfolioProvider {
  let n = 0;
  return createLocalPortfolioProvider(createMemoryPortfolioStore(initial), { newId: () => `id-${++n}` });
}

function Harness({ source, onPickSymbol = vi.fn() }: { source: PortfolioProvider; onPickSymbol?: (s: string) => void }) {
  const portfolio = usePortfolio(source, { today: TODAY });
  return (
    <PortfolioPage
      portfolio={portfolio}
      sourceCaption="Saved on the server."
      service={stockService}
      source="api"
      today={TODAY}
      onPickSymbol={onPickSymbol}
    />
  );
}

/** Fills the Add lot form (the symbol as plain text: no directory here). */
async function fillLot({ symbol, date, quantity, price }: { symbol?: string; date?: string; quantity?: string; price?: string }) {
  if (symbol !== undefined) await userEvent.type(screen.getByTestId('lot-symbol-input'), symbol);
  if (date !== undefined) await pickDate(date, 'lot-trade-date');
  if (quantity !== undefined) await userEvent.type(screen.getByTestId('lot-quantity-input'), quantity);
  if (price !== undefined) await userEvent.type(screen.getByTestId('lot-price-input'), price);
}

describe('PortfolioPage', () => {
  describe('without a portfolio', () => {
    it('offers to start one, with cash per currency, and then shows it', async () => {
      const source = provider();
      render(<Harness source={source} />);
      const form = await screen.findByTestId('create-portfolio-form');
      expect(within(form).getByRole('heading', { name: 'Start your portfolio' })).toBeInTheDocument();
      expect(screen.queryByTestId('add-lot')).not.toBeInTheDocument();

      // An amount is needed for a listed currency; it says so on submit.
      await userEvent.click(screen.getByTestId('create-portfolio'));
      expect(screen.getByTestId('cash-row-0')).toHaveTextContent('Enter an amount (0 is fine).');

      await userEvent.type(screen.getByTestId('cash-amount-0'), '1,500.00');
      await userEvent.click(screen.getByTestId('add-cash-row'));
      expect(screen.getByTestId('cash-currency-1')).toHaveValue('EUR'); // the next common currency
      await userEvent.type(screen.getByTestId('cash-amount-1'), '250');
      await userEvent.click(screen.getByTestId('create-portfolio'));

      expect(await screen.findByTestId('portfolio-cash-USD')).toHaveTextContent('$1,500.00');
      expect(screen.getByTestId('portfolio-cash-EUR')).toHaveTextContent('€250.00');
      expect(screen.getByTestId('portfolio-cash-only-USD')).toHaveTextContent('No stocks bought in USD yet.');
      expect(screen.getByTestId('portfolio-total-USD-secondary')).toHaveTextContent('Cash only');
      expect((await source.find())?.cash).toEqual({ USD: 1500, EUR: 250 });
    });

    it('may start with no cash at all', async () => {
      render(<Harness source={provider()} />);
      await userEvent.click(await screen.findByRole('button', { name: 'Remove USD cash' }));
      expect(screen.getByTestId('no-cash')).toHaveTextContent('No cash: the portfolio will hold stocks only.');
      await userEvent.click(screen.getByTestId('create-portfolio'));
      expect(await screen.findByTestId('portfolio-empty')).toHaveTextContent('No cash and no stocks yet.');
    });

    it('says why it could not be created, keeping the form', async () => {
      const source = provider();
      vi.spyOn(source, 'create').mockRejectedValueOnce(new LiveApiError('unreachable', 'Could not reach the portfolio API.'));
      render(<Harness source={source} />);
      await userEvent.type(await screen.findByTestId('cash-amount-0'), '5');
      await userEvent.click(screen.getByTestId('create-portfolio'));
      expect(await screen.findByTestId('portfolio-save-error')).toHaveTextContent('Could not reach the portfolio API.');
      expect(screen.getByTestId('cash-amount-0')).toHaveValue('5');
    });
  });

  describe('with the sample portfolio', () => {
    it('shows each currency — invested ones first — with its figures, valued at the latest prices', async () => {
      render(<Harness source={provider(SAMPLE_STORED)} />);
      const sections = await screen.findAllByRole('region', { name: /^(INR|USD|EUR)/ });
      expect(sections.map((s) => s.dataset.testid)).toEqual(['portfolio-currency-INR', 'portfolio-currency-USD', 'portfolio-currency-EUR']);
      expect(screen.getByTestId('portfolio-source')).toHaveTextContent('Saved on the server. · 3 lots');

      // USD: 20 AAPL bought for $1,800, now at $343.83.
      await waitFor(() => expect(screen.getByTestId('portfolio-value-USD')).toHaveTextContent('$6,876.60'));
      expect(screen.getByTestId('portfolio-cash-USD')).toHaveTextContent('$10,000.00');
      expect(screen.getByTestId('portfolio-cost-USD')).toHaveTextContent('$1,800.00');
      expect(screen.getByTestId('portfolio-cost-USD-secondary')).toHaveTextContent('1 holding · 2 lots');
      expect(screen.getByTestId('portfolio-gain-USD')).toHaveTextContent('+$5,076.60');
      expect(screen.getByTestId('portfolio-gain-USD-secondary')).toHaveTextContent('+282.03%');
      expect(screen.getByTestId('portfolio-total-USD')).toHaveTextContent('$16,876.60');

      const aapl = screen.getByTestId('holding-AAPL-USD');
      expect(within(aapl).getByTestId('holding-quantity')).toHaveTextContent('20');
      expect(within(aapl).getByTestId('holding-average-cost')).toHaveTextContent('$90.00');
      expect(within(aapl).getByTestId('holding-price')).toHaveTextContent('$343.83');
      expect(within(aapl).getByTestId('holding-market-value')).toHaveTextContent('$6,876.60');
      expect(aapl).toHaveTextContent('Apple Inc.');
    });

    it('does not value a holding quoted in another currency than it was bought in', async () => {
      render(<Harness source={provider(SAMPLE_STORED)} />);
      const meta = await screen.findByTestId('holding-META-INR');
      expect(await within(meta).findByTestId('holding-unpriced-META')).toHaveTextContent(
        "Quoted in USD, bought in INR: without an exchange rate it can't be valued.",
      );
      expect(within(meta).getByTestId('holding-market-value')).toHaveTextContent('—');
      expect(within(meta).getByTestId('holding-cost-basis')).toHaveTextContent('₹400.00');
      expect(screen.getByTestId('portfolio-value-INR')).toHaveTextContent('—');
      expect(screen.getByTestId('portfolio-value-INR-secondary')).toHaveTextContent('0 of 1 holdings priced');
      expect(screen.getByTestId('portfolio-total-INR-secondary')).toHaveTextContent('Needs every holding priced');
    });

    it('opens a holding onto its lots, oldest first, and looks a symbol up', async () => {
      const onPickSymbol = vi.fn();
      render(<Harness source={provider(SAMPLE_STORED)} onPickSymbol={onPickSymbol} />);
      const toggle = await screen.findByRole('button', { name: 'Show the 2 lots of AAPL' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await userEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const lots = screen.getByRole('table', { name: 'Lots of AAPL in USD' });
      const rows = within(lots).getAllByRole('row').slice(1);
      expect(rows.map((r) => r.textContent)).toEqual(['2023-11-1810$80.00$800.00yMMslUJD', '2025-11-1810$100.00$1,000.00kUTZt8S0']);

      await userEvent.click(screen.getByRole('button', { name: 'Look up AAPL' }));
      expect(onPickSymbol).toHaveBeenCalledWith('AAPL');
    });
  });

  describe('adding a lot', () => {
    it('records a purchase, showing its cost first, and the holding it makes', async () => {
      const source = provider();
      await source.create({ cash: { USD: 1000 } });
      render(<Harness source={source} />);
      await userEvent.click(await screen.findByTestId('add-lot'));
      const dialog = screen.getByRole('dialog', { name: 'Add a lot' });

      // Everything is required; the messages come on submit.
      await userEvent.click(within(dialog).getByTestId('save-lot'));
      expect(dialog).toHaveTextContent('Pick a symbol.');
      expect(dialog).toHaveTextContent('Pick the trade date.');
      expect(dialog).toHaveTextContent('Enter the number of shares.');
      expect(dialog).toHaveTextContent('Enter the price per share.');

      await fillLot({ symbol: 'aapl', date: '2025-01-15', quantity: '5', price: '200' });
      expect(within(dialog).getByTestId('lot-cost')).toHaveTextContent('Cost: 5 × $200.00 = $1,000.00');
      await userEvent.click(within(dialog).getByTestId('save-lot'));

      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a lot' })).not.toBeInTheDocument());
      const row = await screen.findByTestId('holding-AAPL-USD');
      expect(within(row).getByTestId('holding-cost-basis')).toHaveTextContent('$1,000.00');
      expect((await source.find())?.lots).toEqual([{ id: 'id-2', symbol: 'AAPL', tradeDate: '2025-01-15', quantity: 5, price: 200, currency: 'USD' }]);
    });

    it('adds to a holding from its row, in its currency', async () => {
      render(<Harness source={provider(SAMPLE_STORED)} />);
      await userEvent.click(await screen.findByRole('button', { name: 'Add a lot of META' }));
      const dialog = screen.getByRole('dialog', { name: 'Add a lot' });
      expect(within(dialog).getByTestId('lot-symbol-input')).toHaveValue('META');
      expect(within(dialog).getByTestId('lot-currency-input')).toHaveValue('INR');
      expect(within(dialog).getByRole('textbox', { name: /Price per share \(INR\)/ })).toBeInTheDocument();
    });

    it('keeps the dialog open with the reason when the lot cannot be stored', async () => {
      const source = provider(SAMPLE_STORED);
      vi.spyOn(source, 'addLot').mockRejectedValueOnce(new LiveApiError('http', 'The portfolio API responded with HTTP 500.', { status: 500 }));
      render(<Harness source={source} />);
      await userEvent.click(await screen.findByTestId('add-lot'));
      await fillLot({ symbol: 'MSFT', date: '2025-01-15', quantity: '1', price: '1' });
      await userEvent.click(screen.getByTestId('save-lot'));
      expect(await screen.findByTestId('lot-save-error')).toHaveTextContent('The portfolio API responded with HTTP 500.');
      expect(screen.getByRole('dialog', { name: 'Add a lot' })).toBeInTheDocument();
    });
  });

  describe('deleting', () => {
    it('asks first, naming what goes, and then starts over', async () => {
      const source = provider(SAMPLE_STORED);
      render(<Harness source={source} />);
      await userEvent.click(await screen.findByTestId('delete-portfolio'));
      expect(screen.getByTestId('delete-portfolio-text')).toHaveTextContent(
        "This deletes portfolio BRlGC0UI with its 3 lots and cash balances, saved on the server. It can't be undone.",
      );
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(await source.find()).not.toBeNull();

      await userEvent.click(screen.getByTestId('delete-portfolio'));
      await userEvent.click(screen.getByTestId('confirm-delete-portfolio'));
      expect(await screen.findByTestId('create-portfolio-form')).toBeInTheDocument();
      expect(await source.find()).toBeNull();
    });

    it('keeps the portfolio, and says why, when it cannot be deleted', async () => {
      const source = provider(SAMPLE_STORED);
      vi.spyOn(source, 'remove').mockRejectedValueOnce(new LiveApiError('timeout', 'The portfolio API timed out.'));
      render(<Harness source={source} />);
      await userEvent.click(await screen.findByTestId('delete-portfolio'));
      await userEvent.click(screen.getByTestId('confirm-delete-portfolio'));
      expect(await screen.findByTestId('delete-portfolio-error')).toHaveTextContent('The portfolio API timed out.');
      expect(screen.getByTestId('portfolio-currency-USD')).toBeInTheDocument();
    });
  });

  it('offers Retry when the portfolio cannot be read', async () => {
    const source = provider(SAMPLE_STORED);
    vi.spyOn(source, 'find').mockRejectedValueOnce(new LiveApiError('unreachable', 'Could not reach the portfolio API.'));
    render(<Harness source={source} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Live API unreachable');
    await userEvent.click(screen.getByTestId('portfolio-reload'));
    expect(await screen.findByTestId('portfolio-currency-USD')).toBeInTheDocument();
  });
});
