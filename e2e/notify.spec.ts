// Reminders: switching them on and off for this phone, changing the time, and the messages when they can't work.
// The browser's notification and push parts are stand-ins (push needs a real site), but the server is real.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { openNotices, openSettings, toTab } from './shell.ts';
import { fixtureProfile } from './fixture.ts';
import { pickTime, timeField } from './pick.ts';
import { fakePush } from './fakepush.ts';

async function open(browser: Browser, baseURL: string, user: string, o: { ua?: string } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...(o.ua ? { userAgent: o.ua } : {}) });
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
  await expect(timeField(page, 'Morning reminder time', '07:30')).toBeVisible();
  // Subscribed with the site's key, for notifications that are always shown.
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toEqual(['subscribe true 65']);
  await pickTime(page, 'Morning reminder time', '08:15');
  await evening.click();
  await expect(evening).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Send a test' })).toBeVisible();
  // Coming back reads the times from the server (a reload stays on the page).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(timeField(page, 'Morning reminder time', '08:15')).toBeVisible();
  await expect(timeField(page, 'Evening reminder time', '21:00')).toBeVisible();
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
  await expect(timeField(page, 'Lunch reminder time', '12:30')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: 'Send a test' })).toBeVisible();
  await pickTime(page, 'Lunch reminder time', '13:15');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(timeField(page, 'Lunch reminder time', '13:15')).toBeVisible();
  // Off, with nothing else on: this phone is forgotten.
  await lunch.click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders are off on this phone.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toContain('unsubscribe');
  await page.context().close();
});

test('a reminder time set on its wheels is saved at once and kept; Cancel keeps the old time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyback@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const morning = page.getByRole('switch', { name: 'Morning reminder' });
  if ((await morning.getAttribute('aria-checked')) !== 'true') await morning.click();
  await expect(page.getByRole('button', { name: 'Morning reminder time 07:30' })).toBeVisible();
  await pickTime(page, 'Morning reminder time', '08:45');
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  // Kept on the server.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Morning reminder time 08:45' })).toBeVisible();
  // Turned and cancelled: nothing changes.
  await page.getByRole('button', { name: 'Morning reminder time 08:45' }).click();
  await page.getByRole('spinbutton', { name: 'Hours', exact: true }).locator('[data-v="10"]').click();
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Morning reminder time 08:45' })).toBeVisible();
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
  await expect(ios.getByText(/reminders work once Slancio is on your Home Screen/)).toBeVisible();
  await expect(ios.getByRole('switch', { name: 'Morning reminder' })).toHaveCount(0);
  // Phase 2 (16 Dec): "Show me how", three steps in words (the drawings are decoration), Back and Next, then Done.
  await ios.getByRole('button', { name: 'Show me how' }).click();
  const sheet = ios.locator('#sheet');
  await expect(sheet.getByText('Step 1 of 3: Share')).toBeVisible();
  await expect(sheet).toContainText('tap the three dots');
  await expect(sheet.locator('svg.ipic')).toHaveAttribute('aria-hidden', 'true');
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(sheet.getByText('Step 2 of 3: Add to Home Screen')).toBeVisible();
  await expect(sheet).toContainText('Open as Web App');
  await sheet.getByRole('button', { name: 'Back' }).click();
  await expect(sheet.getByText('Step 1 of 3: Share')).toBeVisible();
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(sheet.getByText('Step 3 of 3: Open from your Home Screen')).toBeVisible();
  for (const b of await sheet.locator('.isteps .btn').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await sheet.locator('.isteps').getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toHaveCount(0);
  await ios.context().close();
});

