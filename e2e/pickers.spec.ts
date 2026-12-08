// Phase 11b: UK date and time pickers that work by tap and by keyboard, one segmented control for single choices,
// and keyboard focus that stays put when the day changes.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { pickDate, pickTime, spoken } from './pick.ts';

const USER = 'pick@example.com';

async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
    await expect
      .poll(async () =>
        ((await (await page.request.get('/__db')).json()) as { user: string; name: string }[]).some(
          (r) => r.user === USER && r.name === 'cfg',
        ),
      )
      .toBe(true);
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const isoIn = (page: Page, days: number): Promise<string> =>
  page.evaluate((n) => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, days);

test('a time is picked by tapping, by keyboard, and cleared', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  await page.getByRole('button', { name: 'Add something to today' }).click();
  const field = page.getByRole('button', { name: /^Start \(optional\)/ });
  await expect(field).toContainText('Not set');
  // Tapping: 24-hour hours and 5-minute steps.
  await pickTime(page, 'Start (optional)', '18:30');
  await expect(field).toContainText('18:30');
  // Keyboard: arrows move the chosen hour; Escape closes and returns to the field.
  await field.click();
  const box = page.getByRole('group', { name: 'Start (optional): choose a time' });
  const hours = box.getByRole('radiogroup', { name: 'Hour' });
  await expect(hours.getByRole('radio', { name: '18', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(hours.getByRole('radio', { name: '18', exact: true })).toHaveAttribute('tabindex', '0');
  await expect(hours.getByRole('radio', { name: '07', exact: true })).toHaveAttribute('tabindex', '-1');
  await hours.getByRole('radio', { name: '18', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(hours.getByRole('radio', { name: '19', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(hours.getByRole('radio', { name: '19', exact: true })).toBeFocused();
  // Down in a grid of hours goes to the same column in the next row.
  await page.keyboard.press('ArrowUp');
  await expect(hours.getByRole('radio', { name: '13', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(hours.getByRole('radio', { name: '19', exact: true })).toHaveAttribute('aria-checked', 'true');
  // Pressing Home at the first hour, then tapping a minute, leaves focus on the minute (nothing pulls it back).
  await page.keyboard.press('Home');
  await expect(hours.getByRole('radio', { name: '00', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  const mins = box.getByRole('radiogroup', { name: 'Minutes' });
  await mins.getByRole('radio', { name: '45', exact: true }).click();
  await expect(mins.getByRole('radio', { name: '45', exact: true })).toBeFocused();
  await hours.getByRole('radio', { name: '19', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toContainText('19:45');
  // Escape on the field itself, with its panel open, closes the panel and not the whole sheet.
  await field.click();
  await expect(box).toBeVisible();
  await field.focus();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Add to your day' })).toBeVisible();
  // Only one panel is open at a time: opening End closes Start.
  await field.click();
  await page.getByRole('button', { name: /^End \(optional\)/ }).click();
  await expect(box).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'End (optional): choose a time' })).toBeVisible();
  // A minute picked first goes with the current hour, not a made-up one.
  const hourNow = await page.evaluate(() => String(new Date().getHours()).padStart(2, '0'));
  await page
    .getByRole('group', { name: 'End (optional): choose a time' })
    .getByRole('radio', { name: '15', exact: true })
    .last()
    .click();
  await expect(page.getByRole('button', { name: /^End \(optional\)/ })).toContainText(`${hourNow}:15`);
  await page.keyboard.press('Escape');
  // An optional time can be cleared.
  await field.click();
  await box.getByRole('button', { name: 'Clear' }).click();
  await expect(field).toContainText('Not set');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.context().close();
});

test('a date is picked from a Monday-first calendar, by tapping and by keyboard', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  const field = page.getByRole('button', { name: /^Exam date\b/ });
  const target = await isoIn(page, 40);
  await pickDate(page, 'Exam date', target);
  const [y = 0, m = 1, d = 1] = target.split('-').map(Number);
  const short = new Date(y, m - 1, d, 12).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  await expect(field).toContainText(`${short.replace('Sept', 'Sep')} ${y}`);

  // The calendar opens on the chosen month, starts on Monday, and the chosen day is the one to tab to.
  await field.click();
  const cal = page.getByRole('group', { name: 'Exam date: choose a date' });
  await expect(cal.locator('.calw span').first()).toHaveText('Mo');
  const chosen = cal.getByRole('button', { name: `${spoken(target)}, chosen` });
  await expect(chosen).toHaveClass(/\bon\b/);
  await expect(chosen).toHaveAttribute('tabindex', '0');
  // Arrows move between days; Enter picks.
  await chosen.focus();
  await page.keyboard.press('ArrowDown');
  const week = await isoIn(page, 47);
  await expect(cal.getByRole('button', { name: spoken(week) })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cal).toHaveCount(0);
  await expect(field).toBeFocused();
  // Page Down goes to the same day next month, and the calendar follows.
  await field.click();
  const title = cal.locator('.calh b');
  const before = await title.innerText();
  await cal.getByRole('button', { name: new RegExp(`^${spoken(week)}`) }).focus();
  await page.keyboard.press('PageDown');
  await expect(title).not.toHaveText(before);
  await expect(cal.locator('.cald button:focus')).toHaveCount(1);
  await page.keyboard.press('PageUp');
  await expect(title).toHaveText(before);
  await page.keyboard.press('Escape');

  // Days before today can't be picked for an exam.
  await field.click();
  for (let i = 0; i < 3; i++) await cal.getByRole('button', { name: 'Previous month' }).click();
  const past = cal.locator('.cald button[aria-disabled="true"]');
  expect(await past.count()).toBeGreaterThan(20);
  const was = await field.innerText();
  await past.first().click({ force: true });
  await past.first().focus();
  await page.keyboard.press('Enter');
  await expect(cal).toBeVisible(); // nothing picked, by tap or by keyboard
  await expect(field).toHaveText(was);
  // An exam date can be cleared.
  await cal.getByRole('button', { name: 'Clear' }).click();
  await expect(field).toContainText('Not set');
  await page.context().close();
});

test('single choices are one segmented control, read out as a group of options', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Progress")');
  const show = page.getByRole('radiogroup', { name: 'Show' });
  const charts = show.getByRole('radio', { name: 'Charts' }),
    body = show.getByRole('radio', { name: 'Log body' });
  await expect(charts).toHaveAttribute('aria-checked', 'true');
  await expect(body).toHaveAttribute('aria-checked', 'false');
  // Only the chosen option is in the tab order; arrows move the choice, End and Home go to the ends.
  await expect(charts).toHaveAttribute('tabindex', '0');
  await expect(body).toHaveAttribute('tabindex', '-1');
  await charts.focus();
  await page.keyboard.press('ArrowRight');
  await expect(body).toHaveAttribute('aria-checked', 'true');
  await expect(body).toBeFocused();
  await expect(page.getByRole('button', { name: 'Add a weigh-in' }).or(page.getByLabel(/^Weight on/))).toBeVisible();
  await page.keyboard.press('Home');
  await expect(charts).toHaveAttribute('aria-checked', 'true');
  await expect(charts).toBeFocused();
  // In a single row, Down means "next", as in any radio group.
  await page.keyboard.press('ArrowDown');
  await expect(body).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(charts).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('End');
  await expect(body).toHaveAttribute('aria-checked', 'true');
  await body.click();
  await expect(body).toHaveAttribute('aria-checked', 'true'); // choosing it again keeps it chosen
  await page.context().close();
});

test('keyboard focus stays on the day strip when the day changes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  const strip = page.locator('.daynav');
  await strip.getByRole('button', { name: 'Next week' }).focus();
  await page.keyboard.press('Enter');
  await expect(strip.getByRole('button', { name: 'Next week' })).toBeFocused();
  await strip.locator('.dayb').nth(2).focus();
  await page.keyboard.press('Enter');
  await expect(strip.locator('.dayb[aria-current="date"]')).toBeFocused();
  await page.getByRole('button', { name: 'Back to today' }).focus();
  await page.keyboard.press('Enter');
  await expect(strip.locator('.dayb.tdy')).toBeFocused();
  // Train has the same strip, and the same focus behaviour.
  await page.click('#tabs button:has-text("Train")');
  const next = page.locator('.daynav').getByRole('button', { name: 'Next week' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(next).toBeFocused();
  await page.context().close();
});
