// Phase 11b: UK dates from a calendar that works by tap and by keyboard (Redesign C: as a step in a sheet), times in
// the phone's own time box, one segmented control for single choices, and keyboard focus that stays put when the day
// changes.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { addToToday, openSettings, toTab } from './shell.ts';
import { pickDate, pickTime, spoken, timeField } from './pick.ts';

const USER = 'pick@example.com';

async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill(
      'textarea[aria-label="Profile text"]',
      fixtureProfile(undefined, (c) => {
        // Track macros meal by meal (18 Dec): Tick it's done shows no macros.
        c.settings.track.food = 'mfp';
        c.settings.macroBy = 'meal';
      }),
    );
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

test('a time is two wheels: tapped or turned by keyboard, read out, cancelled and cleared', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toTab(page, 'Today');
  await addToToday(page);
  await expect(timeField(page, 'Start', 'Not set')).toBeVisible();
  await pickTime(page, 'Start', '18:30');
  await expect(timeField(page, 'Start', '18:30')).toBeVisible();
  // The keyboard: each wheel is a spin button, read out as its value. Up and Down by one, Home and End to the ends.
  await timeField(page, 'Start', '18:30').click();
  const hours = page.getByRole('spinbutton', { name: 'Hours', exact: true }),
    minutes = page.getByRole('spinbutton', { name: 'Minutes', exact: true });
  await expect(hours).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(hours).toHaveAttribute('aria-valuetext', '17');
  await page.keyboard.press('End');
  await expect(hours).toHaveAttribute('aria-valuetext', '23');
  await minutes.focus();
  await page.keyboard.press('Home');
  await expect(minutes).toHaveAttribute('aria-valuetext', '00');
  // 44px rows, and the wheels fit a 320px screen.
  const row = await minutes.locator('[data-v="05"]').boundingBox();
  expect(row?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.locator('#sheet').getByRole('button', { name: 'Set', exact: true }).click();
  await expect(timeField(page, 'Start', '23:00')).toBeVisible();
  // An optional time is cleared from its picker.
  await timeField(page, 'Start', '23:00').click();
  await page.locator('#sheet').getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(timeField(page, 'Start', 'Not set')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Add to your day' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.context().close();
});

test('a date is picked from a Monday-first calendar, by tapping and by keyboard', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await openSettings(page);
  // The exam is on Study's Plans and exams (Targets and dates went on 14 Dec).
  await page.getByRole('button', { name: /^Study/ }).click();
  // The exam is edited in its sheet; its date opens there as a second step.
  await page
    .locator('#app')
    .getByRole('button', { name: /^(Exam |Add an exam)/ })
    .first()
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
  // The food by week's macro choice, on Trends since 14 Dec (it was on Nutrition). Something logged first, so Trends
  // has charts.
  await toTab(page, 'Nutrition');
  await page.getByRole('button', { name: '+20 g protein' }).click();
  await page.goto('/#you/trends');
  const show = page.getByRole('radiogroup', { name: 'Macro' });
  const first = show.getByRole('radio').first(),
    mid = show.getByRole('radio').nth(1),
    last = show.getByRole('radio').last();
  // Five on Trends: protein is among them there (Nutrition's own week of dots is on its tab).
  await expect(show.getByRole('radio')).toHaveCount(5);
  await expect(show.getByRole('radio', { name: 'Protein' })).toHaveCount(1);
  await expect(first).toHaveAttribute('aria-checked', 'true');
  await expect(last).toHaveAttribute('aria-checked', 'false');
  // The choice is set apart by its weight as well as its thumb (the thumb alone is under 3:1 on the track).
  expect(await first.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600');
  expect(await last.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('400');
  // Only the chosen option is in the tab order; arrows move the choice, End and Home go to the ends.
  await expect(first).toHaveAttribute('tabindex', '0');
  await expect(last).toHaveAttribute('tabindex', '-1');
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await expect(mid).toHaveAttribute('aria-checked', 'true');
  await expect(mid).toBeFocused();
  await page.keyboard.press('Home');
  await expect(first).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('End');
  await expect(last).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Home');
  await expect(first).toHaveAttribute('aria-checked', 'true');
  await expect(first).toBeFocused();
  // In a single row, Down means "next", as in any radio group.
  await page.keyboard.press('ArrowDown');
  await expect(mid).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(first).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('End');
  await expect(last).toHaveAttribute('aria-checked', 'true');
  await last.click();
  await expect(last).toHaveAttribute('aria-checked', 'true'); // choosing it again keeps it chosen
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
  // The week arrows at the strip's ends keep the focus too.
  const next = strip.getByRole('button', { name: 'Next week' }),
    last = strip.getByRole('button', { name: 'Last week' });
  await last.focus();
  await page.keyboard.press('Enter');
  await expect(last).toBeFocused();
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(next).toBeFocused();
  // Exercise is about today (Phase L1): it has no strip.
  await toTab(page, 'Exercise');
  await expect(page.locator('.daynav')).toHaveCount(0);
  await page.context().close();
});
