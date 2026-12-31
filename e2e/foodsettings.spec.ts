// Food rework PR 2 (owner, 22 Dec 2026): every diet setting on one page, Settings › Your plan › Nutrition. Diet,
// Allergies, Meals a day, Targets, Protein, Worth watching and the Recipes switches; no Meal suggestions, pins or other
// answers that steered only meal ideas; the Nutrition tab has no "Diet and meals" row, and set-up asks no "Meal
// suggestions". Since food rework PR 4, Meal preferences' and Meals' addresses open this page (their pages went; Meal
// ideas, which opened them, went with the cookbook, PR 3). The clock is pinned (a Wednesday at 12:30). Recipes are said to be live by a stand-in for the status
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
  /Meal suggestions|Meal preferences|Pinned favourites|Quick on weekdays|Protein-focused|Breakfast(?! \d)|Budget|Time to cook|Foods to leave out|Ideas for each meal/;

test('Track macros, recipes live: one page with every diet setting, in order; changes kept; nothing that steers nothing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodseta@example.com', { food: 'mfp', live: true });
  await nutrition(page);
  await expect(app(page).getByRole('switch', { name: 'Less salt' })).toBeVisible();
  expect(await headings(page)).toEqual(['Diet', 'Allergies', 'Meals a day', 'Targets', 'Worth watching', 'Recipes']);
  await expect(app(page)).not.toContainText(STEERS_NOTHING);
  await expect(app(page)).not.toContainText('at each meal or snack');
  await expect(app(page).getByRole('button', { name: 'Meals', exact: true })).toHaveCount(0);
  await expect(app(page)).toContainText(
    'Recipes with these are never shown. Ingredients differ between brands: check the label.',
  );
  await expect(app(page)).toContainText('Breakfast 25%, lunch 30%, dinner 35%, 1 snack of 10%');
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
  // The tab's meals follow: eating 3 times a day, no Snack row (eating times, 22 Dec).
  await closeSettings(page);
  await goTab(page, 'Nutrition');
  const meals = page.getByRole('region', { name: 'Meals today' }).locator('li.row.meal');
  await expect(meals.filter({ hasText: 'Breakfast' })).toContainText('Aim 556 kcal');
  await expect(meals).toHaveCount(3);
  await expect(meals.filter({ hasText: 'Snack' })).toHaveCount(0);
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
  // No recipes live and no macros: no Targets, Protein or Recipes; Meals a day all the same (the day's rows follow it).
  await nutrition(page);
  expect(await headings(page)).toEqual(['Diet', 'Allergies', 'Meals a day', 'Worth watching']);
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
  // The diet, nothing picked (29 Dec): not even No limits; Done says so.
  await expect(card.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(card).not.toContainText(/Meal suggestions|Ideas for each meal/);
  // How food is tracked, nothing picked (batch E); the targets and Show calories come with an answer that shows them.
  await expect(
    card.getByRole('radiogroup', { name: 'How you log food' }).getByRole('radio', { checked: true }),
  ).toHaveCount(0);
  await expect(card.getByRole('switch', { name: /^Show calories/ })).toHaveCount(0);
  await card
    .getByRole('radiogroup', { name: 'How you log food' })
    .getByRole('radio', { name: /^Enter the day’s totals/ })
    .click();
  await expect(card.getByRole('switch', { name: /^Show calories/ })).toBeVisible();
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#app')).toContainText('Choose what you eat');
  await expect(card).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/food-settings-5-setup.png' });
  await page.context().close();
});

test('Tick it’s done: the top bar has Recipes, not Meal ideas; Meal preferences’ and Meals’ addresses open Settings › Nutrition', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodsete@example.com', { food: 'meals', live: true });
  const bar = page.locator('#app .topbar'),
    h1 = (t: string) => app(page).locator('.navbar h1', { hasText: t });
  // The cookbook (food rework PR 3): the book icon, Recipes; Meal ideas and the old shopping list went, and with them
  // Meal ideas' Meal suggestions switch. The shopping lists' basket (31 Dec) is the bar's other shortcut.
  await goTab(page, 'Nutrition');
  await expect(bar.getByRole('button')).toHaveCount(2);
  await expect(bar.getByRole('button', { name: 'Shopping lists', exact: true })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Recipes', exact: true })).toBeVisible();
  await bar.getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(h1('Recipes')).toBeVisible();
  // Food rework PR 4: Settings › Nutrition holds the diet and allergies, with no pins or meal options.
  for (const h of ['#more/nutrition']) {
    await page.goto('about:blank');
    await page.goto(`/${h}`);
    await expect(h1('Nutrition'), h).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.hash), h).toBe('#more/nutrition');
    await expect(app(page).getByRole('button', { name: 'Peanuts', exact: true })).toBeVisible();
    await expect(app(page).getByRole('button', { name: /Pin a favourite|Add an option/ })).toHaveCount(0);
    await expect(app(page).getByLabel('Foods to leave out')).toHaveCount(0);
  }
  await page.context().close();
});
