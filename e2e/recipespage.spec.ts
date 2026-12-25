// The Recipes page (owner's mockup, 25 Dec 2026): pick first, then the list; search behind the magnifier. The page has
// the meal, one line of what already applies from your settings with Change, a tile for All and one for each dish
// family (biggest first, the small ones folded into Something different), and Or start from; a tile or a start chip
// opens its list (Filters and the quick chips, 20 at a time), and Back comes to the page as it was. The magnifier opens
// the search on a screen of its own, the box focused, the meal on the page first, then the other meals. Made-up recipes
// in bulk (test/recipes/loadgen.ts) go through the real import script into the local server's throwaway database. The
// clock is pinned (a Wednesday at 18:10: dinner). Made-up people and recipes only.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { main } from '../scripts/recipe-import.ts';
import { loadDoc } from '../test/recipes/loadgen.ts';
import { fixturePlan, seed } from './fixture.ts';

test.use({ actionTimeout: 15_000 });

const ENV = {
  CLOUDFLARE_API_TOKEN: 'made-up-token-for-the-test',
  CLOUDFLARE_ACCOUNT_ID: 'ab'.repeat(16),
  SLANCIO_D1_ID: '66666666-7777-8888-9999-000000000000',
};
/** Wednesday 16 Dec 2026, 18:10. */
const AT = new Date(2026, 11, 16, 18, 10);

async function importRecipes(baseURL: string): Promise<void> {
  const out: string[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'recipespage-e2e-')),
    file = join(dir, 'export.json');
  writeFileSync(file, JSON.stringify(loadDoc(160)));
  const toLocal = ((_url: string, init?: RequestInit) => fetch(`${baseURL}__d1`, init)) as typeof fetch;
  try {
    const code = await main([file], ENV, { log: (s) => out.push(s), error: (s) => out.push(s) }, toLocal);
    expect(code, out.join('\n')).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function open(
  browser: Browser,
  baseURL: string,
  w: { user: string; width?: number; dark?: boolean; big?: boolean; allergens?: string[]; eats?: 3 },
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w.width ?? 390, height: 844 },
    colorScheme: w.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: w.user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.track.kcal = true;
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      c.settings.macroBy = 'meal';
      if (w.eats) c.settings.eats = w.eats;
      c.settings.diet = 'any';
      c.settings.mealPrefs = {
        ...c.settings.mealPrefs,
        diet: 'any',
        allergens: (w.allergens ?? []) as typeof c.settings.mealPrefs.allergens,
      };
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  if (w.big)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
  return page;
}
const h1 = (page: Page) => page.locator('#app .navbar h1');
const tiles = (page: Page) => page.locator('#app .rctiles .rctile');
const rows = (page: Page) => page.locator('.rclist > li');
const status = (page: Page) => page.locator('#app > p.sr[role="status"]');
async function toRecipes(page: Page): Promise<void> {
  await page.goto('/#diet');
  await page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(tiles(page).first()).toBeVisible();
}
/** Each tile's words and count ("Curry and dal 14 recipes" → ['Curry and dal', 14]). */
async function tileList(page: Page): Promise<[string, number][]> {
  return tiles(page).evaluateAll((els) =>
    els.map((e) => [
      e.querySelector('.what')?.textContent ?? '',
      Number.parseInt(e.querySelector('small')?.textContent ?? '', 10),
    ]),
  ) as Promise<[string, number][]>;
}
/** "14 dinners · best fit first" → 14. */
async function listCount(page: Page): Promise<number> {
  return Number(/^(\d+) /.exec((await page.locator('#rc-h').textContent()) ?? '')?.[1]);
}
/** Every button on screen is at least 44 px tall and wide (a chip's tap area reaches past it), and nothing goes
 *  sideways. */
