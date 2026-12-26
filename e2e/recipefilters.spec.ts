// Filters (owner's mockup, 25 Dec 2026): the filters on as chips over the list, each with × to take it off (a leave-out
// word as "No beans"), "+ Add filter" and Clear all; the Filters sheet's groups with a count on each option (everything
// else applied) and an option with none dimmed; Ingredients (must have, leave out) as a step; Sort; a live "Show N
// dinners". The filters carry over between the Recipes page, its dishes and the search. The made-up export (tool 15,
// test/recipes/export) goes through the real import script into the local server's throwaway database; the search is
// the real Worker's. The clock is pinned (a Wednesday at 18:10: dinner). Made-up people and recipes only.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { main } from '../scripts/recipe-import.ts';
import { fixturePlan, seed } from './fixture.ts';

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
  const dir = mkdtempSync(join(tmpdir(), 'recipefilters-e2e-')),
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

async function open(
  browser: Browser,
  baseURL: string,
  w: {
    user: string;
    width?: number;
    dark?: boolean;
    text?: number;
    tweak?: (c: Parameters<Parameters<typeof fixturePlan>[1] & object>[0]) => void;
  },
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
      c.settings.diet = 'any';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
      w.tweak?.(c);
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  if (w.text)
    await page.evaluate((t) => {
      document.documentElement.style.fontSize = `${t}%`;
    }, w.text);
  return page;
}
const app = (p: Page) => p.locator('#app');
const sheet = (p: Page) => p.locator('#sheet');
const rows = (p: Page) => p.locator('.rclist > li');
const h1 = (p: Page) => p.locator('#app .navbar h1');
/** The Recipes page, then All dinners. */
async function toList(page: Page): Promise<void> {
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(h1(page)).toHaveText('All dinners');
  await expect(rows(page).first()).toBeVisible();
}
async function addFilter(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add filter' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Filters' })).toBeVisible();
}
/** An option in the sheet by its words, whatever its count. */
const option = (page: Page, group: string, words: string) =>
  sheet(page)
    .getByRole('group', { name: group })
    .getByRole('button', { name: new RegExp(`^${words}( \\d+)?$`) });
const show = (page: Page) => sheet(page).locator('.rcshow:visible .btn');
async function showList(page: Page): Promise<void> {
  await expect(show(page)).toHaveText(/^Show \d+ /);
  await show(page).click();
  await expect(sheet(page)).toHaveCount(0);
}
/** Once nothing on screen is moving (a sheet sliding away, a chip's colour). */
const settle = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
const names = async (page: Page) => (await rows(page).locator('.what').allTextContents()).sort();
/** Words in `sel` split over two lines. */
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
/** Every button 44 px or more each way (a chip's tap area reaches past it), and nothing sideways. */
async function taps(page: Page, sel: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
  const small = await page.evaluate(
    (sel) =>
      [...document.querySelectorAll(`${sel} button, ${sel} input`)]
        .filter((b) => {
          const r = b.getBoundingClientRect(),
            a = getComputedStyle(b, '::after'),
            px = (v: string): number => (v.endsWith('px') ? Number.parseFloat(v) : 0),
            reach = a.content !== 'none' && a.position === 'absolute' ? -px(a.top) - px(a.bottom) : 0;
          return r.width > 0 && r.height > 0 && (r.height + Math.max(0, reach) < 43.5 || r.width < 43.5);
        })
        .map((b) => (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 30)),
    sel,
  );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
}

test.afterAll(async ({ baseURL }) => {
  if (baseURL)
    await fetch(`${baseURL}__d1`, {
      method: 'POST',
      body: JSON.stringify({ sql: 'UPDATE recipe_live SET import_id = NULL WHERE one = 1' }),
    });
});

