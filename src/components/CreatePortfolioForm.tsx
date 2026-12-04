import { useMemo, useState, type FormEvent } from 'react';
import { Alert, Box, Button, IconButton, TextField, Typography } from '@mui/material';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import { toLookupError } from '../errors/lookupError.ts';
import {
  InvalidPortfolioError,
  isPortfolioDraftValid,
  validatePortfolioDraft,
  type PortfolioDraftErrors,
} from '../services/portfolioService.ts';
import { COMMON_CURRENCIES, DEFAULT_PORTFOLIO_CURRENCY, normalizeCurrency, type CashDraftRow, type Portfolio, type PortfolioDraft } from '../types/portfolio.ts';

export interface CreatePortfolioFormProps {
  /**
   * Creates the portfolio. Rejects with {@link InvalidPortfolioError} for field errors (shown on
   * the rows) or anything else for a storage failure (shown as an alert).
   */
  onCreate: (draft: PortfolioDraft) => Promise<Portfolio>;
  disabled?: boolean;
}

/** Cash rows offered at most: plenty for a personal portfolio, and the form stays reviewable. */
const MAX_CASH_ROWS = 8;

/** The next currency a new row suggests: the first common one not already listed. */
function nextCurrency(rows: readonly CashDraftRow[]): string {
  const used = new Set(rows.map((row) => normalizeCurrency(row.currency)));
  return COMMON_CURRENCIES.find((code) => !used.has(code)) ?? '';
}

/**
 * Where the Portfolio view starts when the user has none: what a portfolio is for, and its opening
 * cash per currency (optional — a portfolio may hold stocks only). The API keeps one portfolio per
 * user and has no way to change the cash afterwards, so the rows are laid out plainly for review.
 */
export default function CreatePortfolioForm({ onCreate, disabled = false }: CreatePortfolioFormProps) {
  const [rows, setRows] = useState<CashDraftRow[]>([{ currency: DEFAULT_PORTFOLIO_CURRENCY, amount: '' }]);
  const [submitted, setSubmitted] = useState(false);
  const [submitErrors, setSubmitErrors] = useState<PortfolioDraftErrors | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const errors = useMemo(() => validatePortfolioDraft({ cash: rows }), [rows]);
  const shown = submitErrors ?? (submitted ? errors : null);
  const busy = saving || disabled;

  const edit = (index: number, patch: Partial<CashDraftRow>) => {
    setSubmitErrors(null);
    setSaveError(null);
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    if (!isPortfolioDraftValid(errors) || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onCreate({ cash: rows });
    } catch (err) {
      if (err instanceof InvalidPortfolioError) setSubmitErrors(err.errors);
      else setSaveError(toLookupError(err).message);
      setSaving(false);
    }
  };

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate data-testid="create-portfolio-form" sx={{ p: 1.5 }}>
      <Box sx={{ border: '1px dashed', borderColor: 'divider', borderRadius: 1, px: 2, py: 2.5, maxWidth: 640 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <AccountBalanceWalletOutlinedIcon color="secondary" />
          <Typography variant="subtitle1" component="h3">
            Start your portfolio
          </Typography>
        </Box>
        <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5, mb: 2 }}>
          Record the shares you buy — each purchase as a lot — and see what your holdings cost and what they are worth now, per
          currency. Start with the cash you hold, if you like.
        </Typography>

        {saveError && (
          <Alert severity="error" data-testid="portfolio-save-error" sx={{ mb: 2 }}>
            {saveError}
          </Alert>
        )}

        <Typography variant="caption" color="textSecondary" component="p" sx={{ m: 0, mb: 1, fontWeight: 600 }}>
          Cash balances (optional)
        </Typography>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }} data-testid="cash-rows">
          {rows.map((row, i) => {
            const rowErrors = shown?.rows[i];
            return (
              <Box key={i} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }} data-testid={`cash-row-${i}`}>
                <TextField
                  label="Currency"
                  size="small"
                  value={row.currency}
                  onChange={(e) => edit(i, { currency: e.target.value.toUpperCase() })}
                  error={Boolean(rowErrors?.currency)}
                  helperText={rowErrors?.currency}
                  slotProps={{ htmlInput: { maxLength: 3, spellCheck: false, 'data-testid': `cash-currency-${i}` } }}
                  sx={{ width: 120, flexShrink: 0 }}
                  disabled={busy}
                />
                <TextField
                  label="Amount"
                  size="small"
                  value={row.amount}
                  onChange={(e) => edit(i, { amount: e.target.value })}
                  error={Boolean(rowErrors?.amount)}
                  helperText={rowErrors?.amount}
                  slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `cash-amount-${i}` } }}
                  sx={{ flex: '1 1 auto', maxWidth: 240 }}
                  disabled={busy}
                />
                <IconButton
                  aria-label={`Remove ${normalizeCurrency(row.currency) || 'this'} cash`}
                  onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                  disabled={busy}
                  size="small"
                  sx={{ mt: 0.5 }}
                  data-testid={`cash-remove-${i}`}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>
            );
          })}
          {rows.length === 0 && (
            <Typography variant="body2" color="textSecondary" data-testid="no-cash">
              No cash: the portfolio will hold stocks only.
            </Typography>
          )}
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
          <Button
            size="small"
            color="inherit"
            startIcon={<AddIcon />}
            onClick={() => setRows((prev) => [...prev, { currency: nextCurrency(prev), amount: '' }])}
            disabled={busy || rows.length >= MAX_CASH_ROWS}
            data-testid="add-cash-row"
            sx={{ color: 'text.secondary' }}
          >
            Add currency
          </Button>
          <Button type="submit" variant="contained" color="secondary" disabled={busy} data-testid="create-portfolio" sx={{ ml: 'auto' }}>
            {saving ? 'Creating…' : 'Create portfolio'}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
