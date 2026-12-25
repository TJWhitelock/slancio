// The cookbook at scale (23 Dec 2026): an export from the kitchen's tool version 14 carries "Also leave out" tags on
// every recipe, so once it is imported the ticks under Diet in Settings › Nutrition are offered, and a tick narrows the
// Recipes list; with a pre-training recipe live, Before training is offered on the list and in Filters, and those rows
// show their band and carbohydrate. The made-up export (test/recipes/export) goes through the real import script into
// the local server's throwaway database; the status call and the search are the real Worker's. The clock is pinned (a
// Wednesday at 18:10: dinner). Made-up people and recipes only.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { main } from '../scripts/recipe-import.ts';
import { fixturePlan, seed } from './fixture.ts';
import { openSettings } from './shell.ts';

test.use({ actionTimeout: 15_000 });

const EXPORT = join(import.meta.dirname, '..', 'test', 'recipes', 'export', 'made-up-export.json');
const ENV = {
  CLOUDFLARE_API_TOKEN: 'made-up-token-for-the-test',
  CLOUDFLARE_ACCOUNT_ID: 'ab'.repeat(16),
  SLANCIO_D1_ID: '66666666-7777-8888-9999-000000000000',
};
/** Wednesday 16 Dec 2026, 18:10. */
const AT = new Date(2026, 11, 16, 18, 10);

async function importRecipes(baseURL: string): Promise<void> {
  const out: string[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'cookbookscale-e2e-')),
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

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.track.kcal = true;
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      c.settings.diet = 'any';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const app = (p: Page) => p.locator('#app');
const rows = (page: Page) => page.locator('.rclist > li');
/** The Recipes page (25 Dec), then its first tile: All dinners (the clock is at dinner time). */
async function toList(page: Page): Promise<void> {
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(app(page).locator('.navbar h1')).toHaveText('All dinners');
  await expect(rows(page).first()).toBeVisible();
}
/** Back to the Recipes page, a meal, and its All tile. */
async function allOf(page: Page, meal: string): Promise<void> {
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await app(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: meal }).click();
  await expect(app(page).locator('#rc-kind')).toHaveText(`What kind of ${meal.toLowerCase()}?`);
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(app(page).locator('.navbar h1')).toHaveText(/^All /);
}
async function dinnerNames(page: Page): Promise<string[]> {
  await toList(page);
  return (await rows(page).locator('.what').allTextContents()).sort();
}

test.afterAll(async ({ baseURL }) => {
  if (baseURL)
    await fetch(`${baseURL}__d1`, {
      method: 'POST',
      body: JSON.stringify({ sql: 'UPDATE recipe_live SET import_id = NULL WHERE one = 1' }),
    });
});

