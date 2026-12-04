/**
 * Line colour per pattern date slot (Okabe–Ito, colour-blind safe). Shared by the chart, its
 * legend and the date pickers, so "Date 2" is the same orange everywhere.
 */
export const PATTERN_COLORS: readonly string[] = ['#0072B2', '#E69F00', '#009E73', '#CC79A7'];

/** Colour of a 1-based slot. */
export const patternColor = (slot: number): string => PATTERN_COLORS[(slot - 1) % PATTERN_COLORS.length];