/** The reminder requests the page makes, in order, as "METHOD path". */
function pushCalls(page: Page): string[] {
  const out: string[] = [];
  page.on('request', (r) => {
    const p = new URL(r.url()).pathname;
    // The schedule goes from every signed-in copy whenever it changes (F3), so it isn't one of this phone's calls.
    if (p.startsWith('/api/push') && p !== '/api/push/key' && p !== '/api/push/schedule')
      out.push(`${r.method()} ${p}`);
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

test('Friends notifications (stage 4): three switches, off at first, on alone, kept on the server, and off again', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyfriends@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  await expect(page.getByRole('heading', { name: 'Friends' })).toBeVisible();
  const req = page.getByRole('switch', { name: 'Follow requests' }),
    kudos = page.getByRole('switch', { name: 'Kudos on your posts' }),
    comments = page.getByRole('switch', { name: 'Comments on your posts' });
  for (const s of [req, kudos, comments]) await expect(s).toHaveAttribute('aria-checked', 'false');
  // The lock screen never names anyone: the page shows what it will say.
  await expect(page.getByText('“New follow request”')).toBeVisible();
  // On alone, with no reminder times.
  await kudos.click();
  await expect(kudos).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'false');
  await req.click();
  await expect(req).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(req).toHaveAttribute('aria-checked', 'true');
  await expect(kudos).toHaveAttribute('aria-checked', 'true');
  await expect(comments).toHaveAttribute('aria-checked', 'false');
  // Both off, nothing else on: this phone is forgotten.
  await req.click();
  await expect(req).toHaveAttribute('aria-checked', 'false');
  await kudos.click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders are off on this phone.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toContain('unsubscribe');
  await page.context().close();
});

test('before a workout: on, a lead time, kept on the server, and the plan’s workouts sent as times only', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifywork@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const schedule: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/push/schedule') && r.method() === 'PUT') schedule.push(r.postData() ?? '');
  });
  const work = page.getByRole('switch', { name: 'Before a workout' });
  await expect(work).toHaveAttribute('aria-checked', 'false');
  await work.click();
  await expect(work).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  const lead = page.getByRole('radiogroup', { name: 'How long before' });
  await expect(lead.getByRole('radio', { name: '15 min' })).toHaveAttribute('aria-checked', 'true');
  await lead.getByRole('radio', { name: '30 min' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  // The schedule: kinds and times only, never a workout's name.
  await expect.poll(() => schedule.length).toBeGreaterThan(0);
  const sent = JSON.parse(schedule.at(-1) ?? '{}') as { stamp: number; items: [string, string][] };
  // Workouts, study blocks and quiet hours (phase 3.4) as date and time; days with something left, and weigh-in days, as a date.
  expect(
    sent.items.every(
      ([at, k]) =>
        (['w', 'y', 'q', 'u'].includes(k) && /T\d\d:\d\d$/.test(at)) || (['x', 'g'].includes(k) && at.length === 10),
    ),
  ).toBe(true);
  expect(sent.items.some(([, k]) => k === 'q')).toBe(true);
  expect(schedule.at(-1)).not.toMatch(/Gym|Upper|Lower|Push|Pull|Legs/);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
  await expect(
    page.getByRole('radiogroup', { name: 'How long before' }).getByRole('radio', { name: '30 min' }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Only if something is left')).toBeVisible();
  await page.context().close();
});

test('the offer on Today: once, after a tick; No thanks hides it for good', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'remindoffer@example.com');
  await page.addInitScript(fakePush, 'default');
  await page.reload();
  await toTab(page, 'Today');
  const tick = page.locator('#app li.row button.rowbtn[aria-pressed="false"]').first();
  await tick.click();
  await openNotices(page);
  const card = page.getByRole('heading', { name: 'Want a reminder before your next workout?' });
  await expect(card).toBeVisible();
  const box = page.locator('section.card', { has: card });
  await expect(box.getByRole('button', { name: 'Turn on' })).toBeVisible();
  await box.getByRole('button', { name: 'No thanks' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await toTab(page, 'Today');
  await expect(page.getByRole('heading', { name: 'Want a reminder before your next workout?' })).toHaveCount(0);
  await page.context().close();
});

// F3 (16 Dec): every signed-in copy of the app sends the plan's schedule, not only a phone with reminders on, so a
// tick on a laptop stops the evening reminder on the phone. The server keeps it only while there is a phone.
test('a browser with no reminders on still sends the schedule when the app opens', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifylaptop@example.com');
  const schedule: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/push/schedule') && r.method() === 'PUT') schedule.push(r.postData() ?? '');
  });
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect.poll(() => schedule.length, { timeout: 15000 }).toBeGreaterThan(0);
  const items = JSON.parse(schedule[0] ?? '{}').items as [string, string][];
  expect(items.every(([, k]) => ['w', 'x', 'o', 'y', 'g', 'q', 'u'].includes(k))).toBe(true);
  await page.context().close();
});

