import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Drives a {@link ReferenceDatePicker}'s calendar the way a user does: open it, jump to the month
 * with the Year / Month selectors, click the day. Day buttons are named "YYYY-MM-DD, Weekday…".
 */

/** Opens the calendar of the picker with `pickerTestId` and returns its dialog. */
export async function openCalendar(pickerTestId = 'reference-date'): Promise<HTMLElement> {
  await userEvent.click(within(screen.getByTestId(pickerTestId)).getByRole('button', { name: 'Open calendar' }));
  return screen.findByRole('dialog');
}

/** Shows the month of `date` in an open calendar. */
export async function showMonthOf(dialog: HTMLElement, date: string): Promise<void> {
  await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Year' }), String(Number(date.slice(0, 4))));
  await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Month' }), String(Number(date.slice(5, 7))));
}

/** The button of `date` in an open calendar whose month is showing. */
export function dayButton(dialog: HTMLElement, date: string): HTMLElement {
  return within(dialog).getByRole('button', { name: new RegExp(`^${date},`) });
}

/** Picks `date` in the picker with `pickerTestId`: open, navigate, click. */
export async function pickDate(date: string, pickerTestId = 'reference-date'): Promise<void> {
  const dialog = await openCalendar(pickerTestId);
  await showMonthOf(dialog, date);
  await userEvent.click(dayButton(dialog, date));
}

/* ---- The unit calendars of the Patterns view (see `UnitCalendar`) ---- */

/** The button of the month starting on `start` (`YYYY-MM-01`) or the year starting on `start` (`YYYY-01-01`) in an open unit calendar. */
export function unitButton(dialog: HTMLElement, start: string): HTMLElement {
  const button = dialog.querySelector<HTMLElement>(`[data-date="${start}"]`);
  if (!button) throw new Error(`No unit starting ${start} on this page of the calendar.`);
  return button;
}

/** Turns the pages of an open unit calendar until the unit starting on `start` is shown. */
export async function showUnitOf(dialog: HTMLElement, start: string): Promise<void> {
  for (let i = 0; i < 40 && !dialog.querySelector(`[data-date="${start}"]`); i++) {
    const shown = dialog.querySelector<HTMLElement>('[data-date]')?.dataset.date ?? '';
    const direction = start < shown ? /^Previous/ : /^Next/;
    await userEvent.click(within(dialog).getByRole('button', { name: direction }));
  }
}

/** Picks the month or year starting on `start` in the picker with `pickerTestId`: open, page, click. */
export async function pickUnit(start: string, pickerTestId: string): Promise<void> {
  const dialog = await openCalendar(pickerTestId);
  await showUnitOf(dialog, start);
  await userEvent.click(unitButton(dialog, start));
}