test('cuisines: pick several, each option counted with the rest applied, none dimmed; Show N; a chip’s × takes one off', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtaaa@example.com' });
  await toList(page);
  await addFilter(page);
  // Each of the made-up dinners' cuisines has one; Show says the meal's word.
  await expect(option(page, 'Cuisine', 'Indian')).toHaveText('Indian 1');
  await expect(show(page)).toHaveText('Show 7 dinners');
  await option(page, 'Cuisine', 'Indian').click();
  await option(page, 'Cuisine', 'Italian').click();
  await expect(option(page, 'Cuisine', 'Indian')).toHaveAttribute('aria-pressed', 'true');
  await expect(option(page, 'Cuisine', 'Italian')).toHaveAttribute('aria-pressed', 'true');
  await expect(show(page)).toHaveText('Show 2 dinners');
  // The cuisine counts stay (their own group); the others count within the two: no pork (made-up) is dimmed and
  // can't be picked; 15 min has one of the two.
  await expect(option(page, 'Cuisine', 'Chinese')).toHaveText('Chinese 1');
  const pork = option(page, 'Main protein', 'Pork, ham and bacon');
  await expect(pork).toHaveText('Pork, ham and bacon 0');
  await expect(pork).toHaveAttribute('aria-disabled', 'true');
  await pork.dispatchEvent('click');
  await expect(pork).toHaveAttribute('aria-pressed', 'false');
  await expect(
    sheet(page)
      .getByRole('radiogroup', { name: 'Ready in' })
      .getByRole('radio', { name: /^15 min/ }),
  ).toHaveText('15 min 1');
  // The group's own Clear, then the two again.
  await sheet(page).getByRole('button', { name: 'Clear Cuisine' }).click();
  await expect(show(page)).toHaveText('Show 7 dinners');
  await option(page, 'Cuisine', 'Indian').click();
  await option(page, 'Cuisine', 'Italian').click();
  // Once the counts for both have come.
  await expect(show(page)).toHaveText('Show 2 dinners');
  await expect(option(page, 'Main protein', 'Pork, ham and bacon')).toHaveText('Pork, ham and bacon 0');
  await settle(page);
  await page.screenshot({ path: 'test-results/recipefilters/1-sheet-390-light.png' });
  await showList(page);
  await expect.poll(() => names(page)).toEqual(['Test bowl, a counted anchor', 'Test bowl, salt stops it growing']);
  const chips = app(page).locator('.rcchips');
  await expect(chips.getByRole('button', { name: 'Remove Indian' })).toBeVisible();
  await expect(chips.getByRole('button', { name: 'Remove Italian' })).toBeVisible();
  await expect(page.locator('#rc-h')).toHaveText('2 dinners · best fit first');
  await settle(page);
  await page.screenshot({ path: 'test-results/recipefilters/2-list-390-light.png', fullPage: true });
  await chips.getByRole('button', { name: 'Remove Indian' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(chips.getByRole('button', { name: 'Remove Indian' })).toHaveCount(0);
  // Clear all: everything off.
  await app(page).getByRole('button', { name: 'Clear all' }).click();
  await expect(rows(page)).toHaveCount(7);
  await expect(app(page).getByRole('button', { name: 'Clear all' })).toHaveCount(0);
  await page.context().close();
});

test('ingredients: a leave-out word drops every recipe with it; must have keeps only those with it; often left out with a tap', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtbbb@example.com' });
  await toList(page);
  await addFilter(page);
  await sheet(page)
    .getByRole('button', { name: /Leave out/ })
    .click();
  const box = sheet(page).getByRole('textbox', { name: 'Leave out' });
  await expect(box).toBeVisible();
  await expect(box).toHaveAttribute('placeholder', 'Type an ingredient');
  await expect(
    sheet(page).getByText('Matches ingredient names, so check labels. Allergies in Settings always apply.'),
  ).toBeVisible();
  // Typed with Enter: "food G beans" is an ingredient of four dinners.
  await box.fill('  Beans ');
  await box.press('Enter');
  await expect(sheet(page).getByRole('button', { name: 'Remove Beans' })).toBeVisible();
  await expect(show(page)).toHaveText('Show 3 dinners');
  // Back on the sheet, its button says how many words (screen readers hear it too).
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Leave out 1', exact: true })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Leave out 1', exact: true }).click();
  // Often left out: a tap adds it, and it goes from the suggestions.
  const counted = page.waitForResponse('**/api/recipes/search');
  await sheet(page).getByRole('button', { name: 'Mushroom', exact: true }).click();
  await counted;
  await expect(sheet(page).getByRole('button', { name: 'Remove Mushroom' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Mushroom', exact: true })).toHaveCount(0);
  await settle(page);
  await page.screenshot({ path: 'test-results/recipefilters/3-leave-out-390-light.png' });
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Remove No beans' })).toBeVisible();
  // Must have is back, and Cook with is gone (26 Dec).
  await expect(sheet(page).getByRole('button', { name: /^Cook with/ })).toHaveCount(0);
  // Must have "grain": four dinners have it, two of them without beans.
  await sheet(page)
    .getByRole('button', { name: /Must have/ })
    .click();
  await sheet(page).getByRole('textbox', { name: 'Must have' }).fill('grain');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(show(page)).toHaveText('Show 2 dinners');
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await showList(page);
  await expect
    .poll(() => names(page))
    .toEqual([
      'Test bowl, a whole pouch, one wrap and patties',
      'Test bowl, wording for kilograms, litres, whole packs and handfuls',
    ]);
  const chips = app(page).locator('.rcchips');
  await expect(chips.getByRole('button', { name: 'Remove No beans' })).toHaveClass(/rfavoid/);
  await expect(chips.getByRole('button', { name: 'Remove Grain' })).toBeVisible();
  // Its × gives the beans back.
  await chips.getByRole('button', { name: 'Remove No beans' }).click();
  await expect(rows(page)).toHaveCount(4);
  await page.context().close();
});

test('sort: quickest first, then most protein; the line over the list says so', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtccc@example.com' });
  await toList(page);
  await addFilter(page);
  await sheet(page).getByRole('radiogroup', { name: 'Sort' }).getByRole('radio', { name: 'Quickest' }).click();
  await showList(page);
  await expect(page.locator('#rc-h')).toHaveText('7 dinners · quickest first');
  // (The rows change once the answer comes: wait for the order, not a moment.)
  const figures = async (re: RegExp): Promise<number[]> =>
    (await rows(page).locator('small.num').allTextContents()).map((t) => Number(re.exec(t)?.[1]));
  const ascending = (a: number[]): boolean => a.every((x, i) => i === 0 || (a[i - 1] ?? 0) <= x);
  await expect.poll(async () => ascending(await figures(/^(\d+) min/))).toBe(true);
  expect((await figures(/^(\d+) min/))[0]).toBe(12);
  await addFilter(page);
  await sheet(page).getByRole('radiogroup', { name: 'Sort' }).getByRole('radio', { name: 'Most protein' }).click();
  await showList(page);
  await expect(page.locator('#rc-h')).toHaveText('7 dinners · most protein first');
  await expect.poll(async () => ascending((await figures(/(\d+) g protein/)).reverse())).toBe(true);
  await page.context().close();
});

