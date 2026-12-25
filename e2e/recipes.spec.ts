// Recipes, part 3 (P4, 21 Dec): the Nutrition tab's book icon, "Recipes", only once an import is live (the cookbook,
// food rework PR 3, 22 Dec), the Recipes list sized for your portion, its Filters sheet, and its states (loading,
// nothing matches, diet and allergies leaving out most, a figure not known, offline); the Recipes switches and Meals a
// day (Settings › Nutrition since 22 Dec); the recipe page and Log it (in place of Add to a day) in Track macros (per
// meal, and Daily total adding to today's totals) and Tick it's done; the book icon offline after a reload; a recipe added to a day before PR 3 still opening from its meal; moderate recipes (food rework PR 9) listed only with Moderate protein on, the only snacks then. The clock is pinned (a Wednesday
// at 12:30). The recipes are the made-up export
// (test/recipes/export), loaded through the real import script (scripts/recipe-import.ts) into the local server's
// throwaway database. Made-up people and recipes only.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { main } from '../scripts/recipe-import.ts';
import { fixturePlan, seed } from './fixture.ts';
import { said } from './shell.ts';

test.use({ actionTimeout: 15_000 });

const EXPORT = join(import.meta.dirname, '..', 'test', 'recipes', 'export', 'made-up-export.json');
// The made-up settings the import script checks the form of (as in test/server/recipe-import.test.ts).
const ENV = {
  CLOUDFLARE_API_TOKEN: 'made-up-token-for-the-test',
  CLOUDFLARE_ACCOUNT_ID: 'ab'.repeat(16),
  SLANCIO_D1_ID: '66666666-7777-8888-9999-000000000000',
};
/** Wednesday 16 Dec 2026, 12:30. */
const AT = new Date(2026, 11, 16, 12, 30);
const ROW = /^\d+ min · \d+ kcal · \d+ g protein$/;
/** How many of the made-up export's eight high-protein dinners this test's person is offered (its moderate dinner is
 *  listed only with Moderate protein on). */
const DINNERS = 7;

/** The import script, sending its statements to the local server's stand-in for Cloudflare's D1 API. */
async function importRecipes(baseURL: string): Promise<void> {
  const out: string[] = [];
  // The kitchen's food table's hash, made up as in the import's own tests.
  const dir = mkdtempSync(join(tmpdir(), 'recipes-e2e-')),
    file = join(dir, 'export.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(EXPORT, 'utf8')), cofid_sha256: 'ab'.repeat(32) }));
  const toLocal = ((_url: string, init?: RequestInit) => fetch(`${baseURL}__d1`, init)) as typeof fetch;
  try {
    const code = await main([file], ENV, { log: (s) => out.push(s), error: (s) => out.push(s) }, toLocal);
    expect(code, out.join('\n')).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
async function sql(baseURL: string, q: string): Promise<void> {
  await fetch(`${baseURL}__d1`, { method: 'POST', body: JSON.stringify({ sql: q }) });
}

interface Who {
  user: string;
  width?: number;
  dark?: boolean;
  tweak?: Parameters<typeof fixturePlan>[1];
}
async function open(browser: Browser, baseURL: string, w: Who): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w.width ?? 390, height: 844 },
    colorScheme: w.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: w.user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  // This test's person, straight to the test server as the other specs do.
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.track.kcal = true;
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      c.settings.diet = 'any';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
      w.tweak?.(c);
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const book = (page: Page) => page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true });
/** The Nutrition tab's book icon, then the Recipes list. */
async function toRecipes(page: Page): Promise<void> {
  await page.goto('/#diet');
  await book(page).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
}
const sheet = (page: Page) => page.locator('#sheet');
async function filters(page: Page, set: (s: ReturnType<typeof sheet>) => Promise<void>): Promise<void> {
  await page.getByRole('button', { name: /^Filters( · \d+)?$/ }).click();
  const s = sheet(page);
  await expect(s.getByRole('heading', { name: 'Filters' })).toBeVisible();
  await set(s);
  const show = s.getByRole('button', { name: /^Show \d+$/ });
  await expect(show).toBeVisible();
  await show.click();
  await expect(sheet(page)).toHaveCount(0);
}
const rows = (page: Page) => page.locator('.rclist > li');
/** The meal on the Recipes page (from a list, Back to it first), then its All tile: the meal's whole list (the Recipes
 *  page, 25 Dec). */
