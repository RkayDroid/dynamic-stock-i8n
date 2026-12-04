import { describe, expect, it } from 'vitest';
import { LAYOUT } from './layout.ts';

describe('LAYOUT', () => {
  it('matches the agreed sizes', () => {
    expect(LAYOUT.symbolInput).toBe(400);
  });

  it('gives the symbol field room for a company name, not just a ticker', () => {
    expect(LAYOUT.symbolInput).toBeGreaterThanOrEqual(320);
  });
});