test('filters carry over: the list, the Recipes page and its other meals, the search, and back; Clear all clears them', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtddd@example.com' });
  await toList(page);
  await addFilter(page);
  await option(page, 'Main protein', 'Chicken').click();
  await showList(page);
  await expect(rows(page)).toHaveCount(3);
  // The Recipes page: the chip, and the tiles counted with it.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(app(page).getByRole('button', { name: 'Remove Chicken' })).toBeVisible();
  await expect(app(page).locator('.rctiles .rctile').first()).toHaveText('All dinners3 recipes');
  // The search: the same chip; its words found within it.
  await app(page).locator('.navbar').getByRole('button', { name: 'Search recipes' }).click();
  await expect(app(page).getByRole('button', { name: 'Remove Chicken' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search recipes' }).fill('test bowl');
  await expect(page.locator('#rc-h')).toHaveText('Dinner · 3 matches');
  // Back, another meal: kept (the made-up lunches have no chicken, so none).
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await app(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(app(page).getByRole('button', { name: 'Remove Chicken' })).toBeVisible();
  await expect(app(page).locator('.callout').getByText('No recipes match.')).toBeVisible();
  // Clear all, on the page.
  await app(page).getByRole('button', { name: 'Clear all' }).click();
  await expect(app(page).getByRole('button', { name: 'Remove Chicken' })).toHaveCount(0);
  await expect(app(page).locator('#rc-kind')).toHaveText('What kind of lunch?');
  await page.context().close();
});

test('main protein shows only once the live import’s rows carry one (tool 15): an older import has no such group', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filteee@example.com' });
  // The answers as from an import before tool 15: no protein counts.
  await page.route('**/api/recipes/search', async (r) => {
    const res = await r.fetch();
    const j = (await res.json()) as { facets?: Record<string, unknown> };
    const { proteins: _p, ...facets } = j.facets ?? {};
    await r.fulfill({ response: res, json: { ...j, facets } });
  });
  await toList(page);
  await addFilter(page);
  await expect(sheet(page).getByRole('heading', { name: /^Cuisine/ })).toBeVisible();
  await expect(sheet(page).getByRole('heading', { name: /^Main protein/ })).toHaveCount(0);
  await page.context().close();
});

for (const width of [320, 360, 390])
  test(`${width} px, 150% to 200% text: the chips over the list and the sheet keep whole words, every target 44 px`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    await importRecipes(baseURL);
    const page = await open(browser, baseURL, {
      user: `filtw${'abc'[[320, 360, 390].indexOf(width)]}@example.com`,
      width,
    });
    await toList(page);
    await addFilter(page);
    await option(page, 'Cuisine', 'Indian').click();
    await option(page, 'Main protein', 'Lamb').click();
    await sheet(page)
      .getByRole('button', { name: /Leave out/ })
      .click();
    await sheet(page).getByRole('button', { name: 'Aubergine', exact: true }).click();
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    await showList(page);
    await expect(app(page).getByRole('button', { name: 'Remove No aubergine' })).toBeVisible();
    for (const text of [150, 175, 200]) {
      await page.evaluate((t) => {
        document.documentElement.style.fontSize = `${t}%`;
      }, text);
      expect(await splitWords(page, '#app .rcfilters button'), `list at ${text}%`).toEqual([]);
      await taps(page, '#app .rcfilters');
      if (text === 200)
        for (const dark of [false, true]) {
          await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
          await settle(page);
          await page.screenshot({
            path: `test-results/recipefilters/4-list-${width}-200-${dark ? 'dark' : 'light'}.png`,
            fullPage: true,
          });
        }
      await addFilter(page);
      await expect(show(page)).toHaveText(/^Show \d+ /);
      expect(await splitWords(page, '#sheet .rfsec button, #sheet .rfsec h3'), `sheet at ${text}%`).toEqual([]);
      await taps(page, '#sheet .rfsec');
      if (text === 200)
        for (const dark of [false, true]) {
          await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
          await settle(page);
          await page.screenshot({
            path: `test-results/recipefilters/5-sheet-${width}-200-${dark ? 'dark' : 'light'}.png`,
          });
        }
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);
    }
    await page.context().close();
  });

