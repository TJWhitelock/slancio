// Layout D's segments (13 Dec): icons above their names, as You's tabs have; and switching between two segments of one
// tab doesn't fade the screen, so the top bar and the segments stay still (the owner saw them flicker).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { goTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('Health’s segments have icons (Home’s are words), and switching between them doesn’t fade the screen (a bottom tab still does)', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL ?? '', 'segicons@example.com');
  await goTab(page, 'Exercise');
  const segs = page.getByRole('tablist', { name: 'Health' }).getByRole('tab');
  await expect(segs).toHaveCount(2);
  for (const s of await segs.all()) await expect(s.locator('svg.ic')).toHaveCount(1);
  await expect(segs).toHaveText(['Exercise', 'Nutrition']);
  // To Nutrition: drawn at once, no fade or slide.
  await page.getByRole('tab', { name: 'Nutrition' }).click();
  await expect(page.getByRole('tab', { name: 'Nutrition' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#app')).not.toHaveClass(/\b(fade|fwd|bwd)\b/);
  // Study is a bottom tab of its own: going there fades.
  await page.locator('#tabs button', { hasText: 'Study' }).click();
  await expect(page.locator('#app')).toHaveClass(/\bfade\b/);
  // Home's segments too, as words only.
  await goTab(page, 'Today');
  await expect(page.getByRole('tablist', { name: 'Home' }).locator('svg')).toHaveCount(0);
  await expect(page.locator('#app')).toHaveClass(/\bfade\b/);
  await page.getByRole('tab', { name: /^Feed/ }).click();
  await expect(page.getByRole('tab', { name: /^Feed/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#app')).not.toHaveClass(/\b(fade|fwd|bwd)\b/);
  await page.context().close();
});
