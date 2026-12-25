// The cookbook pass (UX review, 23 Dec 2026): the Log it sheet at 320 px with 200% text, Back to the list where it was,
// Log it's result on the recipe's bar with Undo, the screen kept on while a recipe is open, the Recipes page's Meal bar
// (25 Dec), the list's quick chips and diet narrowing in Filters, the three switches in Filters changing this list only, the recipe page with its ingredients
// and method first (amount first, tick off, the current step), recent recipes, and the list 20 at a time with Show 20
// more. The clock is pinned (a Wednesday at 18:10: dinner). The recipes are the made-up export (test/recipes/export),
// loaded through the real import script into the local server's throwaway database. Made-up people and recipes only.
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
  const dir = mkdtempSync(join(tmpdir(), 'cookbook-e2e-')),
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

interface Who {
  user: string;
  width?: number;
  height?: number;
  dark?: boolean;
  big?: boolean;
  tweak?: Parameters<typeof fixturePlan>[1];
  init?: () => void;
}
async function open(browser: Browser, baseURL: string, w: Who): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w.width ?? 390, height: w.height ?? 844 },
    colorScheme: w.dark ? 'dark' : 'light',
  });
  if (w.init) await ctx.addInitScript(w.init);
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
      w.tweak?.(c);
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
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const book = (page: Page) => page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true });
const sheet = (page: Page) => page.locator('#sheet');
const rows = (page: Page) => page.locator('.rclist > li');
const logIt = (page: Page) => page.getByRole('button', { name: 'Log it', exact: true });
/** The Nutrition tab's book icon: the Recipes page (25 Dec). */
async function toPage(page: Page): Promise<void> {
  await page.goto('/#diet');
  await book(page).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
}
/** A meal's All tile on the Recipes page (from a list or the search, Back to the page first): the meal's list. */
async function allOf(page: Page, meal: string): Promise<void> {
  if (!(await page.locator('#app .rcmeal').count()))
    await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: meal }).click();
  await expect(page.locator('#rc-kind')).toHaveText(`What kind of ${meal.toLowerCase()}?`);
  await page.locator('#app .rctiles .rctile').first().click();
  await expect(page.locator('#app .navbar h1')).toHaveText(/^All /);
  await page.waitForFunction(() => !document.querySelector('#app')?.getAnimations().length);
}
/** The Recipes page, then All dinners (the clock is at dinner time). */
async function toRecipes(page: Page): Promise<void> {
  await toPage(page);
  await page.locator('#app .rctiles .rctile').first().click();
  await expect(h1(page, 'All dinners')).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
  await page.waitForFunction(() => !document.querySelector('#app')?.getAnimations().length);
}
async function toRecipe(page: Page, name: string): Promise<void> {
  await toRecipes(page);
  await rows(page).filter({ hasText: name }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
}
/** Nothing draws over the middle and the ends of an element: what is at each point is it, or inside it. */
async function onTop(page: Page, sel: string): Promise<string[]> {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return ['missing'];
    const r = el.getBoundingClientRect(),
      bad: string[] = [];
    for (const fx of [0.1, 0.5, 0.9])
      for (const fy of [0.25, 0.5, 0.75]) {
        const x = r.left + r.width * fx,
          y = r.top + r.height * fy,
          hit = document.elementFromPoint(x, y);
        if (!hit || !(hit === el || el.contains(hit)))
          bad.push(`${Math.round(x)},${Math.round(y)}: ${hit?.textContent}`);
      }
    return bad;
  }, sel);
}

test.afterAll(async ({ baseURL }) => {
  if (baseURL)
    await fetch(`${baseURL}__d1`, {
      method: 'POST',
      body: JSON.stringify({ sql: 'UPDATE recipe_live SET import_id = NULL WHERE one = 1' }),
    });
});

test('320 px, 200% text, six eating times: nothing in the Log it sheet draws over its button', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'cookrxa@example.com',
    width: 320,
    big: true,
    tweak: (c) => {
      c.settings.eats = 6;
    },
  });
  await toRecipe(page, 'Test bowl, every unit');
  await logIt(page).click();
  await expect(sheet(page).getByRole('heading', { name: 'Log it' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await onTop(page, '#sheet .rcshow .btn')).toEqual([]);
  await page.screenshot({ path: 'test-results/cookbook-1-logit-320-200.png' });
  await page.context().close();
});

