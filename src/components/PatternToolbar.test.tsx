import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { dayButton, openCalendar, pickDate, pickUnit, showMonthOf, showUnitOf, unitButton } from '../test/calendar.ts';
import type { PerformancePeriod } from '../types/performance.ts';
import { NOT_MONDAY_REASON, WEEKEND_REASON } from './PatternDatePicker.tsx';
import { PATTERN_COLORS } from './patternColors.ts';
import PatternToolbar, { type PatternToolbarProps } from './PatternToolbar.tsx';

const TODAY = '2026-10-28'; // a Wednesday

function Harness(props: Partial<PatternToolbarProps> & { initialDates?: string[]; initialPeriod?: PerformancePeriod }) {
  const { initialDates = ['', '', '', ''], initialPeriod = 'WEEK', ...rest } = props;
  const [dates, setDates] = useState(initialDates);
  const [period, setPeriod] = useState<PerformancePeriod>(initialPeriod);
  return (
    <PatternToolbar
      dates={dates}
      onDateChange={(i, value) => setDates((prev) => prev.map((d, j) => (j === i ? value : d)))}
      maxDate={TODAY}
      period={period}
      onPeriodChange={setPeriod}
      onAction={vi.fn()}
      {...rest}
    />
  );
}

const slotId = (slot: number) => `pattern-date-${slot}`;
const field = (slot: number) => screen.getByRole('textbox', { name: new RegExp(`^date ${slot}`, 'i') });
const button = () => screen.getByRole('button', { name: 'Find patterns' });

/** Opens a slot's day calendar on the month of `date`. */
async function dayCalendarOf(slot: number, date: string) {
  const dialog = await openCalendar(slotId(slot));
  await showMonthOf(dialog, date);
  return dialog;
}

/** Opens a slot's month / year calendar on the page holding `start`. */
async function unitCalendarOf(slot: number, start: string) {
  const dialog = await openCalendar(slotId(slot));
  await showUnitOf(dialog, start);
  return dialog;
}

