import { useEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent } from 'react';
import {
  Autocomplete,
  Box,
  Chip,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
  type SxProps,
  type Theme,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import { useSymbolSearch } from '../hooks/useSymbolDirectory.ts';
import type { SymbolDirectory } from '../services/symbolDirectoryService.ts';
import type { SymbolMatch } from '../services/symbolSearch.ts';
import type { SymbolEntry } from '../types/symbolDirectory.ts';

/**
 * What a symbol field needs to offer suggestions, passed down from `App` as one object so
 * intermediate components need not know the parts.
 */
export interface SymbolSearchConfig {
  directory: SymbolDirectory;
  /**
   * Symbols listed first among equal matches and marked with {@link preferredBadge} — e.g. the
   * ones with offline fixtures while Offline mode is on, since only they will resolve there.
   */
  preferredSymbols?: readonly string[];
  /** Chip text on a preferred row, e.g. "offline". */
  preferredBadge?: string;
}

/** What the field currently stands for, reported through `onSelectionChange`. */
export interface SymbolSelection {
  /** The selected directory entry (shown as the pill), or `null` while text is being typed or nothing matches. */
  entry: SymbolEntry | null;
  /**
   * Whether a selection is possible at all: false without a directory, or once loading it
   * failed — then the typed text is all there is and the parent should accept it as such.
   */
  resolvable: boolean;
}

export interface SymbolAutocompleteProps {
  /** The text in the field, owned by the parent: a ticker once selected, or what is being typed. */
  value: string;
  /** Every change of the text: typing, clearing, or the symbol of a picked entry. */
  onChange: (text: string) => void;
  /** An entry was picked from the list (click, or Enter on a highlighted row). */
  onPick?: (entry: SymbolEntry) => void;
  /**
   * The selection changed (see {@link SymbolSelection}); also reported once on mount. Parents
   * that only want to act on a *selected* symbol (not free text) key their action on it.
   */
  onSelectionChange?: (selection: SymbolSelection) => void;
  /**
   * Enter on free text (nothing highlighted). When set, the surrounding form is *not*
   * submitted — for fields that add a symbol to a list rather than look one up.
   * When unset, Enter on an exact ticker selects it (pill, form not submitted), and Enter on
   * anything else submits the form as it would from a plain text field.
   */
  onEnterText?: (text: string) => void;
  /** Where suggestions come from; without one the field is a plain text box. */
  search?: SymbolSearchConfig;
  label?: string;
  /** Shown in the list while the directory loads. */
  loadingText?: string;
  disabled?: boolean;
  required?: boolean;
  autoFocus?: boolean;
  /** Whether the field takes the whole row (default); otherwise size it with `sx`. */
  fullWidth?: boolean;
  error?: boolean;
  /** Fixed text beneath the field. Overrides the selection line and `hint`. */
  helperText?: string;
  /**
   * Text beneath the field while nothing is selected (e.g. "Ticker or company name"). When the
   * typed text spells a known ticker the line says how to select it; once selected it names
   * the company ("✓ Apple Inc."). Always rendered, so the field's height does not jump.
   */
  hint?: string;
  onBlur?: () => void;
  /** `data-testid` of the `<input>`. */
  inputTestId?: string;
  sx?: SxProps<Theme>;
}

export const DEFAULT_SYMBOL_LABEL = 'Search stock symbol or company';
export const SYMBOL_DIRECTORY_LOADING_TEXT = 'Loading symbol directory…';
/** Accessible name of the leading search button (it focuses the field). */
export const SEARCH_BUTTON_LABEL = 'Search symbol';
/** Accessible name of the leading clear button, shown once a symbol is selected. */
export const CLEAR_BUTTON_LABEL = 'Clear symbol';
/** Marks the selected-company line, e.g. "✓ Apple Inc.". */
export const RESOLVED_MARK = '✓';
/** The usual `hint`: beneath the field while nothing is selected. */
export const SYMBOL_FIELD_HINT = 'Ticker or company name';
/** Beneath the field when the typed text spells a ticker that is not selected yet. */
export const SELECT_HINT_SUFFIX = '— press Enter to select';

/**
 * A symbol text field with type-ahead over the symbol directory: type a ticker or a company
 * name and pick the row you meant.
 *
 * The field distinguishes a *selected* symbol from text that merely spells one. A selection
 * comes from picking a row, confirming an exact ticker with Enter or by leaving the field, or
 * from the parent filling the field in (a watchlist click, say) — never from typing alone, so
 * typing "GOOGL" does not snap to "GOOG" on the way. A selected symbol is shown as a green
 * pill (as in the Watchlist view) with the company named beneath; Backspace or the leading ✕
 * drops it, and typing replaces it with a new search.
 *
 * Free text is still accepted: the directory is a snapshot, and when it cannot be loaded the
 * field is a plain text box. Parents learn which situation they are in from `onSelectionChange`.
 *
 * The leading icon is a control, not decoration: the magnifier focuses the field; once a
 * symbol is selected it becomes the ✕. It replaces MUI's own trailing clear button, so there is
 * one way to clear.
 */
export default function SymbolAutocomplete({
  value,
  onChange,
  onPick,
  onSelectionChange,
  onEnterText,
  search,
  label = DEFAULT_SYMBOL_LABEL,
  loadingText = SYMBOL_DIRECTORY_LOADING_TEXT,
  disabled = false,
  required = false,
  autoFocus = false,
  fullWidth = true,
  error,
  helperText,
  hint,
  onBlur,
  inputTestId,
  sx,
}: SymbolAutocompleteProps) {
  const [touched, setTouched] = useState(false);
  /**
   * The text the user is currently typing, or `null` once it has been committed (pick, Enter,
   * blur) or replaced by the parent. The field is "editing" exactly while this equals `value`.
   */
  const [typing, setTyping] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const editing = typing !== null && typing === value;
  const { matches, loading, index, failed } = useSymbolSearch(search?.directory, editing ? value : '', {
    // A pre-filled field (a symbol the app chose) is resolved right away, not only once focused.
    enabled: touched || value.trim() !== '',
    preferred: search?.preferredSymbols,
  });
  /** The directory entry the text names exactly, if any. */
  const resolved = index?.bySymbol.get(value.trim().toUpperCase()) ?? null;
  /** The selection: a resolved ticker that is not being typed. */
  const selected = resolved && !editing ? resolved : null;
  const resolvable = Boolean(search) && !failed;

  // Report the selection when *it* changes, not whenever the parent passes a new callback.
  const reportSelection = useRef(onSelectionChange);
  useEffect(() => {
    reportSelection.current = onSelectionChange;
  });
  useEffect(() => {
    reportSelection.current?.({ entry: selected, resolvable });
  }, [selected, resolvable]);

  const byEntry = new Map(matches.map((m) => [m.entry.symbol, m]));
  const preferred = new Set(search?.preferredSymbols ?? []);

  const shownHelper =
    helperText ??
    (hint !== undefined
      ? selected
        ? `${RESOLVED_MARK} ${selected.shortName}`
        : resolved
          ? `${resolved.shortName} ${SELECT_HINT_SUFFIX}`
          : hint || '\u00A0'
      : undefined);

  const focusInput = () => inputRef.current?.focus();
  const clear = () => {
    setTyping(null);
    onChange('');
    focusInput();
  };
  const commit = () => setTyping(null);
  /** Makes `entry` the selection: committed, and the parent's value is its canonical ticker. */
  const select = (entry: SymbolEntry) => {
    commit();
    if (value !== entry.symbol) onChange(entry.symbol);
  };

  /**
   * Runs before MUI's own key handling (which sits on the root and selects a highlighted row,
   * or turns free text into `createOption`). Enter must not submit the surrounding form when
   * the text is meant for a list (`onEnterText`), or when it spells a ticker: that Enter
   * *selects* the ticker (MUI's `createOption` follows and commits it too; harmless).
   */
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (onEnterText) e.preventDefault();
      else if (editing && resolved) {
        e.preventDefault();
        select(resolved);
      }
    } else if (e.key === 'Backspace' && selected) {
      e.preventDefault();
      clear();
    }
  };

  return (
    <Autocomplete<SymbolEntry, false, false, true>
      freeSolo
      options={matches.map((m) => m.entry)}
      filterOptions={(options) => options}
      getOptionLabel={(option) => (typeof option === 'string' ? option : option.symbol)}
      value={null}
      // With a selection the text lives in the pill; the box is empty and ready for a new search.
      inputValue={selected ? '' : value}
      onInputChange={(_, text, reason) => {
        if (reason === 'input') setTyping(text);
        else commit();
        onChange(text);
      }}
      onChange={(_, chosen, reason) => {
        if (reason === 'selectOption' && chosen && typeof chosen !== 'string') {
          commit();
          onPick?.(chosen);
        } else if (reason === 'createOption' && typeof chosen === 'string') {
          if (onEnterText) onEnterText(chosen);
          else if (resolved) select(resolved);
        }
      }}
      onFocus={() => setTouched(true)}
      onBlur={() => {
        // Leaving the field with an exact ticker typed selects it, as autocompletes usually do.
        if (resolved) select(resolved);
        onBlur?.();
      }}
      loading={loading}
      loadingText={loadingText}
      disabled={disabled}
      fullWidth={fullWidth}
      forcePopupIcon={false}
      sx={sx}
      slotProps={{
        listbox: { 'aria-label': 'Suggestions' },
        // The leading ✕ is the clear control; MUI's trailing one would be a second, inconsistent way.
        clearIndicator: { sx: { display: 'none' } },
      }}
      renderOption={({ key, ...liProps }, entry) => (
        <SymbolOption
          key={key}
          liProps={liProps}
          match={byEntry.get(entry.symbol) ?? { entry, kind: 'name' }}
          query={value}
          badge={preferred.has(entry.symbol) ? search?.preferredBadge : undefined}
        />
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          variant="outlined"
          size="small"
          required={required && !selected}
          autoFocus={autoFocus}
          error={error}
          helperText={shownHelper}
          fullWidth
          inputRef={inputRef}
          slotProps={{
            ...params.slotProps,
            inputLabel: { ...params.slotProps.inputLabel, shrink: selected ? true : undefined },
            input: {
              ...params.slotProps.input,
              startAdornment: (
                <>
                  <InputAdornment position="start" sx={{ ml: 0.5, mr: 0 }}>
                    {selected ? (
                      <IconButton
                        size="small"
                        aria-label={CLEAR_BUTTON_LABEL}
                        title={`Clear ${selected.symbol}`}
                        onClick={clear}
                        disabled={disabled}
                        data-testid="symbol-clear"
                        sx={LEADING_BUTTON_SX}
                      >
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    ) : (
                      <IconButton
                        size="small"
                        aria-label={SEARCH_BUTTON_LABEL}
                        title={SEARCH_BUTTON_LABEL}
                        onClick={focusInput}
                        disabled={disabled}
                        tabIndex={-1}
                        data-testid="symbol-search-icon"
                        sx={LEADING_BUTTON_SX}
                      >
                        <SearchIcon fontSize="small" />
                      </IconButton>
                    )}
                  </InputAdornment>
                  {selected && (
                    <Chip
                      label={selected.symbol}
                      title={selected.name}
                      size="small"
                      color="success"
                      data-testid="symbol-pill"
                      // The same pill as a watchlist symbol, in green to say "selected".
                      sx={{ fontWeight: 700, ml: 0.75, mr: 0.5 }}
                    />
                  )}
                  {params.slotProps.input.startAdornment}
                </>
              ),
            },
            formHelperText: { sx: { mx: 0.5 } },
            htmlInput: {
              ...params.slotProps.htmlInput,
              'data-testid': inputTestId,
              spellCheck: false,
              autoCapitalize: 'characters',
              onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
                params.slotProps.htmlInput.onKeyDown?.(e);
                onKeyDown(e);
              },
            },
          }}
        />
      )}
    />
  );
}

