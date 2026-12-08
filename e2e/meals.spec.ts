// Weeks of meals from preferences, using one with Undo, and the week's shopping list.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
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
  return page;
}

test('pick a vegetarian, peanut-free week, use it, undo it, and shop for it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'mealweek@example.com');
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Meals/ }).click();
  await page.getByRole('button', { name: /^Ideas for your week/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ideas for your week' })).toBeVisible();
  await page.getByRole('radio', { name: 'Vegetarian' }).click();
  const peanuts = page.getByRole('button', { name: 'Peanuts', exact: true });
  await peanuts.click();
  await expect(peanuts).toHaveAttribute('aria-pressed', 'true');
  // Up to three different weeks (a week that would repeat another isn't shown twice), none with meat, fish or
  // peanuts; the label-check warning is always there.
  const weeks = page.locator('section.card', { has: page.getByRole('button', { name: 'Use this week' }) });
  await expect(weeks.first()).toBeVisible();
  expect(await weeks.count()).toBeGreaterThanOrEqual(2);
  for (const w of await weeks.all()) await expect(w).not.toContainText(/chicken|beef|turkey|salmon|tuna|prawn|peanut/i);
  await expect(page.getByText(/always check the label of everything you buy/)).toBeVisible();
  // The answers are kept.
  await page.reload();
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Meals/ }).click();
  await page.getByRole('button', { name: /^Ideas for your week/ }).click();
  await expect(page.getByRole('radio', { name: 'Vegetarian' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Peanuts', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Use the first week: Eat shows its meals; Undo puts the old ones back.
  const first = weeks.first();
  const lunch = (await first.locator('li.row', { hasText: 'Lunch' }).locator('small').innerText()).split(' · ');
  await first.getByRole('button', { name: 'Use this week' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your week of meals is set' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.click('#tabs button:has-text("Eat")');
  await expect(page.locator('#mp-h').locator('..')).not.toContainText(lunch[0] ?? 'x');
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Meals/ }).click();
  await page.getByRole('button', { name: /^Ideas for your week/ }).click();
  await weeks.first().getByRole('button', { name: 'Use this week' }).click();
  await page.click('#tabs button:has-text("Eat")');
  await expect(page.locator('#mp-h').locator('..')).toContainText(
    new RegExp(lunch.map((x) => x.replace(/[()]/g, '.')).join('|')),
  );

  // The shopping list: grouped by aisle, and ticks are kept on this phone.
  await page.getByRole('button', { name: 'Shopping list for this week' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fruit and veg' })).toBeVisible();
  const row = page.locator('main li.row').first();
  const name = (await row.innerText()).split('\n')[0] ?? '';
  await row.getByRole('button').first().click();
  await page.reload();
  await page.click('#tabs button:has-text("Eat")');
  await page.getByRole('button', { name: 'Shopping list for this week' }).click();
  await expect(page.locator('main li.row', { hasText: name }).first()).toHaveClass(/\bdone\b/);
  await page.context().close();
});
