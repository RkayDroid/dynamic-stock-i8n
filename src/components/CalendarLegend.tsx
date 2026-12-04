import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

/** One line of a calendar's legend: a colour swatch (struck through for "unavailable") and what it means. */
export function LegendRow({ color, struck = false, children }: { color: string; struck?: boolean; children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      <Box
        aria-hidden="true"
        sx={{
          width: 14,
          height: 10,
          borderRadius: 0.5,
          bgcolor: color,
          flexShrink: 0,
          ...(struck ? { backgroundImage: 'linear-gradient(to top right, transparent 45%, rgba(0,0,0,0.4) 50%, transparent 55%)' } : {}),
        }}
      />
      <Typography variant="caption" color="textSecondary" sx={{ lineHeight: 1.3 }}>
        {children}
      </Typography>
    </Box>
  );
}
