// Cookbook browsing at scale (owner's mockup r1, 24 Dec 2026; since the Recipes page, 25 Dec, the dish is a tile on that
// page: e2e/recipespage.spec.ts): the list 20 at a time with Show 20 more, its foot and its status line; Back keeps
// every page and where it was. Made-up recipes in bulk (test/recipes/loadgen.ts: copies of the made-up export's test
// bowls) go through the real import script into the local server's throwaway database. The clock is pinned (a
// Wednesday at 18:10: dinner). Made-up people and recipes only.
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
const heading = (page: Page) => page.locator('#rc-h');
/** The Recipes page (25 Dec), then its All dinners tile (the clock is at dinner time). */
async function toRecipes(page: Page): Promise<void> {
  await page.goto('/#diet');
  await page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await page.locator('#app .rctiles .rctile').first().click();
  await expect(page.locator('#app .navbar h1')).toHaveText('All dinners');
  await expect(rows(page).first()).toBeVisible();
  await page.waitForFunction(() => !document.querySelector('#app')?.getAnimations().length);
}
/** How many the heading says: "64 dinners · best fit first". */
async function matched(page: Page): Promise<number> {
  return Number(/^(\d+) /.exec((await heading(page).textContent()) ?? '')?.[1]);
}

test.afterAll(async ({ baseURL }) => {
  if (baseURL)
    await fetch(`${baseURL}__d1`, {
      method: 'POST',
      body: JSON.stringify({ sql: 'UPDATE recipe_live SET import_id = NULL WHERE one = 1' }),
    });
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
  await expect(page.locator('#app > p.sr[role="status"]').filter({ hasText: `40 of ${all}` })).toHaveCount(1);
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
  // A new list (another meal on the Recipes page, then dinner's again): the recipe opened goes after the others like
  // it, and the foot says so.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  const meal = page.locator('#app').getByRole('radiogroup', { name: 'Meal' });
  await meal.getByRole('radio', { name: 'Lunch' }).click();
  await expect(page.getByRole('radio', { name: 'Lunch' })).toHaveAttribute('aria-checked', 'true');
  await meal.getByRole('radio', { name: 'Dinner' }).click();
  await expect(page.locator('#rc-kind')).toHaveText('What kind of dinner?');
  await page.locator('#app .rctiles .rctile').first().click();
  await expect(page.locator('.rcfoot')).toHaveText(`20 of ${all} · Close matches you haven’t opened come first`);
  await expect(rows(page)).toHaveCount(20);
  await page.screenshot({ path: 'test-results/br/3-opened-foot-390-dark.png', fullPage: true });
  await page.context().close();
});

test('320 px with 200% text, light: nothing on the list goes sideways, Show 20 more fits', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  // Run again and again (--repeat-each, for a race), each run its own made-up person: brdishc, brdishcb, brdishcc...
  const run = test.info().repeatEachIndex,
    tag = run ? String.fromCharCode(97 + (run % 26)).repeat(1 + Math.floor(run / 26)) : '';
  const page = await open(browser, baseURL, { user: `brdishc${tag}@example.com`, width: 320, big: true });
  await toRecipes(page);
  // Once the page has slid in (navslide.spec.ts has the moment it moves), nothing goes past the screen's edge.
  const past = () =>
    page.evaluate(() => [
      document.documentElement.scrollWidth,
      ...[...document.querySelectorAll('#app, #app *')]
        .filter((e) => e.getBoundingClientRect().right > 320.5)
        .map((e) => `${e.tagName}.${e.className}`),
    ]);
  expect(await past()).toEqual([320]);
  await page.screenshot({ path: 'test-results/br/4-list-320-200.png' });
  const more = page.getByRole('button', { name: 'Show 20 more' });
  await more.scrollIntoViewIfNeeded();
  const box = await more.boundingBox();
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 999) <= 320).toBe(true);
  expect(await past()).toEqual([320]);
  await page.screenshot({ path: 'test-results/br/5-show-more-320-200.png' });
  await page.context().close();
});

test('the same recipes imported again between pages: Show 20 more starts the list again from the top, and says so', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'brdishe@example.com' });
  await toRecipes(page);
  const all = await matched(page);
  await expect(rows(page)).toHaveCount(20);
  // A correction from the kitchen: the same recipes, the same count, a new import.
  await importRecipes(baseURL);
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(page.locator('#app > p.sr[role="status"]')).toHaveText('The list was updated, so it’s back at the top.');
  await expect(rows(page)).toHaveCount(20);
  await expect(rows(page).first().getByRole('button')).toBeFocused();
  expect(await matched(page)).toBe(all);
  // Then it pages on as before.
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(rows(page)).toHaveCount(40);
  const codes = await rows(page)
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-opener')));
  expect(new Set(codes).size).toBe(40);
  await page.context().close();
});

/** A stand-in Worker for the Dish row: each meal's families and recipes, `pick(body)` saying what one search answers
 *  (its rows' count, its families, and how long it is held back). */
async function dishStandIn(
  page: Page,
  pick: (b: { filters: { meal: string; family?: string; readyIn?: number } }) => {
    n: number;
    families: { family: string; n: number }[];
    wait?: number;
  },
): Promise<void> {
  await page.route('**/api/recipes/status', (r) => r.fulfill({ json: { live: true, import_id: 'imp-made-up' } }));
  await page.route('**/api/recipes/search', async (r) => {
    const b = r.request().postDataJSON() as { offset?: number; filters: { meal: string; family?: string } },
      how = pick(b),
      from = b.offset ?? 0;
    if (how.wait) await new Promise((ok) => setTimeout(ok, how.wait));
    return r
      .fulfill({
        json: {
          live: true,
          import_id: 'imp-made-up',
          order: 'imp-made-up 2026-12-14',
          rows: Array.from({ length: Math.max(0, Math.min(20, how.n - from)) }, (_, i) => ({
            code: `t-${b.filters.meal}-${b.filters.family ?? 'all'}-${from + i}`,
            name: `Made-up ${b.filters.meal} ${b.filters.family ?? 'dish'} ${from + i + 1}`,
            meal: b.filters.meal,
            diet: 'vegan',
            minutes: 10,
            kcal: 600,
            protein: 40,
            pct: 100,
          })),
          matched: how.n,
          left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
          families: how.families,
        },
      })
      .catch(() => {});
  });
}

test('a change undone before its answer comes: the list as it was, not left busy', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'brundo@example.com' });
  // 30 min's answer is slow.
  await dishStandIn(page, (b) =>
    b.filters.readyIn ? { n: 5, families: [], wait: 1500 } : { n: 45, families: [{ family: 'curry', n: 45 }] },
  );
  await toRecipes(page);
  const more = page.getByRole('button', { name: 'Show 20 more' });
  await expect(more).not.toHaveAttribute('aria-disabled');
  const quick = page.locator('#app .rcchips').getByRole('button', { name: /^30 min or less/ });
  await quick.click();
  await expect(more).toHaveAttribute('aria-disabled', 'true');
  await quick.click();
  await expect(quick).toHaveAttribute('aria-pressed', 'false');
  // Back to the list on screen: Show 20 more works again, and adds the next 20.
  await expect(more).not.toHaveAttribute('aria-disabled', { timeout: 4000 });
  await more.click();
  await expect(rows(page)).toHaveCount(40);
  await page.context().close();
});
