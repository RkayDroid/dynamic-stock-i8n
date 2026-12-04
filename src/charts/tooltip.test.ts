import { describe, expect, it } from 'vitest';
import { placeTooltip, TOOLTIP_OFFSET } from './tooltip.ts';

const plot = { left: 50, right: 450, top: 20, bottom: 220 };

describe('placeTooltip', () => {
  it('sits centred above the point', () => {
    expect(placeTooltip(plot, 260, 250, 150, 100, 60)).toEqual({ tx: 200, ty: 150 - 60 - TOOLTIP_OFFSET });
  });

  it('flips below the point when there is no room above', () => {
    const { ty } = placeTooltip(plot, 260, 250, 30, 100, 60);
    expect(ty).toBe(30 + TOOLTIP_OFFSET);
  });

  it('never leaves the plot horizontally', () => {
    expect(placeTooltip(plot, 260, 60, 150, 100, 60).tx).toBe(plot.left);
    expect(placeTooltip(plot, 260, 440, 150, 100, 60).tx).toBe(plot.right - 100);
  });

  it('clamps inside the SVG when the plot is shorter than the tooltip', () => {
    // Above the point there is no room (would start at -42); below it would run past the SVG.
    const { ty } = placeTooltip({ ...plot, top: 0, bottom: 40 }, 90, 250, 30, 100, 60);
    expect(ty).toBeGreaterThanOrEqual(0);
    expect(ty + 60).toBeLessThanOrEqual(90);
  });
});
