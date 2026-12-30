// The Recipes page as the list (batch H, 28 Dec 2026: direction A, list first). From the top: a search box ("Name or
// ingredient", opening the search screen), the meal, one row of chips that wraps (Filters, Saved, 30 min or less,
// Freezes, Before training, Kind), the heading ("N dinners · sized for yours"), short Logged before and Recent rows
// while nothing narrows the list, then the recipes 20 at a time: name; time · kcal · protein; a muted kind line. Kind is
// a pick-any sheet with counts; Save is its own button on a recipe's page, and the Saved chip narrows the list to the
// recipes saved. An old list's address opens the page with the same filters. Made-up recipes in bulk
// (test/recipes/loadgen.ts) go through the real import script into the local server's throwaway database. The clock is
// pinned (a Wednesday at 18:10: dinner). Made-up people and recipes only.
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
const rows = (page: Page) => page.locator('.rclist > li');
const status = (page: Page) => page.locator('#app > p.sr[role="status"]');
async function toRecipes(page: Page): Promise<void> {
  await page.goto('/#diet');
  await page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(rows(page).first()).toBeVisible();
}
/** "14 dinners · sized for yours" → 14. */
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
const chip = (page: Page, name: string) =>
  page.locator('#app .rcchips').getByRole('button', { name: new RegExp(`^${name}`) });
const findBox = (page: Page) => page.getByRole('button', { name: 'Search recipes: name or ingredient' });
/** Opens the first row's recipe, and gives its name. */
async function openFirst(page: Page): Promise<string> {
  const name = (await rows(page).first().locator('.what').textContent()) ?? '';
  await rows(page).first().getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  return name;
}
const saveBtn = (page: Page) => page.locator('#app .navbar .rcsave');
/** Where the screenshots go (test-results unless SHOTS names a folder). */
const SHOTS = process.env.SHOTS ?? 'test-results/recipespage';

test.afterAll(async ({ baseURL }) => {
  if (baseURL)
    await fetch(`${baseURL}__d1`, {
      method: 'POST',
      body: JSON.stringify({ sql: 'UPDATE recipe_live SET import_id = NULL WHERE one = 1' }),
    });
});

