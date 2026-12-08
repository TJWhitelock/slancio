// Eat: protein through the week, today's five bars, meals as a list with the same round tick as Today, and a menu.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const USER = 'eat@example.com';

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
  await page.click('#tabs button:has-text("Eat")');
  return page;
}

test('Eat shows protein this week and all five of today’s bars', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const week = page.getByRole('region', { name: 'Protein this week' });
  await expect(week).toBeVisible();
  expect(await week.locator('.pweek li').count()).toBe(7);
  await expect(week).toContainText(/On target \d+ of \d+ days?|\d+(\.\d)? g so far today|Nothing logged yet this week/);
  const today = page.getByRole('region', { name: 'Today’s totals' });
  await today.getByRole('button', { name: 'Show carbs, fat and fibre' }).click();
  for (const l of ['Protein', 'Calories', 'Carbs', 'Fat', 'Fibre'])
    await expect(today.getByText(l, { exact: true })).toBeVisible();
  await page.context().close();
});

test('meals are a list with a round tick and a menu', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const plan = page.getByRole('region', { name: 'Your plan today' });
  const had = plan.locator('ul.meals li.row > button.rowbtn').first();
  // Start from a meal not yet had, even if an earlier run stopped part-way.
  if ((await had.getAttribute('aria-pressed')) === 'true') await had.click();
  await expect(had).toHaveAttribute('aria-pressed', 'false');
  // Each tick names its meal for screen readers.
  await expect(had).toHaveAccessibleName(/^(Breakfast|Lunch|Snack|Dinner)/);
  const protein = page.locator('.macro[data-k="p"] .v');
  const before = await protein.innerText();
  await had.click();
  await expect(had).toHaveAttribute('aria-pressed', 'true');
  const tick = had.locator('.tick');
  const size = await tick.evaluate((t) => ({ w: (t as HTMLElement).offsetWidth, r: getComputedStyle(t).borderRadius }));
  expect(size).toEqual({ w: 24, r: '50%' });
  // Today's protein bar changes once a meal is had, and the week line mentions today.
  await expect(protein).not.toHaveText(before);
  await expect(page.getByRole('region', { name: 'Protein this week' })).not.toContainText('Nothing logged yet');
  // The menu keeps "I had something else" and swapping.
  await plan
    .getByRole('button', { name: /^Change / })
    .first()
    .click();
  await expect(page.locator('#sheet')).toContainText('I had something else');
  await page.keyboard.press('Escape');
  await had.click(); // put it back
  await expect(had).toHaveAttribute('aria-pressed', 'false');
  await page.context().close();
});