test('Back from a recipe: the list is still there, where it was on screen, with the focus on the recipe opened', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxb@example.com', height: 420 });
  await toRecipes(page);
  const last = rows(page).last();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  const top = async (): Promise<number> => Math.round((await last.boundingBox())?.y ?? -1);
  // Where the row is on screen at the moment it is tapped (the tap itself may first scroll it into view).
  await page.evaluate(() =>
    document.addEventListener(
      'click',
      (e) => {
        const li = (e.target as Element).closest('li');
        if (li) (window as unknown as { tapped: number }).tapped = li.getBoundingClientRect().top;
      },
      true,
    ),
  );
  const tapped = async (): Promise<number> =>
    Math.round(await page.evaluate(() => (window as unknown as { tapped: number }).tapped));
  const name = (await last.locator('.what').textContent()) ?? '';
  await last.getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  let asked = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/recipes/search')) asked++;
  });
  // The app's own back arrow, then the phone's Back.
  await page.getByRole('button', { name: /^Back to/ }).click();
  await expect(h1(page, 'All dinners')).toBeVisible();
  await expect(page.getByText('Loading recipes…')).toHaveCount(0);
  // The row opened is still where it was on screen. (Within a pixel: the page can come back at a fraction of one.)
  const was = await tapped();
  await expect.poll(async () => Math.abs((await top()) - was)).toBeLessThanOrEqual(1);
  await expect(last.getByRole('button')).toBeFocused();
  await last.getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  await page.goBack();
  await expect(h1(page, 'All dinners')).toBeVisible();
  const again = await tapped();
  await expect.poll(async () => Math.abs((await top()) - again)).toBeLessThanOrEqual(1);
  await page.waitForTimeout(500);
  expect(asked).toBe(0);
  await page.context().close();
});

test('Log it: the bar says what was logged, with Undo; Undo takes it off and brings Log it back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxc@example.com' });
  await toRecipe(page, 'Test bowl, every unit');
  await logIt(page).click();
  await sheet(page).getByRole('button', { name: 'Log as today’s dinner' }).click();
  await expect(sheet(page)).toHaveCount(0);
  const bar = page.locator('#app .rcadd');
  await expect(bar).toContainText('Logged as dinner');
  await expect(logIt(page)).toHaveCount(0);
  const undo = bar.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeFocused();
  // The result is on the bar: no message pops up over it.
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/cookbook-3-logged.png' });
  await undo.click();
  await expect(logIt(page)).toBeFocused();
  await expect(bar).not.toContainText('Logged as');
  await page.goto('/#diet');
  await expect(page.locator('#app .row.meal.done')).toHaveCount(0);
  await page.context().close();
});

test('the screen stays on while a recipe is open, and is let go on leaving it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'cookrxd@example.com',
    init: () => {
      const w = window as unknown as { wl: string[] };
      w.wl = [];
      Object.defineProperty(navigator, 'wakeLock', {
        value: {
          request: async () => {
            w.wl.push('on');
            return { release: async () => void w.wl.push('off') };
          },
        },
      });
    },
  });
  const wl = () => page.evaluate(() => (window as unknown as { wl: string[] }).wl.join(','));
  await toRecipes(page);
  expect(await wl()).toBe('');
  await rows(page).filter({ hasText: 'Test bowl, every unit' }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, every unit' })).toBeVisible();
  await expect.poll(wl).toBe('on');
  await page.getByRole('button', { name: /^Back to/ }).click();
  await expect(h1(page, 'All dinners')).toBeVisible();
  await expect.poll(wl).toBe('on,off');
  await page.context().close();
});

