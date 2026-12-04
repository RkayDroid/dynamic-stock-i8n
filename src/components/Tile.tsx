import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

export interface TileProps {
  label: string;
  testId: string;
  /** Primary value. */
  children: ReactNode;
  /** Supporting line under the value: when a high/low occurred, the change over the period… */
  secondary?: ReactNode;
}

/**
 * Height of the supporting line. Fixed, so a line holding a change badge and one holding plain
 * text are equally tall and the values of neighbouring tiles stay on one baseline.
 */
const SECONDARY_LINE_HEIGHT = 20;

/**
 * One figure of a {@link StatStrip}: a muted label, the value, and a supporting line. No border
 * or background of its own: the strip draws the hairlines between its tiles, so a row of figures
 * reads as one unit rather than as boxes packed side by side. Rendered as a `<dt>`/`<dd>` group,
 * so it must sit inside the strip's `<dl>`.
 */
export default function Tile({ label, testId, children, secondary }: TileProps) {
  return (
    <Box
      sx={{
        // Grow to share the row, but never narrower than the content: when the figures don't fit
        // side by side (a phone, a six-figure price), the row wraps instead of truncating them.
        flex: '1 1 0',
        minWidth: 'max-content',
        // On wider screens a figure needs no more than this, so a short strip keeps its figures
        // together; on a phone they fill the row, so the hairline under a wrapped row runs across.
        maxWidth: { xs: 'none', sm: 260 },
        px: 1.5,
        py: 1.25,
        // The strip clips these on the first tile of each row (and on the first row), so they only
        // show up *between* tiles — also once the row wraps.
        borderLeft: '1px solid',
        borderTop: '1px solid',
        borderColor: 'divider',
      }}
    >
      <Typography
        component="dt"
        variant="caption"
        color="textSecondary"
        sx={{ display: 'block', fontWeight: 600, letterSpacing: '0.03em', lineHeight: 1.3 }}
      >
        {label}
      </Typography>
      <Box component="dd" sx={{ m: 0 }}>
        <Typography
          component="div"
          sx={{
            fontWeight: 700,
            fontSize: { xs: '1.05rem', sm: '1.2rem' },
            lineHeight: 1.35,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
          }}
          data-testid={testId}
        >
          {children}
        </Typography>
        {secondary && (
          <Box
            sx={{
              height: SECONDARY_LINE_HEIGHT,
              display: 'flex',
              alignItems: 'center',
              typography: 'caption',
              color: 'text.secondary',
              whiteSpace: 'nowrap',
            }}
            data-testid={`${testId}-secondary`}
          >
            {secondary}
          </Box>
        )}
      </Box>
    </Box>
  );
}

/**
 * A row of {@link Tile}s separated by hairlines, edge to edge with its container's content box.
 * It wraps onto more rows when the figures don't fit side by side, and the separators follow.
 */
export function StatStrip({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    // Pulled out by the tiles' padding so the first figure lines up with the content around the
    // strip; `overflow: hidden` clips the leading hairline of each row (see `Tile`).
    <Box sx={{ overflow: 'hidden', mx: -1.5 }}>
      <Box
        component="dl"
        data-testid={testId}
        sx={{ display: 'flex', flexWrap: 'wrap', m: 0, ml: '-1px', mt: '-1px' }}
      >
        {children}
      </Box>
    </Box>
  );
}
