import { useCallback, useEffect, useRef, useState } from 'react';
import { PortfolioExistsError, PortfolioNotFoundError, type PortfolioProvider } from '../data/providers/PortfolioProvider.ts';
import { toLookupError, type LookupError } from '../errors/lookupError.ts';
import { prepareLot, preparePortfolio } from '../services/portfolioService.ts';
import type { LotDraft, Portfolio, PortfolioDraft, PortfolioLot } from '../types/portfolio.ts';

/**
 * - `loading`: being read from the provider (nothing to show yet).
 * - `none`: the user has no portfolio — the view offers to create one.
 * - `loaded`: {@link PortfolioState.portfolio} is set.
 * - `failed`: it could not be read; {@link PortfolioState.error} says why.
 */
export type PortfolioStatus = 'loading' | 'none' | 'loaded' | 'failed';

export interface PortfolioState {
  status: PortfolioStatus;
  portfolio: Portfolio | null;
  /** Why the last read failed — also set (with the portfolio kept) when a refresh after a change fails. */
  error: LookupError | null;
  /** True while a loaded portfolio is being read again (after a lot was added); it stays shown. */
  refreshing: boolean;
}

export interface UsePortfolioResult extends PortfolioState {
  /** Reads the user's portfolio again from the provider. */
  reload: () => Promise<void>;
  /**
   * Validates the draft and creates the portfolio. Rejects with `InvalidPortfolioError` for a bad
   * draft, or the provider's error (after showing the existing portfolio, if the user has one).
   */
  create: (draft: PortfolioDraft) => Promise<Portfolio>;
  /**
   * Validates the draft and records the lot, then reads the portfolio again for the server's
   * summary. Rejects with `InvalidLotError` for a bad draft, or the provider's error.
   */
  addLot: (draft: LotDraft) => Promise<PortfolioLot>;
  /** Deletes the portfolio and all its lots; rejects with the provider's error (the portfolio stays). */
  remove: () => Promise<void>;
}

export interface UsePortfolioOptions {
  /** Whether the portfolio is wanted at all (e.g. only while its view is shown). Nothing is read until it is. */
  enabled?: boolean;
  /** Latest trade date allowed (`YYYY-MM-DD`), normally today. */
  today: string;
}

const LOADING: PortfolioState = { status: 'loading', portfolio: null, error: null, refreshing: false };

/**
 * Owns the user's portfolio for the current {@link PortfolioProvider}: reads it when first enabled
 * and whenever the provider changes (the offline switch), and writes every change through before
 * reflecting it. Only the most recent read may update state, so a provider switch mid-flight can
 * never show the other source's portfolio.
 */
export function usePortfolio(provider: PortfolioProvider, { enabled = true, today }: UsePortfolioOptions): UsePortfolioResult {
  const [state, setState] = useState<PortfolioState>(LOADING);
  const loadId = useRef(0);
  const mounted = useRef(true);
  /** Provider whose portfolio is loaded (or loading), so enabling again does not re-read. */
  const loadedFor = useRef<PortfolioProvider | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Starts a read; the returned check says whether its answer may still be shown. */
  const begin = useCallback(() => {
    const id = ++loadId.current;
    return () => mounted.current && id === loadId.current;
  }, []);

  const reload = useCallback(async () => {
    const isCurrent = begin();
    setState(LOADING);
    try {
      const portfolio = await provider.find();
      if (isCurrent()) setState({ status: portfolio ? 'loaded' : 'none', portfolio, error: null, refreshing: false });
    } catch (err) {
      if (isCurrent()) setState({ status: 'failed', portfolio: null, error: toLookupError(err), refreshing: false });
    }
  }, [provider, begin]);

  useEffect(() => {
    if (!enabled || loadedFor.current === provider) return;
    loadedFor.current = provider;
    void reload();
  }, [enabled, provider, reload]);

  const create = useCallback(
    async (draft: PortfolioDraft) => {
      const prepared = preparePortfolio(draft);
      const isCurrent = begin();
      try {
        const portfolio = await provider.create(prepared);
        if (isCurrent()) setState({ status: 'loaded', portfolio, error: null, refreshing: false });
        return portfolio;
      } catch (err) {
        // Created elsewhere meanwhile (another tab, another device): show that one.
        if (err instanceof PortfolioExistsError) void reload();
        throw err;
      }
    },
    [provider, begin, reload],
  );

  const current = state.portfolio;

  const addLot = useCallback(
    async (draft: LotDraft) => {
      if (!current) throw new Error('There is no portfolio to add the lot to.');
      const lot = await provider.addLot(current.id, prepareLot(draft, today));
      const isCurrent = begin();
      if (mounted.current) setState((prev) => ({ ...prev, refreshing: true }));
      try {
        const portfolio = await provider.get(current.id);
        if (isCurrent()) setState({ status: 'loaded', portfolio, error: null, refreshing: false });
      } catch (err) {
        if (!isCurrent()) return lot;
        if (err instanceof PortfolioNotFoundError) void reload();
        // The lot is stored; only the refreshed figures are missing. Keep what is shown, and say so.
        else setState((prev) => ({ ...prev, refreshing: false, error: { ...toLookupError(err), title: 'Lot added, but the portfolio could not be refreshed' } }));
      }
      return lot;
    },
    [provider, current, today, begin, reload],
  );

  const remove = useCallback(async () => {
    if (!current) return;
    try {
      await provider.remove(current.id);
    } catch (err) {
      // Already gone is what was wanted.
      if (!(err instanceof PortfolioNotFoundError)) throw err;
    }
    begin(); // anything still in flight is for the deleted portfolio
    if (mounted.current) setState({ status: 'none', portfolio: null, error: null, refreshing: false });
  }, [provider, current, begin]);

  return { ...state, reload, create, addLot, remove };
}
