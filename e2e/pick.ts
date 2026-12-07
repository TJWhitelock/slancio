// Test helpers for the date and time pickers: they pick the way a person does, by tapping.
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

/** Opens the time field with this label and taps the hour and the minute. */
export async function pickTime(page: Page, label: string, hhmm: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).click();
  const box = page.getByRole('group', { name: `${label}: choose a time` });
  await box
    .getByRole('radiogroup', { name: 'Hour' })
    .getByRole('radio', { name: hhmm.slice(0, 2), exact: true })
    .click();
  await box
    .getByRole('radiogroup', { name: 'Minutes' })
    .getByRole('radio', { name: hhmm.slice(3), exact: true })
    .click();
  await box.getByRole('button', { name: 'Done' }).click();
  await expect(box).toHaveCount(0);
}