test('a tool 14 import offers the Also leave out ticks, and Onion and garlic narrows the list', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, 'cbscaleleave@example.com');
  const all = await dinnerNames(page);
  // The made-up export's high-protein dinners.
  expect(all).toHaveLength(7);
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Nutrition/ })
    .click();
  const group = app(page).getByRole('group', { name: 'Also leave out' });
  await expect(group).toBeVisible();
  await group.getByRole('button', { name: 'Onion and garlic', exact: true }).click();
  await expect(group.getByRole('button', { name: 'Onion and garlic', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.screenshot({ path: 'test-results/cb/1-leave-out-ticks.png', fullPage: true });
  // The dinners tagged with neither onion nor garlic.
  expect(await dinnerNames(page)).toEqual([
    'Test bowl, a counted anchor',
    "Test bowl, a spoon of water and a drained tin's yield",
    'Test bowl, wording for kilograms, litres, whole packs and handfuls',
  ]);
  await page.screenshot({ path: 'test-results/cb/2-list-no-onion-garlic.png', fullPage: true });
});

test('Before training: a quick chip and a Filters choice once the import has a pre-training recipe; its rows show carbs', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, 'cbscalefuel@example.com');
  await toList(page);
  await allOf(page, 'Snack');
  await expect(rows(page)).toHaveCount(2);
  const chip = app(page).locator('.rcchips').getByRole('button', { name: 'Before training', exact: true });
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  // The pre-training snack says its band in any list, with its carbohydrate.
  const fuelRow = rows(page).filter({ hasText: 'Test bowl, before training' });
  await expect(fuelRow).toContainText('Before training · 1 to 3 hours');
  await expect(fuelRow.locator('small').first()).toHaveText(/^\d+ min · \d+ kcal · \d+ g protein · \d+ g carbs$/);
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Clear all' })).toBeVisible();
  await expect(page.getByText('Before training: mostly carbohydrate, low in fat and fibre.')).toBeVisible();
  const box = await chip.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: 'test-results/cb/3-before-training-list.png', fullPage: true });
  // Dinner, from the Recipes page's Before training (25 Dec): the dinner with the 3 to 4 hour band.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await app(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  await expect(app(page).locator('#rc-kind')).toHaveText('What kind of dinner?');
  await app(page).locator('.rcstarts').getByRole('button', { name: 'Before training', exact: true }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Before training');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Before training · 3 to 4 hours');
  // In Filters: its own choice, with the same line; Clear takes it off.
  await page.getByRole('button', { name: 'Add filter' }).click();
  const sheet = page.locator('#sheet');
  const pick = sheet.getByRole('button', { name: /^Before training \d+$/ });
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
  // To the sheet's end, past the Show button's bar, for the picture.
  await sheet.evaluate((root) => {
    for (const el of [root, ...root.querySelectorAll('*')])
      if (el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = 1e6;
  });
  await expect(sheet.getByText('Before training: mostly carbohydrate, low in fat and fibre.')).toBeVisible();
  await page.screenshot({ path: 'test-results/cb/4-before-training-filters.png' });
  await sheet.getByRole('button', { name: 'Clear all', exact: true }).click();
  await expect(pick).toHaveAttribute('aria-pressed', 'false');
  // Nothing of it on Today.
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(app(page).getByText(/Before training/)).toHaveCount(0);
});

test('Before training is not offered while no live recipe has a band', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, 'cbscalenofuel@example.com');
  await page.route('**/api/recipes/status', (r) =>
    r.fulfill({ json: { live: true, import_id: 'made-up', tags: true } }),
  );
  await page.reload();
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(app(page).locator('.rctiles .rctile').first()).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Before training' })).toHaveCount(0);
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(rows(page).first()).toBeVisible();
  await expect(app(page).locator('.rcchips').getByRole('button', { name: 'Before training' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add filter' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Filters' })).toBeVisible();
  await expect(page.locator('#sheet').getByText('Before training')).toHaveCount(0);
});