test('20 at a time: Show 20 more adds the next page, with the focus on its first row and the opened codes the list was asked with', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxe@example.com' });
  // A recipe opened on this phone before (only its code is kept).
  await page.evaluate(() => localStorage.setItem('plantracker:recentrecipes', JSON.stringify({ list: ['t-many-3'] })));
  // The Worker's answer, a page of 20 from the offset asked, for more made-up recipes than one page.
  const asked: { offset?: number; seen?: string[] }[] = [];
  await page.route('**/api/recipes/search', (r) => {
    const b = r.request().postDataJSON() as { offset?: number; seen?: string[] };
    asked.push(b);
    const from = b.offset ?? 0;
    return r.fulfill({
      json: {
        live: true,
        import_id: 'imp-made-up',
        rows: Array.from({ length: Math.max(0, Math.min(20, 45 - from)) }, (_, i) => ({
          code: `t-many-${from + i}`,
          name: `Made-up bowl ${from + i + 1}`,
          meal: 'dinner',
          diet: 'vegan',
          minutes: 10,
          kcal: 700,
          protein: 40,
          pct: 100,
        })),
        matched: 45,
        offset: from,
        order: 'imp-made-up 2026-12-14',
        left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
        cuisines: [],
        families: [],
        unopened_first: true,
      },
    });
  });
  await toRecipes(page);
  await expect(rows(page)).toHaveCount(20);
  expect(asked.at(-1)?.offset).toBe(0);
  const firstSeen = asked.at(-1)?.seen;
  expect(firstSeen).toEqual(['t-many-3']);
  await expect(page.getByText('20 of 45 · Close matches you haven’t opened come first')).toBeVisible();
  // No Dish row without families.
  await expect(page.getByRole('radiogroup', { name: 'Dish' })).toHaveCount(0);
  // A recipe opened since: the next pages are still asked with the codes the list was asked with.
  await page.evaluate(() =>
    localStorage.setItem('plantracker:recentrecipes', JSON.stringify({ list: ['t-many-30', 't-many-3'] })),
  );
  const more = page.getByRole('button', { name: 'Show 20 more' });
  const box = await more.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await more.click();
  await expect(rows(page)).toHaveCount(40);
  expect(asked.at(-1)).toMatchObject({ offset: 20, seen: firstSeen });
  await expect(rows(page).nth(20).getByRole('button')).toBeFocused();
  await expect(page.locator('#app > p.sr[role="status"]').filter({ hasText: '40 of 45' })).toHaveCount(1);
  await expect(page.getByText('40 of 45 · Close matches you haven’t opened come first')).toBeVisible();
  // The last few: says how many, then there is nothing more to show.
  await page.getByRole('button', { name: 'Show 5 more' }).press('Enter');
  await expect(rows(page)).toHaveCount(45);
  await expect(rows(page).nth(40).getByRole('button')).toBeFocused();
  await expect(page.getByRole('button', { name: /^Show \d+ more$/ })).toHaveCount(0);
  // All shown: the heading says how many; the foot only the order.
  await expect(page.locator('.rcfoot')).toHaveText('Close matches you haven’t opened come first');
  await page.context().close();
});

/** A stand-in Worker for the list: pages of 20 from the offset asked, for `n` made-up recipes per meal, each meal's
 *  codes its own. `answer` can hold an answer back (ms), name its order, or fail it (null: no answer at all). */
async function standIn(
  page: Page,
  answer: (
    b: { offset?: number; filters: { meal: string; readyIn?: number } },
    n: number,
  ) => { wait?: number; order?: string } | null = () => ({}),
): Promise<{ offset?: number; meal: string }[]> {
  const asked: { offset?: number; meal: string }[] = [];
  await page.route('**/api/recipes/search', async (r) => {
    const b = r.request().postDataJSON() as { offset?: number; filters: { meal: string; readyIn?: number } },
      n = asked.push({ offset: b.offset, meal: b.filters.meal }),
      how = answer(b, n);
    if (!how) return r.abort('internetdisconnected');
    if (how.wait) await new Promise((ok) => setTimeout(ok, how.wait));
    const from = b.offset ?? 0,
      // Another order's recipes are "b", 30 min or less's "q".
      tag = `${how.order?.startsWith('imp-b') ? 'b' : ''}${b.filters.readyIn ? 'q' : ''}`;
    return r
      .fulfill({
        json: {
          live: true,
          import_id: 'imp-made-up',
          order: how.order ?? 'imp-a 2026-12-14',
          rows: Array.from({ length: Math.max(0, Math.min(20, 45 - from)) }, (_, i) => ({
            code: `t-${b.filters.meal}${tag}-${from + i}`,
            name: `Made-up ${b.filters.meal} bowl ${tag}${from + i + 1}`,
            meal: b.filters.meal,
            diet: 'vegan',
            minutes: 10,
            kcal: 700,
            protein: 40,
            pct: 100,
          })),
          matched: 45,
          left_out: { diet: 0, allergens: 0, caps: 0, filters: 0 },
        },
      })
      .catch(() => {});
  });
  return asked;
}

