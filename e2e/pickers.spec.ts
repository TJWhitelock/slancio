// Phase 11b: UK dates from a calendar that works by tap and by keyboard (Redesign C: as a step in a sheet), times in
// the phone's own time box, one segmented control for single choices, and keyboard focus that stays put when the day
// changes.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { addToToday, toTab } from './shell.ts';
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

test('a time is the phone’s own time box: typed or turned, by keyboard too, and cleared', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Today');
  await addToToday(page);
  const field = page.getByLabel('Start', { exact: true });
  await expect(field).toHaveAttribute('type', 'time');
  await expect(field).toHaveValue('');
  await pickTime(page, 'Start', '18:30');
  await expect(field).toHaveValue('18:30');
  // The keyboard works it too: up and down change the part in focus (here the hour).
  await field.focus();
  await page.keyboard.press('ArrowUp');
  await expect(field).toHaveValue('19:30');
  // An optional time can be cleared with its own button, which says what it clears.
  await page.getByRole('button', { name: 'Clear Start' }).click();
  await expect(field).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Clear Start' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Add to your day' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.context().close();
});

test('a date is picked from a Monday-first calendar, by tapping and by keyboard', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  // The exam is edited in its sheet; its date opens there as a second step.
  await page
    .locator('#app')
    .getByRole('button', { name: /^Exam,/ })
    .click();
  const field = page.locator('#sheet').getByRole('button', { name: /^Exam date\b/ });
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
  const was = await field.innerText();
  await field.click();
  for (let i = 0; i < 3; i++) await cal.getByRole('button', { name: 'Previous month' }).click();
  const past = cal.locator('.cald button[aria-disabled="true"]');
  expect(await past.count()).toBeGreaterThan(20);
  await past.first().click({ force: true });
  await past.first().focus();
  await page.keyboard.press('Enter');
  await expect(cal).toBeVisible(); // nothing picked, by tap or by keyboard
  // Back on the sheet (the step's Escape), the date is as it was.
  await page.keyboard.press('Escape');
  await expect(field).toHaveText(was);
  await field.click();
  // An exam date can be cleared, from the calendar's header.
  await page.locator('#sheet').getByRole('button', { name: 'Clear' }).click();
  await expect(field).toContainText('Not set');
  await page.context().close();
});

test('single choices are one segmented control, read out as a group of options', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Progress');
  const show = page.getByRole('radiogroup', { name: 'Show' });
  // Week first (it moved here from Today), then Trends (logging the body is a + on the charts now).
  const week = show.getByRole('radio', { name: 'Week' }),
    charts = show.getByRole('radio', { name: 'Trends' });
  await expect(show.getByRole('radio')).toHaveCount(2);
  await expect(week).toHaveAttribute('aria-checked', 'true');
  await expect(charts).toHaveAttribute('aria-checked', 'false');
  // The choice is set apart by its weight as well as its thumb (the thumb alone is under 3:1 on the track).
  expect(await week.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600');
  expect(await charts.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('400');
  // Only the chosen option is in the tab order; arrows move the choice, End and Home go to the ends.
  await expect(week).toHaveAttribute('tabindex', '0');
  await expect(charts).toHaveAttribute('tabindex', '-1');
  await week.focus();
  await page.keyboard.press('ArrowRight');
  await expect(charts).toHaveAttribute('aria-checked', 'true');
  await expect(charts).toBeFocused();
  await page.keyboard.press('Home');
  await expect(week).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('End');
  await expect(charts).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Add a weigh-in' })).toBeVisible();
  await page.keyboard.press('Home');
  await expect(week).toHaveAttribute('aria-checked', 'true');
  await expect(week).toBeFocused();
  // In a single row, Down means "next", as in any radio group.
  await page.keyboard.press('ArrowDown');
  await expect(charts).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(week).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('End');
  await expect(charts).toHaveAttribute('aria-checked', 'true');
  await charts.click();
  await expect(charts).toHaveAttribute('aria-checked', 'true'); // choosing it again keeps it chosen
  await page.context().close();
});

test('keyboard focus stays on the day strip when the day changes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Today');
  const strip = page.locator('.daynav');
  await strip.getByRole('button', { name: 'Next week' }).focus();
  await page.keyboard.press('Enter');
  await expect(strip.getByRole('button', { name: 'Next week' })).toBeFocused();
  await strip.locator('.dayb').nth(2).focus();
  await page.keyboard.press('Enter');
  await expect(strip.locator('.dayb[aria-current="true"]')).toBeFocused();
  await page.getByRole('button', { name: 'Back to today' }).focus();
  await page.keyboard.press('Enter');
  await expect(strip.locator('.dayb.tdy')).toBeFocused();
  // Train has the same strip, and the same focus behaviour.
  await toTab(page, 'Train');
  const next = page.locator('.daynav').getByRole('button', { name: 'Next week' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(next).toBeFocused();
  await page.context().close();
});
