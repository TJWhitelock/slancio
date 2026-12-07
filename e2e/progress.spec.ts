// Progress: the range switch, the summary line, weight with its 7-day average, waist and hips since week 1, lifts with
// trends, and days on plan.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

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
  await page.click('#tabs button:has-text("Progress")');
  return page;
}

test('Progress: range, summary, and each section', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // A brand-new account sees what will appear, then the charts once something is logged.
  const fresh = page.getByRole('heading', { name: 'Your progress starts here' });
  await expect(fresh).toBeVisible();
  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  const w = page.getByLabel(/^Weight on .* in kg$/).first();
  await w.fill('67.5');
  await w.blur();
  await page.click('.seg button:has-text("Charts")');
  const range = page.getByRole('radiogroup', { name: 'Time range' }).getByRole('radio');
  expect((await range.allInnerTexts()).map((x) => x.trim())).toEqual(['Month', '3 months', 'All']);
  await expect(page.locator('.summary')).toBeVisible();
  for (const h of ['Weight trend', 'Waist and hips', 'Lifts', 'Days on plan'])
    await expect(page.getByRole('heading', { name: h, level: 2 })).toBeVisible();
  // Days on plan: one square per day, each with words for screen readers, and a count.
  const grid = page.getByRole('list', { name: 'Each day' });
  const n = await grid.getByRole('listitem').count();
  expect(n).toBeGreaterThan(0);
  await expect(grid.getByRole('listitem').last()).toContainText(/today|on plan|not on plan|nothing planned/);
  await expect(page.locator('.planline')).toContainText(/\d+ of \d+ days?|Nothing to count yet/);
  // The weekly tile leads with days on plan, not a streak.
  await expect(page.locator('.tile', { hasText: 'This week' })).toContainText(/\d+ of \d+ days on plan/);
  await expect(page.locator('.tile', { hasText: /^Streak/ })).toHaveCount(0);
  await expect(page.locator('.chart svg[aria-label="Weight trend"]')).toBeVisible();
  await page.context().close();
});
