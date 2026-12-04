import { useId, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  LinearProgress,
  Paper,
  Typography,
} from '@mui/material';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { toLookupError } from '../errors/lookupError.ts';
import { usePortfolioQuotes } from '../hooks/usePortfolioQuotes.ts';
import type { UsePortfolioResult } from '../hooks/usePortfolio.ts';
import { describePortfolio, heldSymbols } from '../services/portfolioService.ts';
import type { StockService } from '../services/stockService.ts';
import type { Portfolio } from '../types/portfolio.ts';
import type { DataSource } from '../types/stock.ts';
import AddLotDialog, { type LotPreset } from './AddLotDialog.tsx';
import CreatePortfolioForm from './CreatePortfolioForm.tsx';
import ErrorBanner from './ErrorBanner.tsx';
import LoadingIndicator from './LoadingIndicator.tsx';
import PortfolioCurrencySection from './PortfolioCurrencySection.tsx';
import type { SymbolSearchConfig } from './SymbolAutocomplete.tsx';

export interface PortfolioPageProps {
  /** The user's portfolio and what can be done with it (see `usePortfolio`). */
  portfolio: UsePortfolioResult;
  /** Where the portfolio lives, e.g. "Saved on the server." */
  sourceCaption: string;
  /** Prices the holdings, from `source`. */
  service: StockService;
  source: DataSource;
  /** Latest trade date allowed (`YYYY-MM-DD`), normally today. */
  today: string;
  /** Looks a symbol up (switches to the Analysis view). */
  onPickSymbol: (symbol: string) => void;
  /** Type-ahead over the symbol directory in the Add lot dialog. */
  symbolSearch?: SymbolSearchConfig;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The loaded portfolio: a section per currency, each valued at its holdings' latest prices. */
function PortfolioBody({
  portfolio,
  service,
  source,
  onPickSymbol,
  onAddLot,
  disabled,
}: {
  portfolio: Portfolio;
  service: StockService;
  source: DataSource;
  onPickSymbol: (symbol: string) => void;
  onAddLot: (symbol: string, currency: string) => void;
  disabled: boolean;
}) {
  const symbols = useMemo(() => heldSymbols(portfolio), [portfolio]);
  const quotes = usePortfolioQuotes(service, symbols, source);
  const views = useMemo(() => describePortfolio(portfolio, quotes), [portfolio, quotes]);

  if (views.length === 0) {
    return (
      <Box sx={{ p: 1.5 }} data-testid="portfolio-empty">
        <Typography variant="body2" color="textSecondary">
          No cash and no stocks yet. Add a lot for each purchase you make — it shows up here with what it cost and what it is worth now.
        </Typography>
      </Box>
    );
  }
  return (
    <Box sx={{ pb: 1.5 }}>
      {views.map((view) => (
        <PortfolioCurrencySection key={view.currency} view={view} onPickSymbol={onPickSymbol} onAddLot={onAddLot} disabled={disabled} />
      ))}
    </Box>
  );
}

/**
 * The Portfolio view. With no portfolio yet, a form to start one (with its opening cash); with
 * one, its holdings per currency — cash, cost, market value at the latest prices, gain — each
 * holding expandable to its lots. Add lot records a purchase; Delete, after a confirmation, removes
 * the portfolio with every lot. Amounts in different currencies are never added together: the API
 * has no exchange rates.
 */
export default function PortfolioPage({ portfolio: state, sourceCaption, service, source, today, onPickSymbol, symbolSearch }: PortfolioPageProps) {
  const titleId = useId();
  const { status, portfolio, error, refreshing } = state;
  const [lotPreset, setLotPreset] = useState<LotPreset | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const currencies = useMemo(
    () => (portfolio ? [...new Set([...portfolio.holdings.map((h) => h.currency), ...Object.keys(portfolio.cash)])] : []),
    [portfolio],
  );

  const closeDelete = () => {
    if (deleting) return;
    setConfirmingDelete(false);
    setDeleteError(null);
  };
  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await state.remove();
      setConfirmingDelete(false);
    } catch (err) {
      setDeleteError(toLookupError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  const lotCount = portfolio?.lots.length ?? 0;

  return (
    <Box component="main" aria-label="Portfolio" data-testid="portfolio-page">
      <Paper component="section" aria-labelledby={titleId} sx={{ overflow: 'hidden' }}>
        {/* Title, where it lives, and the actions */}
        <Box
          sx={{
            px: 1.5,
            py: 0.75,
            display: 'flex',
            alignItems: 'center',
            columnGap: 1,
            rowGap: 0.5,
            flexWrap: 'wrap',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <AccountBalanceWalletOutlinedIcon fontSize="small" color="secondary" />
          <Typography id={titleId} variant="subtitle1" component="h2">
            Portfolio
          </Typography>
          <Typography variant="caption" color="textSecondary" data-testid="portfolio-source">
            {sourceCaption}
            {portfolio && ` · ${plural(lotCount, 'lot')} · valued at each stock's latest full-day price · click a symbol to look it up`}
          </Typography>
          {status === 'loaded' && portfolio && (
            <Box sx={{ ml: 'auto', display: 'flex', gap: 0.5 }}>
              <Button
                size="small"
                variant="outlined"
                color="secondary"
                startIcon={<AddIcon />}
                onClick={() => setLotPreset({})}
                disabled={refreshing}
                data-testid="add-lot"
              >
                Add lot
              </Button>
              <Button
                size="small"
                color="inherit"
                startIcon={<DeleteOutlineIcon />}
                onClick={() => setConfirmingDelete(true)}
                disabled={refreshing}
                data-testid="delete-portfolio"
                sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
              >
                Delete
              </Button>
            </Box>
          )}
        </Box>
        {refreshing && <LinearProgress color="secondary" aria-label="Refreshing the portfolio" data-testid="portfolio-refreshing" />}

        {error && (
          <Box sx={{ px: 1.5, pt: 1.5 }}>
            <ErrorBanner error={error} />
            <Button size="small" onClick={() => void state.reload()} data-testid="portfolio-reload" sx={{ mt: -1, mb: 1 }}>
              {status === 'failed' ? 'Retry' : 'Reload'}
            </Button>
          </Box>
        )}

        {status === 'loading' && <LoadingIndicator subject="portfolio" caption="Retrieving your portfolio" py={3} />}
        {status === 'none' && <CreatePortfolioForm onCreate={state.create} />}
        {status === 'loaded' && portfolio && (
          <PortfolioBody
            portfolio={portfolio}
            service={service}
            source={source}
            onPickSymbol={onPickSymbol}
            onAddLot={(symbol, currency) => setLotPreset({ symbol, currency })}
            disabled={refreshing}
          />
        )}
      </Paper>

      <AddLotDialog
        preset={lotPreset}
        onClose={() => setLotPreset(null)}
        onAdd={state.addLot}
        today={today}
        currencies={currencies}
        symbolSearch={symbolSearch}
      />

      <Dialog open={confirmingDelete} onClose={closeDelete} aria-labelledby="delete-portfolio-title" maxWidth="xs" fullWidth>
        <DialogTitle id="delete-portfolio-title">Delete your portfolio?</DialogTitle>
        <DialogContent>
          {deleteError && (
            <Alert severity="error" sx={{ mb: 1.5 }} data-testid="delete-portfolio-error">
              {deleteError}
            </Alert>
          )}
          <DialogContentText data-testid="delete-portfolio-text">
            This deletes portfolio {portfolio?.id} with its {plural(lotCount, 'lot')} and cash balances, {sourceCaption.toLowerCase().replace(/\.$/, '')}. It can't be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeDelete} color="inherit" disabled={deleting}>
            Cancel
          </Button>
          <Button onClick={() => void confirmDelete()} variant="contained" color="error" disabled={deleting} data-testid="confirm-delete-portfolio">
            {deleting ? 'Deleting…' : 'Delete portfolio'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
