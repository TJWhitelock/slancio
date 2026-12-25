// Cook with (owner's Counter mockup, 25 Dec 2026): a few things you have now, picked by typing from the kitchen's own
// shop names, and the recipes using them, most of yours first, then the fewest other things to buy, each row saying
// "Uses 2 of yours · 4 more to get". Nothing is saved. In from the Recipes page's "Cook with what I have" (a sheet of its
// own) and from Filters › Ingredients (a step, where Must have was). The made-up export (tool 15, test/recipes/export:
// shop names like "food M meat") goes through the real import script into the local server's throwaway database; the
// search and the shop names are the real Worker's. The clock is pinned (a Wednesday at 18:10: dinner). Made-up people
// and recipes only.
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
  const dir = mkdtempSync(join(tmpdir(), 'recipecook-e2e-')),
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
const show = (page: Page) => sheet(page).locator('.rcshow:visible .btn');
async function showList(page: Page): Promise<void> {
  await expect(show(page)).toHaveText(/^Show \d+ /);
  await show(page).click();
  await expect(sheet(page)).toHaveCount(0);
}
/** Once nothing on screen is moving (a sheet sliding away, a chip's colour). */
const settle = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((x) => x.playState !== 'running'));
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

/** The Recipes page. */
async function toPage(page: Page): Promise<void> {
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(app(page).locator('.rctiles .rctile').first()).toBeVisible();
}
/** The Recipes page on another meal. */
async function toPageMeal(page: Page, meal: string): Promise<void> {
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await app(page).getByRole('radiogroup', { name: 'Meal' }).getByRole('radio', { name: meal }).click();
  await expect(app(page).locator('.rctiles .rctile').first()).toBeVisible();
}
const box = (page: Page) => sheet(page).getByRole('textbox', { name: 'Cook with' });
const offered = (page: Page) => sheet(page).locator('.rfoffer button:visible .what');
/** Types `typed` and picks `name` from what it offers. */
async function pick(page: Page, typed: string, name: string): Promise<void> {
  await box(page).fill(typed);
  await sheet(page)
    .locator('.rfoffer:visible')
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
  await expect(sheet(page).getByRole('button', { name: `Remove ${name}` })).toBeVisible();
}
const cookLines = async (page: Page) =>
  Promise.all(
    (await rows(page).all()).map(async (r) => [
      await r.locator('.what').textContent(),
      await r.locator('.rccook').textContent(),
    ]),
  );

