// Security C-01: the real service worker keeps the app's own page for opening with no signal. Opening an icon in the
// address bar online never replaces it, so with no signal Slancio still opens as the app, not as the icon.
import { expect, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';

const DAY = new Date('2026-12-23T12:00:00');

test('an icon opened in the address bar never becomes the offline page', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // localhost is a secure context, so the app installs its real service worker there (as swreal.spec.ts).
  const local = `http://localhost:${new URL(baseURL).port}`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'swshell@example.com', url: local }]);
  const page = await ctx.newPage();
  // A fixed day (timers still run), so nothing here depends on when the test runs.
  await page.clock.setFixedTime(DAY);
  await seed(page, fixturePlan(DAY), local);
  await page.goto(`${local}/`);
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // Once the service worker is in charge, the page and its files are saved.
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const icon = await page.goto(`${local}/icon.svg`);
  expect(icon?.headers()['content-type']).toContain('image/svg+xml');
  await ctx.setOffline(true);
  await page.goto(`${local}/`);
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await ctx.close();
});
