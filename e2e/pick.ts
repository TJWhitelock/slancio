// Test helpers for the date and time fields. Dates are picked the way a person does, by tapping the calendar (a step
// in a sheet, or just below its field on a set-up page). Times are typed into the phone's own time box.
import { expect, type Page } from '@playwright/test';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "Monday 7 December 2026", as the calendar reads each day out. */
export function spoken(iso: string): string {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  return `${DAYS[dt.getDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** Opens the date field with this label, goes to the right month and taps the day. */
export async function pickDate(page: Page, label: string, iso: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${label}\\b`) }).click();
  const cal = page.getByRole('group', { name: `${label}: choose a date` });
  await expect(cal).toBeVisible();
  const [y = 0, m = 1] = iso.split('-').map(Number);
  const want = y * 12 + m - 1;
  for (let i = 0; i < 40; i++) {
    const [mn = '', yr = '0'] = (await cal.locator('.calh b').innerText()).split(' ');
    const at = Number(yr) * 12 + MONTHS.indexOf(mn);
    if (at === want) break;
    await cal.getByRole('button', { name: at < want ? 'Next month' : 'Previous month' }).click();
  }
  await cal.getByRole('button', { name: spoken(iso) }).click();
  await expect(cal).toHaveCount(0);
}

/** On Settings → Study (Plans and exams, 14 Dec): sets the first exam's date in the Exam sheet (the calendar is a step
 *  in it), or adds one, and saves. */
export async function setExamDate(page: Page, iso: string): Promise<void> {
  const app = page.locator('#app'),
    exam = app.getByRole('button', { name: /^Exam / }).first();
  await ((await exam.count()) ? exam : app.getByRole('button', { name: /^Add an exam/ }).first()).click();
  await pickDate(page, 'Exam date', iso);
  await page.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
}

/** Types "HH:MM" into the time box with this label (the phone's own; a person turns its wheel). */
export async function pickTime(page: Page, label: string, hhmm: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true });
  await expect(box).toHaveAttribute('type', 'time');
  await box.fill(hhmm);
  await expect(box).toHaveValue(hhmm);
  // Done with it: a time saved as it changes (a reminder) is saved on leaving the box.
  await box.blur();
}
