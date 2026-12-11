// Progress, spread over You and the area tabs since Phase L1: Trends (a page of You) has the range switch, the summary
// line, weight with its 7-day average, waist and hips since week 1, and days on plan; the lifts with their trends are
// on Exercise.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { openYou, toTab, toTrends } from './shell.ts';

const USER = 'progress@example.com';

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
  }
  await expect(page.locator('#tabs')).toBeVisible();
  await toTrends(page);
  return page;
}

test('Trends: range, summary, and each section; the lifts on Exercise', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // A brand-new account sees a faint example of what will appear, then the charts once something is logged.
  const fresh = page.getByRole('heading', { name: 'Nothing to chart yet' });
  await expect(fresh).toBeVisible();
  // The weigh-in is on You, under Body.
  await openYou(page);
  await expect(page.getByRole('region', { name: 'Body' })).toContainText('No weigh-ins in 4 weeks');
  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  await page.locator('#sheet').getByLabel('Weight in kg').fill('67.5');
  await page.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'Body' })).toContainText('67.5 kg');
  await page
    .locator('#app')
    .getByRole('button', { name: /^Trends/ })
    .click();
  const range = page.getByRole('radiogroup', { name: 'Time range' }).getByRole('radio');
  expect((await range.allInnerTexts()).map((x) => x.trim())).toEqual(['Month', '3 months', 'All']);
  await expect(page.locator('.summary')).toBeVisible();
  for (const h of ['Weight trend', 'Waist and hips', 'Days on plan'])
    await expect(page.getByRole('heading', { name: h, level: 2, exact: true })).toBeVisible();
  // Days on plan: one square per day, each with words for screen readers, and a count.
  const grid = page.getByRole('list', { name: 'Each day' });
  const n = await grid.getByRole('listitem').count();
  expect(n).toBeGreaterThan(0);
  await expect(grid.getByRole('listitem').last()).toContainText(/today|on plan|not on plan|nothing planned/);
  await expect(page.getByRole('region', { name: 'Days on plan' })).toContainText(
    /\d+ of \d+ days?|Nothing to count yet/,
  );
  await expect(page.locator('#app dl.figs dt', { hasText: /^Streak/ })).toHaveCount(0);
  await expect(page.locator('.chart svg[aria-label="Weight trend"]')).toBeVisible();
  // The lifts moved to Exercise (Phase L1); the week's days on plan are on You's Week review row.
  await expect(page.getByRole('heading', { name: 'Lifts', level: 2, exact: true })).toHaveCount(0);
  await toTab(page, 'Exercise');
  await expect(page.getByRole('heading', { name: 'Lifts', level: 2, exact: true })).toBeVisible();
  await openYou(page);
  await expect(page.getByRole('button', { name: /^Week review/ })).toHaveText(/^Week review\s*\d+ of \d+ days?$/);
  await page.context().close();
});