async function pickMeal(page: Page, name: string): Promise<void> {
  if (!(await page.locator('#app .rcmeal').count()))
    await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name }).click();
  await expect(page.locator('#rc-kind')).toHaveText(`What kind of ${name.toLowerCase()}?`);
  await page.locator('#app .rctiles .rctile').first().click();
  await expect(page.locator('#app .navbar h1')).toHaveText(/^All /);
  // Once the list has slid in.
  await page.waitForFunction(() => !document.querySelector('#app')?.getAnimations().length);
}
/** The search, from the Recipes page's magnifier (from a list, Back to the page first). */
async function toSearch(page: Page): Promise<ReturnType<Page['getByRole']>> {
  if (!(await page.locator('#app .rcmeal').count()))
    await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' }).click();
  return page.getByRole('searchbox', { name: 'Search recipes' });
}
/** What recipes add to Settings › Nutrition (one page since 22 Dec): Meals a day and the Recipes switches. */
const MP_NEW = '#app :is(.sgroup:has(#nu-times), .sgroup:has(#nu-recipes))';
/** Every button on screen (or in the sheet) is at least 44 px tall and wide, and nothing scrolls sideways. */
async function tapsAndWidth(page: Page, where: string): Promise<void> {
  const small = await page.evaluate((sel) => {
    const roots = [...document.querySelectorAll(sel)];
    return roots
      .flatMap((root) => [...root.querySelectorAll('button, [role="switch"], input')])
      .filter((b) => {
        const r = b.getBoundingClientRect(),
          // 36 to look at, 44 to tap: a chip's or segment's tap area reaches past it (its ::after).
          a = getComputedStyle(b, '::after'),
          px = (v: string): number => (v.endsWith('px') ? Number.parseFloat(v) : 0),
          reach = a.content !== 'none' && a.position === 'absolute' ? -px(a.top) - px(a.bottom) : 0;
        return r.width > 0 && r.height > 0 && (r.height + Math.max(0, reach) < 43.5 || r.width < 43.5);
      })
      .map(
        (b) =>
          `${(b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 30)} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`,
      );
  }, where);
  expect(small, `small targets in ${where}`).toEqual([]);
  // No label spills out of its button.
  const spill = await page.evaluate((sel) => {
    return [...document.querySelectorAll(sel)]
      .flatMap((root) => [...root.querySelectorAll('button')])
      .filter((b) => b.getBoundingClientRect().width > 0 && b.scrollWidth > b.clientWidth + 1)
      .map((b) => (b.textContent ?? '').trim().slice(0, 30));
  }, where);
  expect(spill, `labels spilling in ${where}`).toEqual([]);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
}
/** What is on screen only: a full-page picture draws a bar that stays in place (the top bar, Add to a day) wherever
 *  the window was, mid-page. */
async function view(page: Page, name: string): Promise<void> {
  await expect(page.locator('#toast.on')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/recipes-${name}.png` });
}
async function shot(page: Page, name: string): Promise<void> {
  await expect(page.locator('#toast.on')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/recipes-${name}.png`, fullPage: true });
}

test.afterAll(async ({ baseURL }) => {
  // The other specs run with no import live, as production starts.
  if (baseURL) await sql(baseURL, 'UPDATE recipe_live SET import_id = NULL WHERE one = 1');
});

