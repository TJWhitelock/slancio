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
/** The dish picked is wholly in sight within its row (which scrolls) and on the screen. */
async function pickedInSight(page: Page): Promise<boolean> {
  return dish(page).evaluate((row) => {
    const on = row.querySelector('[aria-checked="true"]');
    if (!on) return false;
    const r = row.getBoundingClientRect(),
      c = on.getBoundingClientRect();
    return c.left >= r.left - 0.5 && c.right <= r.right + 0.5 && c.left >= 0 && c.right <= window.innerWidth;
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
  // A new list: the recipe opened goes after the others like it, and the foot says so.
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(page.getByRole('radio', { name: 'Lunch' })).toHaveAttribute('aria-checked', 'true');
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  await expect(page.locator('.rcfoot')).toHaveText(`20 of ${all} · Close matches you haven’t opened come first`);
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
  // Run again and again (--repeat-each, for a race), each run its own made-up person: brdishc, brdishcb, brdishcc...
  const run = test.info().repeatEachIndex,
    tag = run ? String.fromCharCode(97 + (run % 26)).repeat(1 + Math.floor(run / 26)) : '';
  const page = await open(browser, baseURL, { user: `brdishc${tag}@example.com`, width: 320, big: true });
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

test('the dish picked stays in sight: after Back, and after a meal with the same families; Filters › Clear keeps it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'brdishd@example.com', width: 320 });
  await toRecipes(page);
  // The last family, at the far end of the row.
  await dish(page).getByRole('radio').first().focus();
  await page.keyboard.press('End');
  const last = dish(page).locator('[aria-checked="true"]');
  const name = (await last.textContent())?.replace(/ \d+$/, '') ?? '';
  await expect.poll(() => pickedInSight(page)).toBe(true);
  expect(await dish(page).evaluate((row) => row.scrollLeft)).toBeGreaterThan(0);
  await expect(rows(page).first()).toBeVisible();
  // Back from one of its recipes: the row is drawn again, with the dish picked in sight, the page where it was.
  await rows(page).first().getByRole('button').click();
  await expect(page.locator('#app .navbar h1')).not.toHaveText('Recipes');
  await page.goBack();
  await expect(rows(page).first()).toBeVisible();
  await expect(dish(page).locator('[aria-checked="true"]')).toHaveText(new RegExp(`^${name} \\d+$`));
  expect(await pickedInSight(page)).toBe(true);
  await expect(rows(page).first().getByRole('button')).toBeFocused();
  // Swiped back to the start, then Lunch, which has the same families (its own counts, in its own order): still
  // picked, and brought back into sight.
  await dish(page).evaluate((row) => {
    row.scrollLeft = 0;
  });
  expect(await pickedInSight(page)).toBe(false);
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(rows(page).first()).toContainText(/Load bowl/);
  await expect(page.locator('#app').getByRole('radio', { name: 'Lunch' })).toHaveAttribute('aria-checked', 'true');
  await expect(dish(page).locator('[aria-checked="true"]')).toHaveText(new RegExp(`^${name} \\d+$`));
  await expect.poll(() => pickedInSight(page)).toBe(true);
  // Clear in Filters is the Filters' own: the dish stays.
  await page.getByRole('button', { name: /^Filters/ }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: 'Clear', exact: true }).click();
  await sheet.getByRole('button', { name: /^Show \d+$/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(dish(page).locator('[aria-checked="true"]')).toHaveText(new RegExp(`^${name} \\d+$`));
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

test('a dish picked and nothing left under the filters: All without a count, the dish still there to take off', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'brnita@example.com' });
  const fams = [
    { family: 'curry', n: 30 },
    { family: 'pasta', n: 15 },
  ];
  // 30 min leaves nothing for dinner.
  await dishStandIn(page, (b) =>
    b.filters.readyIn
      ? { n: 0, families: [] }
      : { n: b.filters.family === 'curry' ? 30 : b.filters.family === 'pasta' ? 15 : 45, families: fams },
  );
  await toRecipes(page);
  await dish(page).getByRole('radio', { name: 'Curry and dal 30' }).click();
  await expect(heading(page)).toHaveText('30 recipes · sized for you');
  await page.locator('#app').getByRole('button', { name: '30 min', exact: true }).click();
  await expect(page.locator('#app').getByText('No recipes match.')).toBeVisible();
  // "All", not "All 0"; the dish picked, still picked, can be taken off with a tap on All.
  await expect(dish(page).getByRole('radio')).toHaveText(['All', 'Curry and dal 0']);
  const curry = dish(page).getByRole('radio', { name: 'Curry and dal 0' });
  await expect(curry).toHaveAttribute('aria-checked', 'true');
  for (const b of await dish(page).getByRole('radio').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: 'test-results/br/6-dish-nothing-left-390.png', fullPage: true });
  await dish(page).getByRole('radio', { name: 'All', exact: true }).click();
  // Nothing under 30 min at all: no Dish row once nothing is picked.
  await expect(dish(page)).toHaveCount(0);
  await expect(page.locator('#app').getByText('No recipes match.')).toBeVisible();
  await page.context().close();
});

test('a new meal without the dish picked: the dish goes before its list is drawn, with no "No recipes match." between', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'brflash@example.com' });
  // Dinner has curry and pasta; lunch has pasta only, and its whole list is slow to come.
  await dishStandIn(page, (b) =>
    b.filters.meal === 'lunch'
      ? b.filters.family === 'curry'
        ? { n: 0, families: [{ family: 'pasta', n: 12 }] }
        : { n: 12, families: [{ family: 'pasta', n: 12 }], wait: 1000 }
      : {
          n: b.filters.family === 'curry' ? 30 : 45,
          families: [
            { family: 'curry', n: 30 },
            { family: 'pasta', n: 15 },
          ],
        },
  );
  await toRecipes(page);
  await dish(page).getByRole('radio', { name: 'Curry and dal 30' }).click();
  await expect(heading(page)).toHaveText('30 recipes · sized for you');
  // Whether "No recipes match." is ever drawn from here on.
  await page.evaluate(() => {
    const w = window as unknown as { sawNone: boolean };
    w.sawNone = false;
    const app = document.querySelector('#app') as HTMLElement;
    new MutationObserver(() => {
      if (app.textContent?.includes('No recipes match.')) w.sawNone = true;
    }).observe(app, { subtree: true, childList: true, characterData: true });
  });
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(heading(page)).toHaveText('12 recipes · sized for you');
  await expect(rows(page).first()).toContainText('Made-up lunch dish 1');
  await expect(dish(page).getByRole('radio', { name: 'All 12' })).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => (window as unknown as { sawNone: boolean }).sawNone)).toBe(false);
  await page.context().close();
});

