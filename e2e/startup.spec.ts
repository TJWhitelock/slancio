// Start-up on a phone: nothing personal is shown until the server says who is signed in, and set-up is only
// offered once the server confirms the account has no plan.
import { test, expect, type Browser } from '@playwright/test';
import { fixtureProfile, MARK } from './fixture.ts';

async function phone(browser: Browser, baseURL: string, user: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  return [ctx, await ctx.newPage()] as const;
}

test("a slow server never shows the previous person's plan", { tag: '@smoke' }, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Alex's copy is on the phone; a new person is signed in now, and the server holds its answer until released.
  const [ctx, page] = await phone(browser, baseURL, 'new@example.com');
  const cfg = (JSON.parse(fixtureProfile()) as { docs: { cfg: unknown } }).docs.cfg;
  await page.addInitScript((c) => {
    localStorage.setItem('plantracker:who', 'alex@example.com');
    localStorage.setItem('plantracker:seen', String(Date.now()));
    localStorage.setItem('plantracker:cfg', c);
  }, JSON.stringify(cfg));
  let release: () => void = () => {};
  const answered = new Promise<void>((res) => (release = res));
  await page.route('**/api/docs', async (r) => {
    await answered;
    await r.continue();
  });
  await page.goto('/');
  await expect(page.getByText('Loading your account')).toBeVisible();
  await page.waitForTimeout(4000); // well past the old 2.5 s fallback, well inside the 10 s limit
  // Checked once, right now (no retrying): Alex's plan is not on screen while the server is slow.
  expect(await page.getByText('Loading your account').isVisible()).toBe(true);
  expect(await page.getByText(MARK.block).count()).toBe(0);
  release();
  // The server answers for the new person: their (empty) account's set-up appears, never Alex's plan.
  await expect(page.getByText('Your whole day, on one plan')).toBeVisible();
  expect(await page.getByText(MARK.block).count()).toBe(0);
  await ctx.close();
});

test("a new phone that can't reach the account says so instead of starting set-up", async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const [ctx, page] = await phone(browser, baseURL, 'new@example.com');
  await page.route('**/api/docs', (r) => r.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Can't reach your account yet" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Your whole day, on one plan')).toHaveCount(0);
  // Back online: Try again reaches the account, which has no plan yet, so set-up appears.
  await page.unroute('**/api/docs');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Your whole day, on one plan')).toBeVisible({ timeout: 15000 });
  await ctx.close();
});
