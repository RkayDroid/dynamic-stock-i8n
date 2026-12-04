import { describe, expect, it } from 'vitest';
import { estimateTextWidth } from './text.ts';

describe('estimateTextWidth', () => {
  it('is zero for no text and grows with the text', () => {
    expect(estimateTextWidth('', 11)).toBe(0);
    expect(estimateTextWidth('Oct 21, 2026', 11)).toBeGreaterThan(estimateTextWidth('Oct 21', 11));
  });

  it('scales with the font size', () => {
    expect(estimateTextWidth('AAPL', 22)).toBeCloseTo(estimateTextWidth('AAPL', 11) * 2);
  });

  it('makes bold text wider than regular', () => {
    expect(estimateTextWidth('$282.50', 13, true)).toBeGreaterThan(estimateTextWidth('$282.50', 13));
  });

  it('counts punctuation and spaces as narrower than letters', () => {
    expect(estimateTextWidth('. ', 11)).toBeLessThan(estimateTextWidth('ab', 11));
  });

  it('lands within a sensible range of a real Roboto measurement', () => {
    // "Oct 21, 2026" at 11 px measures ~63 px in Roboto; the estimate must be in that ballpark.
    expect(estimateTextWidth('Oct 21, 2026', 11)).toBeGreaterThan(50);
    expect(estimateTextWidth('Oct 21, 2026', 11)).toBeLessThan(80);
  });
});