test('Show 20 more does nothing while a new list is on its way, then works for it; a page for the list before is dropped', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'cookrxm@example.com' });
  await page.route('**/api/recipes/status', (r) => r.fulfill({ json: { live: true, import_id: 'imp-made-up' } }));
  // 30 min or less's first page and the whole list's second page are slow.
  const asked = await standIn(page, (b) =>
    b.filters.readyIn && !b.offset ? { wait: 800 } : !b.filters.readyIn && b.offset ? { wait: 1500 } : {},
  );
  await toRecipes(page);
  await expect(rows(page)).toHaveCount(20);
  const more = page.getByRole('button', { name: 'Show 20 more' }),
    quick = page.locator('#app .rcchips').getByRole('button', { name: /^30 min or less/ });
  // A new list asked for (since the Recipes page, 25 Dec, the meal is picked before the list, so a quick chip): a tap
  // on Show 20 more before its list comes does nothing.
  await quick.click();
  await expect(more).toHaveAttribute('aria-disabled', 'true');
  const tapped = await more.evaluate((b) => {
    (b as HTMLButtonElement).click();
    return b.getAttribute('aria-disabled');
  });
  expect(tapped).toBe('true');
  await expect(rows(page).first()).toContainText('Made-up dinner bowl q1');
  expect(
    asked.filter((a) => a.offset === 20),
    JSON.stringify(asked),
  ).toEqual([]);
  // Its list: its own button works.
  await expect(more).not.toHaveAttribute('aria-disabled');
  await more.click();
  await expect(rows(page)).toHaveCount(40);
  await expect(rows(page).nth(20)).toContainText('Made-up dinner bowl q21');
  // The whole list again; its second page answers only after 30 min or less is on again: it is not added to that list.
  await quick.click();
  await expect(rows(page).first()).toContainText('Made-up dinner bowl 1');
  await expect(rows(page)).toHaveCount(20);
  await more.click();
  await quick.click();
  await expect(rows(page).first()).toContainText('Made-up dinner bowl q1');
  await page.waitForTimeout(4000);
  await expect(rows(page)).toHaveCount(20);
  await expect(rows(page).filter({ hasNotText: 'bowl q' })).toHaveCount(0);
  await expect(more).not.toHaveAttribute('aria-disabled');
  await page.context().close();
});

test('a page from another order (a new import or a new week) starts the list again from the top, and says so', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'cookrxn@example.com' });
  await page.route('**/api/recipes/status', (r) => r.fulfill({ json: { live: true, import_id: 'imp-made-up' } }));
  // From the second page on: the same count, imported again.
  await standIn(page, (_b, n) => (n >= 2 ? { order: 'imp-b 2026-12-14' } : {}));
  await toRecipes(page);
  await expect(rows(page)).toHaveCount(20);
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  // The new order's first 20, the focus on the first, and one short line, read out too.
  await expect(rows(page).first()).toContainText('Made-up dinner bowl b1');
  await expect(rows(page)).toHaveCount(20);
  await expect(rows(page).first().getByRole('button')).toBeFocused();
  await expect(page.locator('#app > p.sr[role="status"]')).toHaveText('The list was updated, so it’s back at the top.');
  await expect(page.locator('#rc-h + small')).toHaveText('The list was updated, so it’s back at the top.');
  // The next page is of the new order.
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(rows(page)).toHaveCount(40);
  await expect(rows(page).nth(20)).toContainText('Made-up dinner bowl b21');
  await expect(page.locator('#app > p.sr[role="status"]')).toHaveText('40 of 45');
  await expect(page.locator('#rc-h + small')).toHaveCount(0);
  await page.context().close();
});

