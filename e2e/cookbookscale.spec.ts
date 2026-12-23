// The cookbook at scale (23 Dec 2026): an export from the kitchen's tool version 14 carries "Also leave out" tags on
// every recipe, so once it is imported the ticks under Diet in Settings › Nutrition are offered, and a tick narrows the
// Recipes list. The made-up export (test/recipes/export) goes through the real import script into the local server's
// throwaway database; the status call and the search are the real Worker's. The clock is pinned (a Wednesday at 18:10:
// dinner). Made-up people and recipes only.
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
async function dinnerNames(page: Page): Promise<string[]> {
  await page.goto('/#diet');
  await app(page).locator('.topbar').getByRole('button', { name: 'Recipes', exact: true }).click();
  await expect(rows(page).first()).toBeVisible();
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
