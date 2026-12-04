import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SymbolDirectoryProvider } from '../data/providers/SymbolDirectoryProvider.ts';
import { createStaticSymbolDirectory, createSymbolDirectory } from '../services/symbolDirectoryService.ts';
import type { SymbolEntry } from '../types/symbolDirectory.ts';
import SymbolAutocomplete, {
  CLEAR_BUTTON_LABEL,
  SEARCH_BUTTON_LABEL,
  SYMBOL_DIRECTORY_LOADING_TEXT,
  type SymbolAutocompleteProps,
  type SymbolSearchConfig,
} from './SymbolAutocomplete.tsx';

const ENTRIES: SymbolEntry[] = [
  { symbol: 'AAPL', name: 'Apple Inc. Common Stock', shortName: 'Apple Inc.' },
  { symbol: 'APLE', name: 'Apple Hospitality REIT Inc. Common Shares', shortName: 'Apple Hospitality REIT Inc.' },
  { symbol: 'MSFT', name: 'Microsoft Corporation Common Stock', shortName: 'Microsoft Corporation' },
  { symbol: 'TSLA', name: 'Tesla Inc. Common Stock', shortName: 'Tesla Inc.' },
];

const SEARCH: SymbolSearchConfig = { directory: createStaticSymbolDirectory(ENTRIES) };

type HarnessProps = Partial<Omit<SymbolAutocompleteProps, 'value' | 'onChange'>> & {
  initial?: string;
  onSubmit?: (value: string) => void;
  onText?: (text: string) => void;
};

/** Owns the text like a parent does, inside a form so Enter's effect on submission is observable. */
function Harness({ initial = '', onSubmit = vi.fn(), onText, ...props }: HarnessProps) {
  const [value, setValue] = useState(initial);
  // `search` defaults to the static directory unless the test passes it explicitly (even as `undefined`).
  const search = 'search' in props ? props.search : SEARCH;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(value);
      }}
    >
      <SymbolAutocomplete
        value={value}
        onChange={(text) => {
          setValue(text);
          onText?.(text);
        }}
        inputTestId="symbol"
        {...props}
        search={search}
      />
      <output data-testid="value">{value}</output>
    </form>
  );
}

// By role: while the list is open its `aria-labelledby` points at the same label as the input.
const input = () => screen.getByRole('combobox');
const options = () => screen.findByRole('listbox');

