// Security B-05: signing out stops this phone's reminders in the browser before anything else, even with the site slow
// to forget the phone, so no reminder can arrive for someone who has signed out.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { openSettings } from '../shell.ts';
import { fixturePlan, seed, who } from '../fixture.ts';
import { fakePush } from '../fakepush.ts';
import { switchOnAt } from '../pick.ts';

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
const tapSignOut = (page: Page) => page.locator('#sheet').getByRole('button', { name: 'Sign out' }).click();

test('signing out stops the reminders in the browser first, even with the site slow to forget this phone', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'secoutpush@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Notifications$/ })
    .click();
  // Notification settings load this phone's state asynchronously: the CI dev container is slower than 5 s here.
  await expect(page.getByText('Checking this phone…')).toHaveCount(0, { timeout: 15000 });
  const main = page.getByRole('switch', { name: 'Notifications on this phone' });
  if ((await main.count()) && (await main.getAttribute('aria-checked')) !== 'true') await main.click();
  await switchOnAt(page, 'Today’s plan', '07:30');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('__sub'))).not.toBeNull();

  // The site takes 10 seconds to forget this phone.
  const deletes: string[] = [];
  await page.route('**/api/push', async (r) => {
    if (r.request().method() !== 'DELETE') return r.continue();
    deletes.push(r.request().postData() ?? '');
    await new Promise((ok) => setTimeout(ok, 10_000));
    await r.continue().catch(() => undefined);
  });
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.locator('#app').getByRole('button', { name: 'Sign out' }).click();
  await Promise.all([page.waitForURL(/cdn-cgi\/access\/logout/, { timeout: 20000 }), tapSignOut(page)]);
  // Unsubscribed in the browser (the stand-in keeps its subscription in this tab's session storage), and the site was
  // still asked to forget it.
  expect(await page.evaluate(() => sessionStorage.getItem('__sub'))).toBeNull();
  expect(deletes).toHaveLength(1);
  expect(deletes[0]).toContain('endpoint');
  expect(await mine(page)).toEqual([]);
  await page.context().close();
});
