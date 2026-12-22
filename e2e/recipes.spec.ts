// Recipes, part 3 (P4, 21 Dec): the search row on Meal ideas only once an import is live, the Recipes list sized for
// your portion, its Filters sheet, and its states (loading, nothing matches, diet and allergies leaving out most, a
// figure not known, offline); the Recipes switches and Meals a day (Settings › Nutrition since 22 Dec). The recipes are the made-up export
// (test/recipes/export), loaded through the real import script (scripts/recipe-import.ts) into the local server's
// throwaway database. Made-up people and recipes only.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { main } from '../scripts/recipe-import.ts';
import { fixturePlan, seed } from './fixture.ts';

test.use({ actionTimeout: 15_000 });

const EXPORT = join(import.meta.dirname, '..', 'test', 'recipes', 'export', 'made-up-export.json');
// The made-up settings the import script checks the form of (as in test/server/recipe-import.test.ts).
const ENV = {
  CLOUDFLARE_API_TOKEN: 'made-up-token-for-the-test',
  CLOUDFLARE_ACCOUNT_ID: 'ab'.repeat(16),
  SLANCIO_D1_ID: '66666666-7777-8888-9999-000000000000',
};
const ROW = /^\d+ kcal · [\d.]+ g protein · \d+ min/;
/** How many of the made-up export's eight dinners this test's person is offered. */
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
  // This test's person, straight to the test server as the other specs do.
  await seed(
    page,
    fixturePlan(undefined, (c) => {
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
async function toRecipes(page: Page): Promise<void> {
  await page.goto('/#food/ideas');
  await expect(h1(page, 'Meal ideas')).toBeVisible();
  await page.getByRole('button', { name: 'Search recipes' }).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
}
const sheet = (page: Page) => page.locator('#sheet');
async function filters(page: Page, set: (s: ReturnType<typeof sheet>) => Promise<void>): Promise<void> {
  await page.getByRole('button', { name: /^Filters · \d+$/ }).click();
  const s = sheet(page);
  await expect(s.getByRole('heading', { name: 'Filters' })).toBeVisible();
  await set(s);
  const show = s.getByRole('button', { name: /^Show \d+$/ });
  await expect(show).toBeVisible();
  await show.click();
  await expect(sheet(page)).toHaveCount(0);
}
const rows = (page: Page) => page.locator('.rclist > li');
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

test('no search row until an import is live; then the list sized for your dinner, filters, search and offline', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'recipesa@example.com' });
  await page.goto('/#food/ideas');
  await expect(h1(page, 'Meal ideas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Meal preferences' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search recipes' })).toHaveCount(0);
  // Nothing new on Today, before or after.
  await importRecipes(baseURL);
  await page.reload();
  await expect(h1(page, 'Meal ideas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search recipes' })).toBeVisible();
  await shot(page, '1-meal-ideas');
  await page.getByRole('button', { name: 'Search recipes' }).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
  await filters(page, async (s) => {
    await s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  });
  // The made-up dinners, each "kcal · protein · minutes" for your portion.
  await expect(page.getByRole('heading', { name: `${DINNERS} recipes · sized for you` })).toBeVisible();
  await expect(rows(page)).toHaveCount(DINNERS);
  for (const r of await rows(page).locator('small').first().all()) await expect(r).toHaveText(ROW);
  await expect(page.getByText('Figures are for your dinner portion. Allergens: check each recipe.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filters · 1' })).toBeVisible();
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
  await expect(page.getByRole('button', { name: 'Filters · 2' })).toBeVisible();
  const chip = page.getByRole('button', { name: 'Remove Protein at least 50 g' });
  await expect(chip).toBeVisible();
  const n = await rows(page).count();
  expect(n).toBeLessThan(DINNERS);
  await chip.click();
  await expect(rows(page)).toHaveCount(DINNERS);

  // Cancel leaves the filters as they were.
  await page.getByRole('button', { name: /^Filters · \d+$/ }).click();
  await sheet(page).getByRole('radio', { name: '15 min' }).click();
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Filters · 1' })).toBeVisible();

  // Search by name; nothing matching says so.
  const box = page.getByRole('searchbox', { name: 'Search recipes' });
  await box.fill('pouch');
  await expect(rows(page)).toHaveCount(1);
  await box.fill('nothing like this');
  await expect(page.getByText('No recipes match.')).toBeVisible();
  await box.fill('');
  await expect(rows(page)).toHaveCount(DINNERS);

  // Offline: says so, with Try again.
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'down' });
  await box.fill('bowl');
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
  await filters(page, async (s) => {
    await s.getByRole('radio', { name: 'Lunch' }).click();
    // Diet and allergies: shown, always on, not a switch here.
    await expect(s.getByText('Diet and allergies: always on')).toBeVisible();
    await expect(s.getByText('Vegan, no peanuts. Change them in Settings › Nutrition.')).toBeVisible();
  });
  await expect(page.getByText('Your diet and allergies leave out 2 of 2 recipes.')).toBeVisible();
  await expect(page.getByText('0 are left before filters. Vegan, no peanuts.')).toBeVisible();
  await expect(page.getByText('No recipes match.')).toBeVisible();
  await shot(page, '5-diet-most');
  await page.getByRole('button', { name: 'Nutrition settings' }).click();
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
  await filters(page, async (s) => {
    await s.getByRole('radio', { name: 'Lunch' }).click();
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

  // In Filters: no Snack when eating 3 times a day; the switches as Settings has them, saved with Show.
  await toRecipes(page);
  await page.getByRole('button', { name: /^Filters · \d+$/ }).click();
  const s = sheet(page);
  await expect(s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio')).toHaveCount(3);
  await expect(s.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await s.getByRole('switch', { name: 'Lower saturated fat' }).click();
  await s.getByRole('button', { name: /^Show \d+$/ }).click();
  await page.goto('/#more/nutrition');
  await expect(page.getByRole('switch', { name: 'Lower saturated fat' })).toHaveAttribute('aria-checked', 'true');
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
  // The list starts on the meal for the time of day (breakfast before 10), and the made-up export has no breakfasts.
  await filters(page, async (s) => {
    await s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  });
  await expect(rows(page).first()).toBeVisible();
  await tapsAndWidth(page, '#app');
  await shot(page, '8-narrow-list');
  await page.getByRole('button', { name: /^Filters · \d+$/ }).click();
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
  await page.goto('/#food/ideas');
  await expect(page.getByRole('button', { name: 'Search recipes' })).toBeVisible();
  await tapsAndWidth(page, '#app');
  await shot(page, '11-narrow-ideas');
  await page.context().close();
});

// --- Part 4 (P5, P6): the recipe page, Add to a day, offline, the shopping list, 320 px ---------------------------

const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** A day from today, as the app names it: "Tuesday", and its date. */
function dayFrom(n: number): { name: string; d: Date } {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return { name: WD[d.getDay()] ?? '', d };
}
const byMeal = (c: Parameters<NonNullable<Who['tweak']>>[0]): void => {
  c.settings.macroBy = 'meal';
};
/** The Recipes list on dinner, then a recipe's page. */
async function toRecipe(page: Page, name: string): Promise<void> {
  await toRecipes(page);
  await filters(page, async (s) => {
    await s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  });
  await rows(page).filter({ hasText: name }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
}
const figure = (page: Page, label: string) =>
  page
    .locator('.rcgrid li')
    .filter({ has: page.locator('small', { hasText: new RegExp(`^${label}`) }) })
    .locator('b');
/** Add to a day: the day chip (0 = today) and the meal, then the sheet's button. */
async function addToDay(page: Page, day: number, meal: string, check?: (s: ReturnType<typeof sheet>) => Promise<void>) {
  await page.getByRole('button', { name: 'Add to a day' }).click();
  const s = sheet(page);
  await expect(s.getByRole('heading', { name: 'Add to a day' })).toBeVisible();
  await expect(s.getByRole('radiogroup', { name: 'Day' }).getByRole('radio')).toHaveCount(7);
  await s.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').nth(day).click();
  await s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: meal }).click();
  await check?.(s);
  const when = day === 0 ? `today’s ${meal.toLowerCase()}` : `${dayFrom(day).name}’s ${meal.toLowerCase()}`;
  await s.getByRole('button', { name: `Add to ${when}` }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText(`Added to ${when}`);
}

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
  for (const l of ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'salt']) await expect(figure(page, l)).toBeVisible();
  // Add to a day stays at the bottom of the screen.
  const add = page.getByRole('button', { name: 'Add to a day' });
  const box = await add.boundingBox();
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
  const grain = page.locator('.rcing .row').filter({ hasText: 'food F grain' }).locator('small');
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
  // Back goes to the list.
  await page.getByRole('button', { name: /^Back to/ }).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
  await page.context().close();
});

