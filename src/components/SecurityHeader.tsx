import type { ReactNode } from 'react';
import { Box, Chip, Typography } from '@mui/material';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import PublicOutlinedIcon from '@mui/icons-material/PublicOutlined';
import type { StockDetails } from '../types/stock.ts';
import { describeExchange, formatMarket, formatPrice } from '../utils/format.ts';

export interface SecurityHeaderProps {
  details: StockDetails;
  /** Full-width content under the name, facts and price — the analyst insights line. */
  footer?: ReactNode;
}

/** Caption under the price: what the figure is. */
export const PRICE_CAPTION = 'full-day price';

function Fact({ icon, testId, title, children }: { icon: ReactNode; testId: string; title: string; children: ReactNode }) {
  return (
    <Box
      component="span"
      title={title}
      data-testid={testId}
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'text.secondary', whiteSpace: 'nowrap', minWidth: 0 }}
    >
      {icon}
      <Typography component="span" sx={{ fontSize: '0.8rem', lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {children}
      </Typography>
    </Box>
  );
}

/**
 * What the looked-up stock *is*, as one header — the finance-site convention rather than a tile
 * per field (see docs/details-presentation-options.md, option B):
 *
 *   Apple Inc.  [AAPL]                                               $343.83
 *   ⚙ Technology  🏛 NASDAQ Global Select Market (NMS)  🌐 US Market   USD · full-day price
 *
 * The company is a real heading; sector, exchange and market are facts on one line (wrapping,
 * never a row of boxes); the full-day price — the only figure — gets the emphasis. Every part but
 * the ticker is optional and simply left out when `/stock/{symbol}` does not send it. `language`
 * is parsed but deliberately not shown, as before. A `footer` (the insights line) spans the
 * header's width beneath it all.
 */
export default function SecurityHeader({ details, footer }: SecurityHeaderProps) {
  const { symbol, displayName, longName, sector, exchange, market, currency, fulldayPrice } = details;
  const name = longName ?? displayName;
  const exchangeName = exchange ? describeExchange(exchange) : undefined;
  const iconSx = { fontSize: 14, flexShrink: 0 };

  return (
    <Box
      component="section"
      aria-label={`${name ?? symbol} (${symbol})`}
      data-testid="security-header"
      // The gap sets the insights line apart from the name and facts, so it reads as its own row.
      sx={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}
    >
      <Box sx={{ minWidth: 0, display: 'flex', alignItems: 'center', columnGap: 2, rowGap: 0.5, flexWrap: 'wrap' }}>
        <Box sx={{ minWidth: 0, flex: '1 1 280px' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
            <Typography
              variant="h6"
              component="h2"
              noWrap
              title={name && displayName && displayName !== name ? `${name} (${displayName})` : undefined}
              // Sized so name, facts and the insights line together match the search field and its
              // hint beside them: the panel keeps the footprint it had without the header.
              sx={{ fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.2, minWidth: 0 }}
              data-testid="detail-company"
            >
              {name ?? symbol}
            </Typography>
            <Chip label={symbol} size="small" sx={{ fontWeight: 700, height: 20, flexShrink: 0 }} data-testid="summary-symbol" />
          </Box>
          {(sector || exchange || market) && (
            <Box sx={{ display: 'flex', columnGap: 2, rowGap: 0.25, flexWrap: 'wrap', minWidth: 0 }} data-testid="security-facts">
              {sector && (
                <Fact icon={<CategoryOutlinedIcon sx={iconSx} />} testId="detail-sector" title="Sector">
                  {sector}
                </Fact>
              )}
              {exchange && (
                <Fact icon={<AccountBalanceOutlinedIcon sx={iconSx} />} testId="detail-exchange" title="Exchange">
                  {exchangeName ? `${exchangeName} (${exchange})` : exchange}
                </Fact>
              )}
              {market && (
                <Fact icon={<PublicOutlinedIcon sx={iconSx} />} testId="detail-market" title={`Market (${market})`}>
                  {formatMarket(market)}
                </Fact>
              )}
            </Box>
          )}
        </Box>
        {fulldayPrice !== undefined && (
          <Box sx={{ textAlign: 'right', ml: 'auto', flexShrink: 0 }}>
            {/* Price and caption are exactly as tall as name and facts, so this block does not
                set the height of the row. */}
            <Typography sx={{ fontWeight: 700, fontSize: '1.4rem', lineHeight: 1.05 }} data-testid="detail-fullday-price">
              {formatPrice(fulldayPrice, currency)}
            </Typography>
            <Typography variant="caption" color="textSecondary" component="div" sx={{ lineHeight: 1.2 }} data-testid="detail-price-caption">
              {[currency, PRICE_CAPTION].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
        )}
      </Box>
      {footer}
    </Box>
  );
}
