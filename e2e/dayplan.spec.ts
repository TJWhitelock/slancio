// Today as a day plan (owner, 16 Dec, option A): the schedule is read, not worked in. Meals, study and workouts open
// their own tab, where they are chosen and ticked, and say "Logged" or "Done" back on Today (today's meals with Tick
// meals open their own sheet on Today since 30 Dec); work is Start work and
// Finish work; the plan's notes open nothing. What lives only on Today (habits, the plan's other blocks) keeps its
// tick. Made-up plan only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, MARK, seed } from './fixture.ts';
import { goTab, logMeal, here, lastWeek } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // Last week's Tuesday at 10:00: a work day with study in the evening.
  await page.clock.setFixedTime(lastWeek(1, 10));
  await seed(page, fixturePlan(lastWeek(0, 12)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const row = (p: Page, text: string | RegExp) => p.locator('ul.timeline > li.row', { hasText: text });

test('Today is a day plan: Start and Finish work, meals and study open their tab, and say Logged once done there', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayplan@example.com');
  // Work: two lines, at its start and its end, opening nothing.
  await expect(row(page, /^\d\d:\d\dStart work/).locator('.at')).toHaveText('09:00');
  await expect(row(page, /^\d\d:\d\dFinish work/).locator('.at')).toHaveText('17:30');
  await expect(row(page, 'Start work').locator('button')).toHaveCount(0);
  await expect(row(page, 'Wake up').locator('button')).toHaveCount(0);
  // Meals: the meal's name only, with no idea, no shuffle and no tick. With Tick meals (fine comb 30 Dec, M2) today's
  // opens its sheet here, with Had it, rather than Diet.
  const bf = row(page, 'Breakfast');
  await expect(bf.locator('.what')).toHaveText('Breakfast');
  await expect(bf.locator('small')).toHaveCount(0);
  await expect(page.locator('ul.timeline').getByRole('button', { name: /^Another idea/ })).toHaveCount(0);
  await expect(page.locator('ul.timeline li.row.meal')).toHaveCount(0);
  await bf.getByRole('button', { name: /^Breakfast/ }).tap();
  await expect(page.locator('#sheet').getByRole('button', { name: 'Had it', exact: true })).toBeVisible();
  await expect(here(page)).toHaveText('Today');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toBeHidden();
  // Study opens the Study tab.
  await goTab(page, 'Today');
  await row(page, /^19:30Study/)
    .getByRole('button')
    .tap();
  await expect(page.locator('#tabs button.t-study')).toHaveAttribute('aria-current', 'page');
  await goTab(page, 'Today');
  // Logged on Diet: Today says so, in place, dimmed.
  await logMeal(page);
  await expect(row(page, 'Breakfast')).toHaveClass(/\bdone\b/);
  await expect(row(page, 'Breakfast').getByRole('button')).toHaveAccessibleName(/Breakfast.*Logged/);
  // A block that lives only on Today keeps its tick.
  await expect(row(page, MARK.block).locator('button.rowbtn[aria-pressed]')).toHaveCount(1);
  await page.context().close();
});

test('the day plan at 320px with large text: every row 48px or more, nothing spills sideways', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayplannarrow@example.com', 320);
  await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.3'));
  const hs = await page
    .locator('ul.timeline > li.row')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.min(...hs)).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // Each row that opens a tab is one button, 44px or more tall.
  const bs = await page
    .locator('ul.timeline > li.row.plan button.rowbtn')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(bs.length).toBeGreaterThan(2);
  expect(Math.min(...bs)).toBeGreaterThanOrEqual(44);
  await page.context().close();
});
