// Recipes, part 3 (P4, 21 Dec): the search row on Meal ideas only once an import is live, the Recipes list sized for
// your portion, its Filters sheet, and its states (loading, nothing matches, diet and allergies leaving out most, a
// figure not known, offline); the Meal preferences switches and eating times. The recipes are the made-up export
// (test/recipes/export), loaded through the real import script (scripts/recipe-import.ts) into the local server's
// throwaway database. Made-up people and recipes only.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { main } from '../scripts/recipe-import.ts';
import { fixtureProfile } from './fixture.ts';

test.use({ actionTimeout: 15_000 });

const EXPORT = join(import.meta.dirname, '..', 'test', 'recipes', 'export', 'made-up-export.json');
// The made-up settings the import script checks the form of (as in test/server/recipe-import.test.ts).
const ENV = {
  CLOUDFLARE_API_TOKEN: 'made-up-token-for-the-test',
  CLOUDFLARE_ACCOUNT_ID: 'ab'.repeat(16),
  SLANCIO_D1_ID: '66666666-7777-8888-9999-000000000000',
};
const ROW = /^\d+ kcal · [\d.]+ g protein · \d+ min/;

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
  tweak?: Parameters<typeof fixtureProfile>[1];
}
async function open(browser: Browser, baseURL: string, w: Who): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w.width ?? 390, height: 844 },
    colorScheme: w.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: w.user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill(
      'textarea[aria-label="Profile text"]',
      fixtureProfile(undefined, (c) => {
        c.settings.track.food = 'mfp';
        c.settings.track.kcal = true;
        c.settings.kcal = 2000;
        c.settings.protein = 120;
        c.settings.diet = 'any';
        c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: 'any' };
        w.tweak?.(c);
      }),
    );
    await page.click('text=Import and start');
  }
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
/** What this part adds to Meal preferences: the eating times card and the Recipes switches. */
const MP_NEW = '#app :is(.card:has(#mp-times-h), .sgroup:has(#mp-recipes))';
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
  // The four made-up dinners, each "kcal · protein · minutes" for your portion.
  await expect(page.getByRole('heading', { name: '4 recipes · sized for you' })).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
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
  expect(n).toBeLessThan(4);
  await chip.click();
  await expect(rows(page)).toHaveCount(4);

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
  await expect(rows(page)).toHaveCount(4);

  // Offline: says so, with Try again.
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'down' });
  await box.fill('bowl');
  await expect(page.getByText('Couldn’t load recipes. Check your connection.')).toBeVisible();
  await shot(page, '4-offline');
  await fetch(`${baseURL}__mode`, { method: 'POST', body: 'ok' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(rows(page)).toHaveCount(4);
  await page.context().close();
});

test('diet and allergies leaving out most say so, with the way to Meal preferences', async ({ browser, baseURL }) => {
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
    await expect(s.getByText('Vegan, no peanuts. Change them in Meal preferences.')).toBeVisible();
  });
  await expect(page.getByText('Your diet and allergies leave out 2 of 2 recipes.')).toBeVisible();
  await expect(page.getByText('0 are left before filters. Vegan, no peanuts.')).toBeVisible();
  await expect(page.getByText('No recipes match.')).toBeVisible();
  await shot(page, '5-diet-most');
  await page.getByRole('button', { name: 'Meal preferences' }).click();
  await expect(h1(page, 'Meal preferences')).toBeVisible();
  await page.context().close();
});

test('a figure not known; the switches and eating times in Meal preferences and in Filters', async ({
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

  // Meal preferences: the question and the three switches, no reason asked.
  await page.goto('/#more/mealprefs');
  await expect(h1(page, 'Meal preferences')).toBeVisible();
  const times = page.getByRole('radiogroup', { name: 'How many times a day do you like to eat?' });
  await expect(times.getByRole('radio', { name: '4 times' })).toHaveAttribute('aria-checked', 'true');
  await times.getByRole('radio', { name: '3 times' }).click();
  await expect(times.getByRole('radio', { name: '3 times' })).toHaveAttribute('aria-checked', 'true');
  for (const name of ['Lower saturated fat', 'Less salt', 'Moderate protein'])
    await expect(page.getByRole('switch', { name })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('switch', { name: 'Less salt' }).click();
  await expect(page.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText(/why|condition/i)).toHaveCount(0);
  await tapsAndWidth(page, MP_NEW);
  await shot(page, '7-meal-prefs');

  // In Filters: no Snack when eating 3 times a day; the switches as Meal preferences has them, saved with Show.
  await toRecipes(page);
  await page.getByRole('button', { name: /^Filters · \d+$/ }).click();
  const s = sheet(page);
  await expect(s.getByRole('radiogroup', { name: 'Meal' }).getByRole('radio')).toHaveCount(3);
  await expect(s.getByRole('switch', { name: 'Less salt' })).toHaveAttribute('aria-checked', 'true');
  await s.getByRole('switch', { name: 'Lower saturated fat' }).click();
  await s.getByRole('button', { name: /^Show \d+$/ }).click();
  await page.goto('/#more/mealprefs');
  await expect(page.getByRole('switch', { name: 'Lower saturated fat' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});

test('320 px with large text, dark: the list, the Filters sheet and Meal preferences fit, every target 44 px', async ({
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
  await expect(rows(page).first()).toBeVisible();
  await tapsAndWidth(page, '#app');
  await shot(page, '8-narrow-list');
  await page.getByRole('button', { name: /^Filters · \d+$/ }).click();
  await expect(sheet(page).getByRole('button', { name: /^Show \d+$/ })).toBeVisible();
  await tapsAndWidth(page, '#sheet');
  await shot(page, '9-narrow-filters');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await page.goto('/#more/mealprefs');
  await expect(h1(page, 'Meal preferences')).toBeVisible();
  await tapsAndWidth(page, MP_NEW);
  await page.getByRole('heading', { name: 'How many times a day do you like to eat?' }).scrollIntoViewIfNeeded();
  await shot(page, '10-narrow-mealprefs');
  await page.goto('/#food/ideas');
  await expect(page.getByRole('button', { name: 'Search recipes' })).toBeVisible();
  await tapsAndWidth(page, '#app');
  await shot(page, '11-narrow-ideas');
  await page.context().close();
});
