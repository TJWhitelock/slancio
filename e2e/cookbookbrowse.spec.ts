// Cookbook browsing at scale (owner's mockup r1, 24 Dec 2026): under the quick chips, the Dish row (All, then the
// dish families the meal has, each with how many recipes, biggest first; one at a time, as a radio group), and the
// list 20 at a time with Show 20 more, its foot and its status line; Back keeps every page and where it was. Made-up
// recipes in bulk (test/recipes/loadgen.ts: copies of the made-up export's test bowls) go through the real import
// script into the local server's throwaway database. The clock is pinned (a Wednesday at 18:10: dinner). Made-up
// people and recipes only.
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
  const dir = mkdtempSync(join(tmpdir(), 'cookbookbrowse-e2e-')),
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
  w: { user: string; width?: number; height?: number; dark?: boolean; big?: boolean },
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w.width ?? 390, height: w.height ?? 844 },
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
      c.settings.diet = 'any';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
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
const rows = (page: Page) => page.locator('.rclist > li');
const dish = (page: Page) => page.locator('#app').getByRole('radiogroup', { name: 'Dish' });
const heading = (page: Page) => page.locator('#rc-h');
async function toRecipes(page: Page): Promise<void> {
  await page.goto('/#diet');
  await page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(rows(page).first()).toBeVisible();
}
/** Each choice on the Dish row: its words and its count ("Curry and dal 41" → ['Curry and dal', 41]). */
async function choices(page: Page): Promise<[string, number][]> {
  return (await dish(page).getByRole('radio').allTextContents()).map((t) => {
    const m = /^(.*) (\d+)$/.exec(t.trim());
    return [m?.[1] ?? t, Number(m?.[2])];
  });
}
/** How many the heading says: "64 recipes · sized for you". */
async function matched(page: Page): Promise<number> {
  return Number(/^(\d+) recipes?/.exec((await heading(page).textContent()) ?? '')?.[1]);
}

test.afterAll(async ({ baseURL }) => {
  if (baseURL)
    await fetch(`${baseURL}__d1`, {
      method: 'POST',
      body: JSON.stringify({ sql: 'UPDATE recipe_live SET import_id = NULL WHERE one = 1' }),
    });
});