async function tapsAndWidth(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector('#app')?.getAnimations().length);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('#app button, #app input')]
      .filter((b) => {
        const r = b.getBoundingClientRect(),
          a = getComputedStyle(b, '::after'),
          px = (v: string): number => (v.endsWith('px') ? Number.parseFloat(v) : 0),
          reach = a.content !== 'none' && a.position === 'absolute' ? -px(a.top) - px(a.bottom) : 0;
        return r.width > 0 && r.height > 0 && (r.height + Math.max(0, reach) < 43.5 || r.width < 43.5);
      })
      .map((b) => `${(b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 30)}`),
  );
  expect(small).toEqual([]);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
}

/** Words in `sel` split over two lines ("Breakfas / t"), however narrow their box. */
async function splitWords(page: Page, sel: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>(sel)) {
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode())
        for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
          const rg = document.createRange();
          rg.setStart(t, m.index);
          rg.setEnd(t, m.index + m[0].length);
          if (new Set([...rg.getClientRects()].map((q) => Math.round(q.top))).size > 1) out.push(m[0]);
        }
    }
    return out;
  }, sel);
}
/** How many columns the first `sel` lays its choices in. */
async function columns(page: Page, sel: string): Promise<number> {
  return page
    .locator(sel)
    .first()
    .evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
}
const meal = (page: Page, name: string) =>
  page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name });
async function filtersClear(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add filter' }).click();
  const s = page.locator('#sheet');
  await s.getByRole('button', { name: 'Clear all', exact: true }).click();
  await s.getByRole('button', { name: /^Show \d+ / }).click();
  await expect(s).toHaveCount(0);
}

test.afterAll(async ({ baseURL }) => {
  if (baseURL)
    await fetch(`${baseURL}__d1`, {
      method: 'POST',
      body: JSON.stringify({ sql: 'UPDATE recipe_live SET import_id = NULL WHERE one = 1' }),
    });
});