/** Every button in `sel` is 44 px or more each way, and nothing scrolls sideways. */
async function tapsFit(page: Page, sel: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
  const small = await page.locator(sel).evaluate((root) =>
    [...root.querySelectorAll('button')]
      .map((b) => ({ t: (b.textContent ?? '').trim().slice(0, 24), r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5))
      .map(({ t, r }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small, 'small targets').toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
}

test('Cuisine in Filters: the cuisines the meal has, the big four first; picked ones narrow the list and show as chips', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, 'cbscalecuisine@example.com');
  await toList(page);
  await expect(rows(page)).toHaveCount(7);
  await page.getByRole('button', { name: 'Add filter' }).click();
  const sheet = page.locator('#sheet');
  const group = sheet.getByRole('group', { name: 'Cuisine' });
  // The made-up dinners' cuisines: the big four first (Italian, Chinese, British, Indian), then the rest by name.
  await expect(group.getByRole('button')).toHaveText([
    /^Italian \d+$/,
    /^Chinese \d+$/,
    /^British \d+$/,
    /^Indian \d+$/,
    /^American \d+$/,
    /^Mexican \d+$/,
    /^Spanish \d+$/,
  ]);
  for (const b of await group.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  await tapsFit(page, '#sheet');
  await group.getByRole('button', { name: /^Italian \d+$/ }).click();
  await expect(group.getByRole('button', { name: /^Italian \d+$/ })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'test-results/cb/5-cuisine-filters.png' });
  await sheet.getByRole('button', { name: /^Show 1 / }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Test bowl, a counted anchor');
  await expect(page.getByRole('button', { name: 'Clear all' })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Remove Italian' });
  await expect(remove).toBeVisible();
  await page.screenshot({ path: 'test-results/cb/6-cuisine-list.png' });
  await remove.click();
  await expect(rows(page)).toHaveCount(7);
  await expect(page.getByRole('button', { name: 'Clear all' })).toHaveCount(0);
  // Italian again, then Lunch (the made-up lunches have no Italian): the filter carries over (25 Dec), so the Recipes
  // page says nothing matches, with the chip to take it off; then Lunch lists its recipes.
  await page.getByRole('button', { name: 'Add filter' }).click();
  await sheet
    .getByRole('group', { name: 'Cuisine' })
    .getByRole('button', { name: /^Italian \d+$/ })
    .click();
  await sheet.getByRole('button', { name: /^Show 1 / }).click();
  await expect(page.getByRole('button', { name: 'Remove Italian' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await app(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(app(page).locator('.callout').getByText('No recipes match.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove Italian' }).click();
  await expect(app(page).locator('#rc-kind')).toHaveText('What kind of lunch?');
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(page.getByRole('button', { name: 'Remove Italian' })).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText('No recipes match.')).toHaveCount(0);
});

test('Cuisine past 8: More… shows the rest and moves the focus to it; a chip unpicked keeps the focus; 320 px, 200% text', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, 'cbscalecuisinemore@example.com');
  await page.setViewportSize({ width: 320, height: 700 });
  // More cuisines than the made-up dinners have, added to the real answer.
  await page.route('**/api/recipes/search', async (r) => {
    const res = await r.fetch();
    const j = (await res.json()) as { cuisines?: string[]; facets?: { cuisines?: Record<string, number> } };
    await r.fulfill({
      response: res,
      json: {
        ...j,
        cuisines: [...(j.cuisines ?? []), 'thai', 'greek', 'turkish'],
        facets: { ...j.facets, cuisines: { ...j.facets?.cuisines, thai: 1, greek: 1, turkish: 1 } },
      },
    });
  });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await toList(page);
  await page.getByRole('button', { name: 'Add filter' }).click();
  const group = page.locator('#sheet').getByRole('group', { name: 'Cuisine' });
  await expect(group.getByRole('button')).toHaveText([
    /^Italian \d+$/,
    /^Chinese \d+$/,
    /^British \d+$/,
    /^Indian \d+$/,
    /^American \d+$/,
    /^Greek \d+$/,
    /^Mexican \d+$/,
    /^Spanish \d+$/,
    'More…',
  ]);
  const more = group.getByRole('button', { name: 'More…' });
  await tapsFit(page, '#sheet');
  await page.screenshot({ path: 'test-results/cb/7-cuisine-320-200.png' });
  // By keyboard: More… shows the rest and the focus goes on to the first of them.
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(group.getByRole('button', { name: /^Thai \d+$/ })).toBeFocused();
  await expect(group.getByRole('button')).toHaveText([
    /^Italian \d+$/,
    /^Chinese \d+$/,
    /^British \d+$/,
    /^Indian \d+$/,
    /^American \d+$/,
    /^Greek \d+$/,
    /^Mexican \d+$/,
    /^Spanish \d+$/,
    /^Thai \d+$/,
    /^Turkish \d+$/,
  ]);
  await tapsFit(page, '#sheet');
  // Turkish (past the first 8) picked by keyboard and shown; opened again, the list is collapsed with Turkish kept.
  await group.getByRole('button', { name: /^Turkish \d+$/ }).focus();
  await page.keyboard.press('Space');
  await expect(group.getByRole('button', { name: /^Turkish \d+$/ })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#sheet').getByRole('button', { name: /^Show/ }).click();
  await expect(page.getByRole('button', { name: 'Remove Turkish' })).toBeVisible();
  await page.getByRole('button', { name: 'Add filter' }).click();
  const again = page.locator('#sheet').getByRole('group', { name: 'Cuisine' });
  const turkish = again.getByRole('button', { name: /^Turkish \d+$/ });
  await expect(again.getByRole('button', { name: 'More…' })).toBeVisible();
  await expect(turkish).toHaveAttribute('aria-pressed', 'true');
  // Unpicked by keyboard: it stays where it is, with the focus on it, until the sheet closes.
  await turkish.focus();
  await page.keyboard.press('Space');
  await expect(turkish).toHaveAttribute('aria-pressed', 'false');
  await expect(turkish).toBeFocused();
  await page.context().close();
});
