// Food rework PR 2 (owner, 22 Dec 2026): every diet setting on one page, Settings › Your plan › Nutrition. Diet,
// Allergies, Meals a day, Targets, Protein, Worth watching and the Recipes switches; no Meal suggestions, pins or other
// answers that steered only meal ideas; the Nutrition tab has no "Diet and meals" row, and set-up asks no "Meal
// suggestions". Until food rework PR 4, Meal preferences and Meals keep their pages (Meal ideas, which opened them, went
// with the cookbook, PR 3). The clock is pinned (a Wednesday at 12:30). Recipes are said to be live by a stand-in for the status
// call, so no import is needed. Made-up people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { closeSettings, goTab, openSettings } from './shell.ts';

/** Wednesday 16 Dec 2026, 12:30. */
const AT = new Date(2026, 11, 16, 12, 30);
type Food = 'mfp' | 'meals' | 'off';

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { food: Food; live?: boolean; width?: number; dark?: boolean },
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: o.width ?? 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  if (o.live)
    await page.route('**/api/recipes/status', (r) => r.fulfill({ json: { live: true, import_id: 'made-up' } }));
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      c.settings.track.kcal = true;
      c.settings.track.food = o.food;
      // Track macros, meal by meal: each meal shows its aim on the Nutrition tab.
      if (o.food === 'mfp') c.settings.macroBy = 'meal';
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page) => p.locator('#app');
/** Settings › Nutrition, from the Settings hub's row. */
async function nutrition(page: Page): Promise<void> {
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Nutrition/ })
    .click();
  await expect(app(page).locator('.navbar h1', { hasText: 'Nutrition' })).toBeVisible();
}
/** The page's section headings, in order (as written: some are drawn in capitals). */
const headings = (p: Page) => app(p).locator('h2').allTextContents();
/** Every control on the page is 44 px or more each way (a chip's or row's own box), and nothing scrolls sideways. */
async function tapsAndWidth(page: Page): Promise<void> {
  // Measured once the page has slid in (a pushed page starts 24 px to the right).
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const small = await app(page).evaluate((root) =>
    [...root.querySelectorAll('button, [role="radio"], [role="switch"]')]
      .map((b) => ({ t: (b.textContent ?? '').trim().slice(0, 24), r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5))
      .map(({ t, r }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small, 'small targets').toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
}
async function shot(page: Page, name: string): Promise<void> {
  await expect(page.locator('#toast.on')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/food-settings-${name}.png`, fullPage: true });
}
const STEERS_NOTHING =
  /Meal suggestions|Meal preferences|Pinned favourites|Quick on weekdays|Protein-focused|Breakfast|Budget|Time to cook|Foods to leave out|Ideas for each meal/;

test('Track macros, recipes live: one page with every diet setting, in order; changes kept; nothing that steers nothing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodseta@example.com', { food: 'mfp', live: true });
  await nutrition(page);
  await expect(app(page).getByRole('switch', { name: 'Less salt' })).toBeVisible();
  expect(await headings(page)).toEqual([
    'Diet',
    'Allergies',
    'Meals a day',
    'Targets',
    'Protein',
    'Worth watching',
    'Recipes',
  ]);
  await expect(app(page)).not.toContainText(STEERS_NOTHING);
  await expect(app(page)).not.toContainText('at each meal or snack');
  await expect(app(page).getByRole('button', { name: 'Meals', exact: true })).toHaveCount(0);
  await expect(app(page)).toContainText(
    'Recipes with these are never shown. Ingredients differ between brands: check the label.',
  );
  await expect(app(page)).toContainText('4 times adds a snack. Your per-meal aims follow this.');
  await tapsAndWidth(page);
  await shot(page, '1-macros');

  // Peanuts, 3 meals a day and Less salt: kept after a reload.
  await app(page).getByRole('button', { name: 'Peanuts', exact: true }).click();
  const times = app(page).getByRole('radiogroup', { name: 'Meals a day' });
  await times.getByRole('radio', { name: '3 times' }).click();
  await app(page).getByRole('switch', { name: 'Less salt' }).click();
  await page.reload();
  await expect(app(page).getByRole('button', { name: 'Peanuts', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(times.getByRole('radio', { name: '3 times' })).toHaveAttribute('aria-checked', 'true');
  await expect(app(page).getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  // The tab's meals follow: eating 3 times a day, the snack has no aim.
  await closeSettings(page);
  await goTab(page, 'Nutrition');
  const meals = page.getByRole('region', { name: 'Meals today' }).locator('li.row.meal');
  await expect(meals.filter({ hasText: 'Breakfast' })).toContainText('Aim 556 kcal');
  await expect(meals.filter({ hasText: 'Snack' })).not.toContainText('Aim');
  await page.context().close();
});

test('the Nutrition tab ends with no "Diet and meals" row; Tick it’s done shows Diet, Allergies and Worth watching', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodsetb@example.com', { food: 'meals' });
  await goTab(page, 'Nutrition');
  await expect(app(page).getByRole('button', { name: 'Weigh in' })).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Diet and meals' })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/food-settings-3-tab-bottom.png' });
  // No recipes live and no macros: no Meals a day, Targets, Protein or Recipes.
  await nutrition(page);
  expect(await headings(page)).toEqual(['Diet', 'Allergies', 'Worth watching']);
  await expect(app(page)).not.toContainText(STEERS_NOTHING);
  await tapsAndWidth(page);
  await shot(page, '2-tick');
  await page.context().close();
});

test('320 px with 200% text, dark: the page fits, every control 44 px', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodsetc@example.com', {
    food: 'mfp',
    live: true,
    width: 320,
    dark: true,
  });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await nutrition(page);
  await expect(app(page).getByRole('switch', { name: 'Less salt' })).toBeVisible();
  await tapsAndWidth(page);
  await shot(page, '4-narrow');
  await page.context().close();
});

test('set-up’s Nutrition card asks no "Meal suggestions"', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodsetd@example.com', { food: 'off' });
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await page.getByRole('switch', { name: /^Nutrition/ }).click();
  await closeSettings(page);
  await goTab(page, 'Nutrition');
  const card = page.getByRole('region', { name: 'Set up Nutrition' });
  await expect(card.getByRole('radiogroup', { name: 'Diet' })).toBeVisible();
  await expect(card).not.toContainText(/Meal suggestions|Ideas for each meal/);
  await expect(card.getByRole('switch', { name: /^Show calories/ })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/food-settings-5-setup.png' });
  await page.context().close();
});

test('Tick it’s done: the top bar has Recipes, not Meal ideas; Meal preferences and Meals keep their pages', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodsete@example.com', { food: 'meals', live: true });
  const bar = page.locator('#app .topbar'),
    h1 = (t: string) => app(page).locator('.navbar h1', { hasText: t });
  // The cookbook (food rework PR 3): the book icon, Recipes, is the bar's one shortcut; Meal ideas and the shopping
  // list went, and with them Meal ideas' Meal suggestions switch (its stored value is kept).
  await goTab(page, 'Nutrition');
  await expect(bar.getByRole('button')).toHaveCount(1);
  await expect(bar.getByRole('button', { name: 'Recipes', exact: true })).toBeVisible();
  await bar.getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(h1('Recipes')).toBeVisible();
  await page.goto('/#more/mealprefs');

  // Meal preferences: pins and foods to leave out as before; the diet and allergies are one row to Settings › Nutrition.
  await expect(h1('Meal preferences')).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Pin a favourite' })).toBeVisible();
  await expect(app(page).getByLabel('Foods to leave out')).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Peanuts', exact: true })).toHaveCount(0);
  await expect(app(page).getByRole('switch', { name: 'Less salt' })).toHaveCount(0);
  // The new row is 44 px or more (the page's older Breakfast and Budget controls go with it in PR 4).
  const dietRow = app(page).getByRole('button', { name: /^Diet and allergies/ });
  await expect(dietRow).toContainText('Vegetarian');
  expect((await dietRow.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await shot(page, '8-meal-prefs');
  await app(page)
    .getByRole('button', { name: /^Diet and allergies/ })
    .click();
  await expect(h1('Nutrition')).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Peanuts', exact: true })).toBeVisible();
  await page.waitForTimeout(700);
  await app(page).getByRole('button', { name: 'Back to Meal preferences' }).click();
  await expect(h1('Meal preferences')).toBeVisible();
  // Meals: the options for each meal, by its address only until PR 4 removes it.
  await page.goto('/#more/meals');
  await expect(h1('Meals')).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Add an option' })).toBeVisible();
  await page.context().close();
});