/** Pairs of buttons in `sel` whose boxes overlap (by more than half a pixel each way). */
async function overlaps(page: Page, sel: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const bs = [...document.querySelectorAll<HTMLElement>(sel)].map((b) => ({
      t: (b.textContent ?? '').trim(),
      r: b.getBoundingClientRect(),
    }));
    const out: string[] = [];
    for (let i = 0; i < bs.length; i++)
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i]?.r,
          b = bs[j]?.r;
        if (!a || !b) continue;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left),
          y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 0.5 && y > 0.5) out.push(`${bs[i]?.t} / ${bs[j]?.t}`);
      }
    return out;
  }, sel);
}

test('the chips over the list never overlap, "+ Add filter" and Clear all among them, at 320 to 390 px and 100% or 200% text', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtfff@example.com' });
  await toList(page);
  const check = async (what: string): Promise<void> => {
    for (const width of [320, 360, 390])
      for (const text of [100, 200]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((t) => {
          document.documentElement.style.fontSize = `${t}%`;
        }, text);
        await settle(page);
        expect(await overlaps(page, '#app .rcfilters button'), `${what} at ${width} px, ${text}%`).toEqual([]);
        // In line with the rest: never at the screen's edge.
        const left = await app(page)
          .getByRole('button', { name: 'Add filter' })
          .evaluate((b) => b.getBoundingClientRect().left);
        expect(left, `${what} at ${width} px, ${text}%`).toBeGreaterThan(8);
      }
  };
  await check('nothing picked');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '100%';
  });
  await addFilter(page);
  await option(page, 'Cuisine', 'Indian').click();
  await option(page, 'Cuisine', 'Italian').click();
  await showList(page);
  await expect(app(page).getByRole('button', { name: 'Clear all' })).toBeVisible();
  await check('two cuisines');
  await page.context().close();
});

