/** Shared layout sizes. */
export const LAYOUT = {
  /**
   * Width of the symbol search field (Analysis lookup, Patterns), in pixels. Fixed rather than a
   * fraction of the row so the field is the same comfortable size whatever it holds — a short
   * ticker or a company name being searched — and so its suggestion list lines up with it.
   * Below the `md` breakpoint it takes the full row.
   */
  symbolInput: 400,
} as const;