describe('SymbolAutocomplete', () => {
  it('suggests symbols and companies for what is typed, ticker bold first', async () => {
    render(<Harness />);
    await userEvent.type(input(), 'apple');

    const list = await options();
    const rows = within(list).getAllByRole('option');
    expect(rows.map((r) => r.textContent)).toEqual(['AAPLApple Inc.', 'APLEApple Hospitality REIT Inc.']);
    expect(within(rows[0]).getByTitle('Apple Inc. Common Stock')).toBeInTheDocument();
  });

  it('turns the picked symbol into a green pill, reports the pick, and leaves the box empty for the next search', async () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    await userEvent.type(input(), 'micro');
    await userEvent.click(await screen.findByTestId('symbol-option-MSFT'));

    expect(onPick).toHaveBeenCalledWith(ENTRIES[2]);
    expect(screen.getByTestId('value')).toHaveTextContent('MSFT'); // the parent's value is the symbol
    const pill = screen.getByTestId('symbol-pill');
    expect(pill).toHaveTextContent('MSFT');
    expect(pill).toHaveAttribute('title', 'Microsoft Corporation Common Stock');
    expect(pill).toHaveClass('MuiChip-colorSuccess');
    expect(input()).toHaveValue('');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('picks with the keyboard: arrow down to a row, Enter — without submitting the form', async () => {
    const onPick = vi.fn();
    const onSubmit = vi.fn();
    render(<Harness onPick={onPick} onSubmit={onSubmit} />);
    await userEvent.type(input(), 'apple');
    await options();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');

    expect(onPick).toHaveBeenCalledWith(ENTRIES[1]);
    expect(screen.getByTestId('symbol-pill')).toHaveTextContent('APLE');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('lets Enter on free text submit the surrounding form, as a plain field would', async () => {
    const onSubmit = vi.fn();
    const onPick = vi.fn();
    render(<Harness onSubmit={onSubmit} onPick={onPick} />);
    await userEvent.type(input(), 'zzz{enter}');

    expect(onSubmit).toHaveBeenCalledWith('zzz');
    expect(onPick).not.toHaveBeenCalled();
  });

  it('with onEnterText, Enter on free text hands the text over and does not submit the form', async () => {
    const onSubmit = vi.fn();
    const onEnterText = vi.fn();
    render(<Harness onSubmit={onSubmit} onEnterText={onEnterText} />);
    await userEvent.type(input(), 'msft, nvda{enter}');

    expect(onEnterText).toHaveBeenCalledWith('msft, nvda');
    expect(onSubmit).not.toHaveBeenCalled();

    await userEvent.clear(input());
    await userEvent.keyboard('{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('badges and leads with the preferred symbols', async () => {
    render(<Harness search={{ ...SEARCH, preferredSymbols: ['TSLA'], preferredBadge: 'offline' }} />);
    await userEvent.type(input(), 'inc');

    const rows = within(await options()).getAllByRole('option');
    expect(rows[0]).toHaveTextContent('TSLA');
    expect(within(rows[0]).getByText('offline')).toBeInTheDocument();
    expect(within(rows[1]).queryByText('offline')).not.toBeInTheDocument();
  });

  it('only asks for the directory once the field is focused, and says it is loading meanwhile', async () => {
    let release!: (entries: SymbolEntry[]) => void;
    const provider: SymbolDirectoryProvider = {
      load: vi.fn(() => new Promise<SymbolEntry[]>((res) => (release = res))),
    };
    render(<Harness search={{ directory: createSymbolDirectory(provider) }} />);
    expect(provider.load).not.toHaveBeenCalled();

    await userEvent.type(input(), 'aap');
    expect(provider.load).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(SYMBOL_DIRECTORY_LOADING_TEXT)).toBeInTheDocument();

    release(ENTRIES);
    expect(await screen.findByTestId('symbol-option-AAPL')).toBeInTheDocument();
    expect(screen.queryByText(SYMBOL_DIRECTORY_LOADING_TEXT)).not.toBeInTheDocument();
  });

  it('is a plain text field when the directory cannot be loaded', async () => {
    const provider: SymbolDirectoryProvider = { load: vi.fn(async () => Promise.reject(new Error('404'))) };
    const onSubmit = vi.fn();
    render(<Harness search={{ directory: createSymbolDirectory(provider) }} onSubmit={onSubmit} />);

    await userEvent.type(input(), 'aapl');
    await waitFor(() => expect(provider.load).toHaveBeenCalled());
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByText(SYMBOL_DIRECTORY_LOADING_TEXT)).not.toBeInTheDocument();

    await userEvent.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledWith('aapl');
  });

  it('is a plain text field without any search configured', async () => {
    const onSubmit = vi.fn();
    render(<Harness search={undefined} onSubmit={onSubmit} />);
    await userEvent.type(input(), 'aapl{enter}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledWith('aapl');
  });

  it('shows a pre-filled known ticker as a selected pill straight away, with nothing to search', async () => {
    render(<Harness initial="AAPL" />);
    expect(await screen.findByTestId('symbol-pill')).toHaveTextContent('AAPL');
    await userEvent.click(input());
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  describe('selection', () => {
    const reported = () => {
      const onSelectionChange = vi.fn();
      return { onSelectionChange, last: () => onSelectionChange.mock.lastCall?.[0] };
    };

    it('is reported on mount, after a pick, and after clearing', async () => {
      const { onSelectionChange, last } = reported();
      render(<Harness onSelectionChange={onSelectionChange} />);
      expect(last()).toEqual({ entry: null, resolvable: true });

      await userEvent.type(input(), 'tesla');
      await userEvent.click(await screen.findByTestId('symbol-option-TSLA'));
      expect(last()).toEqual({ entry: ENTRIES[3], resolvable: true });

      await userEvent.click(screen.getByTestId('symbol-clear'));
      expect(last()).toEqual({ entry: null, resolvable: true });
    });

    it('typing a ticker is not a selection until Enter confirms it — and then Enter does not submit', async () => {
      const { onSelectionChange, last } = reported();
      const onSubmit = vi.fn();
      render(<Harness onSelectionChange={onSelectionChange} onSubmit={onSubmit} />);

      await userEvent.type(input(), 'tsla');
      expect(last()).toEqual({ entry: null, resolvable: true });
      expect(screen.queryByTestId('symbol-pill')).not.toBeInTheDocument();
      expect(input()).toHaveAccessibleDescription('');

      await userEvent.keyboard('{Enter}');
      expect(last()).toEqual({ entry: ENTRIES[3], resolvable: true });
      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('TSLA');
      expect(onSubmit).not.toHaveBeenCalled();

      // With the pill in place, Enter submits the form.
      await userEvent.keyboard('{Enter}');
      expect(onSubmit).toHaveBeenCalledWith('TSLA');
    });

    it('leaving the field with an exact ticker typed selects it', async () => {
      const { onSelectionChange, last } = reported();
      render(<Harness onSelectionChange={onSelectionChange} />);
      await userEvent.type(input(), 'aapl');
      await userEvent.tab();
      expect(last()?.entry).toEqual(ENTRIES[0]);
      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('AAPL');
    });

    it('does not snap to a shorter ticker while a longer one is being typed', async () => {
      const entries = [...ENTRIES, { symbol: 'AAPLX', name: 'Not Apple Corp', shortName: 'Not Apple Corp' }];
      const { onSelectionChange, last } = reported();
      render(<Harness search={{ directory: createStaticSymbolDirectory(entries) }} onSelectionChange={onSelectionChange} />);

      await userEvent.type(input(), 'aaplx');
      expect(screen.queryByTestId('symbol-pill')).not.toBeInTheDocument();
      expect(input()).toHaveValue('aaplx');
      await userEvent.keyboard('{Enter}');
      expect(last()?.entry?.symbol).toBe('AAPLX');
    });

    it('Backspace on a pill drops it; typing after a pill starts a new search', async () => {
      const { onSelectionChange, last } = reported();
      render(<Harness initial="AAPL" onSelectionChange={onSelectionChange} />);
      await screen.findByTestId('symbol-pill');

      await userEvent.click(input());
      await userEvent.keyboard('{Backspace}');
      expect(screen.queryByTestId('symbol-pill')).not.toBeInTheDocument();
      expect(screen.getByTestId('value')).toHaveTextContent('');
      expect(last()?.entry).toBeNull();

      await userEvent.type(input(), 'tesla');
      await userEvent.click(await screen.findByTestId('symbol-option-TSLA'));
      await userEvent.type(input(), 'm');
      expect(screen.queryByTestId('symbol-pill')).not.toBeInTheDocument();
      expect(screen.getByTestId('value')).toHaveTextContent('m');
    });

    it('reports that nothing can be selected without a directory or once it failed to load', async () => {
      const { onSelectionChange, last } = reported();
      const { unmount } = render(<Harness search={undefined} onSelectionChange={onSelectionChange} />);
      expect(last()).toEqual({ entry: null, resolvable: false });
      unmount();

      const provider: SymbolDirectoryProvider = { load: vi.fn(async () => Promise.reject(new Error('404'))) };
      render(<Harness search={{ directory: createSymbolDirectory(provider) }} onSelectionChange={onSelectionChange} />);
      await userEvent.type(input(), 'x');
      await waitFor(() => expect(last()).toEqual({ entry: null, resolvable: false }));
    });
  });

  describe('leading icon', () => {
    it('is a search button that focuses the field, until the text is a known ticker', async () => {
      render(<Harness />);
      const search = screen.getByRole('button', { name: SEARCH_BUTTON_LABEL });
      expect(search).toBe(screen.getByTestId('symbol-search-icon'));
      expect(input()).not.toHaveFocus();

      await userEvent.click(search);
      expect(input()).toHaveFocus();
      expect(screen.queryByTestId('symbol-clear')).not.toBeInTheDocument();

      // Partial text, or an unknown ticker: still the magnifier — there is nothing resolved to clear.
      await userEvent.type(input(), 'aap');
      expect(screen.getByTestId('symbol-search-icon')).toBeInTheDocument();
      expect(screen.queryByTestId('symbol-clear')).not.toBeInTheDocument();
    });

    it('becomes a ✕ once a valid symbol is in the field; clicking it clears the field and keeps focus', async () => {
      const onText = vi.fn();
      render(<Harness onText={onText} />);
      await userEvent.type(input(), 'micro');
      await userEvent.click(await screen.findByTestId('symbol-option-MSFT'));

      const clear = screen.getByRole('button', { name: CLEAR_BUTTON_LABEL });
      expect(clear).toBe(screen.getByTestId('symbol-clear'));
      expect(screen.queryByTestId('symbol-search-icon')).not.toBeInTheDocument();

      await userEvent.click(clear);
      expect(input()).toHaveValue('');
      expect(screen.getByTestId('value')).toHaveTextContent('');
      expect(onText).toHaveBeenLastCalledWith('');
      expect(input()).toHaveFocus();
      expect(screen.getByTestId('symbol-search-icon')).toBeInTheDocument();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('appears for a ticker typed by hand (any case) once confirmed, and is the only clear control', async () => {
      render(<Harness />);
      await userEvent.type(input(), 'tsla{enter}');
      expect(screen.getByRole('button', { name: CLEAR_BUTTON_LABEL })).toHaveAttribute('title', 'Clear TSLA');
      // MUI's own trailing clear indicator is out of the picture, so there is exactly one way to clear.
      expect(screen.queryByTitle('Clear')).not.toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /clear/i })).toEqual([screen.getByTestId('symbol-clear')]);
    });
  });

  it('exposes a custom label, helper text, error state and test id', () => {
    render(<Harness label="Add symbols" helperText="Help" error inputTestId="add" />);
    const field = screen.getByLabelText(/add symbols/i);
    expect(field).toHaveAttribute('data-testid', 'add');
    expect(field).toHaveAccessibleDescription('Help');
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });
});
