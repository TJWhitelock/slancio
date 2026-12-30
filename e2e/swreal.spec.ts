// The real service worker installs under the site's real security policy (17 Dec). Every other test swaps in a fake
// one (fakepush.ts), which is how Trusted Types blocking the install went unseen: reminders couldn't start in Chrome.
// The app installs it on https, or on localhost (a secure context) for this test.
import { expect, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';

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
  await seed(page, fixturePlan(), local);
  const res = await page.goto(`${local}/`);
  expect(res?.headers()['content-security-policy']).toContain('trusted-types slancio-sw');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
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

// Batch J (Tom, 28 Dec): the real service worker shows a reminder pushed to it with the address it belongs to: a
// workout's Exercise, a meal's Nutrition, the rest Today (the tap itself is unit-tested: test/security/sw-taps).
test('the real service worker: a pushed reminder opens where it belongs', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const local = `http://localhost:${new URL(baseURL).port}`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.grantPermissions(['notifications'], { origin: local });
  await ctx.addCookies([{ name: 'testuser', value: 'swtaps@example.com', url: local }]);
  const page = await ctx.newPage();
  await seed(page, fixturePlan(), local);
  const cdp = await ctx.newCDPSession(page),
    regs: string[] = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e: { registrations: { registrationId: string }[] }) => {
    for (const r of e.registrations) regs.push(r.registrationId);
  });
  await cdp.send('ServiceWorker.enable');
  await page.goto(`${local}/`);
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => regs.length).toBeGreaterThan(0);
  // Read what the worker asked to show, not the phone's list of shown notifications: Playwright's headless browser
  // (in CI) doesn't keep shown notifications, so getNotifications() stays empty there even when one was shown.
  const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
  await sw.evaluate(() => {
    const g = self as unknown as { shownUrls: string[]; registration: ServiceWorkerRegistration };
    g.shownUrls = [];
    const show = g.registration.showNotification.bind(g.registration);
    g.registration.showNotification = (title: string, o?: NotificationOptions) => {
      g.shownUrls.push((o?.data as { url?: string } | undefined)?.url ?? '');
      return show(title, o).catch(() => undefined);
    };
  });
  const shown = async (m: object): Promise<string[]> => {
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: local,
      registrationId: regs.at(-1) ?? '',
      data: JSON.stringify(m),
    });
    await expect
      .poll(() => sw.evaluate(() => (self as unknown as { shownUrls: string[] }).shownUrls.length))
      .toBeGreaterThan(0);
    return sw.evaluate(() => (self as unknown as { shownUrls: string[] }).shownUrls.splice(0));
  };
  expect(await shown({ k: 'w', a: '18:00' })).toEqual(['/#exercise']);
  expect(await shown({ k: 'd' })).toEqual(['/#diet']);
  expect(await shown({ k: 'm' })).toEqual(['/#today']);
  await ctx.close();
});

test('if the service worker can’t start, Notification settings says so plainly (not “this browser can’t”)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'swblocked@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  // A service worker that never starts (as when the install is refused): the browser can show notifications, but
  // nothing is ready to receive them. (Blocking service workers in the browser removes the API on some builds, which
  // would test the other message instead.)
  // Notifications allowed: CI's browser refuses them whatever the context grants, which shows the "switched off"
  // message first.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    const sw = navigator.serviceWorker;
    Object.defineProperty(sw, 'ready', { get: () => new Promise(() => {}) });
    sw.register = () => Promise.reject(new TypeError('refused'));
  });
  await seed(page, fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await page.goto('/#more/notify');
  await expect(page.getByText('Couldn’t start notifications on this phone. Reload Slancio and try again.')).toBeVisible(
    {
      timeout: 15000,
    },
  );
  await expect(page.getByText(/This browser can’t show notifications/)).toHaveCount(0);
  await ctx.close();
});