// Phase 2 (16 Dec): "Pause all" at the top, one tap, kept on the server for this phone; how many could come on a
// busy day; and a line saying reminders can arrive late. Made-up plan only.
test('Pause all: one tap stops everything on this phone and is kept; the page says how many could come', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifypause@example.com');
  // Nothing on: no Pause all yet.
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  await expect(page.getByRole('switch', { name: 'Pause all on this phone' })).toHaveCount(0);
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  await expect(page.locator('.ntffacts')).toHaveText(
    /^Up to (one|two|three|four|five|six|seven|eight|nine|\d+) reminders? on a busy day\.$/,
  );
  await expect(page.locator('.ntffoot')).toHaveText('Reminders can arrive late, or not at all.');
  // Pause: sent to the server, said, and kept after a reload.
  const pause = page.getByRole('switch', { name: 'Pause all on this phone' });
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await pause.click();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ paused: true, morning: '07:30' });
  await expect(page.getByRole('status').filter({ hasText: 'Paused on this phone.' })).toBeVisible();
  await expect(page.locator('.ntffacts')).toHaveText(
    'Paused: no reminders or Friends notifications come to this phone.',
  );
  // The settings below stay as they were.
  await expect(page.getByRole('switch', { name: 'Morning reminder' })).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Pause all on this phone' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('switch', { name: 'Pause all on this phone' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders are back on.' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Pause all on this phone' })).toHaveAttribute('aria-checked', 'false');
  // The switch is 44px or more to tap.
  expect(
    (await page.getByRole('switch', { name: 'Pause all on this phone' }).boundingBox())?.height ?? 0,
  ).toBeGreaterThanOrEqual(44);
  await page.context().close();
});

// Phase 2 (16 Dec, owner's choice): on an iPhone not yet on the Home Screen the offer still shows, with "Show me how"
// in place of Turn on.
test('the offer on an iPhone not on the Home Screen: Show me how opens the steps', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'remindofferios@example.com', {
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).PushManager;
  });
  await page.reload();
  await toTab(page, 'Today');
  await page.locator('#app li.row button.rowbtn[aria-pressed="false"]').first().click();
  await openNotices(page);
  const card = page.getByRole('heading', { name: 'Want a reminder before your next workout?' });
  await expect(card).toBeVisible();
  const box = page.locator('section.card', { has: card });
  await expect(box.getByRole('button', { name: 'Turn on' })).toHaveCount(0);
  await box.getByRole('button', { name: 'Show me how' }).click();
  await expect(page.locator('#sheet').getByText('Step 1 of 3: Share')).toBeVisible();
  await page.context().close();
});

// Phase 3.4 (16 Dec): one quiet period a night, from an hour before the Planner's bedtime until waking. Friends
// notifications and the evening check-in keep it; a time chosen for the morning still comes, and the page says so.
test('quiet hours: the page says when, and under a time inside them whether it still comes', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyquiet@example.com');
  await page.addInitScript(fakePush, 'granted');
  // A Tuesday: the made-up plan's Planner has bed at 22:30 and waking at 07:00 on weekdays.
  await page.clock.setFixedTime(new Date('2026-12-08T12:00:00'));
  await page.reload();
  await reminders(page);
  await page.getByRole('switch', { name: 'Kudos on your posts' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders saved.' })).toBeVisible();
  await expect(page.locator('.ntffacts')).toContainText(
    'Quiet tonight from 21:30 to 07:00, an hour before bed until you wake: no Friends notifications.',
  );
  // A morning reminder at 05:30: inside, and it still comes.
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  await pickTime(page, 'Morning reminder time', '05:30');
  await expect(page.getByText('Inside tonight’s quiet hours (21:30 to 07:00). It still comes.')).toBeVisible();
  // The evening check-in starts 90 minutes before bed; at 22:30 it's inside, so it won't come; the line names both.
  await page.getByRole('switch', { name: 'Evening reminder' }).click();
  await expect(timeField(page, 'Evening reminder time', '21:00')).toBeVisible();
  await expect(page.locator('.ntfquiet')).toHaveCount(1);
  await pickTime(page, 'Evening reminder time', '22:30');
  await expect(page.getByText('Inside tonight’s quiet hours (21:30 to 07:00), so it won’t come.')).toBeVisible();
  await expect(page.locator('.ntffacts')).toContainText(
    'Quiet tonight from 21:30 to 07:00, an hour before bed until you wake: no Friends notifications or evening check-in.',
  );
  await page.context().close();
});

// Phase 3.3 (16 Dec): under Morning, a switch to say when it's weigh-in day. Off unless asked; kept on the server.
test('weigh-in day in the morning reminder: off until asked, sent and kept', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyweigh@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const weigh = page.getByRole('switch', { name: 'Say when it’s weigh-in day' });
  await expect(weigh).toHaveCount(0);
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  await expect(weigh).toHaveAttribute('aria-checked', 'false');
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await weigh.click();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ weigh: true, morning: '07:30' });
  await expect(weigh).toHaveAttribute('aria-checked', 'true');
  expect((await weigh.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Say when it’s weigh-in day' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.context().close();
});