test('the page: the meal, what applies with Change, All then each dish biggest first, Something different, Or start from; no search box, no diet chips', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickaaa@example.com', allergens: ['peanuts'] });
  await toRecipes(page);
  await expect(
    page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }),
  ).toHaveAttribute('aria-checked', 'true');
  // What applies already, from Settings › Nutrition.
  await expect(page.locator('.rcapplied > span')).toHaveText('No peanuts · sized for your dinner');
  // No box and no Vegetarian or Vegan chips here: the search is behind the magnifier, and your diet already applies.
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.locator('#app').getByRole('button', { name: 'Vegetarian', exact: true })).toHaveCount(0);
  await expect(page.locator('#app').getByRole('button', { name: 'Vegan', exact: true })).toHaveCount(0);
  await expect(page.locator('#rc-kind')).toHaveText('What kind of dinner?');
  const list = await tileList(page);
  const [allName, all] = list[0] as [string, number];
  expect(allName).toBe('All dinners');
  expect(all).toBeGreaterThan(20);
  const last = list.at(-1) as [string, number];
  expect(last[0]).toBe('Something different');
  const fams = list.slice(1, -1);
  expect(fams.length).toBeGreaterThan(2);
  // Biggest first, each with 3 or more; with Something different they add up to All.
  expect(fams.map(([, n]) => n)).toEqual([...fams.map(([, n]) => n)].sort((a, b) => b - a));
  expect(fams.every(([, n]) => n >= 3)).toBe(true);
  expect(fams.reduce((t, [, n]) => t + n, 0) + last[1]).toBe(all);
  // The count is read with its word.
  await expect(tiles(page).first()).toHaveAccessibleName(`All dinners ${all} recipes`);
  // Or start from: only chips with a recipe (no bowl of these freezes), then Cook with what I have (Cook with, 25 Dec).
  const starts = page.locator('#app .rcstarts .chip');
  await expect(starts).toHaveText(['30 min or less', 'Before training', 'Cook with what I have']);
  await page.screenshot({ path: 'test-results/recipespage/1-pick-390-light.png', fullPage: true });
  // Another meal: its own tiles.
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(page.locator('#rc-kind')).toHaveText('What kind of lunch?');
  await expect(page.locator('.rcapplied > span')).toHaveText('No peanuts · sized for your lunch');
  await expect(tiles(page).first().locator('.what')).toHaveText('All lunches');
  // Change: to Settings › Nutrition, where those are set; Back comes to the page.
  const change = page.getByRole('button', { name: 'Change in Settings › Nutrition' });
  await expect(change).toHaveText('Change');
  await change.click();
  await expect(h1(page)).toHaveText('Nutrition');
  await page.goBack();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(page.getByRole('radio', { name: 'Lunch' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});

test('a tile opens its list: Filters and the quick chips, the count, rows with no diet word; Back to the page as it was, the focus on the tile', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickbbb@example.com', dark: true });
  await toRecipes(page);
  const [name, n] = (await tileList(page))[1] as [string, number];
  await tiles(page).nth(1).click();
  await expect(h1(page)).toHaveText(name);
  await expect(page.locator('#rc-h')).toHaveText(`${n} ${n === 1 ? 'dinner' : 'dinners'} · best fit first`);
  await expect(rows(page)).toHaveCount(Math.min(n, 20));
  await expect(status(page)).toHaveText(`${n} ${n === 1 ? 'dinner' : 'dinners'} · best fit first`);
  const chips = page.locator('#app .rcchips > button');
  await expect(chips).toHaveText(['30 min or less', 'Freezes', 'Before training', '+ Add filter']);
  // Rows: time, calories and protein, with no diet word (your diet already applies).
  for (const t of await rows(page).locator('small.num').allTextContents())
    expect(t).toMatch(/^\d+ min · \d+ kcal · \d+ g protein( · \d+ g carbs)?$/);
  await expect(page.locator('#app small.foot').last()).toHaveText(
    'Figures are for your dinner portion. Allergens: check each recipe.',
  );
  await page.screenshot({ path: 'test-results/recipespage/2-list-390-dark.png', fullPage: true });
  // A quick chip narrows this list, and Filters opens the sheet as before.
  const quick = (await rows(page).locator('small.num').allTextContents()).filter(
    (t) => Number(/^(\d+) min/.exec(t)?.[1]) <= 30,
  ).length;
  await chips.filter({ hasText: '30 min or less' }).click();
  await expect(chips.filter({ hasText: '30 min or less' })).toHaveAttribute('aria-pressed', 'true');
  if (n <= 20) await expect.poll(() => listCount(page)).toBe(quick);
  await page.getByRole('button', { name: 'Add filter' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Filters' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await chips.filter({ hasText: '30 min or less' }).click();
  await expect.poll(() => listCount(page)).toBe(n);
  // Back: the page as it was, the focus on the tile opened.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(tiles(page).nth(1)).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Dinner' })).toHaveAttribute('aria-checked', 'true');
  // A filter on carries over to the next tile's list (Filters, 25 Dec).
  await tiles(page).nth(1).click();
  await chips.filter({ hasText: '30 min or less' }).click();
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(page.getByRole('button', { name: 'Remove 30 min or less' })).toBeVisible();
  await tiles(page).first().click();
  await expect(h1(page)).toHaveText('All dinners');
  await expect(chips.filter({ hasText: '30 min or less' })).toHaveAttribute('aria-pressed', 'true');
  // The phone's Back too.
  await page.goBack();
  await expect(h1(page)).toHaveText('Recipes');
  await page.context().close();
});

test('Something different lists the small dishes; a start chip opens its list with the chip on, and taking it off retitles it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickccc@example.com' });
  await toRecipes(page);
  const [, other] = (await tileList(page)).at(-1) as [string, number];
  await tiles(page).last().click();
  await expect(h1(page)).toHaveText('Something different');
  expect(await listCount(page)).toBe(other);
  await page.goBack();
  await expect(h1(page)).toHaveText('Recipes');
  // 30 min or less.
  await page.locator('#app .rcstarts').getByRole('button', { name: '30 min or less' }).click();
  await expect(h1(page)).toHaveText('30 min or less');
  const quick = page.locator('#app .rcchips').getByRole('button', { name: /^30 min or less/ });
  await expect(quick).toHaveAttribute('aria-pressed', 'true');
  const narrowed = await listCount(page);
  await quick.click();
  await expect(h1(page)).toHaveText('All dinners');
  await expect.poll(() => listCount(page)).toBeGreaterThan(narrowed);
  await page.goBack();
  // Before training: its list, with its line under it.
  await page.locator('#app .rcstarts').getByRole('button', { name: 'Before training' }).click();
  await expect(h1(page)).toHaveText('Before training');
  await expect(page.locator('#app small.foot').filter({ hasText: 'Before training: mostly carbohydrate' })).toHaveCount(
    1,
  );
  await page.context().close();
});