test('Add to a day: the day and meal, what it replaces (logged, pinned, another recipe), then Undo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const pinDay = dayFrom(2);
  const page = await open(browser, baseURL, {
    user: 'recipesf@example.com',
    tweak: (c) => {
      byMeal(c);
      c.settings.mealPrefs = {
        ...c.settings.mealPrefs,
        allergens: ['gluten'],
        ideas: {
          v: 1,
          quickWeekdays: false,
          protein: false,
          breakfast: 'any',
          pins: [{ slot: 'dinner', id: c.meals.dinner[0]?.id ?? 'd1', days: [pinDay.d.getDay()] }],
        },
      } as typeof c.settings.mealPrefs;
    },
  });
  // Today's dinner logged first.
  await page.goto('/#diet');
  await page
    .locator('#app')
    .getByRole('button', { name: /^Dinner/ })
    .first()
    .click();
  await sheet(page).getByRole('button', { name: 'Type what you had' }).click();
  await sheet(page).getByLabel('What you ate').fill('Made-up omelette');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);

  await toRecipe(page, 'Test bowl, every unit');
  // With gluten among the allergies: no gluten-containing ingredients as written, and check every label.
  await expect(
    page.getByText('No gluten-containing ingredients as written. Check every label.', { exact: true }),
  ).toBeVisible();
  const kcal = (await figure(page, 'kcal').textContent()) ?? '';

  // Logged already: said, and the log stays.
  await page.getByRole('button', { name: 'Add to a day' }).click();
  const s = sheet(page);
  await s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  await expect(s.getByText(`Today’s dinner: ${kcal} kcal · `)).toBeVisible();
  await expect(s.getByText('Logged already')).toBeVisible();
  await expect(
    s.getByText('You logged dinner today: Made-up omelette. Adding keeps that log; the recipe becomes the idea only.'),
  ).toBeVisible();
  await tapsAndWidth(page, '#sheet');
  await shot(page, '14-add-logged');
  // A pinned favourite: for that day only.
  await s.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').nth(2).click();
  await expect(s.getByText('Replaces your pinned favourite')).toBeVisible();
  await expect(s.getByText(new RegExp(`, for this ${pinDay.name} only\\.$`))).toBeVisible();
  await shot(page, '15-add-pinned');
  await s.getByRole('button', { name: `Add to ${pinDay.name}’s dinner` }).click();
  await expect(page.locator('#toast')).toContainText(`Added to ${pinDay.name}’s dinner`);
  // Back on Meal ideas: the recipe is that day's dinner idea, marked Recipe.
  await expect(h1(page, 'Meal ideas')).toBeVisible();
  const day = page.locator('.ideaday').nth(2);
  await expect(day.locator('.row.meal').filter({ hasText: 'Test bowl, every unit' })).toContainText('Recipe');
  await shot(page, '16-ideas-after-add');

  // Another recipe there: said, then replaced.
  await page.goBack();
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, every unit' })).toBeVisible();
  await page.getByRole('button', { name: /^Back to/ }).click();
  await rows(page).filter({ hasText: 'Test bowl, a counted anchor' }).getByRole('button').click();
  await addToDay(page, 2, 'Dinner', async (sh) => {
    await expect(sh.getByText('Replaces a recipe')).toBeVisible();
    await expect(sh.getByText(`Test bowl, every unit, for this ${pinDay.name} only.`)).toBeVisible();
  });
  await expect(day.locator('.row.meal').filter({ hasText: 'Test bowl, a counted anchor' })).toBeVisible();
  // Undo puts the first recipe back.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(day.locator('.row.meal').filter({ hasText: 'Test bowl, every unit' })).toBeVisible();
  await expect(day.locator('.row.meal').filter({ hasText: 'Test bowl, a counted anchor' })).toHaveCount(0);
  // Today's logged dinner never changed, and Today has nothing new.
  await page.goto('/#diet');
  await expect(page.locator('#app .row.meal.done')).toContainText('Made-up omelette');
  await page.goto('/#today');
  await expect(page.locator('#app .rctag')).toHaveCount(0);
  await page.context().close();
});