// Phase 3.2 (16 Dec): before study blocks, at the start; 10 minutes before as well only if asked. Kept on the server.
test('before study: at the start, then also 10 minutes before; sent and kept', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifystudy@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const study = page.getByRole('switch', { name: 'Before study' }),
    ten = page.getByRole('switch', { name: 'Also 10 minutes before' });
  await expect(ten).toHaveCount(0);
  let put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await study.click();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ study: 0 });
  await expect(ten).toHaveAttribute('aria-checked', 'false');
  put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await ten.click();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ study: 10 });
  for (const s of [study, ten]) expect((await s.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Also 10 minutes before' })).toHaveAttribute('aria-checked', 'true');
  // Off: both go.
  await page.getByRole('switch', { name: 'Before study' }).click();
  await expect(page.getByRole('switch', { name: 'Also 10 minutes before' })).toHaveCount(0);
  await page.context().close();
});

// Phase 3.6 (16 Dec): above 5 on a busy day, a note once: Keep all (not said again until it goes higher) or Choose.
test('more than five a day: a note to keep them all or choose; nothing is capped', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifymany@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const note = page.getByText(/^That makes up to \w+ reminders on a busy day\./);
  for (const n of ['Morning reminder', 'Breakfast reminder', 'Lunch reminder', 'Snack reminder']) {
    await page.getByRole('switch', { name: n }).click();
    await expect(page.getByRole('switch', { name: n })).toHaveAttribute('aria-checked', 'true');
  }
  await expect(note).toHaveCount(0);
  await page.getByRole('switch', { name: 'Dinner reminder' }).click();
  await page.getByRole('switch', { name: 'Before a workout' }).click();
  await expect(note).toBeVisible();
  await page.getByRole('button', { name: 'Choose' }).click();
  await expect(page.getByRole('heading', { name: 'Your plan' })).toBeFocused();
  await page.getByRole('button', { name: 'Keep all' }).click();
  await expect(note).toHaveCount(0);
  // Every switch still on: nothing turned off for them.
  await expect(page.getByRole('switch', { name: 'Dinner reminder' })).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Dinner reminder' })).toHaveAttribute('aria-checked', 'true');
  await expect(note).toHaveCount(0);
  await page.context().close();
});

// Phase 4.2 (17 Dec): Discreet on the lock screen, per phone: "Slancio" and at most a time. Sent and kept.
test('discreet on the lock screen: shown once something is on, sent and kept', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifydiscreet@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const discreet = page.getByRole('switch', { name: 'Discreet on the lock screen' });
  await expect(discreet).toHaveCount(0);
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  await expect(discreet).toHaveAttribute('aria-checked', 'false');
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await discreet.click();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ discreet: true, morning: '07:30' });
  expect((await discreet.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Discreet on the lock screen' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // Everything off forgets the phone, but not the choice: switched on again, it's still discreet (review).
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reminders are off on this phone.' })).toBeVisible();
  const again = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await page.getByRole('switch', { name: 'Morning reminder' }).click();
  expect(JSON.parse((await again).postData() ?? '{}')).toMatchObject({ discreet: true });
  await expect(page.getByRole('switch', { name: 'Discreet on the lock screen' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.context().close();
});