test('from the Recipes page: type, pick three, the list most of yours first with what each uses; a chip; Clear all', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookaaa@example.com' });
  await toPage(page);
  const start = app(page).locator('.rcstarts').getByRole('button', { name: 'Cook with what I have' });
  await expect(start).toBeVisible();
  await settle(page);
  await page.screenshot({ path: 'test-results/recipecook/1-start-390-light.png', fullPage: true });
  await start.click();
  await expect(sheet(page).getByRole('heading', { name: 'Cook with' })).toBeVisible();
  await expect(box(page)).toHaveAttribute('placeholder', 'Type what you have…');
  await expect(sheet(page).getByText('Lists recipes using the most of these first. Nothing is saved.')).toBeVisible();
  // Nothing picked yet: Show can't be used.
  await expect(show(page)).toHaveAttribute('aria-disabled', 'true');
  // Typing offers the kitchen's names with it in them, each a row (the whole import's: steak is a lunch's too).
  await box(page).fill('food m');
  // Each word at the start of one of theirs: milk after them.
  await expect(offered(page)).toHaveText(['Food M meat', 'Food M mince', 'Food M steak', 'Food I milk']);
  await expect(sheet(page).locator('.rfoffer button:visible').first()).toContainText('Meat');
  // How many is read out.
  await expect(sheet(page).locator('.rfcook [role=status]')).toHaveText('4 suggestions');
  // More than 8: the first 8, and how many more.
  await box(page).fill('food');
  await expect(offered(page)).toHaveCount(8);
  await expect(sheet(page).locator('.rfmore')).toHaveText(/^\d+ more: keep typing$/);
  await settle(page);
  await page.screenshot({ path: 'test-results/recipecook/2-suggest-390-light.png' });
  await box(page).fill('food h');
  await expect(sheet(page).locator('.rfmore')).toHaveCount(0);
  // Words that are no ingredient add nothing, and say so.
  await box(page).fill('food zz');
  await expect(offered(page)).toHaveCount(0);
  await expect(sheet(page).locator('.rfnosuch')).toHaveText('No ingredient called that');
  await box(page).press('Enter');
  await expect(sheet(page).locator('.rfwords')).toHaveCount(0);
  // A basic is always counted as in; Enter never picks a product only because it has the word.
  await box(page).fill('Olive OIL');
  await expect(sheet(page).locator('.rfnosuch')).toHaveText('Olive oil is always counted as in.');
  await box(page).fill('oil');
  await expect(sheet(page).locator('.rfnosuch')).toHaveText('Rapeseed oil and olive oil are always counted as in.');
  await expect(offered(page)).toHaveText(['Food B oil']);
  await box(page).press('Enter');
  await box(page).fill('salt');
  await expect(sheet(page).locator('.rfnosuch')).toHaveText('Salt is always counted as in.');
  await box(page).press('Enter');
  await expect(sheet(page).locator('.rfwords')).toHaveCount(0);
  // Three picked: five dinners use one or more.
  await pick(page, 'meat', 'Food M meat');
  await expect(box(page)).toBeFocused();
  // One already picked is said so, never "no ingredient".
  await box(page).fill('meat');
  await expect(sheet(page).locator('.rfnosuch')).toHaveText('Already picked');
  // Enter picks only a name typed in full, or the one name left: "food g" offers more than one, so nothing.
  await box(page).fill('food g');
  await expect(offered(page).nth(1)).toBeVisible();
  await box(page).press('Enter');
  await expect(sheet(page).locator('.rfwords button')).toHaveCount(1);
  await box(page).fill('food f grain');
  await box(page).press('Enter');
  await expect(sheet(page).getByRole('button', { name: 'Remove Food F grain' })).toBeVisible();
  await pick(page, 'g bea', 'Food G beans');
  await expect(show(page)).toHaveText('Show 5 dinners');
  await expect(sheet(page).locator('.rcshow [role=status]')).toHaveText('Show 5 dinners');
  // One taken off: four (the pouch used only the grain); the focus goes on to the next chip.
  await sheet(page).getByRole('button', { name: 'Remove Food F grain' }).click();
  await expect(show(page)).toHaveText('Show 4 dinners');
  await expect(sheet(page).getByRole('button', { name: 'Remove Food G beans' })).toBeFocused();
  await pick(page, 'grain', 'Food F grain');
  await expect(show(page)).toHaveText('Show 5 dinners');
  await settle(page);
  await page.screenshot({ path: 'test-results/recipecook/2-picker-390-light.png' });
  await showList(page);
  await expect(h1(page)).toHaveText('All dinners');
  await expect(page.locator('#rc-h')).toHaveText('5 dinners · most of yours first');
  // Most of yours first, then the fewest more to get (the basics never counted).
  await expect
    .poll(() => cookLines(page))
    .toEqual([
      ['Test bowl, pack notes on weighed and spooned amounts', 'Uses 3 of yours · 2 more to get'],
      ['Test bowl, every unit', 'Uses 3 of yours · 7 more to get'],
      ["Test bowl, a spoon of water and a drained tin's yield", 'Uses 2 of yours · 1 more to get'],
      ['Test bowl, wording for kilograms, litres, whole packs and handfuls', 'Uses 2 of yours · 2 more to get'],
      ['Test bowl, a whole pouch, one wrap and patties', 'Uses 1 of yours · 2 more to get'],
    ]);
  const chip = app(page)
    .locator('.rcchips')
    .getByRole('button', { name: 'Remove Cook with: food M meat, food G beans +1' });
  await expect(chip).toBeVisible();
  await settle(page);
  await page.screenshot({ path: 'test-results/recipecook/3-list-390-light.png', fullPage: true });
  // The sheet's Sort says the list's own order while Cook with is on.
  await page.getByRole('button', { name: 'Add filter' }).click();
  await expect(
    sheet(page).getByRole('radiogroup', { name: 'Sort' }).getByRole('radio', { name: 'Most of yours first' }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(page).getByRole('button', { name: 'Cook with 3', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  // Clear all: Cook with goes, the list is all seven dinners again, best fit first, no lines.
  await app(page).getByRole('button', { name: 'Clear all' }).click();
  await expect(chip).toHaveCount(0);
  await expect(rows(page)).toHaveCount(7);
  await expect(page.locator('#rc-h')).toHaveText('7 dinners · best fit first');
  await expect(rows(page).locator('.rccook')).toHaveCount(0);
  await page.context().close();
});

test('from Filters › Ingredients: Cook with as a step; Cancel changes nothing; a chip’s × takes it all off', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookbbb@example.com' });
  await toList(page);
  await addFilter(page);
  await expect(sheet(page).getByRole('button', { name: /^Must have/ })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Cook with', exact: true }).click();
  await pick(page, 'steak', 'Food M steak');
  await expect(show(page)).toHaveText('Show 1 dinner');
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Remove Food M steak' })).toBeVisible();
  await showList(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator('.rccook')).toHaveText('Uses 1 of yours · 1 more to get');
  await expect(page.locator('#rc-h')).toHaveText('1 dinner · most of yours first');
  // The Recipes page asks with it too; its start chip's sheet starts from it, and Cancel leaves it.
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await expect(app(page).getByRole('button', { name: 'Remove Cook with: food M steak' })).toBeVisible();
  await app(page).getByRole('button', { name: 'Cook with what I have' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Remove Food M steak' })).toBeVisible();
  await pick(page, 'meat', 'Food M meat');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: 'Remove Cook with: food M steak' })).toBeVisible();
  // The chip's × takes it off.
  await app(page).getByRole('button', { name: 'Remove Cook with: food M steak' }).click();
  await expect(app(page).getByRole('button', { name: /^Remove Cook with/ })).toHaveCount(0);
  await page.context().close();
});

/** No "+ Cook with" in the Filters sheet (opened from All dinners), Leave out still there. */
async function noCookInFilters(page: Page): Promise<void> {
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole('button', { name: 'Add filter' }).click();
  await expect(sheet(page).getByRole('button', { name: /^Leave out/ })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^Cook with/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
}

test('no shop names (an import from before them), or none to be had: neither Cook with what I have nor + Cook with', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  // The live import as one written before the shop names: its search rows have none.
  const res = await fetch(`${baseURL}__d1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql: "UPDATE recipes SET summary = json_remove(summary, '$.shops')" }),
  });
  expect(res.ok).toBe(true);
  const old = await open(browser, baseURL, { user: 'cookddd@example.com' });
  await toPage(old);
  await expect(app(old).locator('.rcstarts .chip').first()).toBeVisible();
  await expect(app(old).getByRole('button', { name: 'Cook with what I have' })).toHaveCount(0);
  await noCookInFilters(old);
  await old.context().close();
  // With shop names, but the call for them fails: hidden both ways too.
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookeee@example.com' });
  await page.route('**/api/recipes/ingredients', (r) => r.abort('internetdisconnected'));
  await toPage(page);
  await expect(app(page).locator('.rcstarts .chip').first()).toBeVisible();
  await expect(app(page).getByRole('button', { name: 'Cook with what I have' })).toHaveCount(0);
  await noCookInFilters(page);
  await page.context().close();
});

test('the Recipes page’s sheet: every one taken off and Show clears Cook with', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookfff@example.com' });
  await toPage(page);
  await app(page).getByRole('button', { name: 'Cook with what I have' }).click();
  await pick(page, 'steak', 'Food M steak');
  await showList(page);
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to Recipes' }).click();
  await app(page).getByRole('button', { name: 'Cook with what I have' }).click();
  await sheet(page).getByRole('button', { name: 'Remove Food M steak' }).click();
  // Nothing picked, but Cook with was on: Show takes it off.
  await expect(show(page)).toHaveText('Show 7 dinners');
  await show(page).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(7);
  await expect(app(page).getByRole('button', { name: /^Remove Cook with/ })).toHaveCount(0);
  await page.context().close();
});

test('never offers what the diet, allergies or ticks leave out; typed for only those, it says why', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  // Vegan: the made-up vegan recipes are snacks, using food A beans and food C spice.
  const vegan = await open(browser, baseURL, {
    user: 'cookggg@example.com',
    tweak: (c) => {
      c.settings.diet = 'vegan';
      c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'vegan' };
    },
  });
  await toPageMeal(vegan, 'Snack');
  await app(vegan).getByRole('button', { name: 'Cook with what I have' }).click();
  await box(vegan).fill('food');
  await expect(offered(vegan)).toHaveText(['Food A beans', 'Food C spice']);
  await expect(sheet(vegan).locator('.rfmore')).toHaveCount(0);
  await box(vegan).fill('food m');
  await expect(offered(vegan)).toHaveCount(0);
  await expect(sheet(vegan).locator('.rfnosuch')).toHaveText('Not in your diet');
  await box(vegan).press('Enter');
  await expect(sheet(vegan).locator('.rfwords')).toHaveCount(0);
  await vegan.context().close();
  // An egg allergy: food E eggs is only in recipes with eggs.
  const eggs = await open(browser, baseURL, {
    user: 'cookhhh@example.com',
    tweak: (c) => {
      c.settings.mealPrefs = { ...c.settings.mealPrefs, allergens: ['eggs'] };
    },
  });
  await toPage(eggs);
  await app(eggs).getByRole('button', { name: 'Cook with what I have' }).click();
  await box(eggs).fill('food e');
  await expect(offered(eggs)).toHaveCount(0);
  await expect(sheet(eggs).locator('.rfnosuch')).toHaveText('Left out for your allergies');
  await eggs.context().close();
  // "Also leave out" pork: food J salt is only in the pork recipe.
  const pork = await open(browser, baseURL, {
    user: 'cookiii@example.com',
    tweak: (c) => {
      c.settings.foodLeaveOut = ['pork'];
    },
  });
  await toPage(pork);
  await app(pork).getByRole('button', { name: 'Cook with what I have' }).click();
  await box(pork).fill('food j');
  await expect(offered(pork)).toHaveCount(0);
  await expect(sheet(pork).locator('.rfnosuch')).toHaveText('Left out in Settings › Nutrition');
  await pork.context().close();
});

test('while the shop names load, + Cook with keeps its place (hidden), so Leave out never moves', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookjjj@example.com' });
  let release: () => void = () => {};
  const held = new Promise<void>((ok) => {
    release = ok;
  });
  await page.route('**/api/recipes/ingredients', async (r) => {
    await held;
    await r.continue().catch(() => {});
  });
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await app(page).locator('.rctiles .rctile').first().click();
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole('button', { name: 'Add filter' }).click();
  const leave = sheet(page).getByRole('button', { name: /^Leave out/ });
  await expect(leave).toBeVisible();
  // Loading: not offered (no one can reach it), but its room kept.
  await expect(sheet(page).getByRole('button', { name: /^Cook with/ })).toHaveCount(0);
  await expect(sheet(page).locator('[data-opener="rf-cook"]')).toHaveCount(1);
  await expect(sheet(page).locator('[data-opener="rf-cook"]')).toBeHidden();
  await settle(page);
  const before = await leave.boundingBox();
  release();
  await expect(sheet(page).getByRole('button', { name: 'Cook with', exact: true })).toBeVisible();
  await settle(page);
  expect(await leave.boundingBox()).toEqual(before);
  await page.context().close();
});

test('up to ten: the box closes at ten and says so', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  await importRecipes(baseURL);
  const page = await open(browser, baseURL, { user: 'cookccc@example.com' });
  await toPage(page);
  await app(page).getByRole('button', { name: 'Cook with what I have' }).click();
  for (let i = 0; i < 10; i++) {
    await box(page).fill('food');
    // Many offered, none typed in full: Enter picks nothing; a tap does.
    if (i === 0) {
      await box(page).press('Enter');
      await expect(sheet(page).locator('.rfwords button')).toHaveCount(0);
    }
    await sheet(page).locator('.rfoffer button:visible').first().click();
    await expect(sheet(page).locator('.rfwords button')).toHaveCount(i + 1);
  }
  await expect(box(page)).toBeDisabled();
  await expect(sheet(page).getByText('Up to 10 things.')).toBeVisible();
  await page.context().close();
});

for (const width of [320, 360, 390])
  test(`${width} px, 150% to 200% text: the start chip, the picker and the list's lines keep whole words, nothing overlaps, every target 44 px`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    await importRecipes(baseURL);
    const page = await open(browser, baseURL, {
      user: `cookw${'abc'[[320, 360, 390].indexOf(width)]}@example.com`,
      width,
      // Dark from the start at 320 px (switching mid-page leaves some colours as they were), for the screenshots.
      dark: width === 320,
    });
    await toPage(page);
    await app(page).getByRole('button', { name: 'Cook with what I have' }).click();
    await pick(page, 'meat', 'Food M meat');
    await pick(page, 'grain', 'Food F grain');
    await pick(page, 'beans', 'Food G beans');
    await box(page).fill('food');
    await expect(offered(page).first()).toBeVisible();
    for (const text of [150, 175, 200]) {
      await page.evaluate((t) => {
        document.documentElement.style.fontSize = `${t}%`;
      }, text);
      expect(await splitWords(page, '#sheet .rfcook, #sheet .rcshow'), `picker at ${text}%`).toEqual([]);
      expect(await overlaps(page, '#sheet .rfcook button'), `picker at ${text}%`).toEqual([]);
      await taps(page, '#sheet .rfcook');
      await taps(page, '#sheet .rcshow');
      if (text === 200 && width === 320) {
        await settle(page);
        await page.screenshot({ path: 'test-results/recipecook/2-picker-320-200-dark.png' });
      }
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '100%';
    });
    await box(page).fill('');
    await showList(page);
    await expect(rows(page)).toHaveCount(5);
    for (const text of [150, 175, 200]) {
      await page.evaluate((t) => {
        document.documentElement.style.fontSize = `${t}%`;
      }, text);
      expect(await splitWords(page, '#app .rclist .rccook, #app .rcfilters button'), `list at ${text}%`).toEqual([]);
      expect(await overlaps(page, '#app .rcchips button'), `list at ${text}%`).toEqual([]);
      await taps(page, '#app .rcfilters');
      if (text === 200 && width === 320) {
        await settle(page);
        await page.screenshot({ path: 'test-results/recipecook/3-list-320-200-dark.png', fullPage: true });
      }
    }
    await page.getByRole('button', { name: 'Back to Recipes' }).click();
    await expect(app(page).getByRole('button', { name: 'Cook with what I have' })).toBeVisible();
    for (const text of [150, 175, 200]) {
      await page.evaluate((t) => {
        document.documentElement.style.fontSize = `${t}%`;
      }, text);
      expect(await splitWords(page, '#app .rcstarts button'), `start chips at ${text}%`).toEqual([]);
      expect(await overlaps(page, '#app .rcstarts button'), `start chips at ${text}%`).toEqual([]);
      await taps(page, '#app .rcstarts');
      if (text === 200 && width === 320) {
        await settle(page);
        await page.screenshot({ path: 'test-results/recipecook/1-start-320-200-dark.png', fullPage: true });
      }
    }
    await page.context().close();
  });
