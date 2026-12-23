// Security B-02, B-06: signing out never says it worked when it didn't. With no connection the Cloudflare sign-in would
// stay alive, so nothing changes and the sheet says so; when it goes ahead, nothing of the account is left in storage.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { openSettings } from '../shell.ts';
import { fixturePlan, seed, who } from '../fixture.ts';

const NO_REACH = 'Could not reach your account. Check your connection and try again.';
const DAY = new Date('2026-12-23T12:00:00');
async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  // A fixed day (timers still run), so nothing here depends on when the test runs.
  await page.clock.setFixedTime(DAY);
  await seed(page, fixturePlan(DAY));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const mine = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('plantracker'))
      .sort(),
  );
async function signOutSheet(page: Page): Promise<void> {
  await openSettings(page);
  await page.locator('#app').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Sign out' })).toBeVisible();
}
const tapSignOut = (page: Page) => page.locator('#sheet').getByRole('button', { name: 'Sign out' }).click();

test('with no connection, signing out changes nothing and says so; once connected, it signs out', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'secoutoff@example.com');
  const before = await mine(page);
  expect(before).toContain('plantracker:who');
  await signOutSheet(page);

  // The phone knows it is offline.
  await page.context().setOffline(true);
  await tapSignOut(page);
  await expect(page.locator('#sheet').getByText(NO_REACH)).toBeVisible();
  expect(page.url()).not.toContain('logout');
  expect(await mine(page)).toEqual(before);

  // The phone thinks it is online, but the site can't be reached.
  await page.context().setOffline(false);
  await page.route('**/api/forget', (r) => r.abort('internetdisconnected'));
  await tapSignOut(page);
  await expect(page.locator('#sheet').getByText(NO_REACH)).toBeVisible();
  expect(page.url()).not.toContain('logout');
  expect(await mine(page)).toEqual(before);
  await expect(page.locator('#sheet').getByRole('button', { name: 'Sign out' })).toBeEnabled();

  // Connected again: it signs out, and the phone's copy is gone.
  await page.unroute('**/api/forget');
  await Promise.all([page.waitForURL(/cdn-cgi\/access\/logout/), tapSignOut(page)]);
  expect(await mine(page)).toEqual([]);
  await page.context().close();
});
