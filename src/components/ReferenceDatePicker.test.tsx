import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { dayButton, openCalendar, pickDate, showMonthOf } from '../test/calendar.ts';
import ReferenceDatePicker from './ReferenceDatePicker.tsx';

const TODAY = '2026-10-28';

describe('ReferenceDatePicker', () => {
  it('shows no value until a date has been picked', () => {
    render(<ReferenceDatePicker value="" onChange={() => {}} max={TODAY} />);
    const field = screen.getByRole('textbox', { name: /reference date/i });
    expect(field).toHaveValue('');
    expect(field).not.toHaveAttribute('placeholder');
    expect(field).toHaveAttribute('readonly');
    expect(field).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('button', { name: 'Clear reference date' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('displays a picked date as YYYY-MM-DD and offers to clear it', async () => {
    const onChange = vi.fn();
    render(<ReferenceDatePicker value="2026-10-20" onChange={onChange} max={TODAY} />);
    expect(screen.getByRole('textbox', { name: /reference date/i })).toHaveValue('2026-10-20');

    await userEvent.click(screen.getByRole('button', { name: 'Clear reference date' }));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('opens the calendar in a dialog from the field and from its calendar button', async () => {
    render(<ReferenceDatePicker value="" onChange={() => {}} max={TODAY} />);
    await userEvent.click(screen.getByRole('textbox', { name: /reference date/i }));
    const dialog = screen.getByRole('dialog', { name: 'Choose reference date' });
    expect(within(dialog).getByRole('grid')).toHaveAccessibleName('Reference date: October 2026');
    await userEvent.keyboard('{Escape}');
    await waitForNoDialog();

    await openCalendar();
    expect(screen.getByRole('dialog', { name: 'Choose reference date' })).toBeInTheDocument();
  });

  it('picking a day reports it and closes the calendar', async () => {
    const onChange = vi.fn();
    render(<ReferenceDatePicker value="" onChange={onChange} max={TODAY} />);
    await pickDate('2025-10-10');
    expect(onChange).toHaveBeenLastCalledWith('2025-10-10');
    await waitForNoDialog();
  });

  it('opens on the month of the current value', async () => {
    render(<ReferenceDatePicker value="2025-02-14" onChange={() => {}} max={TODAY} />);
    const dialog = await openCalendar();
    expect(within(dialog).getByRole('grid')).toHaveAccessibleName('Reference date: February 2025');
    expect(dayButton(dialog, '2025-02-14')).toHaveAttribute('data-state', 'selected');
  });

  it('greys out days after max, so they cannot be picked', async () => {
    const onChange = vi.fn();
    render(<ReferenceDatePicker value="" onChange={onChange} max={TODAY} />);
    const dialog = await openCalendar();
    await userEvent.click(dayButton(dialog, '2026-10-29'));
    expect(onChange).not.toHaveBeenCalled();
    expect(dayButton(dialog, '2026-10-29')).toHaveAttribute('aria-disabled', 'true');
  });

  it('passes unavailable days, highlights and the preview through to the calendar', async () => {
    render(
      <ReferenceDatePicker
        value=""
        onChange={() => {}}
        max={TODAY}
        unavailableReason={(d) => (d === '2025-10-08' ? 'Taken.' : null)}
        highlights={[{ window: { start: '2025-10-04', end: '2025-10-10' }, color: '#0072B2', label: 'Date 1 (2025-10-10)' }]}
        previewWindow={(d) => ({ start: d, end: d })}
        accentColor="#E69F00"
      />,
    );
    expect(screen.getByTestId('reference-date-swatch')).toBeInTheDocument();
    const dialog = await openCalendar();
    await showMonthOf(dialog, '2025-10-08');
    expect(dayButton(dialog, '2025-10-08')).toHaveAccessibleName(/unavailable: Taken\.$/);
    expect(dayButton(dialog, '2025-10-06')).toHaveAttribute('data-highlight', 'Date 1 (2025-10-10)');
    expect(within(dialog).getByTestId('date-calendar-legend')).toHaveTextContent('Hover a day to see the window it covers');
  });

  it('clearing does not also open the calendar', async () => {
    render(<ReferenceDatePicker value="2026-10-20" onChange={() => {}} max={TODAY} />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear reference date' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('marks the field invalid and shows the given error', () => {
    render(<ReferenceDatePicker value="2026-10-29" onChange={() => {}} max={TODAY} error="Cannot be after today (2026-10-28)." />);
    const field = screen.getByRole('textbox', { name: /reference date/i });
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription('Cannot be after today (2026-10-28).');
  });

  it('can be disabled, in which case nothing opens the calendar', async () => {
    render(<ReferenceDatePicker value={TODAY} onChange={() => {}} max={TODAY} disabled />);
    expect(screen.getByRole('textbox', { name: /reference date/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Open calendar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear reference date' })).toBeDisabled();
    await userEvent.click(screen.getByTestId('reference-date'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

/** The popover animates out; wait until its dialog is gone. */
async function waitForNoDialog() {
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

describe('ReferenceDatePicker — custom label and test id', () => {
  it('labels the field and its clear button after the given label, and prefixes the test ids', async () => {
    const onChange = vi.fn();
    render(<ReferenceDatePicker value="2025-10-10" onChange={onChange} max="2026-10-28" label="Date 2" testId="pattern-date-2" />);
    expect(screen.getByRole('textbox', { name: /^date 2/i })).toHaveValue('2025-10-10');
    expect(screen.getByTestId('pattern-date-2-input')).toBeInTheDocument();
    expect(screen.getByTestId('pattern-date-2-calendar')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear date 2' }));
    expect(onChange).toHaveBeenCalledWith('');
    const dialog = await openCalendar('pattern-date-2');
    expect(dialog).toHaveAccessibleName('Choose date 2');
    expect(within(dialog).getByRole('grid')).toHaveAccessibleName('Date 2: October 2025');
  });
});