test('a Ready in choice with none is dimmed as well as unpickable, like the other groups', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtggg@example.com' });
  await toList(page);
  await addFilter(page);
  await option(page, 'Cuisine', 'Indian').click();
  const fifteen = sheet(page)
    .getByRole('radiogroup', { name: 'Ready in' })
    .getByRole('radio', { name: /^15 min/ });
  await expect(fifteen).toHaveText('15 min 0');
  await expect(fifteen).toHaveAttribute('aria-disabled', 'true');
  await settle(page);
  expect(Number(await fifteen.evaluate((e) => getComputedStyle(e).opacity))).toBeLessThan(0.6);
  // A pickable one is not.
  const thirty = sheet(page)
    .getByRole('radiogroup', { name: 'Ready in' })
    .getByRole('radio', { name: /^30 min/ });
  expect(Number(await thirty.evaluate((e) => getComputedStyle(e).opacity))).toBe(1);
  await page.context().close();
});

test('Clear all clears what was added on the list; the switches go back to Settings, and the page’s line always says what applies', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'filthhh@example.com',
    tweak: (c) => {
      c.settings.foodPrefs = { lessSalt: true };
    },
  });
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  const line = app(page).locator('.rcapplied > span');
  await expect(line).toHaveText('Less salt · sized for your dinner');
  // Settings' switch is the person's own: no chip for it, nothing to clear.
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(app(page).getByRole('button', { name: 'Remove Less salt' })).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: 'Clear all' })).toHaveCount(0);
  // Turned off for now in Filters, with Lower saturated fat on and a cuisine.
  await addFilter(page);
  await sheet(page).getByRole('switch', { name: 'Less salt' }).click();
  await sheet(page).getByRole('switch', { name: 'Lower saturated fat' }).click();
  await option(page, 'Cuisine', 'Indian').click();
  await showList(page);
  await expect(app(page).getByRole('button', { name: 'Remove Lower saturated fat' })).toBeVisible();
  // Less salt off for this list is said too; its × turns it back on.
  const saltOff = app(page).getByRole('button', { name: 'Remove Less salt off' });
  await expect(saltOff).toHaveText('Less salt off ×');
  await saltOff.click();
  await expect(saltOff).toHaveCount(0);
  await addFilter(page);
  await expect(sheet(page).getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('switch', { name: 'Less salt' }).click();
  await showList(page);
  await expect(saltOff).toBeVisible();
  // The page says so, for every meal; so does the search's chips row.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(line).toHaveText('Lower saturated fat · sized for your dinner');
  await app(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Lunch' }).click();
  await expect(line).toHaveText('Lower saturated fat · sized for your lunch');
  await app(page).locator('.navbar').getByRole('button', { name: 'Search recipes' }).click();
  await expect(app(page).getByRole('button', { name: 'Remove Lower saturated fat' })).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Remove Indian' })).toBeVisible();
  // Clear all on the search: the cuisine and Lower saturated fat go; Less salt is back, as Settings has it.
  await app(page).getByRole('button', { name: 'Clear all' }).click();
  await expect(app(page).getByRole('button', { name: /^Remove / })).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: 'Clear all' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(line).toHaveText('Less salt · sized for your lunch');
  await app(page).locator('.rctiles .rctile').first().click();
  await addFilter(page);
  await expect(sheet(page).getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(page).getByRole('switch', { name: 'Lower saturated fat' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  // Settings itself never changed.
  await page.keyboard.press('Escape');
  await page.goto('/#more/nutrition');
  await expect(page.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});

test('focus goes on, never to nothing: after a chip’s ×, a group’s Clear, an often left out, and a word taken off', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtiii@example.com' });
  const focused = () => page.evaluate(() => document.activeElement?.tagName ?? '');
  await toList(page);
  await addFilter(page);
  await option(page, 'Cuisine', 'Indian').click();
  await option(page, 'Cuisine', 'Italian').click();
  // The group's Clear: on to the group's first option.
  await sheet(page).getByRole('button', { name: 'Clear Cuisine' }).click();
  await expect(sheet(page).getByRole('group', { name: 'Cuisine' }).getByRole('button').first()).toBeFocused();
  await option(page, 'Cuisine', 'Indian').click();
  await option(page, 'Cuisine', 'Italian').click();
  // Often left out: on to the next suggestion (never the box: on a phone that brings the keyboard up).
  await sheet(page)
    .getByRole('button', { name: /Leave out/ })
    .click();
  await sheet(page).getByRole('button', { name: 'Olives', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: 'Aubergine', exact: true })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Aubergine', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: 'Chilli', exact: true })).toBeFocused();
  // A word taken off: on to the next word, then with none left to Done.
  await sheet(page).getByRole('button', { name: 'Remove Olives' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Remove Aubergine' })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Remove Aubergine' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Done' })).toBeFocused();
  // Typed and added: the box keeps the focus, for the next word.
  await sheet(page).getByRole('textbox', { name: 'Leave out' }).fill('olives');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page).getByRole('textbox', { name: 'Leave out' })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Remove Olives' }).click();
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await showList(page);
  // A chip's ×: on to the chip now in its place, then at the end to "+ Add filter"'s row.
  const chips = app(page).locator('.rcchips');
  await chips.getByRole('button', { name: 'Remove Indian' }).click();
  await expect(chips.getByRole('button', { name: 'Remove Italian' })).toBeFocused();
  await chips.getByRole('button', { name: 'Remove Italian' }).click();
  expect(await focused()).toBe('BUTTON');
  await expect(chips.locator('button:focus')).toHaveCount(1);
  await page.context().close();
});

test('a word typed and not yet added is kept: added on Done, and on Show', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtjjj@example.com' });
  await toList(page);
  await addFilter(page);
  await sheet(page)
    .getByRole('button', { name: /Leave out/ })
    .click();
  await sheet(page).getByRole('textbox', { name: 'Leave out' }).fill('beans');
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Remove No beans' })).toBeVisible();
  await sheet(page)
    .getByRole('button', { name: /Must have/ })
    .click();
  await sheet(page).getByRole('textbox', { name: 'Must have' }).fill('grain');
  await show(page).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: 'Remove Grain' })).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Remove No beans' })).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await page.context().close();
});

