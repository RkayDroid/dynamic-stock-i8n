/**
 * Colours of the 1–5 analyst scale, best to worst (Strong Buy … Sell) — shared by the rating
 * meter beside Get data and the scale in the details, so the two always agree.
 */
export const RATING_STEP_COLORS = ['#43a047', '#9ccc65', '#fbc02d', '#ff8a65', '#e53935'] as const;

/** The same scale as a soft gradient, for the full-width scale in the details. */
export const RATING_TRACK = `linear-gradient(90deg, ${RATING_STEP_COLORS.map(
  (color, i) => `${color}b3 ${(i / (RATING_STEP_COLORS.length - 1)) * 100}%`,
).join(', ')})`;

/** Cash and debt, in the balance bar and the details' bars. */
export const CASH_COLOR = 'success.light';
export const DEBT_COLOR = 'error.light';
