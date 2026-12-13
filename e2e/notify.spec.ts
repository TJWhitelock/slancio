// Reminders: switching them on and off for this phone, changing the time, and the messages when they can't work.
// The browser's notification and push parts are stand-ins (push needs a real site), but the server is real.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { openSettings } from './shell.ts';
import { fixtureProfile } from './fixture.ts';
import { pickTime } from './pick.ts';

/** Stand-ins for notifications and push. `perm` is what the permission prompt answers. */
const fakePush = (perm: string) => {
  const w = window as unknown as Record<string, unknown>;
  // Like a real browser, the subscription (and the permission) outlive a reload. Flags set by a test before reloading
  // stand in for the browser renewing the subscription (__renew) or it having been made with an old site key (__oldkey).
  type Saved = { endpoint: string; p256dh: string; auth: string; key: string };
  const fromB64u = (t: string) =>
    Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), (c) =>
      c.charCodeAt(0),
    );
  const make = (v: Saved) => ({
    endpoint: v.endpoint,
    options: { applicationServerKey: fromB64u(v.key).buffer },
    toJSON: () => ({ keys: { p256dh: v.p256dh, auth: v.auth } }),
    unsubscribe: async () => {
      log.push('unsubscribe');
      cur = null;
      sessionStorage.removeItem('__sub');
      return true;
    },
  });
  const stored = sessionStorage.getItem('__sub');
  const saved: Saved | null = stored ? JSON.parse(stored) : null;
  if (saved && sessionStorage.getItem('__renew')) saved.endpoint += 'renewed';
  if (saved && sessionStorage.getItem('__oldkey')) saved.key = `B${'A'.repeat(86)}`;
  sessionStorage.removeItem('__renew');
  sessionStorage.removeItem('__oldkey');
  if (saved) sessionStorage.setItem('__sub', JSON.stringify(saved));
  let cur: unknown = saved ? make(saved) : null;
  const log: string[] = [];
  w.__push = log;
  const b64u = (b: ArrayBuffer) =>
    btoa(String.fromCharCode(...new Uint8Array(b)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const pushManager = {
    getSubscription: async () => cur,
    subscribe: async (o: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => {
      log.push(`subscribe ${o.userVisibleOnly} ${o.applicationServerKey.length}`);
      const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const p256dh = b64u(await crypto.subtle.exportKey('raw', (k as CryptoKeyPair).publicKey));
      const auth = b64u(crypto.getRandomValues(new Uint8Array(16)).buffer);
      const v = {
        endpoint: `https://fcm.googleapis.com/fcm/send/e2e${Math.random().toString(36).slice(2)}`,
        p256dh,
        auth,
        key: b64u(o.applicationServerKey.buffer as ArrayBuffer),
      };
      sessionStorage.setItem('__sub', JSON.stringify(v));
      cur = make(v);
      return cur;
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { ready: Promise.resolve({ pushManager }), register: async () => ({}), addEventListener() {} },
  });
  const N = {
    permission: sessionStorage.getItem('__perm') ?? 'default',
    requestPermission: async () => {
      N.permission = perm;
      if (perm !== 'default') sessionStorage.setItem('__perm', perm);
      return perm;
    },
  };
  w.Notification = N;
  w.PushManager ??= () => undefined;
};

async function open(browser: Browser, baseURL: string, user: string, o: { ua?: string } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...(o.ua ? { userAgent: o.ua } : {}) });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
async function reminders(page: Page): Promise<void> {
  await openSettings(page);
  await page.getByRole('button', { name: /^Reminders/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
}

test('reminders: on, a new time, kept on the server, and off again', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notify@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const morning = page.getByRole('switch', { name: 'Morning reminder' }),
    evening = page.getByRole('switch', { name: 'Evening reminder' });
  await expect(morning).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: 'Send a test' })).toHaveCount(0);
  await morning.click();
  await expect(morning).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  await expect(page.getByLabel('Morning reminder time')).toHaveValue('07:30');
  // Subscribed with the site's key, for notifications that are always shown.
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toEqual(['subscribe true 65']);
  await pickTime(page, 'Morning reminder time', '08:15');
  await evening.click();
  await expect(evening).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Send a test' })).toBeVisible();
  // Coming back reads the times from the server (a reload stays on the page).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(page.getByLabel('Morning reminder time')).toHaveValue('08:15');
  await expect(page.getByLabel('Evening reminder time')).toHaveValue('21:00');
  // A test goes to the push service; from here it can't arrive, and the page says so.
  await page.getByRole('button', { name: 'Send a test' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Couldn’t send a test|Test sent/ })).toBeVisible();
  // Both off: this phone is forgotten.
  await morning.click();
  await expect(morning).toHaveAttribute('aria-checked', 'false');
  await evening.click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders are off on this phone.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toContain('unsubscribe');
  await page.context().close();
});