/**
 * The leading icon button sits exactly where the plain icon did: the hit area grows inwards
 * (negative margin cancels the padding) so the field's look is unchanged.
 */
const LEADING_BUTTON_SX: SxProps<Theme> = {
  p: 0.5,
  m: -0.5,
  color: 'action.active',
  '&:hover': { color: 'text.primary' },
};

interface SymbolOptionProps {
  /** MUI's option props, minus `key` (React wants that passed directly). */
  liProps: HTMLAttributes<HTMLLIElement>;
  match: SymbolMatch;
  query: string;
  badge?: string;
}

/** One row: the ticker (bold, matched prefix underlined), the short company name, an optional badge. */
function SymbolOption({ liProps, match, query, badge }: SymbolOptionProps) {
  const { entry, kind } = match;
  const q = query.trim().toUpperCase();
  const symbolPrefix = kind === 'symbol' || kind === 'symbol-prefix' ? entry.symbol.slice(0, q.length) : '';
  const symbolRest = entry.symbol.slice(symbolPrefix.length);

  return (
    <Box
      component="li"
      {...liProps}
      data-testid={`symbol-option-${entry.symbol}`}
      sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}
    >
      <Typography component="span" variant="body2" sx={{ fontWeight: 700, flexShrink: 0, minWidth: 56 }}>
        {symbolPrefix && <u>{symbolPrefix}</u>}
        {symbolRest}
      </Typography>
      <Typography
        component="span"
        variant="body2"
        color="textSecondary"
        title={entry.name}
        sx={{ flexGrow: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        <NameWithHighlight name={entry.shortName} query={q} highlight={kind === 'name' || kind === 'name-word'} />
      </Typography>
      {badge && <Chip label={badge} size="small" color="secondary" variant="outlined" sx={{ height: 18, fontSize: 10 }} />}
    </Box>
  );
}

/** The short name with the matched part underlined (when the match was on the name). */
function NameWithHighlight({ name, query, highlight }: { name: string; query: string; highlight: boolean }) {
  const at = highlight && query ? name.toUpperCase().indexOf(query) : -1;
  if (at < 0) return <>{name}</>;
  return (
    <>
      {name.slice(0, at)}
      <u>{name.slice(at, at + query.length)}</u>
      {name.slice(at + query.length)}
    </>
  );
}