test('the Dish row: All and each family with its count, biggest first; one at a time, by tap or arrow keys; a new meal drops it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'brdisha@example.com' });
  await toRecipes(page);
  await expect(dish(page)).toBeVisible();
  // "Dish" is said once, by the group.
  await expect(page.locator('.rcdish > .over')).toHaveText('Dish');
  const all = await matched(page);
  expect(all).toBeGreaterThan(20);
  const list = await choices(page);
  expect(list[0]).toEqual(['All', all]);
  const fams = list.slice(1);
  expect(fams.length).toBeGreaterThan(2);
  expect(fams.reduce((t, [, n]) => t + n, 0)).toBe(all);
  expect(fams.map(([, n]) => n)).toEqual([...fams.map(([, n]) => n)].sort((a, b) => b - a));
  await expect(dish(page).getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
  // Each chip 44 px high, its words and count whole (the row scrolls; a chip never squeezes).
  for (const b of await dish(page).getByRole('radio').all()) {
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(await b.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
  await page.screenshot({ path: 'test-results/br/1-dish-row-390-light.png', fullPage: true });
  // A tap on the biggest family: the list is that family's, and the row and its counts stay.
  const [name, n] = fams[0] as [string, number];
  await dish(page)
    .getByRole('radio', { name: `${name} ${n}` })
    .click();
  await expect(heading(page)).toHaveText(`${n} ${n === 1 ? 'recipe' : 'recipes'} · sized for you`);
  await expect(rows(page)).toHaveCount(Math.min(20, n));
  expect(await choices(page)).toEqual(list);
  await expect(dish(page).getByRole('radio', { name: `${name} ${n}` })).toHaveAttribute('aria-checked', 'true');
  // The Filters count leaves it out: it is on the list, not in Filters.
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
  // Arrow keys move the choice, and the focus with it.
  await dish(page)
    .getByRole('radio', { name: `${name} ${n}` })
    .press('ArrowRight');
  const [name2, n2] = fams[1] as [string, number];
  const second = dish(page).getByRole('radio', { name: `${name2} ${n2}` });
  await expect(second).toHaveAttribute('aria-checked', 'true');
  await expect(second).toBeFocused();
  await expect(heading(page)).toHaveText(`${n2} ${n2 === 1 ? 'recipe' : 'recipes'} · sized for you`);
  // A meal without that family: All again, with that meal's own families.
  await page
    .locator('#app')
    .getByRole('radiogroup', { name: 'Meal' })
    .getByRole('radio', { name: 'Breakfast' })
    .click();
  await expect(dish(page).getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
  await expect(dish(page).getByRole('radio', { name: new RegExp(`^${name2} `) })).toHaveCount(0);
  expect((await choices(page))[0]?.[1]).toBe(await matched(page));
  await page.context().close();
});

test('Show 20 more: the next 20 with the focus on the first, the status says how many; Back keeps them all, where it was, without asking again', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'brdishb@example.com', dark: true });
  await toRecipes(page);
  const all = await matched(page);
  await expect(rows(page)).toHaveCount(20);
  // Nothing opened yet: only how many are shown.
  await expect(page.locator('.rcfoot')).toHaveText(`20 of ${all}`);
  await page.screenshot({ path: 'test-results/br/2-list-390-dark.png', fullPage: true });
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(rows(page)).toHaveCount(40);
  await expect(rows(page).nth(20).getByRole('button')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: `40 of ${all}` })).toHaveCount(1);
  await expect(page.locator('.rcfoot')).toHaveText(`40 of ${all}`);
  // Each recipe once.
  const codes = await rows(page)
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-opener')));
  expect(new Set(codes).size).toBe(40);
  // Open one from the second page, then Back.
  const row = rows(page).nth(27);
  const name = (await row.locator('.what').textContent()) ?? '';
  await row.scrollIntoViewIfNeeded();
  const top = async (): Promise<number> => Math.round((await row.boundingBox())?.y ?? -1);
  const was = await top();
  await row.getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  let asked = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/recipes/search')) asked++;
  });
  await page.goBack();
  await expect(rows(page)).toHaveCount(40);
  await expect(rows(page).nth(27).getByRole('button')).toBeFocused();
  // (Within a pixel: the page can come back at a fraction of one.)
  await expect.poll(async () => Math.abs((await top()) - was)).toBeLessThanOrEqual(1);
  await page.waitForTimeout(500);
  expect(asked).toBe(0);
  // A new list: the recipe opened goes after the others like it, and the foot says so.
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(page.getByRole('radio', { name: 'Lunch' })).toHaveAttribute('aria-checked', 'true');
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  await expect(page.locator('.rcfoot')).toHaveText(`20 of ${all} · Recipes you haven’t opened come first`);
  await expect(rows(page)).toHaveCount(20);
  await page.screenshot({ path: 'test-results/br/3-opened-foot-390-dark.png', fullPage: true });
  await page.context().close();
});

test('320 px with 200% text, light: the Dish row scrolls on its own, nothing else goes sideways, Show 20 more fits', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'brdishc@example.com', width: 320, big: true });
  await toRecipes(page);
  await expect(dish(page)).toBeVisible();
  // Once the page has slid in (navslide.spec.ts has the moment it moves), nothing goes past the screen's edge but the
  // Dish row's own chips, which scroll inside it.
  await page.waitForFunction(() => !document.documentElement.classList.contains('moving'));
  const past = () =>
    page.evaluate(() => [
      document.documentElement.scrollWidth,
      ...[...document.querySelectorAll('#app, #app *')]
        .filter((e) => e.getBoundingClientRect().right > 320.5 && !e.closest('[role=radiogroup][aria-label=Dish]'))
        .map((e) => `${e.tagName}.${e.className}`),
    ]);
  expect(await past()).toEqual([320]);
  // The row is wider than the screen and scrolls inside itself.
  expect(await dish(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  // The last family, by keyboard: it scrolls into view.
  await dish(page).getByRole('radio').first().focus();
  await page.keyboard.press('End');
  const last = dish(page).getByRole('radio').last();
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute('aria-checked', 'true');
  await expect(last).toBeInViewport();
  await page.keyboard.press('Home');
  await expect(dish(page).getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
  await expect(dish(page).getByRole('radio').first()).toBeFocused();
  await expect(dish(page).getByRole('radio').first()).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/br/4-dish-row-320-200.png' });
  const more = page.getByRole('button', { name: 'Show 20 more' });
  await more.scrollIntoViewIfNeeded();
  const box = await more.boundingBox();
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 999) <= 320).toBe(true);
  expect(await past()).toEqual([320]);
  await page.screenshot({ path: 'test-results/br/5-show-more-320-200.png' });
  await page.context().close();
});