test('search: its own screen from the magnifier, the box focused; the meal first, then the other meals with theirs in brackets; Back to the page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickddd@example.com' });
  await toRecipes(page);
  await page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' }).click();
  const box = page.getByRole('searchbox', { name: 'Search recipes' });
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute('placeholder', 'Search');
  await page.screenshot({ path: 'test-results/recipespage/3-search-empty-390-light.png' });
  // Names (and ingredients, as before): every bowl is called "Load bowl …".
  await box.fill('load bowl');
  await expect(page.locator('#rc-h')).toHaveText(/^Dinner · \d+ matches$/);
  const n = Number(/(\d+)/.exec((await page.locator('#rc-h').textContent()) ?? '')?.[1]);
  expect(n).toBeGreaterThan(20);
  await expect(rows(page)).toHaveCount(20);
  await expect(page.locator('#rc-other')).toHaveText('Other meals');
  const other = await page.locator('.rcother .what').allTextContents();
  // (The bowls are too big for a snack's share here, so no snack.)
  for (const meal of ['breakfast', 'lunch'])
    expect(other.filter((t) => t.endsWith(`(${meal})`)).length, meal).toBeGreaterThan(0);
  expect(other.every((t) => /^Load bowl \d+ \((breakfast|lunch|snack)\)$/.test(t))).toBe(true);
  // Show 20 more for the meal, the focus on its first new row.
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(rows(page)).toHaveCount(40);
  await expect(rows(page).nth(20).getByRole('button')).toBeFocused();
  await page.screenshot({ path: 'test-results/recipespage/4-search-390-light.png', fullPage: true });
  // A lunch opens at its own meal's size; Back comes to the search as it was.
  const lunch = page.locator('.rcother > li').filter({ hasText: '(lunch)' }).first(),
    lunchName = ((await lunch.locator('.what').textContent()) ?? '').replace(' (lunch)', '');
  await lunch.getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name: lunchName, exact: true })).toBeVisible();
  await expect(page.getByText(/your lunch/i).first()).toBeVisible();
  await page.goBack();
  await expect(box).toHaveValue('load bowl');
  await expect(rows(page)).toHaveCount(40);
  // Nothing found says so.
  await box.fill('nothing like this');
  await expect(page.locator('#app .callout')).toHaveText('No recipes match.');
  await expect(page.locator('#rc-other')).toHaveCount(0);
  // Back to the page.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' })).toBeFocused();
  // Opened again: the box empty.
  await page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveValue('');
  await page.context().close();
});