describe('PatternToolbar', () => {
  it('offers four date pickers, each with its line colour, the period radios and a disabled Find patterns button', () => {
    render(<Harness />);
    const toolbar = screen.getByTestId('pattern-toolbar');
    expect(within(toolbar).getAllByRole('textbox')).toHaveLength(4);
    for (const slot of [1, 2, 3, 4]) {
      expect(within(toolbar).getByTestId(slotId(slot))).toBeInTheDocument();
      expect(field(slot)).toHaveValue('');
      expect(screen.getByTestId(`${slotId(slot)}-swatch`)).toHaveAttribute('data-color', PATTERN_COLORS[slot - 1]);
    }
    expect(within(toolbar).getByTestId('period-selector')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Week' })).toBeChecked();
    expect(button()).toBeDisabled();
    expect(screen.queryByTestId('pattern-dates-problem')).not.toBeInTheDocument();
  });

  describe('Day: any weekday up to today', () => {
    it('picks a weekday and shows it as the date', async () => {
      const onAction = vi.fn();
      render(<Harness initialPeriod="DAY" onAction={onAction} />);
      await pickDate('2025-10-10', slotId(2));
      expect(field(2)).toHaveValue('2025-10-10');
      expect(button()).toBeEnabled();
      await userEvent.click(button());
      expect(onAction).toHaveBeenCalledTimes(1);
    });

    it('greys out weekends, days after today and the other slots\' days, each with its reason', async () => {
      render(<Harness initialPeriod="DAY" initialDates={['2025-10-10', '', '', '']} />);
      const dialog = await dayCalendarOf(2, '2025-10-10');
      expect(dayButton(dialog, '2025-10-11')).toHaveAccessibleName(new RegExp(`unavailable: ${WEEKEND_REASON}$`));
      expect(dayButton(dialog, '2025-10-12')).toHaveAttribute('aria-disabled', 'true');
      expect(dayButton(dialog, '2025-10-10')).toHaveAccessibleName(/unavailable: Its Day window would overlap Date 1 \(2025-10-10\)\.$/);
      for (const date of ['2025-10-09', '2025-10-13']) expect(dayButton(dialog, date)).not.toHaveAttribute('aria-disabled');
      await showMonthOf(dialog, TODAY);
      expect(dayButton(dialog, TODAY)).not.toHaveAttribute('aria-disabled');
      expect(dayButton(dialog, '2026-10-29')).toHaveAttribute('aria-disabled', 'true');
    });
  });

  describe('Week: Mondays only', () => {
    it('offers only Mondays, previews Monday to Friday, and reads the pick as a week', async () => {
      render(<Harness />);
      const dialog = await dayCalendarOf(1, '2025-10-06');
      for (const date of ['2025-10-07', '2025-10-08', '2025-10-10', '2025-10-11']) {
        expect(dayButton(dialog, date)).toHaveAccessibleName(new RegExp(`unavailable: ${NOT_MONDAY_REASON}$`));
      }
      await userEvent.hover(dayButton(dialog, '2025-10-06'));
      expect(dayButton(dialog, '2025-10-10')).toHaveAttribute('data-preview', 'true');
      expect(dayButton(dialog, '2025-10-11')).not.toHaveAttribute('data-preview');
      await userEvent.click(dayButton(dialog, '2025-10-06'));
      expect(field(1)).toHaveValue('Week of 2025-10-06');
      expect(button()).toBeEnabled();
    });

    it('allows the current week, which runs up to today', async () => {
      render(<Harness />);
      const dialog = await dayCalendarOf(1, TODAY);
      expect(dayButton(dialog, '2026-10-26')).not.toHaveAttribute('aria-disabled'); // this Monday
      expect(dayButton(dialog, '2026-11-02')).toHaveAttribute('aria-disabled', 'true'); // next Monday
    });

    it("greys out another slot's week and shades it in that slot's colour; neighbouring weeks stay free", async () => {
      render(<Harness initialDates={['2025-10-06', '', '', '']} />);
      const dialog = await dayCalendarOf(3, '2025-10-06');
      expect(dayButton(dialog, '2025-10-06')).toHaveAccessibleName(/unavailable: Its Week window would overlap Date 1 \(Week of 2025-10-06\)\.$/);
      expect(dayButton(dialog, '2025-10-08')).toHaveAttribute('data-highlight', 'Date 1 (Week of 2025-10-06)');
      expect(dayButton(dialog, '2025-09-29')).not.toHaveAttribute('aria-disabled');
      expect(dayButton(dialog, '2025-10-13')).not.toHaveAttribute('aria-disabled');
      expect(within(dialog).getByTestId('date-calendar-legend')).toHaveTextContent('Window of Date 1 (Week of 2025-10-06)');
      // Clicking a greyed day picks nothing.
      await userEvent.click(dayButton(dialog, '2025-10-06'));
      expect(screen.getByRole('dialog', { name: 'Choose date 3' })).toBeInTheDocument();
    });
  });

  describe('Month and Six Months: a year of months', () => {
    it('picks a month from the grid and reads it back', async () => {
      render(<Harness initialPeriod="MONTH" />);
      const dialog = await openCalendar(slotId(1));
      expect(within(dialog).getByTestId('unit-calendar')).toHaveAttribute('data-units', 'month');
      expect(within(dialog).getByTestId('unit-calendar-title')).toHaveTextContent('2026');
      expect(unitButton(dialog, '2026-11-01')).toHaveAttribute('aria-disabled', 'true'); // after today
      expect(unitButton(dialog, '2026-10-01')).not.toHaveAttribute('aria-disabled'); // this month, to date
      await userEvent.click(within(dialog).getByRole('button', { name: 'Previous year' }));
      expect(within(dialog).getByTestId('unit-calendar-title')).toHaveTextContent('2025');
      await userEvent.click(unitButton(dialog, '2025-10-01'));
      expect(field(1)).toHaveValue('Oct 2025');
      expect(button()).toBeEnabled();
    });

    it('for Six Months, picks the start month, previews the six and blocks overlapping starts', async () => {
      render(<Harness initialPeriod="HALF_YEAR" initialDates={['2025-01-01', '', '', '']} />);
      const dialog = await unitCalendarOf(2, '2025-01-01');
      // Jan–Jun 2025 is taken: any start from Aug 2024 to Jun 2025 would reach into it.
      expect(unitButton(dialog, '2025-03-01')).toHaveAccessibleName(/unavailable: Its Six Months window would overlap Date 1 \(Jan–Jun 2025\)\.$/);
      expect(unitButton(dialog, '2025-06-01')).toHaveAttribute('aria-disabled', 'true');
      expect(unitButton(dialog, '2025-07-01')).not.toHaveAttribute('aria-disabled');
      expect(unitButton(dialog, '2025-04-01')).toHaveAttribute('data-highlight', 'Date 1 (Jan–Jun 2025)');
      await userEvent.hover(unitButton(dialog, '2025-07-01'));
      expect(unitButton(dialog, '2025-12-01')).toHaveAttribute('data-preview', 'true');
      await userEvent.click(unitButton(dialog, '2025-07-01'));
      expect(field(2)).toHaveValue('Jul–Dec 2025');
      expect(button()).toBeEnabled();
    });
  });

  describe('Year and 5 Years: a page of years', () => {
    it('picks a year, the page ending on this year', async () => {
      render(<Harness initialPeriod="YEAR" />);
      const dialog = await openCalendar(slotId(1));
      expect(within(dialog).getByTestId('unit-calendar')).toHaveAttribute('data-units', 'year');
      expect(within(dialog).getByTestId('unit-calendar-title')).toHaveTextContent('2015 – 2026');
      expect(unitButton(dialog, '2026-01-01')).not.toHaveAttribute('aria-disabled'); // this year, to date
      expect(within(dialog).getByRole('button', { name: 'Next years' })).toBeDisabled();
      await userEvent.click(unitButton(dialog, '2024-01-01'));
      expect(field(1)).toHaveValue('2024');
    });

    it('for 5 Years, picks the first year and blocks starts whose five years would overlap', async () => {
      render(<Harness initialPeriod="FIVE_YEAR" initialDates={['2020-01-01', '', '', '']} />);
      const dialog = await unitCalendarOf(2, '2015-01-01');
      expect(unitButton(dialog, '2016-01-01')).toHaveAttribute('aria-disabled', 'true'); // 2016–2020 reaches 2020
      expect(unitButton(dialog, '2015-01-01')).not.toHaveAttribute('aria-disabled');
      expect(unitButton(dialog, '2024-01-01')).toHaveAttribute('aria-disabled', 'true'); // inside 2020–2024
      expect(unitButton(dialog, '2025-01-01')).not.toHaveAttribute('aria-disabled');
      await userEvent.click(unitButton(dialog, '2015-01-01'));
      expect(field(2)).toHaveValue('2015–2019');
      expect(button()).toBeEnabled();
    });
  });

  it("does not grey out a slot's own pick in its own calendar", async () => {
    render(<Harness initialDates={['2025-10-06', '', '', '']} />);
    const dialog = await dayCalendarOf(1, '2025-10-06');
    expect(dayButton(dialog, '2025-10-06')).toHaveAttribute('data-state', 'selected');
    expect(within(dialog).queryByText(/Window of/)).not.toBeInTheDocument();
  });

  it('flags a pick that is not a unit of the period on its own picker, and blocks the button', () => {
    render(<Harness initialDates={['2025-10-06', '2025-10-10', '', '']} />);
    expect(button()).toBeDisabled();
    expect(within(screen.getByTestId(slotId(2))).getByText('Pick a week by its Monday.')).toBeInTheDocument();
    expect(screen.queryByTestId('pattern-dates-problem')).not.toBeInTheDocument();
  });

  it('flags a future pick on its own picker and blocks the button', () => {
    render(<Harness initialDates={['2025-10-06', '2030-01-05', '', '']} />);
    expect(button()).toBeDisabled();
    expect(within(screen.getByTestId(slotId(2))).getByText('Cannot be after today (2026-10-28).')).toBeInTheDocument();
  });

  it('explains an overlap between slots beneath the pickers and blocks the button; clearing a pick lifts it', async () => {
    render(<Harness initialPeriod="HALF_YEAR" initialDates={['2025-01-01', '2025-04-01', '', '']} />);
    expect(button()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Jan–Jun 2025 and Apr–Sep 2025 overlap: both Six Months windows cover 2025-04-01 – 2025-06-30.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Clear date 2' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button()).toBeEnabled();
  });

  it('says when the same unit is picked twice', () => {
    render(<Harness initialPeriod="MONTH" initialDates={['2025-10-01', '2025-10-01', '', '']} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Oct 2025 is picked twice.');
  });

  it('is disabled from outside (no symbol) and while loading', () => {
    const { rerender } = render(<Harness initialDates={['2025-10-06', '', '', '']} disabled />);
    expect(button()).toBeDisabled();
    rerender(<Harness initialDates={['2025-10-06', '', '', '']} loading />);
    expect(button()).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Week' })).toBeDisabled();
    expect(field(1)).toBeDisabled();
  });

  it('pickUnit drives a month picker end to end', async () => {
    render(<Harness initialPeriod="MONTH" />);
    await pickUnit('2024-02-01', slotId(3));
    expect(field(3)).toHaveValue('Feb 2024');
  });
});