test('no book icon until an import is live; then the list sized for your dinner, filters, search and offline', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'recipesa@example.com' });
  await page.goto('/#diet');
  await expect(page.getByRole('heading', { name: 'Meals today' })).toBeVisible();
  await expect(book(page)).toHaveCount(0);
  await importRecipes(baseURL);
  await page.reload();
  // The one shortcut, top right: the book icon named Recipes; no light bulb, no basket.
  await expect(book(page)).toBeVisible();
  await expect(page.locator('#app .topbar').getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^(Meal ideas|Shopping list)/ })).toHaveCount(0);
  await view(page, '1-nutrition-book');
  await book(page).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
  await pickMeal(page, 'Dinner');
  // The made-up dinners, each "kcal · protein · minutes" for your portion.
  await expect(page.getByRole('heading', { name: `${DINNERS} dinners · best fit first` })).toBeVisible();
  await expect(rows(page)).toHaveCount(DINNERS);
  for (const r of await rows(page).locator('small').first().all()) await expect(r).toHaveText(ROW);
  await expect(page.getByText('Figures are for your dinner portion. Allergens: check each recipe.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
  await tapsAndWidth(page, '#app');
  await shot(page, '2-list');

  // A nutrient filter: its step, "Show N", then its chip takes it off again.
  await filters(page, async (s) => {
    await s.getByRole('button', { name: /^Protein/ }).click();
    await s.getByRole('radio', { name: 'At least' }).click();
    await s.getByLabel('At least (g)').fill('50');
    await s.getByRole('button', { name: 'Back to Filters' }).click();
    await expect(s.getByRole('button', { name: /^Protein/ })).toContainText('At least 50 g');
    await tapsAndWidth(page, '#sheet');
    await shot(page, '3-filters');
  });
  await expect(page.getByRole('button', { name: 'Filters · 1' })).toBeVisible();
  const chip = page.getByRole('button', { name: 'Remove Protein at least 50 g' });
  await expect(chip).toBeVisible();
  // The list stays on screen until the new answer comes: wait for it.
  await expect(rows(page)).not.toHaveCount(DINNERS);
  const n = await rows(page).count();
  expect(n).toBeLessThan(DINNERS);
  await chip.click();
  await expect(rows(page)).toHaveCount(DINNERS);

  // Cancel leaves the filters as they were.
  await page.getByRole('button', { name: /^Filters/ }).click();
  await sheet(page).getByRole('radio', { name: '15 min' }).click();
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();

  // Search by name (and since 23 Dec ingredients too: "pouch" is also an ingredient), on its own screen since the
  // Recipes page (25 Dec); nothing matching says so.
  const box = await toSearch(page);
  await box.fill('patties');
  await expect(rows(page)).toHaveCount(1);
  await box.fill('nothing like this');
  await expect(page.locator('#app .callout').getByText('No recipes match.')).toBeVisible();
  await box.fill('bowl');
  await expect(rows(page)).toHaveCount(DINNERS);

  // Offline: says so, with Try again.
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'down' });
  await box.fill('test bowl');
  await expect(page.getByText('Couldn’t load recipes. Check your connection.')).toBeVisible();
  await shot(page, '4-offline');
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'ok' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(rows(page)).toHaveCount(DINNERS);
  await page.context().close();
});

test('diet and allergies leaving out most say so, with the way to Settings › Nutrition', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'recipesb@example.com',
    tweak: (c) => {
      c.settings.diet = 'vegan';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegan', allergens: ['peanuts'] };
    },
  });
  await toRecipes(page);
  // On the Recipes page (25 Dec): what applies, the count, and Change to Settings › Nutrition.
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(page.locator('.rcapplied > span')).toHaveText('Vegan · no peanuts · sized for your lunch');
  await expect(page.getByText('Your diet and allergies leave out 2 of 2 recipes.')).toBeVisible();
  await expect(page.getByText('0 are left before filters. Vegan, no peanuts.')).toBeVisible();
  await expect(page.locator('#app .callout').getByText('No recipes match.')).toBeVisible();
  await shot(page, '5-diet-most');
  await page.getByRole('button', { name: 'Change in Settings › Nutrition' }).click();
  await expect(h1(page, 'Nutrition')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'Vegan' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.context().close();
});

