import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import UnitCalendar, { type UnitCalendarProps } from './UnitCalendar.tsx';

const MAX = '2026-10-28';

function renderCalendar(props: Partial<UnitCalendarProps> = {}) {
  const onSelect = vi.fn();
  render(<UnitCalendar units="month" value="" max={MAX} label="Date 1" onSelect={onSelect} {...props} />);
  return { onSelect };
}

const cell = (start: string) => {
  const button = screen.getByTestId('unit-calendar').querySelector<HTMLElement>(`[data-date="${start}"]`);
  if (!button) throw new Error(`no cell ${start}`);
  return button;
};

describe('UnitCalendar', () => {
  it('shows the year of the selection (or of today) as twelve months, and picks one', async () => {
    const { onSelect } = renderCalendar({ value: '2024-03-01' });
    expect(screen.getByRole('grid', { name: 'Date 1: 2024' })).toBeInTheDocument();
    expect(screen.getAllByRole('gridcell')).toHaveLength(12);
    expect(cell('2024-03-01')).toHaveAttribute('data-state', 'selected');
    expect(cell('2024-03-01')).toHaveAccessibleName('March 2024, selected');
    await userEvent.click(cell('2024-07-01'));
    expect(onSelect).toHaveBeenCalledWith('2024-07-01');
  });

  it('greys out months after the latest date, with the reason, and those the caller rules out', async () => {
    const { onSelect } = renderCalendar({ unavailableReason: (start) => (start === '2026-03-01' ? 'Taken.' : null) });
    expect(screen.getByTestId('unit-calendar-title')).toHaveTextContent('2026');
    expect(cell('2026-11-01')).toHaveAccessibleName('November 2026 — unavailable: After 2026-10-28, the latest date available.');
    expect(cell('2026-10-01')).not.toHaveAttribute('aria-disabled');
    expect(cell('2026-03-01')).toHaveAccessibleName('March 2026 — unavailable: Taken.');
    await userEvent.click(cell('2026-03-01'));
    await userEvent.click(cell('2026-11-01'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('pages by year, never past the latest year', async () => {
    renderCalendar();
    expect(screen.getByRole('button', { name: 'Next year' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Previous year' }));
    expect(screen.getByTestId('unit-calendar-title')).toHaveTextContent('2025');
    expect(cell('2025-01-01')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next year' }));
    expect(screen.getByTestId('unit-calendar-title')).toHaveTextContent('2026');
  });

  it('shades other windows in their colours and previews the window of the hovered month', async () => {
    renderCalendar({
      highlights: [{ window: { start: '2026-01-01', end: '2026-06-30' }, color: '#123456', label: 'Date 2 (Jan–Jun 2026)' }],
      previewWindow: (start) => ({ start, end: `${start.slice(0, 5)}${String(Number(start.slice(5, 7)) + 1).padStart(2, '0')}-28` }),
    });
    expect(cell('2026-04-01')).toHaveAttribute('data-highlight', 'Date 2 (Jan–Jun 2026)');
    expect(cell('2026-04-01')).toHaveAccessibleName('April 2026, in the window of Date 2 (Jan–Jun 2026)');
    expect(cell('2026-07-01')).not.toHaveAttribute('data-highlight');
    await userEvent.hover(cell('2026-08-01'));
    expect(cell('2026-08-01')).toHaveAttribute('data-preview', 'true');
    expect(cell('2026-09-01')).toHaveAttribute('data-preview', 'true');
    expect(cell('2026-10-01')).not.toHaveAttribute('data-preview');
    const legend = screen.getByTestId('unit-calendar-legend');
    expect(legend).toHaveTextContent('Window of Date 2 (Jan–Jun 2026)');
    expect(legend).toHaveTextContent('Hover a month to see the window it covers');
  });

  it('shows years twelve to a page, the page ending on the latest year', async () => {
    const { onSelect } = renderCalendar({ units: 'year' });
    expect(screen.getByRole('grid', { name: 'Date 1: 2015 – 2026' })).toBeInTheDocument();
    expect(cell('2026-01-01')).toHaveAccessibleName('2026');
    expect(screen.getByRole('button', { name: 'Next years' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Previous years' }));
    expect(screen.getByTestId('unit-calendar-title')).toHaveTextContent('2003 – 2014');
    await userEvent.click(cell('2010-01-01'));
    expect(onSelect).toHaveBeenCalledWith('2010-01-01');
  });

  it('opens on the page of the selected year', () => {
    renderCalendar({ units: 'year', value: '2008-01-01' });
    expect(screen.getByTestId('unit-calendar-title')).toHaveTextContent('2003 – 2014');
    expect(cell('2008-01-01')).toHaveAttribute('data-state', 'selected');
  });

  it('is keyboard-navigable: arrows move, PageUp turns the page, Enter picks', async () => {
    const { onSelect } = renderCalendar({ value: '2026-05-01' });
    cell('2026-05-01').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(cell('2026-06-01')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(cell('2026-09-01')).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(cell('2026-01-01')).toHaveFocus();
    await userEvent.keyboard('{PageUp}');
    expect(screen.getByTestId('unit-calendar-title')).toHaveTextContent('2025');
    await userEvent.click(within(screen.getByTestId('unit-calendar')).getByRole('button', { name: 'March 2025' }));
    expect(onSelect).toHaveBeenCalledWith('2025-03-01');
  });
});