test('the page is the list: the search box, the meal, one row of chips, the heading, then rows (time · kcal · protein, a kind line); no tiles', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listaaa@example.com', dark: true });
  await toRecipes(page);
  await expect(meal(page, 'Dinner')).toHaveAttribute('aria-checked', 'true');
  // From the top, in this order.
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('#app > *')].map((e) => e.className.split(' ')[0] || e.tagName.toLowerCase()),
  );
  expect(order.slice(0, 5)).toEqual(['navbar', 'rcfindbtn', 'rcsegbox', 'rcfilters', 'sr']);
  await expect(findBox(page)).toHaveText('Name or ingredient');
  await expect(page.locator('#app .rcchips > button')).toHaveText([
    'Filters',
    'Saved',
    '30 min or less',
    'Freezes',
    'Before training',
    'Kind',
  ]);
  // No tiles, no "Or start from", no settings line with only the sizing in it (the heading says it).
  await expect(page.locator('#app .rctile, #app .rcstarts')).toHaveCount(0);
  await expect(page.getByText('Or start from')).toHaveCount(0);
  await expect(page.locator('.rcapplied')).toHaveCount(0);
  await expect(page.locator('#rc-h')).toHaveText(/^\d+ dinners · sized for yours$/);
  const n = await listCount(page);
  expect(n).toBeGreaterThan(20);
  await expect(status(page)).toHaveText(`${n} dinners · sized for yours`);
  await expect(rows(page)).toHaveCount(20);
  // Each row: its name; time · kcal · protein; then its kind, muted.
  for (const t of await rows(page).locator('small.num').allTextContents())
    expect(t).toMatch(/^\d+ min · \d+ kcal · \d+ g protein( · \d+ g carbs)?$/);
  const kinds = await rows(page).locator('small.rckind').allTextContents();
  expect(kinds).toHaveLength(20);
  expect(kinds.every((k) => k.length > 2)).toBe(true);
  // Nothing narrows the list and nothing logged or opened yet: no Logged before or Recent.
  await expect(page.locator('.rcmarks')).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/1-page-390-dark.png`, fullPage: true });
  // Show 20 more, as before.
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(rows(page)).toHaveCount(40);
  // A chip narrows the list in place; it shows × and is pressed.
  await chip(page, '30 min or less').click();
  await expect(chip(page, '30 min or less')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, '30 min or less')).toHaveText('30 min or less ×');
  await expect.poll(() => listCount(page)).toBeLessThan(n);
  await chip(page, '30 min or less').click();
  await expect.poll(() => listCount(page)).toBe(n);
  // Another meal: its own list and heading.
  await meal(page, 'Lunch').click();
  await expect(page.locator('#rc-h')).toHaveText(/^\d+ lunch(es)? · sized for yours$/);
  await page.context().close();
});

test('with allergies the line says what applies, with Nutrition settings; Back comes to the page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listbbb@example.com', allergens: ['peanuts'] });
  await toRecipes(page);
  await expect(page.locator('.rcapplied > span')).toHaveText('No peanuts');
  await page.getByRole('button', { name: 'Nutrition settings' }).click();
  await expect(h1(page)).toHaveText('Nutrition');
  await page.goBack();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(page.getByRole('button', { name: 'Nutrition settings' })).toBeFocused();
  await page.context().close();
});

test('Kind: a sheet of the meal’s kinds with counts, nothing picked; pick any, Show N or Close keeps them; each a chip with ×; Escape leaves the list; Filters has Kind first', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listccc@example.com', dark: true });
  await toRecipes(page);
  const all = await listCount(page);
  await chip(page, 'Kind').click();
  const s = page.locator('#sheet');
  await expect(s.getByRole('heading', { name: 'Kind' })).toBeVisible();
  await expect(s.getByText('Pick any. None picked shows every dinner.')).toBeVisible();
  const picks = s.getByRole('checkbox');
  expect(await picks.count()).toBeGreaterThan(3);
  // Nothing picked; the counts biggest first, adding up to every dinner.
  for (const c of await picks.all()) await expect(c).toHaveAttribute('aria-checked', 'false');
  const counts = (await s.locator('.rkpick small.num').allTextContents()).map((t) => Number.parseInt(t, 10));
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
  expect(counts.reduce((t, x) => t + x, 0)).toBe(all);
  await expect(s.getByRole('button', { name: `Show ${all} dinners` })).toBeVisible();
  // Pick two: the button counts what will show.
  const names = (await s.locator('.rkpick .what').allTextContents()).slice(0, 2);
  await picks.nth(0).click();
  await picks.nth(1).click();
  await expect(picks.nth(0)).toHaveAttribute('aria-checked', 'true');
  const want = (counts[0] ?? 0) + (counts[1] ?? 0);
  await expect(s.locator('.rcshow p[role="status"]')).toHaveText(`Show ${want} dinners`);
  await page.screenshot({ path: `${SHOTS}/3-kind-sheet-390-dark.png` });
  // Close keeps the picks (the approved mockup): the list narrows; the focus back on Kind.
  await s.getByRole('button', { name: 'Close' }).click();
  await expect(s).toHaveCount(0);
  await expect(chip(page, 'Kind')).toBeFocused();
  await expect.poll(() => listCount(page)).toBe(want);
  // Escape leaves the list as it was: the two unticked, then Escape, and both still on.
  await chip(page, 'Kind').click();
  for (const name of names) {
    const box = s.getByRole('checkbox', { name: new RegExp(`^${name}`) });
    await expect(box).toHaveAttribute('aria-checked', 'true');
    await box.click();
  }
  await page.keyboard.press('Escape');
  await expect(s).toHaveCount(0);
  expect(await listCount(page)).toBe(want);
  // Show applies them too.
  await chip(page, 'Kind').click();
  await s.getByRole('button', { name: `Show ${want} dinners` }).click();
  await expect(s).toHaveCount(0);
  await expect(chip(page, 'Kind')).toBeFocused();
  await expect.poll(() => listCount(page)).toBe(want);
  for (const name of names) await expect(page.getByRole('button', { name: `Remove ${name}` })).toBeVisible();
  const shownKinds = new Set(await rows(page).locator('small.rckind').allTextContents());
  expect([...shownKinds].every((k) => names.some((n) => k.startsWith(n)))).toBe(true);
  // Logged before and Recent never sit over a narrowed list.
  await expect(page.locator('.rcmarks')).toHaveCount(0);
  // The Filters sheet has Kind first, with the two on.
  await chip(page, 'Filters').click();
  await expect(s.locator('.rfsec h3').first()).toHaveText('Kind · pick any');
  for (const name of names)
    await expect(
      s
        .locator('.rfsec')
        .first()
        .getByRole('button', { name: new RegExp(`^${name}`) }),
    ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(s).toHaveCount(0);
  // One × takes that kind off; the focus goes on to the next chip.
  await page.getByRole('button', { name: `Remove ${names[0]}` }).click();
  await expect(page.getByRole('button', { name: `Remove ${names[1]}` })).toBeFocused();
  await expect.poll(() => listCount(page)).toBe(counts[1]);
  // Clear in the sheet empties the picks; Close then gives every dinner back.
  await chip(page, 'Kind').click();
  await s.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(s.getByRole('button', { name: `Show ${all} dinners` })).toBeVisible();
  await s.getByRole('button', { name: 'Close' }).click();
  await expect.poll(() => listCount(page)).toBe(all);
  // Another meal starts with no kind picked.
  await chip(page, 'Kind').click();
  await s.getByRole('checkbox').first().click();
  await s.getByRole('button', { name: /^Show \d+ dinners?$/ }).click();
  await meal(page, 'Lunch').click();
  await expect(page.locator('#app .rcchips .chip.on')).toHaveCount(0);
  await page.context().close();
});

test('Save: its own button on a recipe’s page, pressed once saved; the Saved chip narrows the list; Save again takes it off; it stays after a reload', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listddd@example.com', dark: true });
  await toRecipes(page);
  // Saved with nothing saved: no recipes, and Clear filters.
  await chip(page, 'Saved').click();
  await expect(page.locator('#app .callout')).toContainText('No recipes match.');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows(page).first()).toBeVisible();
  const name = await openFirst(page);
  const save = saveBtn(page);
  await expect(save).toHaveText('Save');
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  const box = await save.boundingBox();
  expect(box && box.height >= 44 && box.width >= 44).toBe(true);
  await page.screenshot({ path: `${SHOTS}/4-recipe-save-390-dark.png` });
  await save.click();
  await expect(save).toHaveText('Saved');
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await expect(save).toBeFocused();
  await page.screenshot({ path: `${SHOTS}/5-recipe-saved-390-dark.png` });
  // Another recipe saved too.
  await page.goBack();
  const second = (await rows(page).nth(3).locator('.what').textContent()) ?? '';
  await rows(page).nth(3).getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name: second, exact: true })).toBeVisible();
  await saveBtn(page).click();
  await expect(saveBtn(page)).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  // The Saved chip: only those two.
  await chip(page, 'Saved').click();
  await expect.poll(() => listCount(page)).toBe(2);
  expect((await rows(page).locator('.what').allTextContents()).sort()).toEqual([name, second].sort());
  await page.screenshot({ path: `${SHOTS}/6-saved-390-dark.png`, fullPage: true });
  // Saved goes with the plan: still there after a reload (from the account), still only those two.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(h1(page)).toHaveText('Recipes');
  await chip(page, 'Saved').click();
  await expect.poll(() => listCount(page)).toBe(2);
  // Taken off on its page: the list has one.
  await rows(page).filter({ hasText: second }).getByRole('button').click();
  await expect(saveBtn(page)).toHaveAttribute('aria-pressed', 'true');
  await saveBtn(page).click();
  await expect(saveBtn(page)).toHaveText('Save');
  await page.goBack();
  await expect.poll(() => listCount(page)).toBe(1);
  await expect(rows(page).locator('.what')).toHaveText([name]);
  await page.context().close();
});

test('Logged before: after Log it, a row over the list opens the meal’s recipes logged, each with the day; Undo takes it off; Recent lists those opened', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  // Run again and again (--repeat-each, for a race), each run its own made-up person: listeee, listeeeb, listeeec...
  const run = test.info().repeatEachIndex,
    tag = run ? String.fromCharCode(97 + (run % 26)).repeat(1 + Math.floor(run / 26)) : '';
  const page = await open(browser, baseURL, { user: `listeee${tag}@example.com`, dark: true });
  await toRecipes(page);
  const name = await openFirst(page);
  // Opened: Recent has it. Log it, then Undo: not in Logged before.
  await page.getByRole('button', { name: 'Log it' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Log as today’s dinner' }).click();
  await expect(page.locator('.rclogged')).toContainText('Logged as dinner');
  await page.locator('.rclogged').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Log it' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.rcmarks .what')).toHaveText(['Recent']);
  // Logged for real.
  await rows(page).filter({ hasText: name }).first().getByRole('button').click();
  await page.getByRole('button', { name: 'Log it' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Log as today’s dinner' }).click();
  await expect(page.locator('.rclogged')).toContainText('Logged as dinner');
  await page.goBack();
  await expect(page.locator('.rcmarks .what')).toHaveText(['Logged before', 'Recent']);
  await page.screenshot({ path: `${SHOTS}/2-page-marks-390-dark.png` });
  await page.locator('.rcmarks').getByRole('button', { name: 'Logged before' }).click();
  await expect(h1(page)).toHaveText('Logged before');
  await expect(page.locator('#rc-h')).toHaveText('1 dinner');
  await expect(rows(page).locator('.what')).toHaveText([name]);
  await expect(rows(page).locator('small.num')).toHaveText(/^\d+ min · \d+ kcal · \d+ g protein/);
  await expect(rows(page).locator('small.rckind').last()).toHaveText('Last logged Wed 16 Dec');
  await page.screenshot({ path: `${SHOTS}/7-logged-before-390-dark.png`, fullPage: true });
  // Its address keeps it on a reload.
  await page.reload();
  await expect(h1(page)).toHaveText('Logged before');
  await expect(rows(page).locator('.what')).toHaveText([name]);
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  // Recent: open two more; newest first, each with its figures.
  const more: string[] = [];
  for (const at of [2, 4]) {
    const n = (await rows(page).nth(at).locator('.what').textContent()) ?? '';
    more.unshift(n);
    await rows(page).nth(at).getByRole('button').click();
    // Recent notes a recipe once its page is shown.
    await expect(page.getByRole('heading', { level: 2, name: n, exact: true })).toBeVisible();
    await page.goBack();
    await expect(rows(page).first()).toBeVisible();
  }
  await page.locator('.rcmarks').getByRole('button', { name: 'Recent' }).click();
  await expect(h1(page)).toHaveText('Recent');
  await expect(rows(page).locator('.what')).toHaveText([...more, name], { timeout: 15_000 });
  for (const t of await rows(page).locator('small.num').allTextContents()) expect(t).toMatch(/^\d+ min · \d+ kcal/);
  await page.screenshot({ path: `${SHOTS}/8-recent-390-dark.png`, fullPage: true });
  // Another meal: none of these dinners.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await meal(page, 'Lunch').click();
  await expect(page.locator('#rc-h')).toHaveText(/lunch/);
  await expect(page.locator('.rcmarks')).toHaveCount(0);
  await page.context().close();
});

test('search: the box on the page opens its own screen, the box focused; the meal first, then the other meals; Back to the page, the focus on the box', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listfff@example.com' });
  await toRecipes(page);
  await findBox(page).click();
  const box = page.getByRole('searchbox', { name: 'Search recipes' });
  await expect(box).toBeFocused();
  // Names (and ingredients, as before): every bowl is called "Load bowl …".
  await box.fill('load bowl');
  await expect(page.locator('#rc-h')).toHaveText(/^Dinner · \d+ matches$/);
  await expect(rows(page)).toHaveCount(20);
  await expect(page.locator('#rc-other')).toHaveText('Other meals');
  const other = await page.locator('.rcother .what').allTextContents();
  for (const m of ['breakfast', 'lunch'])
    expect(other.filter((t) => t.endsWith(`(${m})`)).length, m).toBeGreaterThan(0);
  // A lunch opens at its own meal's size; Back comes to the search as it was.
  const lunch = page.locator('.rcother > li').filter({ hasText: '(lunch)' }).first(),
    lunchName = ((await lunch.locator('.what').textContent()) ?? '').replace(' (lunch)', '');
  await lunch.getByRole('button').click();
  await expect(page.getByRole('heading', { level: 2, name: lunchName, exact: true })).toBeVisible();
  await expect(page.getByText(/your lunch/i).first()).toBeVisible();
  await page.goBack();
  await expect(box).toHaveValue('load bowl');
  // Nothing found says so.
  await box.fill('nothing like this');
  await expect(page.locator('#app .callout')).toHaveText('No recipes match.');
  // Back to the page, the focus on the box.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(findBox(page)).toBeFocused();
  // Opened again: the box empty.
  await findBox(page).click();
  await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveValue('');
  await page.context().close();
});

for (const width of [320, 390])
  for (const dark of [false, true])
    test(`${width} px, 200% text, ${dark ? 'dark' : 'light'}: the page, the Kind and Filters sheets, the search and a recipe fit, every target 44 px`, async ({
      browser,
      baseURL,
    }) => {
      if (!baseURL) throw new Error('no baseURL');
      await importRecipes(baseURL);
      const who = `list${width === 320 ? 'n' : 'w'}${dark ? 'd' : 'l'}@example.com`;
      const page = await open(browser, baseURL, { user: who, width, dark, big: true });
      await toRecipes(page);
      const tag = `${width}-200-${dark ? 'dark' : 'light'}`;
      await tapsAndWidth(page);
      // The chips wrap (never sideways), each word whole.
      expect(await splitWords(page, '#app .rcchips .chip')).toEqual([]);
      expect(await page.locator('#app .rcchips').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      expect(await splitWords(page, '#app .rcmeal .seg button')).toEqual([]);
      // At 200% text "Breakfast" in bold needs more than half the row even at 390 px: one a row.
      expect(await columns(page, '#app .rcmeal .seg')).toBe(1);
      await page.screenshot({ path: `${SHOTS}/9-page-${tag}.png`, fullPage: true });
      // Kind.
      await chip(page, 'Kind').click();
      await page.locator('#sheet').getByRole('checkbox').first().click();
      await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
      expect(await splitWords(page, '#sheet .rkpick .what')).toEqual([]);
      await page.screenshot({ path: `${SHOTS}/10-kind-${tag}.png` });
      await page
        .locator('#sheet')
        .getByRole('button', { name: /^Show \d+ / })
        .click();
      await expect(page.locator('#sheet')).toHaveCount(0);
      await tapsAndWidth(page);
      // Filters.
      await chip(page, 'Filters').click();
      await expect(page.locator('#sheet .rfsec').first()).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
      expect(await splitWords(page, '#sheet .rfsec .chip')).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.locator('#sheet')).toHaveCount(0);
      // A recipe: Save fits beside the title.
      await openFirst(page);
      await tapsAndWidth(page);
      expect(await splitWords(page, '#app .navbar')).toEqual([]);
      // Save never runs into the title (at 320 px with 200% text, the icon alone; its name stays).
      const [t, b] = await Promise.all([page.locator('#app .navbar h1').boundingBox(), saveBtn(page).boundingBox()]);
      expect(t && b && b.x >= t.x + t.width - 0.5).toBe(true);
      await expect(saveBtn(page)).toHaveAccessibleName('Save');
      await page.screenshot({ path: `${SHOTS}/11-recipe-${tag}.png` });
      await page.goBack();
      // The search.
      await findBox(page).click();
      await page.getByRole('searchbox', { name: 'Search recipes' }).fill('load bowl');
      await expect(page.locator('#rc-other')).toBeVisible();
      await tapsAndWidth(page);
      await page.context().close();
    });

test('an old list’s address (a dish, Something different, a start chip, All) opens the page with the same filters', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listggg@example.com' });
  await page.goto('/#diet/recipelist/lunch/curry');
  await expect(h1(page)).toHaveText('Recipes');
  await expect(page).toHaveURL(/#diet\/recipes$/);
  await expect(meal(page, 'Lunch')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Remove Curry and dal' })).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
  for (const k of await rows(page).locator('small.rckind').allTextContents()) expect(k).toMatch(/^Curry and dal/);
  await page.goto('/#diet/recipelist/dinner/freezes');
  await expect(meal(page, 'Dinner')).toHaveAttribute('aria-checked', 'true');
  await expect(chip(page, 'Freezes')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Remove Curry and dal' })).toHaveCount(0);
  await page.goto('/#diet/recipelist/dinner/other:pasta+soup');
  await expect(page.getByRole('button', { name: 'Remove Pasta' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Soup' })).toBeVisible();
  await expect(chip(page, 'Freezes')).toHaveAttribute('aria-pressed', 'false');
  await page.context().close();
});

test('an old list’s address for a meal not offered now (snack, eating 3 times a day): the first meal, and a quick chip stays on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listhhh@example.com', eats: 3 });
  await page.goto('/#diet/recipelist/snack/all');
  await expect(h1(page)).toHaveText('Recipes');
  await expect(meal(page, 'Breakfast')).toHaveAttribute('aria-checked', 'true');
  await expect(rows(page).first()).toBeVisible();
  await chip(page, '30 min or less').click();
  await expect(chip(page, '30 min or less')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  await expect(chip(page, '30 min or less')).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});

test('a new meal: the last meal’s rows go until its own answer comes, so none can be tapped by mistake', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listiii@example.com' });
  await toRecipes(page);
  await page.route('**/api/recipes/search', async (r) => {
    const b = r.request().postDataJSON() as { filters: { meal: string } };
    if (b.filters.meal === 'lunch') await new Promise((ok) => setTimeout(ok, 2500));
    await r.continue().catch(() => {});
  });
  await meal(page, 'Lunch').click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#app .rcstate')).toHaveText('Loading recipes…');
  await expect(page.locator('#rc-h')).toHaveText(/lunch/, { timeout: 10_000 });
  await expect(rows(page).first()).toBeVisible();
  await page.context().close();
});

test('Back from a recipe far down the page: the list as it was, the focus on the recipe opened', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listjjj@example.com' });
  await toRecipes(page);
  await page.getByRole('button', { name: 'Show 20 more' }).click();
  await expect(rows(page)).toHaveCount(40);
  const at = rows(page).nth(36).getByRole('button');
  await at.click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipe');
  await page.goBack();
  await expect(rows(page)).toHaveCount(40);
  await expect(rows(page).nth(36).getByRole('button')).toBeFocused();
  await page.context().close();
});

test('the meal control keeps whole words with any meal picked, from 320 to 430 px at 150% to 200% text; two a row only where they fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listkkk@example.com' });
  await toRecipes(page);
  const seg = '#app .rcmeal .seg';
  for (const pick of ['Breakfast', 'Lunch', 'Dinner', 'Snack']) {
    await meal(page, pick).click();
    await expect(meal(page, pick)).toHaveAttribute('aria-checked', 'true');
    for (const width of [320, 360, 390, 430])
      for (const text of [150, 200]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((t) => {
          document.documentElement.style.fontSize = `${t}%`;
        }, text);
        expect(await splitWords(page, `${seg} button`), `${pick} at ${width} px, ${text}%`).toEqual([]);
        expect(await splitWords(page, '#app .rcchips .chip'), `chips at ${width} px, ${text}%`).toEqual([]);
      }
  }
  // Two a row only where they fit: 390 px at 150% text; one a row at 200% (390 or 320 px).
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  expect(await columns(page, seg)).toBe(2);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await columns(page, seg)).toBe(1);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await columns(page, seg)).toBe(1);
  await page.context().close();
});

test('search: old results never stand for new words, no "No recipes match." before the answer, Other meals asked again after a failure', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listlll@example.com' });
  let othersDown = true;
  await page.route('**/api/recipes/search', async (r) => {
    const b = r.request().postDataJSON() as { q: string; filters: { meal: string } };
    if (othersDown && b.filters.meal !== 'dinner') return r.abort('internetdisconnected');
    // "load bowl 4" answers slowly.
    if (b.q.endsWith('4')) await new Promise((ok) => setTimeout(ok, 2000));
    await r.continue().catch(() => {});
  });
  await toRecipes(page);
  await findBox(page).click();
  const box = page.getByRole('searchbox', { name: 'Search recipes' });
  await box.fill('load bowl');
  await expect(rows(page).first()).toBeVisible();
  await box.fill('load bowl 4');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#app .rcstate')).toHaveText('Loading recipes…');
  await expect(page.locator('#rc-h')).toHaveText(/^Dinner · \d+ match/, { timeout: 10_000 });
  await box.fill('zzzz');
  await expect(page.locator('#app .callout')).toHaveText('No recipes match.');
  await box.fill('load bowl 4');
  await expect(page.locator('#app .rcstate')).toHaveText('Loading recipes…');
  await expect(page.locator('#app .callout')).toHaveCount(0);
  await expect(page.locator('#rc-h')).toHaveText(/^Dinner · \d+ match/, { timeout: 10_000 });
  await expect(page.locator('#rc-other')).toHaveCount(0);
  await expect(status(page)).toHaveText(/^Dinner · \d+ match(es)?$/);
  othersDown = false;
  await rows(page).first().getByRole('button').click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipe');
  await page.goBack();
  await expect(page.locator('#rc-other')).toHaveText('Other meals');
  await expect(status(page)).toHaveText(/^Dinner · \d+ match(es)? · \d+ in other meals$/);
  await page.context().close();
});

test('Back from a recipe opened from Recent or Logged before: that list as it was, the focus on the row; Back again, the Recipes page where it was', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const run = test.info().repeatEachIndex,
    tag = run ? String.fromCharCode(97 + (run % 26)).repeat(1 + Math.floor(run / 26)) : '';
  const page = await open(browser, baseURL, { user: `listmmm${tag}@example.com`, width: 390 });
  await toRecipes(page);
  // Open twelve dinners, so Recent is long enough to scroll.
  for (let at = 0; at < 12; at++) {
    const n = (await rows(page).nth(at).locator('.what').textContent()) ?? '';
    await rows(page).nth(at).getByRole('button').click();
    await expect(page.getByRole('heading', { level: 2, name: n, exact: true })).toBeVisible();
    await page.goBack();
    await expect(rows(page).nth(at)).toBeVisible();
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.rcmarks').getByRole('button', { name: 'Recent' }).click();
  await expect(h1(page)).toHaveText('Recent');
  await expect(rows(page)).toHaveCount(10);
  // A row far down: Back keeps it where it was on screen, with the focus on it, without asking again.
  const row = rows(page).nth(8);
  await row.scrollIntoViewIfNeeded();
  const top = async (): Promise<number> => Math.round((await row.boundingBox())?.y ?? -1);
  const was = await top();
  await row.getByRole('button').click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipe');
  let asked = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/recipes/search')) asked++;
  });
  await page.goBack();
  await expect(h1(page)).toHaveText('Recent');
  await expect(rows(page).nth(8).getByRole('button')).toBeFocused();
  await expect.poll(async () => Math.abs((await top()) - was)).toBeLessThanOrEqual(1);
  // Back again: the Recipes page as it was (at its top), the focus on Recent, never moved to a row of its own list.
  await page.goBack();
  await expect(h1(page)).toHaveText('Recipes');
  await expect(page.locator('.rcmarks').getByRole('button', { name: 'Recent' })).toBeFocused();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(10);
  expect(asked).toBe(0);
  // Logged before the same way.
  await rows(page).first().getByRole('button').click();
  await page.getByRole('button', { name: 'Log it' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Log as today’s dinner' }).click();
  await expect(page.locator('.rclogged')).toContainText('Logged as dinner');
  await page.goBack();
  await expect(page.locator('.rcmarks').getByRole('button', { name: 'Logged before' })).toBeVisible();
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => window.scrollY);
  // (By the keyboard: Playwright's click would scroll the row clear of the bar first, moving the page it measures.)
  await page
    .locator('.rcmarks')
    .getByRole('button', { name: 'Logged before' })
    .evaluate((b) => (b as HTMLElement).focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await expect(h1(page)).toHaveText('Logged before');
  await rows(page).first().getByRole('button').click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipe');
  await page.goBack();
  await expect(rows(page).first().getByRole('button')).toBeFocused();
  await page.goBack();
  await expect(page.locator('.rcmarks').getByRole('button', { name: 'Logged before' })).toBeFocused();
  await page.waitForTimeout(300);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThanOrEqual(1);
  await page.context().close();
});

test('Kind with no connection and no counts yet: the usual offline line with Try again, then the kinds once back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'listnnn@example.com' });
  await toRecipes(page);
  let down = true;
  await page.route('**/api/recipes/search', async (r) => {
    if (down) return r.abort('internetdisconnected');
    await r.continue().catch(() => {});
  });
  await meal(page, 'Lunch').click();
  await chip(page, 'Kind').click();
  const s = page.locator('#sheet');
  await expect(s.getByText('Couldn’t load recipes. Check your connection.')).toBeVisible();
  await expect(s.getByRole('checkbox')).toHaveCount(0);
  down = false;
  await s.getByRole('button', { name: 'Try again' }).click();
  await expect(s.getByRole('checkbox').first()).toBeVisible();
  await expect(s.getByText('Couldn’t load recipes. Check your connection.')).toHaveCount(0);
  await page.context().close();
});