for (const width of [320, 390])
  for (const dark of [false, true])
    test(`${width} px, 200% text, ${dark ? 'dark' : 'light'}: the page, a list and the search fit, every target 44 px`, async ({
      browser,
      baseURL,
    }) => {
      if (!baseURL) throw new Error('no baseURL');
      await importRecipes(baseURL);
      const who = `pick${width === 320 ? 'n' : 'w'}${dark ? 'd' : 'l'}@example.com`;
      const page = await open(browser, baseURL, { user: who, width, dark, big: true });
      await toRecipes(page);
      const tag = `${width}-200-${dark ? 'dark' : 'light'}`;
      await tapsAndWidth(page);
      // The meal's words stay whole ("Breakfast", not "Breakfas / t"): two a row where they fit, else one.
      expect(await splitWords(page, '#app .rcmeal .seg button')).toEqual([]);
      expect(await columns(page, '#app .rcmeal .seg')).toBe(width === 320 ? 1 : 2);
      // With Breakfast picked (bold) too.
      await meal(page, 'Breakfast').click();
      expect(await splitWords(page, '#app .rcmeal .seg button')).toEqual([]);
      await meal(page, 'Dinner').click();
      await expect(page.locator('#rc-kind')).toHaveText('What kind of dinner?');
      await page.screenshot({ path: `test-results/recipespage/5-pick-${tag}.png`, fullPage: true });
      await tiles(page).nth(1).click();
      await expect(rows(page).first()).toBeVisible();
      await tapsAndWidth(page);
      await page.screenshot({ path: `test-results/recipespage/6-list-${tag}.png`, fullPage: true });
      // The Filters sheet: whole words, every target 44 px, nothing sideways.
      await page.getByRole('button', { name: 'Add filter' }).click();
      await expect(page.locator('#sheet .rfsec').first()).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
      expect(await splitWords(page, '#sheet .rfsec .chip')).toEqual([]);
      await page.screenshot({ path: `test-results/recipespage/8-filters-${tag}.png` });
      await page.keyboard.press('Escape');
      await expect(page.locator('#sheet')).toHaveCount(0);
      await page.goBack();
      await page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' }).click();
      await page.getByRole('searchbox', { name: 'Search recipes' }).fill('load bowl');
      await expect(page.locator('#rc-other')).toBeVisible();
      await tapsAndWidth(page);
      await page.screenshot({ path: `test-results/recipespage/7-search-${tag}.png`, fullPage: true });
      await page.context().close();
    });

test('Filters › Clear keeps the dish (a family, Something different); filters that leave nothing say so, and Clear filters keeps the dish', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickeee@example.com' });
  await toRecipes(page);
  const list = await tileList(page);
  const [other, otherN] = list.at(-1) as [string, number];
  const [fam, famN] = list[1] as [string, number];
  await tiles(page).last().click();
  await expect(h1(page)).toHaveText(other);
  const quick = page.locator('#app .rcchips').getByRole('button', { name: /^30 min or less/ });
  await quick.click();
  await expect(quick).toHaveAttribute('aria-pressed', 'true');
  await filtersClear(page);
  await expect(quick).toHaveAttribute('aria-pressed', 'false');
  await expect(h1(page)).toHaveText('Something different');
  await expect.poll(() => listCount(page)).toBe(otherN);
  await page.goBack();
  await tiles(page).nth(1).click();
  await expect(h1(page)).toHaveText(fam);
  await quick.click();
  await filtersClear(page);
  await expect(h1(page)).toHaveText(fam);
  await expect.poll(() => listCount(page)).toBe(famN);
  // Quick and freezing together leave nothing (no bowl here freezes): say so, and Clear filters brings the dish's list
  // back.
  for (const name of ['30 min or less', 'Freezes'])
    await page.locator('#app .rcchips').getByRole('button', { name }).click();
  await expect(page.getByText('No recipes match.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(h1(page)).toHaveText(fam);
  await expect.poll(() => listCount(page)).toBe(famN);
  await page.context().close();
});

test('a new meal: the last meal’s tiles go until its own answer comes, so none can be tapped by mistake', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickfff@example.com' });
  await toRecipes(page);
  // Lunch's answer is slow.
  await page.route('**/api/recipes/search', async (r) => {
    const b = r.request().postDataJSON() as { filters: { meal: string } };
    if (b.filters.meal === 'lunch') await new Promise((ok) => setTimeout(ok, 2500));
    await r.continue().catch(() => {});
  });
  await meal(page, 'Lunch').click();
  await expect(page.locator('#rc-kind')).toHaveCount(0);
  await expect(tiles(page)).toHaveCount(0);
  await expect(page.locator('#app .rcstarts')).toHaveCount(0);
  await expect(page.locator('#app .rcstate')).toHaveText('Loading recipes…');
  // Then lunch's own.
  await expect(page.locator('#rc-kind')).toHaveText('What kind of lunch?', { timeout: 10_000 });
  await expect(tiles(page).first().locator('.what')).toHaveText('All lunches');
  await page.context().close();
});

