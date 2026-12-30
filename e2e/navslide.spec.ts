// A page sliding in (styles.css #app.fwd and .bwd, 320 ms from 24 px to the side) never lets the screen scroll
// sideways, even for the moment it moves: the full-width bar at the top (NavBar) would otherwise reach past the edge
// while the page is still on its way in. At 320 px with 200% text, on a few pushed pages and back again, and once they
// have settled. The clock is pinned. Made-up people only.
import { expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { openYou } from './shell.ts';

test.use({ actionTimeout: 15_000 });

/** Wednesday 16 Dec 2026, 18:10. */
const AT = new Date(2026, 11, 16, 18, 10);

/** While the page moves (html.moving), and once it has settled: how wide the page is, and how far a sideways scroll
 *  of 40 px got (a focus or a scrollIntoView can scroll the screen even where a finger can't). */
async function slide(page: Page, go: () => Promise<void>): Promise<{ moving: number[]; settled: number[] }> {
  const at = async (): Promise<number[]> =>
    page.evaluate(() => {
      const y = window.scrollY;
      window.scrollBy(40, 0);
      const x = window.scrollX;
      window.scrollTo(0, y);
      return [document.documentElement.scrollWidth, x];
    });
  await go();
  await page.waitForFunction(() => document.documentElement.classList.contains('moving'), null, { polling: 'raf' });
  const moving = await at();
  await page.waitForFunction(() => !document.documentElement.classList.contains('moving'));
  return { moving, settled: await at() };
}

test('320 px, 200% text: no pushed page lets the screen scroll sideways as it slides in or back, or after', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 700 } });
  await ctx.addCookies([{ name: 'testuser', value: 'brnavslide@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  // An import live, with nothing found, so Recipes opens (only its bar matters here).
  await page.route('**/api/recipes/status', (r) => r.fulfill({ json: { live: true, import_id: 'imp-made-up' } }));
  await page.route('**/api/recipes/search', (r) =>
    r.fulfill({ json: { live: true, import_id: 'imp-made-up', rows: [], matched: 0, left_out: {} } }),
  );
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.track.food = 'mfp';
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const seen: Record<string, { moving: number[]; settled: number[] }> = {};
  const app = page.locator('#app');
  await openYou(page);
  await page.waitForFunction(() => !document.documentElement.classList.contains('moving'));
  seen.settings = await slide(page, () => app.getByRole('button', { name: 'Settings', exact: true }).click());
  seen.nutrition = await slide(page, () => app.getByRole('button', { name: /^Nutrition/ }).click());
  await expect(app.locator('.navbar h1')).toHaveText('Nutrition');
  seen.nutritionBack = await slide(page, () => page.getByRole('button', { name: /^Back to/ }).click());
  seen.settingsBack = await slide(page, () => page.getByRole('button', { name: /^Back to/ }).click());
  await page.goto('/#diet');
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true })).toBeVisible();
  seen.recipes = await slide(page, () =>
    page.locator('#app .topbar').getByRole('button', { name: 'Recipes', exact: true }).click(),
  );
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipes');
  await page.screenshot({ path: 'test-results/br/6-navbar-320-200.png' });
  // The Recipes page's search, on a screen of its own (25 Dec): its bar is Back and the box.
  seen.search = await slide(page, () =>
    page.getByRole('button', { name: 'Search recipes: name or ingredient' }).click(),
  );
  await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toBeFocused();
  seen.searchBack = await slide(page, () => page.getByRole('button', { name: /^Back to/ }).click());
  await expect(page.locator('#app .navbar h1')).toHaveText('Recipes');
  seen.recipesBack = await slide(page, () => page.getByRole('button', { name: /^Back to/ }).click());
  for (const [k, v] of Object.entries(seen)) {
    expect(v.moving, `${k} while moving`).toEqual([320, 0]);
    expect(v.settled, `${k} settled`).toEqual([320, 0]);
  }
  await ctx.close();
});