test('a figure not known; the switches and eating times in Settings › Nutrition and in Filters', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesc@example.com' });
  await toRecipes(page);
  await pickMeal(page, 'Lunch');
  await filters(page, async (s) => {
    await s.getByRole('button', { name: /^Salt/ }).click();
    await s.getByRole('radio', { name: 'At most' }).click();
    await s.getByLabel('At most (g)').fill('1.5');
    await s.getByRole('button', { name: 'Back to Filters' }).click();
  });
  const usalt = rows(page).filter({ hasText: 'salt not fully measured' });
  await expect(usalt.locator('small')).toContainText('salt not known');
  await expect(
    page.getByText(
      'Not known: an ingredient has no UK food data for that figure. It is left out of a filter on that figure.',
    ),
  ).toBeVisible();
  await shot(page, '6-not-known');

  // Settings › Nutrition (22 Dec: Meal preferences folded in): Meals a day and the three switches, no reason asked.
  await page.goto('/#more/nutrition');
  await expect(h1(page, 'Nutrition')).toBeVisible();
  const times = page.getByRole('radiogroup', { name: 'Meals a day' });
  await expect(times.getByRole('radio', { name: '4 times' })).toHaveAttribute('aria-checked', 'true');
  await times.getByRole('radio', { name: '3 times' }).click();
  await expect(times.getByRole('radio', { name: '3 times' })).toHaveAttribute('aria-checked', 'true');
  for (const name of ['Lower saturated fat', 'Less salt', 'Moderate protein'])
    await expect(page.getByRole('switch', { name })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('switch', { name: 'Less salt' }).click();
  await expect(page.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText(/why|condition/i)).toHaveCount(0);
  await tapsAndWidth(page, MP_NEW);
  await shot(page, '7-nutrition-settings');

  // No Snack when eating 3 times a day. In Filters the switches start as Settings has them and change this list only
  // (owner, 23 Dec).
  await toRecipes(page);
  await expect(page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio')).toHaveCount(3);
  await pickMeal(page, 'Dinner');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const s = sheet(page);
  await expect(s.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await s.getByRole('switch', { name: 'Lower saturated fat' }).click();
  await s.getByRole('button', { name: /^Show \d+$/ }).click();
  await expect(page.getByRole('button', { name: 'Remove Lower saturated fat' })).toBeVisible();
  await page.goto('/#more/nutrition');
  await expect(page.getByRole('switch', { name: 'Lower saturated fat' })).toHaveAttribute('aria-checked', 'false');
  await page.context().close();
});

test('320 px with large text, dark: the list, the Filters sheet and Settings › Nutrition fit, every target 44 px', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesd@example.com', width: 320, dark: true });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await toRecipes(page);
  // The list starts on the meal for the time of day, and the made-up export has no breakfasts.
  await pickMeal(page, 'Dinner');
  await expect(rows(page).first()).toBeVisible();
  await tapsAndWidth(page, '#app');
  await shot(page, '8-narrow-list');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(sheet(page).getByRole('button', { name: /^Show \d+$/ })).toBeVisible();
  await tapsAndWidth(page, '#sheet');
  await shot(page, '9-narrow-filters');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await page.goto('/#more/nutrition');
  await expect(h1(page, 'Nutrition')).toBeVisible();
  await tapsAndWidth(page, '#app');
  // A full-page picture from the top: taken scrolled down, it drew the bar where the window was, mid-page.
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '10-narrow-nutrition-settings');
  await page.goto('/#diet');
  await expect(book(page)).toBeVisible();
  await tapsAndWidth(page, '#app .topbar');
  await view(page, '11-narrow-book');
  await page.context().close();
});

// --- Part 4 (P5; food rework PR 3): the recipe page, Log it, a recipe added before PR 3 offline, 320 px ------------

