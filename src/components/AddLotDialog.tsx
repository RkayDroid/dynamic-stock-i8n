import { useMemo, useState, type FormEvent } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { toLookupError } from '../errors/lookupError.ts';
import { InvalidLotError, isLotDraftValid, parseAmount, validateLotDraft, type LotDraftErrors } from '../services/portfolioService.ts';
import { COMMON_CURRENCIES, DEFAULT_PORTFOLIO_CURRENCY, normalizeCurrency, type LotDraft, type PortfolioLot } from '../types/portfolio.ts';
import { formatPrice } from '../utils/format.ts';
import ReferenceDatePicker from './ReferenceDatePicker.tsx';
import SymbolAutocomplete, { type SymbolSearchConfig } from './SymbolAutocomplete.tsx';

/** What the dialog opens with: a symbol and currency when adding to a holding. */
export interface LotPreset {
  symbol?: string;
  currency?: string;
}

export interface AddLotDialogProps {
  /** Open with these fields filled in; `null` keeps the dialog closed. */
  preset: LotPreset | null;
  onClose: () => void;
  /**
   * Stores the lot. Rejects with {@link InvalidLotError} for field errors (shown on the fields) or
   * anything else for a storage failure (shown as an alert); both keep the dialog open.
   */
  onAdd: (draft: LotDraft) => Promise<PortfolioLot>;
  /** Latest trade date allowed (`YYYY-MM-DD`), normally today. */
  today: string;
  /** Currencies offered first as one-click choices (the portfolio's own). */
  currencies?: readonly string[];
  /** Type-ahead over the symbol directory. */
  symbolSearch?: SymbolSearchConfig;
}

/**
 * Modal form for one purchase: symbol, trade date (from a calendar, never after today), shares,
 * price per share and currency, with the lot's cost worked out as you type so a slip shows before
 * it is saved. The content unmounts when closed, so every opening starts from its preset.
 */
export default function AddLotDialog({ preset, onClose, ...formProps }: AddLotDialogProps) {
  return (
    <Dialog open={preset !== null} onClose={onClose} maxWidth="sm" fullWidth aria-labelledby="add-lot-title">
      {preset && <AddLotForm preset={preset} onClose={onClose} {...formProps} />}
    </Dialog>
  );
}

type Touched = Record<keyof LotDraftErrors, boolean>;
const UNTOUCHED: Touched = { symbol: false, tradeDate: false, quantity: false, price: false, currency: false };
const ALL_TOUCHED: Touched = { symbol: true, tradeDate: true, quantity: true, price: true, currency: true };