test('Show keeps the last count while the next is asked for, says the meal’s word when it can’t count, and is read out', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'filtkkk@example.com' });
  await toList(page);
  let mode: 'ok' | 'slow' | 'down' = 'ok';
  await page.route('**/api/recipes/search', async (r) => {
    if (mode === 'down') return r.abort('internetdisconnected');
    if (mode === 'slow') await new Promise((ok) => setTimeout(ok, 1500));
    await r.continue().catch(() => {});
  });
  await addFilter(page);
  await expect(show(page)).toHaveText('Show 7 dinners');
  const said = sheet(page).locator('[role="status"]');
  await expect(said).toHaveAttribute('aria-live', 'polite');
  await expect(said).toHaveText('Show 7 dinners');
  mode = 'slow';
  await option(page, 'Cuisine', 'Indian').click();
  await page.waitForTimeout(400);
  await expect(show(page)).toHaveText('Show 7 dinners');
  await expect(show(page)).toHaveText('Show 1 dinner', { timeout: 5000 });
  await expect(said).toHaveText('Show 1 dinner');
  mode = 'down';
  await option(page, 'Cuisine', 'Italian').click();
  await expect(show(page)).toHaveText('Show dinners');
  // The options stay, without their numbers.
  await expect(option(page, 'Cuisine', 'Chinese')).toHaveText('Chinese');
  await expect(option(page, 'Main protein', 'Lamb')).toHaveText('Lamb');
  // It still applies the filters picked.
  await show(page).click();
  mode = 'ok';
  await expect(app(page).getByRole('button', { name: 'Remove Italian' })).toBeVisible();
  await page.context().close();
});

