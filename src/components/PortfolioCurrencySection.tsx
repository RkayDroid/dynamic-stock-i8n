import { Fragment, useId, useState } from 'react';
import {
  Box,
  Button,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import type { CurrencyView, PositionView } from '../services/portfolioService.ts';
import { directionOf, type MoveDirection } from '../types/stock.ts';
import { describeCurrency, formatPrice, formatQuantity, formatSignedAmount, formatSignedPercent } from '../utils/format.ts';
import Tile, { StatStrip } from './Tile.tsx';

export interface PortfolioCurrencySectionProps {
  view: CurrencyView;
  /** Looks a stock up (in Analysis). */
  onPickSymbol: (symbol: string) => void;
  /** Opens the Add lot dialog for this holding's symbol and currency. */
  onAddLot: (symbol: string, currency: string) => void;
  disabled?: boolean;
}

const TONE: Record<MoveDirection, string> = { up: 'success.dark', down: 'error.dark', flat: 'text.secondary' };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Widths of Shares, Avg cost, Cost basis, Last price, Market value and Gain / loss; Symbol takes the rest. */
const COLUMN_WIDTHS = [90, 110, 130, 110, 140, 140];

/** The currency's figures in a row: cash, what the holdings cost, are worth and gained, and the two together. */
function CurrencyFigures({ view }: { view: CurrencyView }) {
  const { currency, positions } = view;
  const lots = positions.reduce((n, p) => n + p.lotCount, 0);
  const gainDirection = view.gain !== undefined ? directionOf(view.gain) : 'flat';
  const partial = view.pricedCount < positions.length;

  return (
    <StatStrip testId={`portfolio-figures-${currency}`}>
      <Tile label="Cash" testId={`portfolio-cash-${currency}`} secondary={view.cash === undefined ? 'None held' : 'As recorded'}>
        {view.cash === undefined ? '—' : formatPrice(view.cash, currency)}
      </Tile>
      {positions.length > 0 && (
        <>
          <Tile
            label="Cost basis"
            testId={`portfolio-cost-${currency}`}
            secondary={`${plural(positions.length, 'holding')} · ${plural(lots, 'lot')}`}
          >
            {formatPrice(view.costBasis, currency)}
          </Tile>
          <Tile
            label="Market value"
            testId={`portfolio-value-${currency}`}
            secondary={
              view.pending
                ? 'Fetching prices…'
                : partial
                  ? `${view.pricedCount} of ${positions.length} holdings priced`
                  : 'At latest full-day prices'
            }
          >
            {view.marketValue === undefined ? '—' : formatPrice(view.marketValue, currency)}
          </Tile>
          <Tile
            label="Gain / loss"
            testId={`portfolio-gain-${currency}`}
            secondary={
              view.gainPercent !== undefined ? (
                <Box component="span" sx={{ color: TONE[gainDirection], fontWeight: 600 }}>
                  {formatSignedPercent(view.gainPercent)}
                  {partial ? ' on the priced' : ''}
                </Box>
              ) : (
                'Needs a price'
              )
            }
          >
            <Box component="span" sx={{ color: view.gain === undefined ? undefined : TONE[gainDirection] }}>
              {view.gain === undefined ? '—' : formatSignedAmount(view.gain, currency)}
            </Box>
          </Tile>
        </>
      )}
      <Tile
        label="Cash + holdings"
        testId={`portfolio-total-${currency}`}
        secondary={
          positions.length === 0
            ? 'Cash only'
            : view.total === undefined
              ? view.pending
                ? 'Fetching prices…'
                : 'Needs every holding priced'
              : 'At latest prices'
        }
      >
        {view.total === undefined ? '—' : formatPrice(view.total, currency)}
      </Tile>
    </StatStrip>
  );
}

/** One holding's row, and its lots beneath it when expanded. */
function PositionRows({
  position,
  onPickSymbol,
  onAddLot,
  disabled,
}: {
  position: PositionView;
  onPickSymbol: (symbol: string) => void;
  onAddLot: (symbol: string, currency: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const lotsId = useId();
  const { symbol, currency, valuation } = position;
  const priced = valuation.kind === 'priced' ? valuation : null;
  const missing = valuation.kind === 'pending' ? '…' : '—';
  const reason = valuation.kind === 'unpriced' ? valuation.reason : undefined;
  const numeric = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;

  return (
    <>
      <TableRow data-testid={`holding-${symbol}-${currency}`} sx={{ '& > td': { borderBottom: open ? 'none' : undefined } }}>
        <TableCell padding="checkbox">
          <IconButton
            size="small"
            aria-label={`${open ? 'Hide' : 'Show'} the ${plural(position.lotCount, 'lot')} of ${symbol}`}
            aria-expanded={open}
            aria-controls={lotsId}
            onClick={() => setOpen((o) => !o)}
            data-testid={`holding-toggle-${symbol}`}
          >
            {open ? <KeyboardArrowDownIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
          </IconButton>
        </TableCell>
        <TableCell sx={{ minWidth: 160 }}>
          <Button
            size="small"
            onClick={() => onPickSymbol(symbol)}
            aria-label={`Look up ${symbol}`}
            sx={{ p: 0, minWidth: 0, fontWeight: 700, fontSize: '0.9rem', textTransform: 'none', justifyContent: 'flex-start' }}
          >
            {symbol}
          </Button>
          {position.name && (
            <Typography variant="caption" color="textSecondary" component="div" noWrap title={position.name} sx={{ maxWidth: 220 }}>
              {position.name}
            </Typography>
          )}
          {reason && (
            <Typography variant="caption" component="div" data-testid={`holding-unpriced-${symbol}`} sx={{ color: 'warning.dark', maxWidth: 260 }}>
              {reason}
            </Typography>
          )}
        </TableCell>
        <TableCell align="right" sx={numeric} data-testid="holding-quantity">
          {formatQuantity(position.quantity)}
        </TableCell>
        <TableCell align="right" sx={numeric} data-testid="holding-average-cost">
          {formatPrice(position.averageCost, currency)}
        </TableCell>
        <TableCell align="right" sx={numeric} data-testid="holding-cost-basis">
          {formatPrice(position.costBasis, currency)}
        </TableCell>
        <TableCell align="right" sx={numeric} data-testid="holding-price">
          {priced ? formatPrice(priced.price, currency) : missing}
        </TableCell>
        <TableCell align="right" sx={numeric} data-testid="holding-market-value">
          {priced ? formatPrice(priced.marketValue, currency) : missing}
        </TableCell>
        <TableCell align="right" sx={{ ...numeric, color: priced ? TONE[priced.direction] : undefined }} data-testid="holding-gain">
          {priced ? (
            <>
              <Box sx={{ fontWeight: 600 }}>{formatSignedAmount(priced.gain, currency)}</Box>
              {priced.gainPercent !== undefined && <Box sx={{ fontSize: '0.75rem' }}>{formatSignedPercent(priced.gainPercent)}</Box>}
            </>
          ) : (
            missing
          )}
        </TableCell>
        <TableCell align="right" padding="checkbox">
          <Tooltip title={`Add a lot of ${symbol} (${currency})`}>
            <span>
              <IconButton
                size="small"
                aria-label={`Add a lot of ${symbol}`}
                onClick={() => onAddLot(symbol, currency)}
                disabled={disabled}
                data-testid={`holding-add-lot-${symbol}`}
              >
                <AddIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow id={lotsId} data-testid={`holding-lots-${symbol}`}>
          <TableCell />
          <TableCell colSpan={8} sx={{ pt: 0 }}>
            <Table size="small" aria-label={`Lots of ${symbol} in ${currency}`}>
              <TableHead>
                <TableRow>
                  <TableCell>Trade date</TableCell>
                  <TableCell align="right">Shares</TableCell>
                  <TableCell align="right">Price</TableCell>
                  <TableCell align="right">Cost</TableCell>
                  <TableCell align="right">Lot</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {position.lots.map((lot) => (
                  <TableRow key={lot.id} data-testid={`lot-${lot.id}`}>
                    <TableCell sx={numeric}>{lot.tradeDate}</TableCell>
                    <TableCell align="right" sx={numeric}>
                      {formatQuantity(lot.quantity)}
                    </TableCell>
                    <TableCell align="right" sx={numeric}>
                      {formatPrice(lot.price, currency)}
                    </TableCell>
                    <TableCell align="right" sx={numeric}>
                      {formatPrice(lot.quantity * lot.price, currency)}
                    </TableCell>
                    <TableCell align="right" sx={{ color: 'text.secondary', fontFamily: 'monospace', fontSize: '0.75rem' }}>
                      {lot.id}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

/**
 * Everything held in one currency: its figures (cash, cost, value, gain) and a table of its
 * holdings, each expandable to its lots, each one click from a lookup or another lot. Nothing here
 * is converted: the section's amounts are all in its currency.
 */
export default function PortfolioCurrencySection({ view, onPickSymbol, onAddLot, disabled = false }: PortfolioCurrencySectionProps) {
  const titleId = useId();
  const name = describeCurrency(view.currency);
  return (
    <Box component="section" aria-labelledby={titleId} data-testid={`portfolio-currency-${view.currency}`} sx={{ px: 1.5, pt: 1.5 }}>
      <Typography id={titleId} variant="subtitle2" component="h3" sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
        {view.currency}
        {name && (
          <Typography component="span" variant="caption" color="textSecondary">
            {name}
          </Typography>
        )}
      </Typography>
      <Box sx={{ mt: 0.5 }}>
        <CurrencyFigures view={view} />
      </Box>

      {view.positions.length === 0 ? (
        <Typography variant="body2" color="textSecondary" sx={{ py: 1.25 }} data-testid={`portfolio-cash-only-${view.currency}`}>
          No stocks bought in {view.currency} yet.
        </Typography>
      ) : (
        <TableContainer sx={{ mx: -1.5, width: 'auto', borderTop: '1px solid', borderColor: 'divider' }}>
          {/* A fixed layout with set widths, so the columns line up from one currency's table to the next. */}
          <Table
            size="small"
            aria-label={`Holdings in ${view.currency}`}
            data-testid={`holdings-${view.currency}`}
            sx={{ tableLayout: 'fixed', minWidth: 860 }}
          >
            <colgroup>
              <col style={{ width: 48 }} />
              <col />
              {COLUMN_WIDTHS.map((width, i) => (
                <col key={i} style={{ width }} />
              ))}
              <col style={{ width: 52 }} />
            </colgroup>
            <TableHead>
              <TableRow sx={{ '& th': { fontSize: '0.7rem', fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' } }}>
                <TableCell padding="checkbox" />
                <TableCell>Symbol</TableCell>
                <TableCell align="right">Shares</TableCell>
                <TableCell align="right">Avg cost</TableCell>
                <TableCell align="right">Cost basis</TableCell>
                <TableCell align="right">Last price</TableCell>
                <TableCell align="right">Market value</TableCell>
                <TableCell align="right">Gain / loss</TableCell>
                <TableCell padding="checkbox" />
              </TableRow>
            </TableHead>
            <TableBody>
              {view.positions.map((position) => (
                <Fragment key={position.symbol}>
                  <PositionRows position={position} onPickSymbol={onPickSymbol} onAddLot={onAddLot} disabled={disabled} />
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}
