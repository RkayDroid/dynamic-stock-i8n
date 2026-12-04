import { describe, expect, it } from 'vitest';
import { APP_VIEWS, DEFAULT_APP_VIEW, isAppView, menuViewOf } from './view.ts';

describe('app views', () => {
  it('are Analysis, Watchlist, Portfolio, Patterns then Top performers, opening on Top performers', () => {
    expect(APP_VIEWS.map((v) => v.label)).toEqual(['Analysis', 'Watchlist', 'Portfolio', 'Patterns', 'Top performers']);
    expect(DEFAULT_APP_VIEW).toBe('top-performers');
  });

  it('isAppView guards the ids', () => {
    expect(isAppView('watchlist')).toBe(true);
    expect(isAppView('patterns')).toBe(true);
    expect(isAppView('top-performers')).toBe(true);
    expect(isAppView('portfolio')).toBe(true);
    expect(isAppView('landing')).toBe(false);
  });

  it('the comparison sits under the Watchlist menu item', () => {
    expect(menuViewOf({ kind: 'analysis' })).toBe('analysis');
    expect(menuViewOf({ kind: 'watchlist' })).toBe('watchlist');
    expect(menuViewOf({ kind: 'compare', watchlistId: 'x' })).toBe('watchlist');
    expect(menuViewOf({ kind: 'patterns' })).toBe('patterns');
    expect(menuViewOf({ kind: 'top-performers' })).toBe('top-performers');
    expect(menuViewOf({ kind: 'portfolio' })).toBe('portfolio');
  });
});
