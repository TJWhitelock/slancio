// Weeks of meals from preferences, using one with Undo, and the week's shopping list.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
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
  // Meal ideas are on Eat, under the day's meals; the answers they follow are the meal preferences (Phase I).
  await toTab(page, 'Nutrition');
  await page.locator('#app .topbar').getByRole('button', { name: 'Meal ideas', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Meal ideas' })).toBeVisible();
  await page.getByRole('button', { name: /^Meal preferences/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Meal preferences' })).toBeVisible();
  await page.getByRole('radio', { name: 'Vegetarian' }).click();
  const peanuts = page.getByRole('button', { name: 'Peanuts', exact: true });
  await peanuts.click();
  await expect(peanuts).toHaveAttribute('aria-pressed', 'true');
  // The answers are kept, and a reload stays on the page.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Meal preferences' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Vegetarian' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Peanuts', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Back to/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Meal ideas' })).toBeVisible();
  // Up to three different ready-made weeks (a week that would repeat another isn't shown twice), none with meat, fish
  // or peanuts; the label-check warning is always there.
  // Behind "Ready-made weeks" (14 Dec: This week | Ready-made weeks).
  await page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Ready-made weeks' }).click();
  const weeks = page.locator('section.card', { has: page.getByRole('button', { name: 'Use this week' }) });
  await expect(weeks.first()).toBeVisible();
  expect(await weeks.count()).toBeGreaterThanOrEqual(2);
  for (const w of await weeks.all()) await expect(w).not.toContainText(/chicken|beef|turkey|salmon|tuna|prawn|peanut/i);
  await expect(page.getByText(/always check the label of everything you buy/)).toBeVisible();

  // Use the first week: each day's meal is pinned, so Eat shows today's from it; Undo puts it back.
  // The pins, as the Settings row counts them: Undo must put them back as they were (I-int r1b #9).
  const pins = async (): Promise<string | null> => {
    // Meal preferences is a row of Settings → Nutrition → Diet (14 Dec).
    await page.goto('/#more/diettype');
    const row = page.getByRole('button', { name: /^Meal preferences/ }),
      v = (await row.locator('.val').count()) ? await row.locator('.val').innerText() : null;
    await page.goto('/#food/ideas');
    await expect(weeks.first()).toBeVisible();
    return v;
  };
  const pinsBefore = await pins();
  const first = weeks.first();
  const lunch = (await first.locator('li.row', { hasText: 'Lunch' }).locator('small').innerText()).split(' · ');
  await first.getByRole('button', { name: 'Use this week' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your week of meals is set' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#toast')).toContainText('Put back');
  expect(await pins()).toBe(pinsBefore);
  await weeks.first().getByRole('button', { name: 'Use this week' }).click();
  expect(await pins()).not.toBe(pinsBefore);
  await toTab(page, 'Nutrition');
  await expect(page.locator('section:has(#mp-h)')).toContainText(
    new RegExp(lunch.map((x) => x.replace(/[()]/g, '.')).join('|')),
  );
  // The shopping list: grouped by aisle, and ticks are kept on this phone.
  // From the top bar (13 Dec: the one way in).
  await page.locator('#app .topbar').getByRole('button', { name: 'Shopping list' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeVisible();
  // The next seven days' ideas, grouped by aisle, never meat.
  await expect(page.getByRole('heading', { name: 'Fruit and veg' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/chicken|beef|mince|salmon|tuna|prawn/i);
  const row = page.locator('main li.row').first();
  const name = (await row.innerText()).split('\n')[0] ?? '';
  await row.getByRole('button').first().click();
  // A reload stays on the list, and the tick is still there.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeVisible();
  await expect(page.locator('main li.row', { hasText: name }).first()).toHaveClass(/\bdone\b/);
  await page.context().close();
});
