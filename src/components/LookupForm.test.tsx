import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createStaticSymbolDirectory, createSymbolDirectory } from '../services/symbolDirectoryService.ts';
import { LAYOUT } from '../layout.ts';
import LookupForm, { LOOKUP_ACTION_LABEL, LOOKUP_ASIDE_MIN_WIDTH, type LookupFormProps } from './LookupForm.tsx';
import { RESOLVED_MARK, SELECT_HINT_SUFFIX, SYMBOL_FIELD_HINT } from './SymbolAutocomplete.tsx';

const DIRECTORY = createStaticSymbolDirectory([
  { symbol: 'AAPL', name: 'Apple Inc. Common Stock', shortName: 'Apple Inc.' },
  { symbol: 'MSFT', name: 'Microsoft Corporation Common Stock', shortName: 'Microsoft Corporation' },
]);

type HarnessProps = Partial<Pick<LookupFormProps, 'loading' | 'onSubmit' | 'symbolSearch'>> & { initialSymbol?: string };

/** Owns the controlled state the way App does. */
function Harness({ loading = false, onSubmit = vi.fn(), initialSymbol = '', symbolSearch }: HarnessProps) {
  const [symbol, setSymbol] = useState(initialSymbol);
  return (
    <LookupForm symbol={symbol} loading={loading} onSymbolChange={setSymbol} onSubmit={onSubmit} symbolSearch={symbolSearch} />
  );
}

const submitButton = () => screen.getByRole('button', { name: LOOKUP_ACTION_LABEL });