const byMeal = (c: Parameters<NonNullable<Who['tweak']>>[0]): void => {
  c.settings.macroBy = 'meal';
};
/** The Recipes list on dinner, then a recipe's page. */
async function toRecipe(page: Page, name: string): Promise<void> {
  await toRecipes(page);
  await pickMeal(page, 'Dinner');
  await rows(page).filter({ hasText: name }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
}
const figure = (page: Page, label: string) =>
  page
    .locator('.rcgrid li')
    .filter({ has: page.locator('small', { hasText: new RegExp(`^${label}`) }) })
    .locator('b');
const logIt = (page: Page) => page.getByRole('button', { name: 'Log it', exact: true });
/** The meal rows on the Nutrition tab, today. */
const mealRow = (page: Page, meal: string) => page.locator('#app .row.meal').filter({ hasText: meal });

test('the recipe page: your dinner, Smaller | Larger, Portions, allergens, ingredients, method, storage, credit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipese@example.com' });
  await toRecipe(page, 'Test bowl, every unit');
  await expect(page.getByText('25 min · Meat · Hob')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your dinner' })).toBeVisible();
  // Every figure under Nutrition (one line above it since the cookbook pass, 23 Dec).
  await page.locator('.rcnut summary').click();
  for (const l of ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'salt']) await expect(figure(page, l)).toBeVisible();
  // Log it stays at the bottom of the screen; no Add to a day.
  await expect(page.getByRole('button', { name: 'Add to a day' })).toHaveCount(0);
  const box = await logIt(page).boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(844 - 60);
  await tapsAndWidth(page, '#app');
  await view(page, '12-recipe-top');
  // Smaller | Larger step through the sizes; the figures change, and an end can't be passed.
  const kcal = await figure(page, 'kcal').textContent();
  const smaller = page.getByRole('button', { name: 'Smaller' }),
    larger = page.getByRole('button', { name: 'Larger' });
  if (await smaller.isEnabled()) {
    await smaller.click();
    await expect(figure(page, 'kcal')).not.toHaveText(kcal ?? '');
    await larger.click();
    await expect(figure(page, 'kcal')).toHaveText(kcal ?? '');
  }
  while (await larger.isEnabled()) await larger.click();
  await expect(page.locator('.rcwhy')).toContainText(/Largest size|Closest to your dinner|Sized for your dinner/);
  // What to do with the rest of the tin, for one portion (half a tin).
  await expect(page.locator('.rcrest').first()).toContainText(/the rest of the beans/i);
  // Portions: the amounts for 2, the figures still for one, and the line on times and pans.
  await expect(page.getByText('Times and pan sizes are for one portion.')).toHaveCount(0);
  const grain = page.locator('.rcing .row').filter({ hasText: 'food F grain' }).locator('.rcamt');
  const one = await grain.textContent();
  const kcalOne = await figure(page, 'kcal').textContent();
  await page.getByRole('radiogroup', { name: 'Portions' }).getByRole('radio', { name: '2' }).click();
  await expect(page.getByText('Times and pan sizes are for one portion.')).toBeVisible();
  await expect(grain).not.toHaveText(one ?? '');
  await expect(figure(page, 'kcal')).toHaveText(kcalOne ?? '');
  // Allergens from the ingredients, then the labels line; the method, storage and the credit.
  await expect(page.locator('.rcallergens')).toContainText('Contains, from its ingredients: eggs, milk.');
  await expect(page.locator('.rcallergens')).toContainText('Check labels');
  expect(await page.locator('.rcmethod li').count()).toBeGreaterThan(1);
  await expect(page.getByRole('heading', { name: 'Storage' })).toBeVisible();
  // Two portions use the whole tin: no rest line.
  await expect(page.locator('.rcrest')).toHaveCount(0);
  await expect(page.locator('.rccredit')).toContainText('Slancio kitchen: nutrition worked out from UK food data.');
  await expect(page.locator('.rccredit')).toContainText('Open Government Licence v3.0');
  await expect(page.getByText(/healthy|\bsafe|missed|nudge/i)).toHaveCount(0);
  await page.locator('.rccredit').scrollIntoViewIfNeeded();
  await view(page, '13-recipe-bottom');
  // Back goes to the list (the meal's All tile, since the Recipes page: 25 Dec).
  await page.getByRole('button', { name: /^Back to/ }).click();
  await expect(h1(page, 'All dinners')).toBeVisible();
  await page.context().close();
});

