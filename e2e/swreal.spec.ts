// The real service worker installs under the site's real security policy (17 Dec). Every other test swaps in a fake
// one (fakepush.ts), which is how Trusted Types blocking the install went unseen: reminders couldn't start in Chrome.
// The app installs it on https, or on localhost (a secure context) for this test.
import { expect, test } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

test('the real service worker installs under the real security policy, with no Trusted Types refusal', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const local = `http://localhost:${new URL(baseURL).port}`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'swreal@example.com', url: local }]);
  const page = await ctx.newPage();
  const refused: string[] = [];
  page.on('console', (m) => {
    if (/Trusted|TrustedScriptURL|Content Security Policy/i.test(m.text())) refused.push(m.text());
  });
  page.on('pageerror', (e) => refused.push(String(e)));
  const res = await page.goto(`${local}/`);
  expect(res?.headers()['content-security-policy']).toContain('trusted-types slancio-sw');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  const sw = await page.evaluate(async () => {
    const ready = await Promise.race([
      navigator.serviceWorker.ready.then((r) => r.active?.scriptURL ?? 'none'),
      new Promise<string>((ok) => setTimeout(() => ok('timed out'), 10_000)),
    ]);
    return { ready, push: 'pushManager' in ServiceWorkerRegistration.prototype };
  });
  expect(sw.ready).toBe(`${local}/sw.js`);
  expect(sw.push).toBe(true);
  expect(refused).toEqual([]);
  await ctx.close();
});

test('if the service worker can’t start, Reminders says so plainly (not “this browser can’t”)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Notifications allowed (CI's browser refuses them by default, which would show the "switched off" message first).
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['notifications'] });
  await ctx.addCookies([{ name: 'testuser', value: 'swblocked@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  // A service worker that never starts (as when the install is refused): the browser can show notifications, but
  // nothing is ready to receive them. (Blocking service workers in the browser removes the API on some builds, which
  // would test the other message instead.)
  await page.addInitScript(() => {
    const sw = navigator.serviceWorker;
    Object.defineProperty(sw, 'ready', { get: () => new Promise(() => {}) });
    sw.register = () => Promise.reject(new TypeError('refused'));
  });
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await page.goto('/#more/notify');
  const msg = page.getByText('Couldn’t start reminders on this phone. Reload Slancio and try again.');
  try {
    await expect(msg).toBeVisible({ timeout: 15000 });
  } catch (e) {
    // TEMPORARY (PR 80 CI): what the page says instead.
    console.log(
      'SWDIAG',
      await page.locator('#app').innerText(),
      await page
        .evaluate(() => ({
          sw: 'serviceWorker' in navigator,
          pm: 'PushManager' in window,
          n: 'Notification' in window ? Notification.permission : 'none',
          secure: window.isSecureContext,
        }))
        .then(JSON.stringify),
    );
    throw e;
  }
  await expect(page.getByText(/This browser can’t show reminders/)).toHaveCount(0);
  await ctx.close();
});
