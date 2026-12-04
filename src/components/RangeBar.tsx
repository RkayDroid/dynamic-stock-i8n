import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

export type RangeMarkerShape = 'dot' | 'line' | 'pointer';

export interface RangeMarker {
  /** Stable id, also the marker's `data-testid` suffix. */
  id: string;
  /** Where the marker sits along the track, 0 (start) … 1 (end); clamped. */
  position: number;
  shape: RangeMarkerShape;
  /** Any CSS colour or theme palette path (e.g. `text.primary`). */
  color: string;
  /** Short text drawn above a `pointer` marker (e.g. the mean rating). */
  caption?: string;
}

export interface RangeBarProps {
  /** Full description for assistive tech; the bar itself is drawn as an image. */
  ariaLabel: string;
  markers: readonly RangeMarker[];
  /**
   * Labels under the track, placed where they belong on it: tick `i` of `n` at `i / (n - 1)` —
   * scale steps, or a start/end pair. The first is left-aligned, the last right-aligned.
   */
  ticks?: readonly ReactNode[];
  /** CSS background of the track; a neutral grey by default. */
  track?: string;
  testId?: string;
}

const TRACK_HEIGHT = 6;
const POINTER_SPACE = 24;
/** Inset of the track from the bar's edges, so end markers are not clipped. */
const INSET = 6;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function markerSx(marker: RangeMarker) {
  const left = `${clamp(marker.position) * 100}%`;
  switch (marker.shape) {
    case 'dot':
      return {
        left,
        top: '50%',
        width: 12,
        height: 12,
        borderRadius: '50%',
        bgcolor: marker.color,
        border: '2px solid',
        borderColor: 'background.paper',
        transform: 'translate(-50%, -50%)',
      };
    case 'line':
      return { left, top: -5, width: 2, height: TRACK_HEIGHT + 10, bgcolor: marker.color, transform: 'translateX(-50%)' };
    case 'pointer':
      // A downward triangle just above the track.
      return {
        left,
        top: -9,
        width: 0,
        height: 0,
        borderLeft: '6px solid transparent',
        borderRight: '6px solid transparent',
        borderTop: '8px solid',
        borderTopColor: marker.color,
        transform: 'translateX(-50%)',
      };
  }
}

/**
 * A horizontal track with markers on it — the one visual the insights details use twice: the
 * 1–5 analyst scale (segment labels, a pointer at the mean) and the price-target range
 * (low/high ends; dots and lines for mean, median and today's price). Positions are fractions,
 * so callers keep the maths (`rangePosition`, `ratingPosition`) and this stays purely visual.
 */
export default function RangeBar({ ariaLabel, markers, ticks = [], track, testId }: RangeBarProps) {
  const pointerCaptions = markers.filter((m) => m.shape === 'pointer' && m.caption);
  return (
    <Box role="img" aria-label={ariaLabel} data-testid={testId} sx={{ width: '100%' }}>
      <Box sx={{ position: 'relative', height: pointerCaptions.length ? POINTER_SPACE : 6 }} aria-hidden>
        {pointerCaptions.map((m) => (
          <Typography
            key={m.id}
            variant="caption"
            sx={{
              position: 'absolute',
              left: `${clamp(m.position) * 100}%`,
              // Keep the caption inside the bar at either end.
              transform: `translateX(-${clamp(m.position) * 100}%)`,
              top: 0,
              lineHeight: 1,
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            {m.caption}
          </Typography>
        ))}
      </Box>
      <Box
        aria-hidden
        sx={{
          position: 'relative',
          height: TRACK_HEIGHT,
          borderRadius: TRACK_HEIGHT / 2,
          background: track,
          bgcolor: track ? undefined : 'grey.300',
          mx: `${INSET}px`, // room for end markers
        }}
      >
        {markers.map((m) => (
          <Box key={m.id} data-testid={testId ? `${testId}-marker-${m.id}` : undefined} sx={{ position: 'absolute', ...markerSx(m) }} />
        ))}
      </Box>
      {ticks.length > 0 && (
        <Box aria-hidden sx={{ position: 'relative', height: 16, mt: 0.75, mx: `${INSET}px` }}>
          {ticks.map((tick, i) => {
            const at = ticks.length === 1 ? 0 : i / (ticks.length - 1);
            const edge = i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle';
            return (
              <Typography
                key={i}
                variant="caption"
                color="textSecondary"
                noWrap
                sx={{
                  position: 'absolute',
                  top: 0,
                  lineHeight: 1.2,
                  fontSize: '0.68rem',
                  ...(edge === 'end'
                    ? { right: -INSET }
                    : { left: edge === 'start' ? -INSET : `${at * 100}%`, transform: edge === 'middle' ? 'translateX(-50%)' : undefined }),
                }}
              >
                {tick}
              </Typography>
            );
          })}
        </Box>
      )}
    </Box>
  );
}
