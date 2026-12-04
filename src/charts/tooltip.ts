/**
 * Where a chart tooltip goes, given the point it describes. Pure, so the price and pattern
 * charts share one rule and it is testable without a DOM.
 */

export interface TooltipPlot {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Clear space between the point and the tooltip's near edge. */
export const TOOLTIP_OFFSET = 12;

/**
 * Position the tooltip above the point, flipping below when there is no room above and,
 * failing that (a plot shorter than the tooltip), clamping it inside the SVG. Horizontally
 * it is centred on the point but never leaves the plot.
 */
export function placeTooltip(
  plot: TooltipPlot,
  svgHeight: number,
  x: number,
  y: number,
  width: number,
  height: number,
): { tx: number; ty: number } {
  let tx = x - width / 2;
  tx = Math.max(plot.left, Math.min(tx, plot.right - width));
  let ty = y - height - TOOLTIP_OFFSET;
  if (ty < plot.top) ty = y + TOOLTIP_OFFSET;
  ty = Math.max(0, Math.min(ty, svgHeight - height));
  return { tx, ty };
}