test('meal reminders: lunch on its own, a new time, kept on the server, and off again', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifymeal@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const lunch = page.getByRole('switch', { name: 'Lunch reminder' });
  for (const n of ['Breakfast', 'Snack', 'Dinner'])
    await expect(page.getByRole('switch', { name: `${n} reminder` })).toHaveAttribute('aria-checked', 'false');
  await expect(lunch).toHaveAttribute('aria-checked', 'false');
  // The notification says only which meal it is.
  await expect(page.getByText('“Time for lunch.”')).toBeVisible();
  await lunch.click();
  await expect(lunch).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  await expect(page.getByLabel('Lunch reminder time')).toHaveValue('12:30');
  await expect(page.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: 'Send a test' })).toBeVisible();
  await pickTime(page, 'Lunch reminder time', '13:15');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(page.getByLabel('Lunch reminder time')).toHaveValue('13:15');
  // Off, with nothing else on: this phone is forgotten.
  await lunch.click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders are off on this phone.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toContain('unsubscribe');
  await page.context().close();
});

test('a new reminder time is kept when leaving the page straight away, and a cleared box puts the time back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyback@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const morning = page.getByRole('switch', { name: 'Morning reminder' }),
    time = page.getByLabel('Morning reminder time');
  if ((await morning.getAttribute('aria-checked')) !== 'true') await morning.click();
  await expect(time).toHaveValue('07:30');
  // Turned to 08:45 and then straight back (the phone's back gesture: the box is never left first).
  await time.fill('08:45');
  await page.evaluate(() => history.back());
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await page.getByRole('button', { name: /^Reminders/ }).click();
  await expect(time).toHaveValue('08:45');
  // And kept on the server.
  await page.reload();
  await expect(time).toHaveValue('08:45');
  // A morning reminder needs a time: emptied and left, the box shows the saved time again.
  await time.fill('');
  await time.blur();
  await expect(time).toHaveValue('08:45');
  // Enter saves too.
  await time.fill('09:05');
  await time.press('Enter');
  await page.reload();
  await expect(time).toHaveValue('09:05');
  await page.context().close();
});

test('reminders: blocked notifications and browsers that can’t, say what to do', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyno@example.com');
  await page.addInitScript(fakePush, 'denied');
  await page.reload();
  await reminders(page);
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  await expect(page.getByText(/^Notifications are switched off for Slancio/)).toBeVisible();
  await page.context().close();

  // Closing the prompt without choosing: nothing changes, and the next tap asks again.
  const skip = await open(browser, baseURL, 'notifyskip@example.com');
  await skip.addInitScript(fakePush, 'default');
  await skip.reload();
  await reminders(skip);
  const m = skip.getByRole('switch', { name: 'Morning reminder' });
  await m.click();
  await expect(
    skip.getByRole('status').filter({ hasText: /weren’t allowed, so reminders are still off/ }),
  ).toBeVisible();
  await expect(m).toHaveAttribute('aria-checked', 'false');
  await skip.context().close();

  const ios = await open(browser, baseURL, 'notifyios@example.com', {
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await ios.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).PushManager;
  });
  await ios.reload();
  await reminders(ios);
  await expect(ios.getByText(/only work once Slancio is on your Home Screen/)).toBeVisible();
  await expect(ios.getByRole('switch', { name: 'Morning reminder' })).toHaveCount(0);
  await ios.context().close();
});

/** The reminder requests the page makes, in order, as "METHOD path". */
function pushCalls(page: Page): string[] {
  const out: string[] = [];
  page.on('request', (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith('/api/push') && p !== '/api/push/key') out.push(`${r.method()} ${p}`);
  });
  return out;
}
async function switchOnMorning(page: Page): Promise<void> {
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
}

test('reminders keep coming when the browser renews the subscription, and nothing is sent when nothing changed', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyrenew@example.com');
  await switchOnMorning(page);
  const calls = pushCalls(page);
  // Nothing changed: opening the app again sends nothing.
  await page.reload();
  await page.waitForTimeout(6500);
  expect(calls.filter((c) => c.startsWith('PUT'))).toEqual([]);
  // The browser renewed the subscription: the app sends the new one by itself, and the times carry on.
  await page.evaluate(() => sessionStorage.setItem('__renew', '1'));
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'), { timeout: 10000 });
  await page.reload();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ morning: '07:30', evening: null });
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});

test('a subscription made with an old site key is removed and made again', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifykey@example.com');
  await switchOnMorning(page);
  const calls = pushCalls(page);
  await page.evaluate(() => sessionStorage.setItem('__oldkey', '1'));
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'), { timeout: 10000 });
  await page.reload();
  await put;
  // The old one is deleted on the server before the new one is sent.
  expect(calls).toEqual(['DELETE /api/push', 'PUT /api/push']);
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toEqual([
    'unsubscribe',
    'subscribe true 65',
  ]);
  await page.context().close();
});

test('signing out stops this phone’s reminders first', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyout@example.com');
  await switchOnMorning(page);
  const calls = pushCalls(page);
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await Promise.all([page.waitForURL(/cdn-cgi\/access\/logout/), page.click('#sheet button:has-text("Sign out")')]);
  expect(calls).toEqual(['DELETE /api/push']);
  await page.context().close();
});
