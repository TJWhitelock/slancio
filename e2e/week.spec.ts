// Phase 18, the week: a grid of the days by area with targets, planning a week as busy or away, and the Sunday review.
// Since Phase L1 the week is Week review, a page of You, and planning the week is Plan week, opened from Today's
// "Plan week" (both were on the Progress tab).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toTab, toWeekReview } from './shell.ts';

/** This week's Monday plus `plus` days, at a time. */
function day(plus: number, h: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + plus, h, 0);
}
async function open(browser: Browser, baseURL: string, user: string, at: Date): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('Import a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('the week view: a grid of the days, targets, other weeks, and a day opens from it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'week@example.com', day(2, 20)); // Wednesday evening
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
  // Week review, on You, with no day strip and no tab bar (You is drawn over the tabs). The focus starts on its title.
  await toWeekReview(page);
  // This week: named by its Monday, with no way back to it needed.
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await expect(page.getByRole('button', { name: 'Back to this week' })).toHaveCount(0);
  await expect(page.locator('#tabs')).toHaveCount(0);
  await expect(page.locator('#app .navbar h1')).toBeFocused();
  await expect(page.locator('.daynav')).toHaveCount(0);
  // Planning the week is on Plan week now, not here.
  await expect(page.getByRole('radiogroup', { name: 'Plan the week as' })).toHaveCount(0);
  const grid = page.locator('table.weekgrid');
  await expect(grid.locator('thead th')).toHaveCount(7);
  await expect(grid.getByRole('rowheader')).toHaveText(['Plan', 'Exercise', 'Diet', 'Move', 'Study']);
  // Wednesday's column shows the tick just made, in whichever area it was.
  // (Drawn as a fill since Phase G; the count is read out.)
  await expect(grid.locator('tbody tr td:nth-of-type(3) .sr').filter({ hasText: /^1 of / })).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Targets so far' })).toContainText('Days on plan');
  // Another week, and back.
  await page.locator('.weeknav').getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator('.weeknav h2')).toContainText('Week of');
  await expect(page.locator('.weeknav').getByRole('button', { name: 'Next week' })).toBeFocused(); // focus stays put
  await page.getByRole('button', { name: 'Back to this week' }).click();
  // This week: named by its Monday, with no way back to it needed.
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await expect(page.getByRole('button', { name: 'Back to this week' })).toHaveCount(0);
  // Tapping Friday opens Friday's day, on Today.
  await grid.getByRole('button', { name: /^Fri/ }).click();
  await expect(page.locator('table.weekgrid')).toHaveCount(0);
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toContainText('Fri');
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toBeFocused();
  await page.context().close();
});

test('a week planned as busy has lighter targets, and away makes the days off', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekplan@example.com', day(0, 9));
  const targets = page.getByRole('region', { name: 'Targets so far' }),
    plan = page.getByRole('radiogroup', { name: 'Plan the week as' }),
    planWeek = async (): Promise<void> => {
      await toTab(page, 'Today');
      await page.getByRole('button', { name: 'Plan week', exact: true }).click();
      await expect(page.locator('#app .navbar h1')).toHaveText('Plan week');
    };
  await toWeekReview(page);
  await expect(targets).toContainText(/Workouts\s*0\s*of 3/);
  // "Plan week", by Today's schedule heading, has the choice (Phase L1: it was on Progress's week).
  await planWeek();
  expect(page.url()).toMatch(/#today\/plan$/);
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await plan.getByRole('radio', { name: 'Busy' }).click();
  await expect(page.locator('#toast')).toContainText('busy week');
  await toWeekReview(page);
  await expect(targets).toContainText(/Workouts\s*0\s*of 2/);
  await expect(targets).toContainText(/Study\s*0 min\s*of 2 h 30 min/);
  await planWeek();
  await plan.getByRole('radio', { name: 'Away' }).click();
  await toWeekReview(page);
  await expect(page.locator('table.weekgrid td.off')).toHaveCount(5 * 7); // five areas by seven days
  // Back on Today, the day is now a day off.
  await page.keyboard.press('Escape');
  await expect(page.locator('.todayhero .over')).toHaveText('Day off');
  await expect(page.locator('.todayhero h2')).toHaveText('Holiday');
  // Undo puts the week back as it was: busy, with no days off.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.todayhero .over')).not.toHaveText('Day off');
  await toWeekReview(page);
  await expect(page.locator('table.weekgrid td.off')).toHaveCount(0);
  await planWeek();
  await expect(plan.getByRole('radio', { name: 'Busy' })).toHaveAttribute('aria-checked', 'true');
  await plan.getByRole('radio', { name: 'Normal' }).click();
  await toWeekReview(page);
  await expect(targets).toContainText(/Workouts\s*0\s*of 3/);
  await page.context().close();
});

test('on Sunday evening Today shows how the week went, with a way into next week', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'review@example.com', day(6, 18)); // Sunday, 6pm
  const card = page.getByRole('region', { name: /days on plan/ });
  await expect(card).toContainText('Your week');
  // Phase L1: the way into next week is Plan week, for next week.
  await card.getByRole('button', { name: 'Plan next week' }).click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Plan week');
  await expect(page.locator('#app .navbar h1')).toBeFocused();
  await expect(page.locator('.weeknav h2')).toContainText('Week of');
  await expect(page.getByRole('radiogroup', { name: 'Plan the week as' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Today' }).click();
  // Today is still on today: Plan week's week is its own (L1 r1a #1).
  await expect(page.locator('.daynav').getByRole('button', { name: 'Back to today' })).toHaveCount(0);
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('#yd-h')).toBeFocused();
  await page.context().close();
});

test('on Monday it looks back at last week, once the plan has run a week', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'reviewmon@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(day(0, 9));
  await page.goto('/');
  // A plan that started last Monday.
  const prof = JSON.parse(fixtureProfile());
  const lm = day(-7, 12);
  prof.docs.cfg.data.settings.start = `${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, '0')}-${String(lm.getDate()).padStart(2, '0')}`;
  await page.getByText('Import a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(prof));
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  const card = page.getByRole('region', { name: /days on plan/ });
  await expect(card).toContainText('Last week');
  await expect(card).toContainText(/0 of 7 days on plan/);
  await ctx.close();
});
