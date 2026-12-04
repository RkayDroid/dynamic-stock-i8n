import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { dayButton, openCalendar, showMonthOf, unitButton } from '../test/calendar.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import PatternDatePicker, { NOT_MONDAY_REASON, WEEKEND_REASON } from './PatternDatePicker.tsx';

const TODAY = '2026-10-28';

function renderPicker(period: PerformancePeriod, value = '') {
  const onChange = vi.fn();
  render(<PatternDatePicker period={period} value={value} onChange={onChange} today={TODAY} label="Date 1" testId="pick" />);
  return { onChange };
}

const field = () => screen.getByRole('textbox', { name: /^date 1/i });

describe('PatternDatePicker', () => {
  it('Day: a day calendar that refuses weekends', async () => {
    const { onChange } = renderPicker('DAY');
    const dialog = await openCalendar('pick');
    await showMonthOf(dialog, '2025-10-10');
    expect(dayButton(dialog, '2025-10-11')).toHaveAccessibleName(new RegExp(WEEKEND_REASON));
    await userEvent.click(dayButton(dialog, '2025-10-10'));
    expect(onChange).toHaveBeenCalledWith('2025-10-10');
  });

  it('Week: a day calendar offering Mondays only, reading back as a week', async () => {
    const { onChange } = renderPicker('WEEK', '2025-10-06');
    expect(field()).toHaveValue('Week of 2025-10-06');
    const dialog = await openCalendar('pick');
    expect(dayButton(dialog, '2025-10-07')).toHaveAccessibleName(new RegExp(NOT_MONDAY_REASON));
    expect(dayButton(dialog, '2025-10-06')).toHaveAttribute('data-state', 'selected');
    await userEvent.click(dayButton(dialog, '2025-10-13'));
    expect(onChange).toHaveBeenCalledWith('2025-10-13');
  });

  it.each([
    ['MONTH', '2025-10-01', 'Oct 2025', 'month'],
    ['HALF_YEAR', '2025-08-01', 'Aug 2025–Jan 2026', 'month'],
    ['YEAR', '2025-01-01', '2025', 'year'],
    ['FIVE_YEAR', '2020-01-01', '2020–2024', 'year'],
  ] as const)('%s: a grid of %ss, reading back as "%s"', async (period, value, text, units) => {
    renderPicker(period, value);
    expect(field()).toHaveValue(text);
    const dialog = await openCalendar('pick');
    expect(within(dialog).getByTestId('unit-calendar')).toHaveAttribute('data-units', units);
    expect(unitButton(dialog, value)).toHaveAttribute('data-state', 'selected');
  });

  it('previews the whole unit — six months for Six Months — when hovering a start', async () => {
    renderPicker('HALF_YEAR');
    const dialog = await openCalendar('pick');
    await userEvent.hover(unitButton(dialog, '2026-01-01'));
    expect(unitButton(dialog, '2026-06-01')).toHaveAttribute('data-preview', 'true');
    expect(unitButton(dialog, '2026-07-01')).not.toHaveAttribute('data-preview');
  });

  it('clears', async () => {
    const { onChange } = renderPicker('YEAR', '2025-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Clear date 1' }));
    expect(onChange).toHaveBeenCalledWith('');
  });
});