test('Log it, Track macros: today’s meal, its figures, what it replaces, then Undo; the tab shows it logged', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesf@example.com', tweak: byMeal });
  // Today's dinner logged first.
  await page.goto('/#diet');
  await mealRow(page, 'Dinner').getByRole('button').first().click();
  await sheet(page).getByRole('button', { name: 'Type what you had' }).click();
  await sheet(page).getByLabel('What you ate').fill('Made-up omelette');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);

  await toRecipe(page, 'Test bowl, every unit');
  const kcal = (await figure(page, 'kcal').textContent()) ?? '';
  await page.locator('.rccredit').scrollIntoViewIfNeeded();
  await view(page, '14-recipe-log-it');
  await logIt(page).click();
  const s = sheet(page);
  await expect(s.getByRole('heading', { name: 'Log it' })).toBeVisible();
  // Today's meals (4 a day), the recipe's meal picked; no day to pick.
  const meals = s.getByRole('radiogroup', { name: 'Meal' });
  await expect(meals.getByRole('radio')).toHaveText(['Breakfast', 'Lunch', 'Snack', 'Dinner']);
  await expect(meals.getByRole('radio', { name: 'Dinner' })).toHaveAttribute('aria-checked', 'true');
  await expect(s.getByRole('radiogroup', { name: 'Day' })).toHaveCount(0);
  await expect(s.getByText(new RegExp(`^Today’s dinner: ${kcal} kcal · [\\d.]+ g protein$`))).toBeVisible();
  // Logged already: said first.
  await expect(s.getByText('Replaces Made-up omelette.')).toBeVisible();
  await tapsAndWidth(page, '#sheet');
  await view(page, '15-log-it-sheet');
  await s.getByRole('button', { name: 'Log as today’s dinner' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // Read out; the bar shows it (UX review, 23 Dec), with Undo.
  await expect(said(page)).toContainText('Logged: Test bowl, every unit, in place of Made-up omelette');
  await expect(page.locator('#app .rcadd')).toContainText('Logged as dinner');
  // Still on the recipe; the focus on the bar's Undo.
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, every unit' })).toBeVisible();
  const undo = page.locator('#app .rcadd').getByRole('button', { name: 'Undo' });
  await expect(undo).toBeFocused();
  // Undo puts the omelette back.
  await undo.click();
  // Lunch instead: nothing there, so nothing to replace.
  await logIt(page).click();
  await sheet(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(sheet(page).getByText(`Today’s lunch: ${kcal} kcal · `)).toBeVisible();
  await expect(sheet(page).getByText(/^Replaces/)).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Log as today’s lunch' }).click();
  // Nothing replaced: the tick is the confirmation, read out only (toast plan, 22 Dec).
  await expect(said(page)).toContainText('Logged: Test bowl, every unit');
  await page.goto('/#diet');
  await expect(mealRow(page, 'Lunch')).toContainText('Test bowl, every unit');
  await expect(mealRow(page, 'Lunch')).toContainText(`${kcal} kcal`);
  await expect(mealRow(page, 'Dinner')).toContainText('Made-up omelette');
  await shot(page, '16-nutrition-after-log');
  await page.context().close();
});

test('Log it, Tick it’s done, 3 a day: the book icon, no Snack, no figures; the meal is ticked with the recipe’s name', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'cookbooka@example.com',
    tweak: (c) => {
      c.settings.track.food = 'meals';
      c.settings.eats = 3;
    },
  });
  await page.goto('/#diet');
  await expect(book(page)).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Meal ideas|Shopping list)/ })).toHaveCount(0);
  await view(page, '17-tick-book');
  await toRecipe(page, 'Test bowl, every unit');
  await logIt(page).click();
  const s = sheet(page);
  await expect(s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio')).toHaveText([
    'Breakfast',
    'Lunch',
    'Dinner',
  ]);
  await expect(s.getByText(/kcal|protein/)).toHaveCount(0);
  await view(page, '18-tick-log-it-sheet');
  await s.getByRole('button', { name: 'Log as today’s dinner' }).click();
  await expect(said(page)).toContainText('Logged: Test bowl, every unit');
  await page.goto('/#diet');
  const row = page.locator('#app .row.meal.done').filter({ hasText: 'Dinner' });
  await expect(row).toContainText('Test bowl, every unit');
  await expect(row).not.toContainText('kcal');
  await page.context().close();
});

test('Log it, Daily total (the default): no meal to pick; it adds to today’s totals, Undo puts them back; the book icon offline after a reload', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookbookb@example.com' });
  // The hero's button enters the day's totals, and the hero shows them (readiness P5: no second row for them).
  const hero = page.locator('#app .eathero');
  await page.goto('/#diet');
  await expect(hero.getByRole('button', { name: 'Enter today’s totals' })).toBeVisible();
  await toRecipe(page, 'Test bowl, every unit');
  const kcal = Number((await figure(page, 'kcal').textContent())?.replace(/\D/g, '')),
    p = Number((await figure(page, 'protein').textContent())?.replace(/[^\d.]/g, ''));
  await logIt(page).click();
  const s = sheet(page);
  await expect(s.getByRole('heading', { name: 'Log it' })).toBeVisible();
  await expect(s.getByRole('radiogroup', { name: 'Meal' })).toHaveCount(0);
  await expect(
    s.getByText(new RegExp(`^Adds ${kcal} kcal · ${p} g protein · carbs [\\d.]+ g · fat [\\d.]+ g$`)),
  ).toBeVisible();
  await tapsAndWidth(page, '#sheet');
  await view(page, '23-daily-log-it-sheet');
  await s.getByRole('button', { name: 'Add to today’s totals' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // The bar says so (UX review, 23 Dec), with Undo, which puts the totals back as they were; then once more.
  await expect(page.locator('#app .rcadd')).toContainText('Added to today’s totals.');
  const undo = page.locator('#app .rcadd').getByRole('button', { name: 'Undo' });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(logIt(page)).toBeFocused();
  await logIt(page).click();
  await sheet(page).getByRole('button', { name: 'Add to today’s totals' }).click();
  await expect(page.locator('#app .rcadd')).toContainText('Added to today’s totals.');
  await page.goto('/#diet');
  await expect(hero.getByRole('button', { name: 'Change today’s totals' })).toBeVisible();
  await expect(hero.locator('h2')).toContainText(`${Math.round(p)} `);
  await expect(hero.locator('.hsub')).toContainText(`${kcal} `);
  await expect(hero.locator('.hsub')).toContainText('The day’s totals');
  await expect(page.locator('#app .row.meal')).toHaveCount(0);
  await shot(page, '24-nutrition-after-add');
  // No connection after a reload: recipes were live last time, so the book icon stays.
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'down' });
  try {
    await page.reload();
    await expect(page.locator('#tabs')).toBeVisible();
    await expect(book(page)).toBeVisible();
  } finally {
    await fetch(`${baseURL}__mode`, { method: 'POST', body: 'ok' });
  }
  await page.context().close();
});