describe('LookupForm', () => {
  it('submits the typed symbol on click', async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'aapl');
    await userEvent.click(submitButton());

    expect(onSubmit).toHaveBeenCalledWith('aapl');
  });

  it('submits on Enter', async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'META{enter}');

    expect(onSubmit).toHaveBeenCalledWith('META');
  });

  it('does not submit a blank symbol', async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText(/stock symbol/i), '   {enter}');

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is just the input and the button, side by side (the data source is chosen in the header)', () => {
    render(<Harness />);
    const form = screen.getByTestId('lookup-form');
    const children = Array.from(form.children);
    expect(children).toHaveLength(2);
    expect(children[0]).toContainElement(screen.getByLabelText(/stock symbol/i));
    expect(children[1]).toBe(submitButton());
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('lays an aside (the insights) out in the same panel, beside the form but not part of it', () => {
    render(<LookupForm symbol="" loading={false} onSymbolChange={vi.fn()} onSubmit={vi.fn()} aside={<p>insights here</p>} />);
    const panel = screen.getByTestId('lookup-panel');
    const aside = screen.getByTestId('lookup-aside');
    expect(panel).toContainElement(aside);
    expect(screen.getByTestId('lookup-form')).not.toContainElement(aside);
    expect(aside).toHaveTextContent('insights here');
    // Shares the row while there is room for it, wraps under the form otherwise.
    expect(getComputedStyle(panel).flexWrap).toBe('wrap');
    expect(getComputedStyle(aside).flexBasis).toBe(`${LOOKUP_ASIDE_MIN_WIDTH}px`);
  });

  it('has no aside unless given one', () => {
    render(<Harness />);
    expect(screen.queryByTestId('lookup-aside')).not.toBeInTheDocument();
  });

  it('keeps Find disabled until a non-blank symbol is typed', async () => {
    render(<Harness />);
    const button = submitButton();
    expect(button).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/stock symbol/i), '   ');
    expect(button).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/stock symbol/i), 'V');
    expect(button).toBeEnabled();

    await userEvent.clear(screen.getByLabelText(/stock symbol/i));
    expect(button).toBeDisabled();
  });

  it('reflects an externally supplied symbol', () => {
    render(<Harness initialSymbol="GOOG" />);
    expect(screen.getByLabelText(/stock symbol/i)).toHaveValue('GOOG');
    expect(submitButton()).toBeEnabled();
  });

  it('disables the submit button while loading but keeps it visible, labelled, with a spinner', () => {
    render(<Harness loading initialSymbol="V" />);
    const button = submitButton();
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent(LOOKUP_ACTION_LABEL);
    expect(within(button).getByRole('progressbar')).toBeInTheDocument();
  });

  describe('two steps: search for the symbol, then get its data', () => {
    it('reads as a search field with a hint; a typed ticker is named but must be selected, then confirmed with ✓', async () => {
      render(<Harness symbolSearch={{ directory: DIRECTORY }} />);
      const field = screen.getByLabelText(/search stock symbol or company/i);
      expect(screen.getByTestId('symbol-search-icon')).toBeInTheDocument();
      expect(field).toHaveAccessibleDescription(SYMBOL_FIELD_HINT);

      await userEvent.type(field, 'aapl');
      expect(field).toHaveAccessibleDescription(`Apple Inc. ${SELECT_HINT_SUFFIX}`);
      expect(submitButton()).toBeDisabled();

      await userEvent.type(field, 'x');
      expect(field).toHaveAccessibleDescription(SYMBOL_FIELD_HINT);

      await userEvent.clear(field);
      await userEvent.type(field, 'aapl{enter}');
      expect(field).toHaveAccessibleDescription(`${RESOLVED_MARK} Apple Inc.`);
      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('AAPL');
      expect(submitButton()).toBeEnabled();
    });

    it('Get data stays disabled for free text and enables only once a symbol is picked; the pick fetches nothing', async () => {
      const onSubmit = vi.fn();
      render(<Harness symbolSearch={{ directory: DIRECTORY }} onSubmit={onSubmit} />);
      const field = screen.getByLabelText(/stock symbol/i);

      await userEvent.type(field, 'micro');
      expect(submitButton()).toBeDisabled();
      await userEvent.keyboard('{Enter}'); // free text: nothing to select, nothing to submit
      expect(onSubmit).not.toHaveBeenCalled();

      await userEvent.keyboard('{ArrowDown}'); // Enter closed the list; reopen it
      await userEvent.click(await screen.findByTestId('symbol-option-MSFT'));
      expect(screen.getByTestId('symbol-pill')).toHaveTextContent('MSFT');
      expect(field).toHaveAccessibleDescription(`${RESOLVED_MARK} Microsoft Corporation`);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(submitButton()).toBeEnabled();

      await userEvent.click(submitButton());
      expect(onSubmit).toHaveBeenCalledWith('MSFT');
    });

    it('a symbol the app fills in (a watchlist click, say) is selected at once, so Get data is enabled', async () => {
      render(<Harness symbolSearch={{ directory: DIRECTORY }} initialSymbol="AAPL" />);
      expect(await screen.findByTestId('symbol-pill')).toHaveTextContent('AAPL');
      expect(submitButton()).toBeEnabled();
    });

    it('falls back to free text when the directory cannot be loaded', async () => {
      const onSubmit = vi.fn();
      const directory = createSymbolDirectory({ load: async () => Promise.reject(new Error('404')) });
      render(<Harness symbolSearch={{ directory }} onSubmit={onSubmit} />);

      await userEvent.type(screen.getByLabelText(/stock symbol/i), 'zzzz');
      await waitFor(() => expect(submitButton()).toBeEnabled());
      await userEvent.click(submitButton());
      expect(onSubmit).toHaveBeenCalledWith('zzzz');
    });

    it('has a fixed width for the search field rather than one that follows its content', () => {
      render(<Harness symbolSearch={{ directory: DIRECTORY }} />);
      const field = screen.getByLabelText(/stock symbol/i);
      // The Autocomplete root carries the width (a pixel rule in the injected styles, from the
      // `md` breakpoint up); the text field inside fills it.
      const root = field.closest('.MuiAutocomplete-root')!;
      const cls = Array.from(root.classList).find((c) => c.startsWith('css-'))!;
      const css = Array.from(document.querySelectorAll('style'), (el) => el.textContent ?? '').join('');
      expect(css).toMatch(new RegExp(`\\.${cls}\\{[^}]*width:${LAYOUT.symbolInput}px`));
      expect(field.closest('.MuiFormControl-root')).toHaveClass('MuiFormControl-fullWidth');
    });
  });
});