test('the dish picked again while a new meal’s list is on its way: that meal’s answer for it, not the old list stuck busy', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'brcurryback@example.com' });
  // Dinner has curry and pasta; lunch has pasta only, and its whole list is slow to come.
  await dishStandIn(page, (b) =>
    b.filters.meal === 'lunch'
      ? b.filters.family === 'curry'
        ? { n: 0, families: [{ family: 'pasta', n: 12 }] }
        : { n: 12, families: [{ family: 'pasta', n: 12 }], wait: 2000 }
      : {
          n: b.filters.family === 'curry' ? 30 : 45,
          families: [
            { family: 'curry', n: 30 },
            { family: 'pasta', n: 15 },
          ],
        },
  );
  await toRecipes(page);
  await dish(page).getByRole('radio', { name: 'Curry and dal 30' }).click();
  await expect(heading(page)).toHaveText('30 recipes · sized for you');
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  // Curry dropped for lunch; dinner's counts still on screen while lunch's list comes: Curry and dal again.
  await expect(dish(page).getByRole('radio', { name: 'All 45' })).toHaveAttribute('aria-checked', 'true');
  await dish(page).getByRole('radio', { name: 'Curry and dal 30' }).click();
  await expect(page.locator('#app').getByText('No recipes match.')).toBeVisible({ timeout: 5000 });
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#app').getByRole('radio', { name: 'Lunch' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});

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
  const quick = page.locator('#app').getByRole('button', { name: '30 min', exact: true });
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