test('a recipe opened from the search is sized with the switches the search used, as from the list', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'filtlll@example.com',
    tweak: (c) => {
      c.settings.calc = { born: 1990, height: 170, weight: 75, day: 'sit', sessions: 0, aim: 'keep' };
      c.settings.foodPrefs = { moderateProtein: true };
    },
  });
  await toList(page);
  // Moderate protein off for now.
  await addFilter(page);
  await sheet(page).getByRole('switch', { name: 'Moderate protein' }).click();
  await showList(page);
  const name = 'Test bowl, every unit';
  await rows(page).filter({ hasText: name }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  const fromList = await app(page).locator('.rchero').textContent();
  const why = await app(page).locator('.rcsize .rcwhy').textContent();
  await page.goBack();
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await app(page).locator('.navbar').getByRole('button', { name: 'Search recipes' }).click();
  await page.getByRole('searchbox', { name: 'Search recipes' }).fill('every unit');
  await rows(page).filter({ hasText: name }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  await expect(app(page).locator('.rchero')).toHaveText(fromList ?? '');
  await expect(app(page).locator('.rcsize .rcwhy')).toHaveText(why ?? '');
  await page.context().close();
});

for (const shot of [
  { width: 390, text: 100, dark: false, user: 'filtshota@example.com' },
  { width: 320, text: 200, dark: true, user: 'filtshotb@example.com' },
])
  test(`Must have at ${shot.width} px, ${shot.text}% text, ${shot.dark ? 'dark' : 'light'}: the Ingredients section and the list's chip`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    await importRecipes(baseURL);
    const page = await open(browser, baseURL, { user: shot.user, width: shot.width, dark: shot.dark, text: shot.text });
    const name = `${shot.width}-${shot.text}-${shot.dark ? 'dark' : 'light'}`;
    await toList(page);
    await addFilter(page);
    await sheet(page)
      .getByRole('button', { name: /^Must have/ })
      .click();
    await sheet(page).getByRole('textbox', { name: 'Must have' }).fill('grain');
    await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    const section = sheet(page).locator('section[aria-labelledby="rf-ing"]');
    await expect(section.getByRole('button', { name: 'Remove Grain' })).toBeVisible();
    await expect(section.getByRole('button', { name: 'Must have 1', exact: true })).toBeVisible();
    expect(await splitWords(page, '#sheet section[aria-labelledby="rf-ing"] button')).toEqual([]);
    // Four dinners have "grain".
    await expect(show(page)).toHaveText('Show 4 dinners');
    await section.scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: `test-results/recipefilters/6-ingredients-${name}.png` });
    await showList(page);
    await expect(app(page).locator('.rcchips').getByRole('button', { name: 'Remove Grain' })).toBeVisible();
    expect(await splitWords(page, '#app .rcfilters button')).toEqual([]);
    await settle(page);
    await page.screenshot({ path: `test-results/recipefilters/7-list-must-${name}.png`, fullPage: true });
    await page.context().close();
  });