test('an added recipe works offline: See the recipe from its meal’s sheet, and its page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesg@example.com', tweak: byMeal });
  await toRecipe(page, 'Test bowl, a whole pouch, one wrap and patties');
  const kcal = (await figure(page, 'kcal').textContent()) ?? '';
  await addToDay(page, 0, 'Dinner');
  // Offline from here: the server answers nothing.
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'down' });
  try {
    await page.goto('/#diet');
    // The meal's row shows its aim, not the recipe (food rework, 22 Dec); the recipe is in its sheet.
    const row = page.locator('#app .row.meal').filter({ hasText: 'Dinner' });
    await expect(row).toContainText(/Aim \d+ kcal · \d+ g protein/);
    await expect(row.locator('.rctag')).toHaveCount(0);
    await row.getByRole('button').first().click();
    const s = sheet(page);
    const see = s.getByRole('button', { name: /^See the recipe/ });
    await expect(see).toContainText(`${kcal} kcal · `);
    await expect(see).toContainText('sized for your dinner');
    await shot(page, '17-meal-sheet');
    await see.click();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Test bowl, a whole pouch, one wrap and patties' }),
    ).toBeVisible();
    await expect(figure(page, 'kcal')).toHaveText(kcal);
    await expect(page.locator('.rcing .row').first()).toBeVisible();
    await view(page, '18-recipe-offline');
    await page.getByRole('button', { name: /^Back to/ }).click();
  } finally {
    await fetch(`${baseURL}__mode`, { method: 'POST', body: 'ok' });
  }
  // No "I had the idea" any more (food rework, 22 Dec): the sheet logs what you had, typed or recent.
  await page.goto('/#diet');
  await page.locator('#app .row.meal').filter({ hasText: 'Dinner' }).getByRole('button').first().click();
  await expect(sheet(page).getByRole('button', { name: /^See the recipe/ })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^I had the idea/ })).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: 'Type what you had' })).toBeVisible();
  await page.context().close();
});

