// Finishing set-up puts you at the top of the new page, not where the button was (reported 12 Dec 2026).
import { type Browser, expect, type Page, test } from '@playwright/test';
import { goTab } from './shell.ts';
import { fixtureProfile } from './fixture.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const scrolledDown = async (page: Page): Promise<void> => {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
};
const atTop = (page: Page) => expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

test('Create my plan opens Today at the top, however far down the button was', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'scrolltopa@example.com');
  await page.getByRole('button', { name: 'Build my plan' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await scrolledDown(page);
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await atTop(page);
  await expect(page.locator('#app h1')).toBeFocused();
});

test('importing a profile on first run opens Today at the top', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'scrolltopc@example.com');
  await page.getByText('Import a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await scrolledDown(page);
  await page.getByRole('button', { name: 'Import and start' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await atTop(page);
  await expect(page.locator('#app h1')).toBeFocused();
});

test("Done on an area's set-up card shows that tab from its top", async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'scrolltopb@example.com');
  await page.getByRole('button', { name: 'Build my plan' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await goTab(page, 'Study');
  const card = page.getByRole('region', { name: 'Set up Study' });
  await expect(card).toBeVisible();
  await scrolledDown(page);
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(card).toBeHidden();
  await atTop(page);
  // The screen reader focus still lands on the page title, as before.
  await expect(page.locator('#app h1')).toBeFocused();
});
