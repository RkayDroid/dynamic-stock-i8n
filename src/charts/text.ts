/**
 * Text measurement for SVG layout. SVG text cannot be measured before it is rendered (and not
 * at all in jsdom), so layouts that must decide *before* drawing — how many axis ticks fit, how
 * wide a tooltip must be — estimate from the glyph count instead.
 */

/** Average glyph advance as a fraction of the font size, in the theme's Roboto-like stack. */
const REGULAR_EM = 0.56;
const BOLD_EM = 0.62;
/** Punctuation and spaces are roughly half as wide as a letter or digit. */
const NARROW_RATIO = 0.45;
const NARROW = /[\s.,:']/;

/**
 * Rough advance width of `text` at `fontSize`, in pixels. Deliberately an over-estimate for
 * digit-heavy strings, so labels sized with it tend to be given too much room rather than
 * too little.
 */
export function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  const em = bold ? BOLD_EM : REGULAR_EM;
  let width = 0;
  for (const ch of text) width += NARROW.test(ch) ? em * NARROW_RATIO : em;
  return width * fontSize;
}