test('Show 20 more offline: says so where a screen reader hears it, keeps the list, and works again once back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, { user: 'cookrxo@example.com' });
  await page.route('**/api/recipes/status', (r) => r.fulfill({ json: { live: true, import_id: 'imp-made-up' } }));
  let offline = true;
  await standIn(page, (b) => (b.offset && offline ? null : {}));
  await toRecipes(page);
  const more = page.getByRole('button', { name: 'Show 20 more' });
  await more.click();
  await expect(page.locator('#app > p.sr[role="status"]')).toHaveText('Couldn’t load recipes. Check your connection.');
  await expect(page.locator('.rcmore + small.foot')).toHaveText('Couldn’t load recipes. Check your connection.');
  await expect(rows(page)).toHaveCount(20);
  await expect(more).toBeFocused();
  offline = false;
  await more.click();
  await expect(rows(page)).toHaveCount(40);
  await expect(page.locator('#app > p.sr[role="status"]')).toHaveText('40 of 45');
  await page.context().close();
});

test('the Recipes page has the meal, not the diet chips; the list its quick chips, diet in Filters that only narrows, and Clear filters', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxf@example.com' });
  await toPage(page);
  const meal = page.locator('#app').getByRole('radiogroup', { name: 'Meal' });
  await expect(meal.getByRole('radio')).toHaveText(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
  await expect(meal.getByRole('radio', { name: 'Dinner' })).toHaveAttribute('aria-checked', 'true');
  // Your diet already applies: no Vegetarian, Vegan or No-cook chips (the Recipes page, 25 Dec).
  for (const q of ['Vegetarian', 'Vegan', 'No-cook'])
    await expect(page.locator('#app').getByRole('button', { name: q, exact: true })).toHaveCount(0);
  await allOf(page, 'Dinner');
  // The meal is not counted as a filter.
  await expect(page.getByRole('button', { name: 'Clear all' })).toHaveCount(0);
  const quick = (name: string) => page.locator('#app .rcchips').getByRole('button', { name, exact: true });
  for (const q of ['30 min or less', 'Freezes', 'Before training'])
    await expect(quick(q)).toHaveAttribute('aria-pressed', 'false');
  await expect(quick('Vegan')).toHaveCount(0);
  // A row: time first, whole grams of protein; no diet word.
  await expect(rows(page).first().locator('small').first()).toHaveText(/^\d+ min · \d+ kcal · \d+ g protein$/);
  await page.screenshot({ path: 'test-results/cookbook-7-list.png' });
  // A vegan snack: All snacks, then Vegan in Filters.
  await allOf(page, 'Snack');
  await page.getByRole('button', { name: 'Add filter' }).click();
  await sheet(page).getByRole('button', { name: 'Vegan', exact: true }).click();
  await sheet(page)
    .getByRole('button', { name: /^Show \d+ / })
    .click();
  await expect(page.getByRole('button', { name: 'Clear all' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Vegan' })).toBeVisible();
  // The high-protein vegan snack, and the made-up pre-training one (listed whichever protein switch is on).
  await expect(rows(page)).toHaveCount(2);
  const shrink = rows(page).filter({ hasText: 'Test bowl, the 2% rule stops it shrinking' });
  await expect(shrink).toHaveCount(1);
  await expect(rows(page).filter({ hasText: 'Test bowl, before training' })).toHaveCount(1);
  await expect(shrink.locator('small').first()).toHaveText(/^4 min · .* g protein$/);
  // Dinner, still vegan (filters carry over, 25 Dec): the Recipes page says nothing matches, with the chip and Clear
  // all as the way out.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await page.locator('#app').getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: 'Dinner' }).click();
  await expect(page.locator('#app .callout').getByText('No recipes match.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Vegan' })).toBeVisible();
  await page.screenshot({ path: 'test-results/cookbook-7-none.png' });
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.getByRole('button', { name: 'Remove Vegan' })).toHaveCount(0);
  await allOf(page, 'Dinner');
  await expect(rows(page)).toHaveCount(7);
  // The diet in Settings is untouched.
  await page.goto('/#more/nutrition');
  await expect(page.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'Anything' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.context().close();
});

test('vegetarian in Settings: only Vegan is offered to narrow; the switches in Filters change this list only', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, {
    user: 'cookrxg@example.com',
    tweak: (c) => {
      c.settings.diet = 'vegetarian';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegetarian' };
      c.settings.foodPrefs = { lessSalt: true };
    },
  });
  // Vegetarian in Settings: the made-up dinners are all meat, so the page says nothing matches, and what applies.
  await toPage(page);
  await expect(page.getByText('No recipes match.')).toBeVisible();
  await expect(page.locator('.rcapplied > span')).toHaveText('Vegetarian · less salt · sized for your dinner');
  // The snacks have a vegan one: their list, and Filters there.
  await allOf(page, 'Snack');
  const chips = page.locator('#app .rcchips');
  // Less salt is on in Settings, so the list starts with it (the person's own choice: no chip for it, 25 Dec); taking it
  // off here leaves Settings as it was.
  await expect(chips.getByRole('button', { name: 'Remove Less salt' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add filter' }).click();
  const s = sheet(page);
  await expect(s.getByRole('radiogroup', { name: 'Meal' })).toHaveCount(0);
  await expect(s.getByRole('button', { name: 'Vegan', exact: true })).toBeVisible();
  await expect(s.getByRole('button', { name: 'Vegetarian', exact: true })).toHaveCount(0);
  await expect(s.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await s.getByRole('switch', { name: 'Less salt' }).click();
  await s.getByRole('switch', { name: 'Lower saturated fat' }).click();
  await s.getByRole('button', { name: /^Show \d+ / }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(chips.getByRole('button', { name: 'Remove Lower saturated fat' })).toBeVisible();
  // Less salt off for this list says so (its × turns it back on).
  await expect(chips.getByRole('button', { name: 'Remove Less salt', exact: true })).toHaveCount(0);
  await expect(chips.getByRole('button', { name: 'Remove Less salt off' })).toBeVisible();
  await page.goto('/#more/nutrition');
  await expect(page.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Lower saturated fat' })).toHaveAttribute('aria-checked', 'false');
  // No "Protein target" change, no message: nothing in the plan changed.
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await page.context().close();
});

test('the recipe page: one line for your dinner, ingredients first with the amount, tick off, the step you are on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxh@example.com' });
  await toRecipe(page, 'Test bowl, every unit');
  // Your dinner in one line; the other figures behind Nutrition; the size with − and +.
  await expect(page.locator('.rchero')).toHaveText(/^(about )?\d+ kcal · \d+ g protein$/);
  await expect(page.locator('.rcgrid')).toBeHidden();
  const nutrition = page.locator('.rcnut summary');
  await expect(nutrition).toContainText('Nutrition');
  await expect(nutrition).toContainText(/carbs .* · fat .* · fibre .* · salt /);
  await nutrition.click();
  await expect(page.locator('.rcgrid')).toBeVisible();
  await nutrition.click();
  await expect(page.locator('.rcsize').getByRole('button', { name: 'Smaller' })).toBeVisible();
  await expect(page.locator('.rcsize').getByRole('button', { name: 'Larger' })).toBeVisible();
  // The ingredients start on the first screen; each leads with its amount, in bold.
  const ing = page.locator('.rcing [role="checkbox"]');
  await expect(ing.first()).toBeInViewport();
  await expect(ing.first().locator('b')).toHaveText('140 g');
  await expect(ing.first()).toContainText('food F grain');
  await page.screenshot({ path: 'test-results/cookbook-8-recipe-top.png' });
  // Tick one off; it stays ticked after a reload today.
  await ing.first().click();
  await expect(ing.first()).toHaveAttribute('aria-checked', 'true');
  await expect(ing.nth(1)).toHaveAttribute('aria-checked', 'false');
  // The method: step 1 is the one you're on; durations in bold; tap it when done and the next one is.
  const steps = page.locator('.rcmethod [role="checkbox"]');
  await expect(page.locator('.rcmethod li[aria-current="step"]')).toHaveCount(1);
  await expect(page.locator('.rcmethod li').first()).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await expect(steps.first().locator('b')).toHaveText('5 minutes');
  await steps.first().click();
  await expect(steps.first()).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.rcmethod li').nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await page.locator('.rcmethod').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/cookbook-8-recipe-method.png' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, every unit' })).toBeVisible();
  await expect(ing.first()).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  // Tapping a step done takes it back to that one.
  await steps.first().click();
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  // Every target 44 px; nothing scrolls sideways.
  const small = await page.evaluate(
    () =>
      [...document.querySelectorAll('#app button, #app summary, #app [role="checkbox"]')]
        .map((b) => b.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.height < 43.5 || r.width < 43.5)).length,
  );
  expect(small).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
  await page.context().close();
});

test('recent recipes: the ones opened lately, on the Recipes page, one tap back to them; not in the search', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxi@example.com' });
  await toPage(page);
  const recent = page.locator('#app section[aria-labelledby="rc-recent"]');
  await expect(page.locator('#app .rctiles')).toBeVisible();
  await expect(recent).toHaveCount(0);
  await allOf(page, 'Dinner');
  await rows(page).filter({ hasText: 'Test bowl, a counted anchor' }).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, a counted anchor', exact: true })).toBeVisible();
  // Back to the list, then to the Recipes page: Recent has it at once, after the tiles (since 25 Dec).
  await page.getByRole('button', { name: /^Back to/ }).click();
  await expect(h1(page, 'All dinners')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
  await expect(recent.getByRole('heading', { name: 'Recent' })).toBeVisible();
  await expect(recent.getByRole('button')).toHaveText(['Test bowl, a counted anchor']);
  await page.screenshot({ path: 'test-results/cookbook-9-recent.png', fullPage: true });
  await page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' }).click();
  await page.getByRole('searchbox', { name: 'Search recipes' }).fill('bowl');
  await expect(rows(page).first()).toBeVisible();
  await expect(page.locator('#app .rcrecent')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  // After a reload too (only the codes are on the phone).
  await page.reload();
  await expect(h1(page, 'Recipes')).toBeVisible();
  await expect(recent.getByRole('button')).toHaveText(['Test bowl, a counted anchor']);
  expect(await page.evaluate(() => localStorage.getItem('plantracker:recentrecipes'))).toBe('{"list":["t-count-01"]}');
  await recent.getByRole('button', { name: 'Test bowl, a counted anchor' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Test bowl, a counted anchor', exact: true })).toBeVisible();
  await page.context().close();
});

test('Recent keeps to your diet and allergies: a recipe they leave out is not shown', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxj@example.com' });
  await toRecipe(page, 'Test bowl, every unit');
  await page.getByRole('button', { name: /^Back to/ }).click();
  await allOf(page, 'Snack');
  await rows(page).filter({ hasText: 'Test bowl, the 2% rule stops it shrinking' }).getByRole('button').click();
  await page.getByRole('button', { name: /^Back to/ }).click();
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  const recent = page.locator('#app .rcrecent');
  await expect(recent.getByRole('button')).toHaveText([
    'Test bowl, the 2% rule stops it shrinking',
    'Test bowl, every unit',
  ]);
  await page.goto('/#more/nutrition');
  await page.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'Vegetarian' }).click();
  await page.goto('/#diet');
  await book(page).click();
  await expect(h1(page, 'Recipes')).toBeVisible();
  await expect(recent.getByRole('button')).toHaveText(['Test bowl, the 2% rule stops it shrinking']);
  await page.context().close();
});

test('cooking: the step is read out as it moves on; ticks go at midnight with the page still open', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxk@example.com' });
  await toRecipe(page, 'Test bowl, every unit');
  await expect(page.locator('.rcmethod')).toHaveAttribute('role', 'list');
  await expect(page.locator('.rcmhead small')).toHaveAttribute('aria-live', 'polite');
  const ing = page.locator('.rcing [role="checkbox"]');
  await ing.first().click();
  await page.locator('.rcmethod [role="checkbox"]').first().click();
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  // Past midnight, the phone back in view: nothing ticked for the new day.
  await page.clock.setFixedTime(new Date(2026, 11, 17, 0, 5));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(ing.first()).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await page.context().close();
});

test('320 px, 200% text: the search box’s placeholder fits', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookrxl@example.com', width: 320, big: true });
  await toPage(page);
  await page.locator('#app .navbar').getByRole('button', { name: 'Search recipes' }).click();
  const box = page.getByRole('searchbox', { name: 'Search recipes' });
  const fits = await box.evaluate((el: HTMLInputElement) => {
    const st = getComputedStyle(el),
      c = document.createElement('canvas').getContext('2d');
    if (!c) return false;
    c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    const room = el.clientWidth - Number.parseFloat(st.paddingLeft) - Number.parseFloat(st.paddingRight);
    return c.measureText(el.placeholder).width <= room;
  });
  expect(fits).toBe(true);
  await page.context().close();
});