function AddLotForm({
  preset,
  onClose,
  onAdd,
  today,
  currencies = [],
  symbolSearch,
}: Omit<AddLotDialogProps, 'preset'> & { preset: LotPreset }) {
  const [draft, setDraft] = useState<LotDraft>({
    symbol: preset.symbol ?? '',
    tradeDate: '',
    quantity: '',
    price: '',
    currency: preset.currency ?? currencies[0] ?? DEFAULT_PORTFOLIO_CURRENCY,
  });
  const [touched, setTouched] = useState<Touched>(UNTOUCHED);
  const [submitErrors, setSubmitErrors] = useState<LotDraftErrors | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const errors = useMemo(() => validateLotDraft(draft, today), [draft, today]);
  const shown = (field: keyof LotDraftErrors) => submitErrors?.[field] ?? (touched[field] ? errors[field] : undefined);
  const quantity = parseAmount(draft.quantity);
  const price = parseAmount(draft.price);
  const currency = normalizeCurrency(draft.currency);
  const cost =
    quantity !== undefined && price !== undefined && quantity > 0 && price > 0 && /^[A-Z]{3}$/.test(currency)
      ? `${draft.quantity.trim()} × ${formatPrice(price, currency)} = ${formatPrice(quantity * price, currency)}`
      : null;
  const offered = [...new Set([...currencies, ...COMMON_CURRENCIES])].slice(0, 8);

  const update = (patch: Partial<LotDraft>) => {
    setSubmitErrors(null);
    setSaveError(null);
    setDraft((prev) => ({ ...prev, ...patch }));
  };
  const touch = (field: keyof LotDraftErrors) => setTouched((t) => ({ ...t, [field]: true }));

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched(ALL_TOUCHED);
    if (!isLotDraftValid(errors) || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onAdd(draft);
      onClose();
    } catch (err) {
      if (err instanceof InvalidLotError) setSubmitErrors(err.errors);
      else setSaveError(toLookupError(err).message);
      setSaving(false);
    }
  };

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate data-testid="add-lot-form">
      <DialogTitle id="add-lot-title" sx={{ pb: 1 }}>
        Add a lot
      </DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        <Typography variant="body2" color="textSecondary" sx={{ mt: -0.5 }}>
          One purchase: how many shares of which stock you bought, when, and at what price.
        </Typography>
        {saveError && (
          <Alert severity="error" data-testid="lot-save-error">
            {saveError}
          </Alert>
        )}

        <SymbolAutocomplete
          value={draft.symbol}
          onChange={(symbol) => update({ symbol })}
          onPick={(entry) => update({ symbol: entry.symbol })}
          onBlur={() => touch('symbol')}
          search={symbolSearch}
          label="Symbol"
          hint="Ticker or company name"
          error={Boolean(shown('symbol'))}
          helperText={shown('symbol')}
          inputTestId="lot-symbol-input"
          required
          autoFocus={!preset.symbol}
          disabled={saving}
        />

        <Box>
          <ReferenceDatePicker
            label="Trade date"
            testId="lot-trade-date"
            value={draft.tradeDate}
            onChange={(tradeDate) => {
              update({ tradeDate });
              touch('tradeDate');
            }}
            max={today}
            error={shown('tradeDate') ?? null}
            disabled={saving}
          />
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <TextField
            label="Shares"
            value={draft.quantity}
            onChange={(e) => update({ quantity: e.target.value })}
            onBlur={() => touch('quantity')}
            error={Boolean(shown('quantity'))}
            helperText={shown('quantity') ?? 'Fractions are fine, e.g. 2.5.'}
            slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'lot-quantity-input' } }}
            required
            autoFocus={Boolean(preset.symbol)}
            disabled={saving}
          />
          <TextField
            label={`Price per share${/^[A-Z]{3}$/.test(currency) ? ` (${currency})` : ''}`}
            value={draft.price}
            onChange={(e) => update({ price: e.target.value })}
            onBlur={() => touch('price')}
            error={Boolean(shown('price'))}
            helperText={shown('price') ?? 'What you paid for one share.'}
            slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'lot-price-input' } }}
            required
            disabled={saving}
          />
        </Box>

        <Box>
          <TextField
            label="Currency"
            value={draft.currency}
            onChange={(e) => update({ currency: e.target.value.toUpperCase() })}
            onBlur={() => touch('currency')}
            error={Boolean(shown('currency'))}
            helperText={shown('currency') ?? 'The currency you paid in.'}
            slotProps={{ htmlInput: { maxLength: 3, spellCheck: false, 'data-testid': 'lot-currency-input' } }}
            sx={{ width: 220 }}
            required
            disabled={saving}
          />
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }} data-testid="lot-currency-choices">
            {offered.map((code) => {
              const selected = code === currency;
              return (
                <Chip
                  key={code}
                  label={code}
                  size="small"
                  clickable
                  aria-pressed={selected}
                  color={selected ? 'secondary' : 'default'}
                  variant={selected ? 'filled' : 'outlined'}
                  onClick={() => update({ currency: code })}
                  disabled={saving}
                />
              );
            })}
          </Box>
        </Box>

        <Typography variant="body2" data-testid="lot-cost" sx={{ fontWeight: 600, minHeight: 20, fontVariantNumeric: 'tabular-nums' }}>
          {cost ? `Cost: ${cost}` : '\u00a0'}
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} color="inherit" disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" color="secondary" disabled={saving} data-testid="save-lot">
          {saving ? 'Adding…' : 'Add lot'}
        </Button>
      </DialogActions>
    </Box>
  );
}
