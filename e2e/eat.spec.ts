// Eat: protein through the week and today's hero. The meals (aims per meal, 22 Dec) are in aims.spec.ts.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { goTab } from './shell.ts';
import { fixturePlan, seed } from './fixture.ts';

const USER = 'eat@example.com';

async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      // Track macros meal by meal (18 Dec): Tick it's done shows no macros.
      c.settings.track.food = 'mfp';
      c.settings.macroBy = 'meal';
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await goTab(page, 'Nutrition');
  return page;
}

test('Eat shows this week as a dot a day, and protein, calories and the macros in the hero', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const week = page.getByRole('region', { name: 'This week' });
  await expect(week).toBeVisible();
  expect(await week.locator('.pdots li').count()).toBe(7);
  // The week as it is, never a made-up example (combined review, 14 Dec): how it is going, in one line.
  await expect(week.locator('.sample')).toHaveCount(0);
  await expect(week.locator('.pwline')).toHaveText(
    /On target \d+ of \d+ days?|\d+(\.\d)? g so far today|Nothing logged yet this week/,
  );
  // Protein in the hero with its bar, and calories with carbs, fat and fibre on one line (combined review, 14 Dec).
  const hero = page.getByRole('region', { name: 'Protein today' });
  await expect(hero).toContainText('Protein today');
  await expect(hero).toContainText(/[\d,]+ of [\d,]+ kcal/);
  await expect(hero.locator('.herobar')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show carbs, fat and fibre' })).toHaveCount(0);
  await page.context().close();
});
