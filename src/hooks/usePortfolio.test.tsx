import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createLocalPortfolioProvider, createMemoryPortfolioStore } from '../data/providers/LocalPortfolioProvider.ts';
import { PortfolioExistsError, PortfolioNotFoundError, type PortfolioProvider } from '../data/providers/PortfolioProvider.ts';
import { LiveApiError } from '../data/providers/StockProvider.ts';
import { InvalidLotError, InvalidPortfolioError } from '../services/portfolioService.ts';
import type { Portfolio } from '../types/portfolio.ts';
import { usePortfolio } from './usePortfolio.ts';

const TODAY = '2026-11-18';
const LOT_DRAFT = { symbol: 'aapl', tradeDate: '2025-01-15', quantity: '5', price: '200', currency: 'usd' };
const settle = () => act(async () => {});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

function local(): PortfolioProvider {
  let n = 0;
  return createLocalPortfolioProvider(createMemoryPortfolioStore(), { newId: () => `id-${++n}` });
}

describe('usePortfolio', () => {
  it('reads nothing until enabled, then finds no portfolio', async () => {
    const provider = local();
    const find = vi.spyOn(provider, 'find');
    const { result, rerender } = renderHook(({ enabled }) => usePortfolio(provider, { enabled, today: TODAY }), {
      initialProps: { enabled: false },
    });
    await settle();
    expect(find).not.toHaveBeenCalled();

    rerender({ enabled: true });
    expect(result.current.status).toBe('loading');
    await settle();
    expect(result.current).toMatchObject({ status: 'none', portfolio: null, error: null });

    // Turning it off and on again does not read again.
    rerender({ enabled: false });
    rerender({ enabled: true });
    await settle();
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('creates the portfolio, adds a lot and shows the summary read back', async () => {
    const provider = local();
    const get = vi.spyOn(provider, 'get');
    const { result } = renderHook(() => usePortfolio(provider, { today: TODAY }));
    await settle();

    await act(async () => {
      await result.current.create({ cash: [{ currency: 'usd', amount: '1,500' }] });
    });
    expect(result.current).toMatchObject({ status: 'loaded', portfolio: { id: 'id-1', cash: { USD: 1500 } } });

    let lotId = '';
    await act(async () => {
      lotId = (await result.current.addLot(LOT_DRAFT)).id;
    });
    expect(lotId).toBe('id-2');
    expect(get).toHaveBeenCalledWith('id-1'); // read back for the server's summary
    expect(result.current.refreshing).toBe(false);
    expect(result.current.portfolio?.holdings[0].positions[0]).toMatchObject({ symbol: 'AAPL', quantity: 5, costBasis: 1000 });
  });

  it('rejects bad drafts without calling the provider', async () => {
    const provider = local();
    const create = vi.spyOn(provider, 'create');
    const { result } = renderHook(() => usePortfolio(provider, { today: TODAY }));
    await settle();
    await expect(result.current.create({ cash: [{ currency: 'US', amount: '1' }] })).rejects.toBeInstanceOf(InvalidPortfolioError);
    expect(create).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.create({ cash: [] });
    });
    const addLot = vi.spyOn(provider, 'addLot');
    await expect(result.current.addLot({ ...LOT_DRAFT, tradeDate: '2026-11-19' })).rejects.toBeInstanceOf(InvalidLotError);
    expect(addLot).not.toHaveBeenCalled();
  });

  it('shows the existing portfolio when one was created elsewhere meanwhile', async () => {
    const provider = local();
    const { result } = renderHook(() => usePortfolio(provider, { today: TODAY }));
    await settle();
    await provider.create({ cash: { EUR: 1 } }); // another tab

    await act(async () => {
      await expect(result.current.create({ cash: [] })).rejects.toBeInstanceOf(PortfolioExistsError);
    });
    await settle();
    expect(result.current).toMatchObject({ status: 'loaded', portfolio: { cash: { EUR: 1 } } });
  });

  it('keeps the portfolio shown, and says so, when the refresh after adding a lot fails', async () => {
    const provider = local();
    await provider.create({ cash: {} });
    vi.spyOn(provider, 'get').mockRejectedValueOnce(new LiveApiError('timeout', 'slow'));
    const { result } = renderHook(() => usePortfolio(provider, { today: TODAY }));
    await settle();

    await act(async () => {
      await result.current.addLot(LOT_DRAFT);
    });
    expect(result.current.status).toBe('loaded');
    expect(result.current.portfolio?.lots).toEqual([]); // the old figures, still shown
    expect(result.current.error?.title).toBe('Lot added, but the portfolio could not be refreshed');

    await act(async () => result.current.reload());
    expect(result.current.portfolio?.lots).toHaveLength(1);
    expect(result.current.error).toBeNull();
  });

  it('reports a failed read, and reads again on reload', async () => {
    const provider = local();
    vi.spyOn(provider, 'find').mockRejectedValueOnce(new LiveApiError('unreachable', 'down'));
    const { result } = renderHook(() => usePortfolio(provider, { today: TODAY }));
    await settle();
    expect(result.current).toMatchObject({ status: 'failed', portfolio: null });
    expect(result.current.error?.title).toBe('Live API unreachable');

    await act(async () => result.current.reload());
    expect(result.current.status).toBe('none');
  });

  it('deletes the portfolio (already gone is fine), and keeps it on a failure', async () => {
    const provider = local();
    await provider.create({ cash: { USD: 1 } });
    const remove = vi.spyOn(provider, 'remove').mockRejectedValueOnce(new LiveApiError('http', 'HTTP 500', { status: 500 }));
    const { result } = renderHook(() => usePortfolio(provider, { today: TODAY }));
    await settle();

    await act(async () => {
      await expect(result.current.remove()).rejects.toMatchObject({ kind: 'http' });
    });
    expect(result.current.status).toBe('loaded');

    remove.mockRejectedValueOnce(new PortfolioNotFoundError('id-1', 'x'));
    await act(async () => result.current.remove());
    expect(result.current).toMatchObject({ status: 'none', portfolio: null });
  });

  it('starts over for a new provider, never showing the old one’s late answer', async () => {
    const slow = deferred<Portfolio | null>();
    const first: PortfolioProvider = { ...local(), find: () => slow.promise };
    const second = local();
    await second.create({ cash: { INR: 5 } });
    const { result, rerender } = renderHook(({ p }) => usePortfolio(p, { today: TODAY }), { initialProps: { p: first } });

    rerender({ p: second });
    await settle();
    expect(result.current.portfolio?.cash).toEqual({ INR: 5 });

    await act(async () => slow.resolve({ id: 'old', cash: { USD: 9 }, holdings: [], lots: [] }));
    expect(result.current.portfolio?.cash).toEqual({ INR: 5 });
  });
});