test('Back to the page after many quick chips: the focus on the tile, the page where it was; a tile opened again starts at the top', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickggg@example.com' });
  await toRecipes(page);
  await tiles(page).nth(1).click();
  await expect(rows(page).first()).toBeVisible();
  const chip = (name: string) => page.locator('#app .rcchips').getByRole('button', { name: new RegExp(`^${name}`) });
  for (const name of ['30 min or less', 'Freezes', 'Before training', '30 min or less', 'Freezes', 'Before training']) {
    await chip(name).click();
    await expect(status(page)).not.toHaveText('Loading recipes…');
  }
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(tiles(page).nth(1)).toBeFocused();
  // All dinners: Show 20 more, a recipe far down, Back twice; the page's line still says the meal's count.
  await tiles(page).first().click();
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(rows(page)).toHaveCount(40);
  await rows(page).nth(36).getByRole('button').click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipe');
  await page.goBack();
  await expect(rows(page)).toHaveCount(40);
  await page.goBack();
  await expect(h1(page)).toHaveText('Recipes');
  const all = (await tileList(page))[0]?.[1];
  await expect(status(page)).toHaveText(`${all} recipes`);
  // The same tile again: its list from the top, not where the recipe was.
  await tiles(page).first().click();
  await expect(h1(page)).toHaveText('All dinners');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(10);
  await page.context().close();
});