test('the shopping list adds an added recipe’s ingredients: whole packs, what is left over', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'recipesh@example.com' });
  await toRecipe(page, 'Test bowl, every unit');
  await page.getByRole('radiogroup', { name: 'Portions' }).getByRole('radio', { name: '2' }).click();
  await addToDay(page, 1, 'Lunch');
  await page.goto('/#diet/shopping');
  await expect(h1(page, 'Shopping list')).toBeVisible();
  const beans = page.locator('#app .row').filter({ hasText: 'food G beans' });
  await expect(beans).toContainText(/\d+ x 400 g tins?/);
  const eggs = page.locator('#app .row').filter({ hasText: 'food E eggs' });
  await expect(eggs).toContainText(/\d+ medium eggs?/);
  await expect(page.locator('#app .row').filter({ hasText: 'food F grain' })).toContainText(/\d+ g/);
  await expect(page.getByText('Test bowl, every unit')).toHaveCount(0);
  await tapsAndWidth(page, '#app');
  await shot(page, '19-shopping');
  await page.context().close();
});

test('320 px with large text, dark: the recipe page, Add to a day, sheet titles whole, Settings › Nutrition fits', async ({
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
  await page.getByRole('button', { name: /^Filters · \d+$/ }).click();
  await titleWhole();
  await sheet(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  await shot(page, '20-narrow-filters-title');
  await sheet(page)
    .getByRole('button', { name: /^Show \d+$/ })
    .click();
  await rows(page).filter({ hasText: 'Test bowl, every unit' }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, every unit' })).toBeVisible();
  await tapsAndWidth(page, '#app');
  await page.evaluate(() => window.scrollTo(0, 0));
  await view(page, '21-narrow-recipe');
  await page.getByRole('button', { name: 'Add to a day' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Add to a day' })).toBeVisible();
  await titleWhole();
  await tapsAndWidth(page, '#sheet');
  await shot(page, '22-narrow-add');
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