test('the old addresses: Meal ideas and the shopping list open Recipes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesh@example.com' });
  for (const h of ['/#diet/ideas', '/#diet/shopping', '/#more/mealplan', '/#food/shopping']) {
    await page.goto(h);
    await expect(h1(page, 'Recipes'), h).toBeVisible();
    await expect(page).toHaveURL(/#diet\/recipes$/);
  }
  await page.context().close();
});

test('a recipe added to a day before the cookbook still opens from its meal’s sheet, offline too; nothing it kept changes', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesg@example.com', tweak: byMeal });
  // What Add to a day kept on this phone (the choices and the recipe's page), as an older app left them.
  const code = 't-pouch-01';
  const kept = await page.evaluate(async (c) => {
    const r = await (await fetch(`/api/recipes/${c}`)).json();
    const pct = r.sizes.stepper[r.sizes.authored_index].pct as number;
    localStorage.setItem('plantracker:recipes', JSON.stringify({ v: 1, list: [{ r, at: Date.now() }] }));
    const ideas = JSON.stringify({ v: 4, days: { '2026-12-16': { rec: { dinner: { code: c, pct, portions: 2 } } } } });
    localStorage.setItem('plantracker:ideas', ideas);
    return ideas;
  }, code);
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  // Offline from here: the server answers nothing.
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'down' });
  try {
    await page.goto('/#diet');
    // The meal's row shows its aim, not the recipe (food rework, 22 Dec); the recipe is in its sheet.
    const row = mealRow(page, 'Dinner');
    await expect(row).toContainText(/Aim \d+ kcal · \d+ g protein/);
    await row.getByRole('button').first().click();
    const see = sheet(page).getByRole('button', { name: /^See the recipe/ });
    await expect(see).toContainText(' kcal · ');
    await expect(see).toContainText('sized for your dinner');
    await view(page, '19-meal-sheet-added');
    await see.click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Test bowl, a whole pouch, one wrap and patties' }),
    ).toBeVisible();
    await expect(page.locator('.rcing .row').first()).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Portions' }).getByRole('radio', { name: '2' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(logIt(page)).toBeVisible();
    await view(page, '20-recipe-added-offline');
  } finally {
    await fetch(`${baseURL}__mode`, { method: 'POST', body: 'ok' });
  }
  // Reading it wrote nothing to what the phone kept.
  expect(await page.evaluate(() => localStorage.getItem('plantracker:ideas'))).toBe(kept);
  await page.context().close();
});