test('a list’s address keeps its meal and dish: a reload shows the same list', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickhhh@example.com' });
  await toRecipes(page);
  await meal(page, 'Lunch').click();
  await expect(page.locator('#rc-kind')).toHaveText('What kind of lunch?');
  const list = await tileList(page);
  for (const at of [1, list.length - 1]) {
    const [name, n] = list[at] as [string, number];
    await tiles(page).nth(at).click();
    await expect(h1(page)).toHaveText(name);
    await page.reload();
    await expect(h1(page)).toHaveText(name);
    await expect.poll(() => listCount(page)).toBe(n);
    await expect(page.locator('#rc-h')).toHaveText(/ lunch(es)? · best fit first$/);
    await page.getByRole('button', { name: 'Back to Recipes' }).click();
    await expect(h1(page)).toHaveText('Recipes');
  }
  // A start chip's list too.
  await meal(page, 'Dinner').click();
  await page.locator('#app .rcstarts').getByRole('button', { name: '30 min or less' }).click();
  await expect(h1(page)).toHaveText('30 min or less');
  await page.reload();
  await expect(h1(page)).toHaveText('30 min or less');
  await expect(page.locator('#app .rcchips').getByRole('button', { name: /^30 min or less/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.context().close();
});

test('search: old results never stand for new words, no "No recipes match." before the answer, Other meals asked again after a failure', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickiii@example.com' });
  let othersDown = true;
  await page.route('**/api/recipes/search', async (r) => {
    const b = r.request().postDataJSON() as { q: string; filters: { meal: string } };
    if (othersDown && b.filters.meal !== 'dinner') return r.abort('internetdisconnected');
    // "load bowl 4" answers slowly.
    if (b.q.endsWith('4')) await new Promise((ok) => setTimeout(ok, 2000));
    await r.continue().catch(() => {});
  });
  await toRecipes(page);
  await page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' }).click();
  const box = page.getByRole('searchbox', { name: 'Search recipes' });
  await box.fill('load bowl');
  await expect(rows(page).first()).toBeVisible();
  // New words with a slow answer: the old rows go at once.
  await box.fill('load bowl 4');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#app .rcstate')).toHaveText('Loading recipes…');
  await expect(page.locator('#rc-h')).toHaveText(/^Dinner · \d+ match/, { timeout: 10_000 });
  // Nothing found, then words that do find something: no "No recipes match." while their answer is on its way.
  await box.fill('zzzz');
  await expect(page.locator('#app .callout')).toHaveText('No recipes match.');
  await box.fill('load bowl 4');
  await expect(page.locator('#app .rcstate')).toHaveText('Loading recipes…');
  await expect(page.locator('#app .callout')).toHaveCount(0);
  await expect(page.locator('#rc-h')).toHaveText(/^Dinner · \d+ match/, { timeout: 10_000 });
  // The other meals couldn't load: none, and the status says only the dinners.
  await expect(page.locator('#rc-other')).toHaveCount(0);
  await expect(status(page)).toHaveText(/^Dinner · \d+ match(es)?$/);
  // Back online; a recipe and Back: the same words ask the other meals again.
  othersDown = false;
  await rows(page).first().getByRole('button').click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipe');
  await page.goBack();
  await expect(page.locator('#rc-other')).toHaveText('Other meals');
  await expect(status(page)).toHaveText(/^Dinner · \d+ match(es)? · \d+ in other meals$/);
  await page.context().close();
});

test('a list’s address for a meal not offered now (snack, eating 3 times a day): the first meal’s list, and a quick chip stays on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickjjj@example.com', eats: 3 });
  await page.goto('/#diet/recipelist/snack/all');
  await expect(h1(page)).toHaveText('All breakfasts');
  await expect(rows(page).first()).toBeVisible();
  const quick = page.locator('#app .rcchips').getByRole('button', { name: /^30 min or less/ });
  await quick.click();
  await expect(quick).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  await expect(quick).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});

test('the meal control keeps whole words with any meal picked, from 320 to 430 px at 150% to 200% text; two a row only where they fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickkkk@example.com' });
  await toRecipes(page);
  const seg = '#app .rcmeal .seg';
  for (const pick of ['Breakfast', 'Lunch', 'Dinner', 'Snack']) {
    await meal(page, pick).click();
    await expect(meal(page, pick)).toHaveAttribute('aria-checked', 'true');
    for (const width of [320, 340, 360, 375, 390, 414, 430])
      for (const text of [150, 175, 200]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((t) => {
          document.documentElement.style.fontSize = `${t}%`;
        }, text);
        expect(await splitWords(page, `${seg} button`), `${pick} at ${width} px, ${text}%`).toEqual([]);
      }
  }
  // Where two a row fit (390 px with 200% text) they stay; a small phone with large text gets one a row.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await columns(page, seg)).toBe(2);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await columns(page, seg)).toBe(1);
  await page.context().close();
});

test('Forward after another meal on the Recipes page: the list opened before, not the new meal’s', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'pickmmm@example.com' });
  await toRecipes(page);
  const [name, n] = (await tileList(page))[1] as [string, number];
  await tiles(page).nth(1).click();
  await expect(h1(page)).toHaveText(name);
  await page.goBack();
  await expect(h1(page)).toHaveText('Recipes');
  await meal(page, 'Lunch').click();
  await expect(page.locator('#rc-kind')).toHaveText('What kind of lunch?');
  await page.goForward();
  await expect(h1(page)).toHaveText(name);
  await expect.poll(() => listCount(page)).toBe(n);
  await expect(page.locator('#rc-h')).toHaveText(/ dinners? · best fit first$/);
  await page.context().close();
});
