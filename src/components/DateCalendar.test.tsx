import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import DateCalendar, { type DateCalendarProps } from './DateCalendar.tsx';

const MAX = '2026-10-28';

function renderCalendar(props: Partial<DateCalendarProps> = {}) {
  const onSelect = vi.fn();
  render(<DateCalendar value="" onSelect={onSelect} max={MAX} label="Reference date" {...props} />);
  return { onSelect };
}

const day = (date: string) => screen.getByRole('button', { name: new RegExp(`^${date},`) });
const grid = () => screen.getByRole('grid');

describe('DateCalendar', () => {
  it('opens on the month of the max date when nothing is picked, Monday first, six weeks', () => {
    renderCalendar();
    expect(grid()).toHaveAccessibleName('Reference date: October 2026');
    expect(within(grid()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
    expect(within(grid()).getAllByRole('gridcell')).toHaveLength(42);
    expect(screen.getByRole('combobox', { name: 'Month' })).toHaveValue('10');
    expect(screen.getByRole('combobox', { name: 'Year' })).toHaveValue('2026');
    expect(day('2026-10-28')).toHaveAccessibleName('2026-10-28, Wednesday');
  });

  it('opens on the month of the picked date and marks it selected', () => {
    renderCalendar({ value: '2025-10-10' });
    expect(grid()).toHaveAccessibleName('Reference date: October 2025');
    expect(day('2025-10-10')).toHaveAttribute('data-state', 'selected');
    expect(day('2025-10-10')).toHaveAccessibleName('2025-10-10, Friday, selected');
    expect(day('2025-10-10').closest('[role="gridcell"]')).toHaveAttribute('aria-selected', 'true');
  });

  it('picks an available day', async () => {
    const { onSelect } = renderCalendar();
    await userEvent.click(day('2026-10-20'));
    expect(onSelect).toHaveBeenCalledWith('2026-10-20');
  });

  it('greys out the days after max, saying why, and ignores clicks on them', async () => {
    const { onSelect } = renderCalendar();
    const future = day('2026-10-29');
    expect(future).toHaveAttribute('aria-disabled', 'true');
    expect(future).toHaveAttribute('data-state', 'unavailable');
    expect(future).toHaveAccessibleName(/unavailable: After 2026-10-28/);
    expect(future).toHaveAttribute('title', 'After 2026-10-28, the latest date available.');
    await userEvent.click(future);
    expect(onSelect).not.toHaveBeenCalled();
    expect(day('2026-10-28')).toHaveAttribute('data-state', 'available');
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
  });

  it('greys out whatever unavailableReason rules out, with that reason', async () => {
    const unavailableReason = (date: string) => (date.endsWith('-13') ? 'Unlucky.' : null);
    const { onSelect } = renderCalendar({ value: '2025-06-02', unavailableReason });
    expect(day('2025-06-13')).toHaveAttribute('aria-disabled', 'true');
    expect(day('2025-06-13')).toHaveAccessibleName('2025-06-13, Friday — unavailable: Unlucky.');
    await userEvent.click(day('2025-06-13'));
    expect(onSelect).not.toHaveBeenCalled();
    expect(day('2025-06-12')).not.toHaveAttribute('aria-disabled');
  });

  it('moves between months with the arrows and jumps with the month / year selectors', async () => {
    renderCalendar({ value: '2025-10-10' });
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(grid()).toHaveAccessibleName('Reference date: September 2025');
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(grid()).toHaveAccessibleName('Reference date: November 2025');

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Year' }), '2021');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Month' }), '3');
    expect(grid()).toHaveAccessibleName('Reference date: March 2021');
    expect(day('2021-03-15')).toBeInTheDocument();
  });

  it('offers the thirty years up to max', () => {
    renderCalendar();
    const years = within(screen.getByRole('combobox', { name: 'Year' })).getAllByRole('option').map((o) => o.textContent);
    expect(years[0]).toBe('2026');
    expect(years[years.length - 1]).toBe('1996');
  });

  it('is keyboard operable: arrows, PageUp/PageDown across months, Enter to pick', async () => {
    const { onSelect } = renderCalendar({ value: '2025-10-31' });
    expect(day('2025-10-31')).toHaveFocus();
    expect(day('2025-10-31')).toHaveAttribute('tabindex', '0');
    expect(day('2025-10-30')).toHaveAttribute('tabindex', '-1');

    await userEvent.keyboard('{ArrowRight}');
    expect(grid()).toHaveAccessibleName('Reference date: November 2025');
    expect(day('2025-11-01')).toHaveFocus();

    await userEvent.keyboard('{ArrowUp}');
    expect(day('2025-10-25')).toHaveFocus();
    await userEvent.keyboard('{PageUp}');
    expect(grid()).toHaveAccessibleName('Reference date: September 2025');
    expect(day('2025-09-25')).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(day('2025-09-22')).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('2025-09-22');
  });

  it('shades highlighted spans and names them on the day, with a legend', () => {
    renderCalendar({
      value: '2025-10-24',
      highlights: [{ window: { start: '2025-10-04', end: '2025-10-10' }, color: '#0072B2', label: 'Date 1 (2025-10-10)' }],
    });
    expect(day('2025-10-07')).toHaveAttribute('data-highlight', 'Date 1 (2025-10-10)');
    expect(day('2025-10-07')).toHaveAccessibleName('2025-10-07, Tuesday, in the window of Date 1 (2025-10-10)');
    expect(day('2025-10-11')).not.toHaveAttribute('data-highlight');
    const legend = screen.getByTestId('date-calendar-legend');
    expect(legend).toHaveTextContent('Window of Date 1 (2025-10-10)');
    expect(legend).toHaveTextContent('Would overlap it — unavailable');
  });

  it('previews the window of the hovered day, and clears it on leaving the grid', async () => {
    const previewWindow = (date: string) => ({ start: date.replace(/-\d\d$/, '-01'), end: date });
    renderCalendar({ previewWindow });
    expect(screen.getByTestId('date-calendar-legend')).toHaveTextContent('Hover a day to see the window it covers');

    fireEvent.mouseEnter(day('2026-10-05'));
    const previewed = screen.getAllByRole('button').filter((b) => b.hasAttribute('data-preview'));
    expect(previewed.map((b) => b.getAttribute('data-date'))).toEqual([
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
      '2026-10-05',
    ]);
    fireEvent.mouseLeave(grid());
    expect(screen.getAllByRole('button').filter((b) => b.hasAttribute('data-preview'))).toHaveLength(0);
  });

  it('shows no legend without highlights or preview', () => {
    renderCalendar();
    expect(screen.queryByTestId('date-calendar-legend')).not.toBeInTheDocument();
  });
});