test('320 px with large text, dark: the recipe page, Log it, sheet titles whole, Settings › Nutrition fits', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesi@example.com', width: 320, dark: true });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  /** No word of the sheet's title is split over two lines ("Filt ers"). */
  const titleWhole = async (): Promise<void> => {
    const split = await page.evaluate(() => {
      const h = document.querySelector('#sheet-title');
      const t = h?.firstChild;
      if (!h || !t || t.nodeType !== 3) return ['no title'];
      const words: string[] = [];
      const text = t.textContent ?? '';
      let at = 0;
      for (const w of text.split(' ')) {
        const r = document.createRange();
        r.setStart(t, at);
        r.setEnd(t, at + w.length);
        if (r.getClientRects().length > 1) words.push(w);
        at += w.length + 1;
      }
      return words;
    });
    expect(split, 'words split over two lines').toEqual([]);
  };
  await toRecipes(page);
  await pickMeal(page, 'Dinner');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await titleWhole();
  await shot(page, '20-narrow-filters-title');
  await sheet(page)
    .getByRole('button', { name: /^Show \d+$/ })
    .click();
  await rows(page).filter({ hasText: 'Test bowl, every unit' }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, every unit' })).toBeVisible();
  await tapsAndWidth(page, '#app');
  await page.evaluate(() => window.scrollTo(0, 0));
  await view(page, '21-narrow-recipe');
  await logIt(page).click();
  await expect(sheet(page).getByRole('heading', { name: 'Log it' })).toBeVisible();
  await titleWhole();
  await tapsAndWidth(page, '#sheet');
  await view(page, '22-narrow-log-it');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(page)).toHaveCount(0);

  // Settings › Nutrition: Meals a day keeps its words inside its buttons; the bar stays at the top.
  await page.goto('/#more/nutrition');
  await expect(h1(page, 'Nutrition')).toBeVisible();
  await tapsAndWidth(page, '#app [role="radiogroup"][aria-label="Meals a day"]');
  await page.getByRole('heading', { name: 'Recipes' }).scrollIntoViewIfNeeded();
  const bar = await page.locator('#app .navbar').boundingBox();
  expect(Math.round(bar?.y ?? -1)).toBe(0);
  await page.waitForTimeout(500);
  await view(page, '23-narrow-nutrition-settings-scrolled');
  await page.context().close();
});

test('Moderate protein: moderate recipes are listed only with it on, and Snack then lists moderate snacks only', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'moderatea@example.com',
    tweak: (c) => {
      c.settings.calc = { born: 1990, height: 170, weight: 75, day: 'sit', sessions: 0, aim: 'keep' };
    },
  });
  await toRecipes(page);
  const meal = (name: string): Promise<void> => pickMeal(page, name);
  const moderate = (s: ReturnType<typeof sheet>) => s.getByRole('switch', { name: 'Moderate protein' });
  // Off: the high-protein snack (and the pre-training one, listed either way), and no moderate recipe found by name.
  const fuel = (): ReturnType<typeof rows> => rows(page).filter({ hasText: 'Test bowl, before training' });
  await meal('Snack');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).filter({ hasText: 'Test bowl, the 2% rule stops it shrinking' })).toHaveCount(1);
  await expect(fuel()).toHaveCount(1);
  const box = await toSearch(page);
  await box.fill('moderate');
  await expect(page.locator('#app .callout').getByText('No recipes match.')).toBeVisible();
  await meal('Snack');
  await expect(rows(page)).toHaveCount(2);

  // On, in Filters: the moderate snack only (with the pre-training one), at its smallest size and saying so.
  await filters(page, async (s) => {
    await moderate(s).click();
    await expect(moderate(s)).toHaveAttribute('aria-checked', 'true');
  });
  await expect(rows(page)).toHaveCount(2);
  await expect(fuel()).toHaveCount(1);
  const modSnack = rows(page).filter({ hasText: 'Test bowl, moderate snack' });
  await expect(modSnack).toHaveCount(1);
  await expect(modSnack).toContainText('More protein than your moderate share; this is the smallest size.');
  await tapsAndWidth(page, '#app');
  await shot(page, '25-moderate-snack');

  // Dinner: a tile's list starts as Settings has the switches (the Recipes page, 25 Dec); with Moderate protein on in
  // its Filters, the moderate dinner joins the high-protein ones.
  await meal('Dinner');
  await expect(page.getByRole('heading', { name: `${DINNERS} dinners · best fit first` })).toBeVisible();
  await filters(page, async (s) => {
    await moderate(s).click();
  });
  await expect(page.getByRole('heading', { name: `${DINNERS + 1} dinners · best fit first` })).toBeVisible();
  await expect(rows(page).filter({ hasText: 'Test bowl, moderate dinner' })).toHaveCount(1);
  await shot(page, '26-moderate-dinners');

  // Off again: gone from the list, but its page still opens by its address (as a recipe logged before does).
  await filters(page, async (s) => {
    await moderate(s).click();
    await expect(moderate(s)).toHaveAttribute('aria-checked', 'false');
  });
  await expect(page.getByRole('heading', { name: `${DINNERS} dinners · best fit first` })).toBeVisible();
  await expect(rows(page).filter({ hasText: 'Test bowl, moderate' })).toHaveCount(0);
  await page.goto('/#diet/recipe/t-moddin-01');
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, moderate dinner', exact: true })).toBeVisible();
  await page.context().close();
});
