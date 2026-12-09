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
  // Progress opens on the week; the charts are under Trends.
  await page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Trends' }).click();
  return page;
}

test('Progress: range, summary, and each section', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // A brand-new account sees a faint example of what will appear, then the charts once something is logged.
  const fresh = page.getByRole('heading', { name: 'Nothing to chart yet' });
  await expect(fresh).toBeVisible();
  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  await page.locator('#sheet').getByLabel('Weight in kg').fill('67.5');
  await page.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  const range = page.getByRole('radiogroup', { name: 'Time range' }).getByRole('radio');
  expect((await range.allInnerTexts()).map((x) => x.trim())).toEqual(['Month', '3 months', 'All']);
  await expect(page.locator('.summary')).toBeVisible();
  for (const h of ['Weight trend', 'Waist and hips', 'Lifts', 'Days on plan'])
    await expect(page.getByRole('heading', { name: h, level: 2, exact: true })).toBeVisible();
  // Days on plan: one square per day, each with words for screen readers, and a count.
  const grid = page.getByRole('list', { name: 'Each day' });
  const n = await grid.getByRole('listitem').count();
  expect(n).toBeGreaterThan(0);
  await expect(grid.getByRole('listitem').last()).toContainText(/today|on plan|not on plan|nothing planned/);
  await expect(page.getByRole('region', { name: 'Days on plan' })).toContainText(
    /\d+ of \d+ days?|Nothing to count yet/,
  );
  // The hero leads with this week's days on plan, not a streak (Phase G: it was a tile).
  await expect(page.getByRole('region', { name: 'This week', exact: true })).toContainText(/\d+ of \d+ days on plan/);
  await expect(page.locator('#app dl.figs dt', { hasText: /^Streak/ })).toHaveCount(0);
  await expect(page.locator('.chart svg[aria-label="Weight trend"]')).toBeVisible();
  await page.context().close();
});
