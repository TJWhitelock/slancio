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
  await page.click('#tabs button:has-text("Diet")');
  return page;
}

test('Eat shows protein this week and all five of today’s bars', { tag: '@smoke' }, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const week = page.getByRole('region', { name: 'Protein this week' });
  await expect(week).toBeVisible();
  expect(await week.locator('.pweek li').count()).toBe(7);
  // A week with nothing logged yet shows a faint example and one line (Phase G); otherwise how it is going.
  await expect(week.locator('.sample').or(week.locator('.pwline'))).toBeVisible();
  if (await week.locator('.pwline').count())
    await expect(week).toContainText(/On target \d+ of \d+ days?|\d+(\.\d)? g so far today/);
  else await expect(week).toContainText('Each day’s protein shows here as you log it.');
  // Protein and calories in the hero, carbs, fat and fibre as tiles on request: all five, each with its bar.
  const hero = page.getByRole('region', { name: 'Protein today' });
  await expect(hero).toContainText('Protein today');
  await expect(hero).toContainText(/\d+ of \d+ kcal/);
  await expect(hero.locator('.herobar')).toBeVisible();
  await page.getByRole('button', { name: 'Show carbs, fat and fibre' }).click();
  for (const l of ['Carbs', 'Fat', 'Fibre'])
    await expect(page.locator('#app dl.figs dt').getByText(l, { exact: true })).toBeVisible();
  await page.context().close();
});

test('meals are a list of ideas with a round tick: logging the idea counts, a shuffle never logs', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const plan = page.getByRole('region', { name: 'Meals today' });
  const row = plan.locator('ul.meals li.row').first(),
    rowBtn = row.locator('button.rowbtn'),
    sheet = page.locator('#sheet');
  // Start from a meal not yet had, even if an earlier run stopped part-way.
  if (await row.evaluate((li) => li.classList.contains('done'))) {
    await rowBtn.click();
    await sheet.getByRole('button', { name: 'Not had after all' }).click();
  }
  // Each row names its meal, says it isn't logged yet, and has an idea; its button is named by its meal for screen
  // readers (I-int r1b #9).
  await expect(row.locator('.what')).toHaveText(/^(Breakfast|Lunch|Snack|Dinner) · not logged yet$/);
  await expect(rowBtn).toHaveAccessibleName(/^(Breakfast|Lunch|Snack|Dinner)/);
  await expect(row).toContainText('Idea: ');
  const protein = page.getByRole('region', { name: 'Protein today' }).getByRole('heading', { level: 2 });
  const before = await protein.innerText();
  // A shuffle changes the idea and logs nothing.
  const idea = (await row.locator('small').innerText()).trim();
  await row.getByRole('button', { name: /^Another idea for / }).click();
  await expect(row.locator('small')).not.toHaveText(idea);
  // The new idea is read out to screen readers (I-int r1a #4).
  await expect(row.getByRole('status')).toHaveText(/^Idea: \S/);
  // On another day nothing is read out until a shuffle there (I-int r2 #7). Diet shows today only (Phase L1), so
  // another day's meals are on Today: a day to come when the week has one, as it has ideas too.
  await expect(page.locator('.daynav')).toHaveCount(0);
  await page.click('#tabs button:has-text("Today")');
  const strip = page.locator('.daynav'),
    other = strip.locator((await strip.locator('.dayb.fut').count()) ? '.dayb.fut' : '.dayb:not(.tdy)').first();
  await other.click();
  await expect(other).toHaveAttribute('aria-current', 'true');
  for (const st of await page.locator('ul.timeline [role="status"]').all()) await expect(st).toHaveText('');
  await page.click('#tabs button:has-text("Diet")');
  await expect(row).not.toHaveClass(/\bdone\b/);
  await expect(protein).toHaveText(before);
  // "I had the idea" logs it: the row is ticked (a round tick) and today's protein moves.
  const shown = (await row.locator('small').innerText()).replace(/^Idea: /, '').split(' · ')[0] ?? '';
  await rowBtn.click();
  await sheet.getByRole('button', { name: /^I had the idea/ }).click();
  await expect(row).toHaveClass(/\bdone\b/);
  await expect(row.locator('.what')).toHaveText(shown);
  const tick = row.locator('.tick');
  const size = await tick.evaluate((t) => ({ w: (t as HTMLElement).offsetWidth, r: getComputedStyle(t).borderRadius }));
  expect(size).toEqual({ w: 24, r: '50%' });
  await expect(protein).not.toHaveText(before);
  await expect(page.getByRole('region', { name: 'Protein this week' }).locator('.sample')).toHaveCount(0);
  // Undo takes it off again; so does "Not had after all".
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(row).not.toHaveClass(/\bdone\b/);
  await page.context().close();
});
