// Notification settings (Reminders before 17 Dec): switching them on and off for this phone, changing the time, and the messages when they can't work.
// The browser's notification and push parts are stand-ins (push needs a real site), but the server is real.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { openNotices, openSettings, toTab } from './shell.ts';
import { fixturePlan, seed } from './fixture.ts';
import { pickTime, switchOnAt, switchOnChoice, timeField } from './pick.ts';
import { fakePush } from './fakepush.ts';

async function open(browser: Browser, baseURL: string, user: string, o: { ua?: string } = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...(o.ua ? { userAgent: o.ua } : {}) });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
/** Sets up a Friends profile (Feed's search button opens it the first time), so the Feed switches show (Tom, 28 Dec). */
async function friendsProfile(page: Page, handle: string): Promise<void> {
  await page.goto('/#feed');
  await page
    .locator('#app .topbar')
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await sheet.getByRole('textbox', { name: 'Username' }).fill(handle);
  const name = sheet.getByLabel('Name shown to friends');
  if (await name.count()) await name.fill('Kim');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
}
/** Opens Settings › Notifications and, unless `on` is false, turns the main switch on when it is off (17 Dec: the sections show only
 *  while it is on). */
async function reminders(page: Page, o: { on?: boolean } = {}): Promise<void> {
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Notifications$/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  // Notification settings load this phone's state asynchronously: the CI dev container is slower than 5 s here.
  await expect(page.getByText('Checking this phone…')).toHaveCount(0, { timeout: 15000 });
  const main = page.getByRole('switch', { name: 'Notifications on this phone' });
  if (o.on === false || !(await main.count()) || (await main.getAttribute('aria-checked')) === 'true') return;
  await main.click();
  await expect(main).toHaveAttribute('aria-checked', 'true');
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
  const morning = page.getByRole('switch', { name: 'Today’s plan' }),
    evening = page.getByRole('switch', { name: 'Anything left to tick' });
  await expect(morning).toHaveAttribute('aria-checked', 'false');
  // Nothing pre-filled (Tom, 28 Dec): the switch opens empty wheels with Set greyed; Cancel leaves it off, unsaved.
  await morning.click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByText('Nothing chosen. It turns on once a time is set.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Set', exact: true })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(morning).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toEqual([]);
  await switchOnAt(page, 'Today’s plan', '07:30');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  await expect(timeField(page, 'Today’s plan time', '07:30')).toBeVisible();
  // Subscribed with the site's key, for notifications that are always shown.
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toEqual(['subscribe true 65']);
  await pickTime(page, 'Today’s plan time', '08:15');
  await switchOnAt(page, 'Anything left to tick', '21:00');
  await expect(evening).toHaveAttribute('aria-checked', 'true');
  // "Send a test" went with the end of beta testing (Tom, 28 Dec).
  await expect(page.getByRole('button', { name: 'Send a test' })).toHaveCount(0);
  // Coming back reads the times from the server (a reload stays on the page).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(timeField(page, 'Today’s plan time', '08:15')).toBeVisible();
  await expect(timeField(page, 'Anything left to tick time', '21:00')).toBeVisible();
  // Both off: this phone is forgotten, and the main switch stays on with nothing chosen.
  await morning.click();
  await expect(morning).toHaveAttribute('aria-checked', 'false');
  await evening.click();
  await expect(page.getByRole('status').filter({ hasText: 'Nothing chosen yet.' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Notifications on this phone' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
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
  // Each row's second line is the words that arrive (Tom, 28 Dec), its title left out where the row has it.
  await expect(page.locator('#ntf-lunch-w')).toHaveText('“Time for lunch.”');
  await expect(page.locator('#ntf-morning-w')).toHaveText('“Good morning. Your plan for today is ready.”');
  await expect(page.locator('#ntf-evening-w')).toHaveText('“Evening check-in. A minute to tick off today?”');
  await expect(page.locator('#ntf-work-w')).toHaveText('“Workout at 18:00”');
  await expect(lunch).toHaveAccessibleDescription('“Time for lunch.”');
  await switchOnAt(page, 'Lunch reminder', '12:30');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  await expect(timeField(page, 'Lunch reminder time', '12:30')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveAttribute('aria-checked', 'false');
  await pickTime(page, 'Lunch reminder time', '13:15');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(timeField(page, 'Lunch reminder time', '13:15')).toBeVisible();
  // Off, with nothing else on: this phone is forgotten.
  await lunch.click();
  await expect(page.getByRole('status').filter({ hasText: 'Nothing chosen yet.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __push: string[] }).__push)).toContain('unsubscribe');
  await page.context().close();
});

// Review S3 (28 Dec): in the lead and study sheets, the arrow keys move the choice and save nothing; Enter or Space
// picks it, saves and closes.
test('the keyboard: arrows move a reminder’s choice without saving; Enter or Space picks it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifykeys@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const puts: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().endsWith('/api/push')) puts.push(r.postData() ?? '');
  });
  const sheet = page.locator('#sheet'),
    work = page.getByRole('switch', { name: 'Before each workout' });
  await work.click();
  await sheet.getByRole('radio', { name: '15 min' }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(sheet.getByRole('radio', { name: '60 min' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByRole('radio', { name: '60 min' })).toBeFocused();
  await expect(sheet).toBeVisible();
  await expect(work).toHaveAttribute('aria-checked', 'false');
  expect(puts).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  await expect(work).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'How long before: 60 min' })).toBeVisible();
  await expect.poll(() => puts.length).toBe(1);
  expect(JSON.parse(puts[0] ?? '{}')).toMatchObject({ work: 60 });
  // Study: Down to "Also 10 min before", then Space.
  await page.getByRole('switch', { name: 'Each study block' }).click();
  await sheet.getByRole('radio', { name: 'At the start' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(sheet).toBeVisible();
  expect(puts).toHaveLength(1);
  await page.keyboard.press(' ');
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'When, for each study block: Also 10 min before' })).toBeVisible();
  await page.context().close();
});

// Audit change 3 (Tom, 28 Dec): no meal reminder once that meal is logged or ticked. The schedule says which meals were
// had each day, by their letters only.
test('a meal already had goes in the schedule by its letter only, so its reminder doesn’t come', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const day = '2026-12-08',
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'notifyhad@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${day}T13:00:00`));
  const plan = JSON.parse(fixturePlan(new Date(`${day}T12:00:00`))) as { docs: Record<string, unknown> };
  plan.docs['m-2026-12'] = {
    t: 1,
    data: { [day]: { meals: { lunch: { id: 'own', n: 'Invented soup', kcal: 300, p: 12, done: true } } } },
  };
  await seed(page, JSON.stringify(plan));
  await page.addInitScript(fakePush, 'granted');
  const schedule: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/push/schedule') && r.method() === 'PUT') schedule.push(r.postData() ?? '');
  });
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await reminders(page);
  await switchOnAt(page, 'Lunch reminder', '12:30');
  await expect.poll(() => schedule.some((b) => b.includes(`"${day}|l","n"`))).toBe(true);
  expect(schedule.join('')).not.toContain('Invented soup');
  await ctx.close();
});

// The habits research (Tom, 28 Dec): above 5 a day, one line under the main switch says how many a busy day brings.
test('above 5 reminders a day, "Up to 6 on a busy day." under the main switch; at 5 or fewer, nothing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifybusy@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const note = page.getByText(/on a busy day\.$/);
  await switchOnAt(page, 'Today’s plan', '07:30');
  for (const [n, at] of [
    ['Breakfast', '08:00'],
    ['Lunch', '12:30'],
    ['Snack', '16:00'],
    ['Dinner', '19:00'],
  ] as const)
    await switchOnAt(page, `${n} reminder`, at);
  await expect(note).toHaveCount(0);
  await switchOnAt(page, 'Anything left to tick', '21:00');
  await expect(note).toHaveText('Up to 6 on a busy day.');
  const main = page.getByRole('switch', { name: 'Notifications on this phone' });
  expect((await note.boundingBox())?.y ?? 0).toBeGreaterThan((await main.boundingBox())?.y ?? 0);
  await page.getByRole('switch', { name: 'Anything left to tick' }).click();
  await expect(note).toHaveCount(0);
  await page.context().close();
});

// The habits research (Tom, 28 Dec): at 4 weeks and again at 10, "On for 4 weeks. Still want it?" at the top of the
// page, one reminder at a time: Keep, Turn off or Don't ask again.
test('the 4- and 10-week check: Keep, Don’t ask again and Turn off, one reminder at a time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'notifycheck@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00'));
  await seed(page, fixturePlan(new Date('2026-12-01T12:00:00')));
  await page.addInitScript(fakePush, 'granted');
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await reminders(page);
  await switchOnAt(page, 'Dinner reminder', '19:00');
  await switchOnAt(page, 'Lunch reminder', '12:30');
  const card = page.locator('section.ntfcheck');
  await expect(card).toHaveCount(0);
  // Days go by with the app opened every 12 days (a copy not confirmed for 14 days is removed from the phone).
  const opened = async (...days: string[]): Promise<void> => {
    for (const d of days) {
      await page.clock.setFixedTime(new Date(`${d}T12:00:00`));
      await page.reload();
      await expect(page.getByRole('switch', { name: 'Lunch reminder' })).toBeVisible();
      await expect(page.locator('.ntfpage[aria-busy="true"]')).toHaveCount(0);
    }
  };
  await opened('2026-12-13', '2026-12-25');
  await expect(card).toHaveCount(0);
  // 4 weeks on: Lunch first (in the order of the day), then Dinner.
  await opened('2026-12-29');
  await expect(card).toHaveText(/^Lunch: on for 4 weeks\. Still want it\?/);
  for (const b of ['Keep', 'Turn off', 'Don’t ask again'])
    expect((await card.getByRole('button', { name: b }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await card.getByRole('button', { name: 'Keep' }).click();
  // One a visit: the next waits for the next visit, and the focus goes to the main switch.
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Notifications on this phone' })).toBeFocused();
  await page.reload();
  await expect(card).toHaveText(/^Dinner: on for 4 weeks\. Still want it\?/);
  await card.getByRole('button', { name: 'Don’t ask again' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Dinner reminder' })).toHaveAttribute('aria-checked', 'true');
  await expect(card).toHaveCount(0);
  // 10 weeks on: Lunch again (Dinner is never asked again); Turn off switches it off.
  await opened('2027-01-10', '2027-01-22', '2027-02-03');
  await expect(card).toHaveCount(0);
  await opened('2027-02-09');
  await expect(card).toHaveText(/^Lunch: on for 10 weeks\. Still want it\?/);
  await card.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('switch', { name: 'Lunch reminder' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Dinner reminder' })).toHaveAttribute('aria-checked', 'true');
  await expect(card).toHaveCount(0);
  await ctx.close();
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
  const morning = page.getByRole('switch', { name: 'Today’s plan' });
  if ((await morning.getAttribute('aria-checked')) !== 'true') await switchOnAt(page, 'Today’s plan', '07:30');
  await expect(page.getByRole('button', { name: 'Today’s plan time: 07:30' })).toBeVisible();
  await pickTime(page, 'Today’s plan time', '08:45');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  // Kept on the server.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Today’s plan time: 08:45' })).toBeVisible();
  // Turned and cancelled: nothing changes.
  await page.getByRole('button', { name: 'Today’s plan time: 08:45' }).click();
  await page.getByRole('spinbutton', { name: 'Hours', exact: true }).locator('[data-v="10"]').click();
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Today’s plan time: 08:45' })).toBeVisible();
  await page.context().close();
});

test('reminders: blocked notifications and browsers that can’t, say what to do', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyno@example.com');
  await page.addInitScript(fakePush, 'denied');
  await page.reload();
  await reminders(page, { on: false });
  await page.getByRole('switch', { name: 'Notifications on this phone' }).click();
  await expect(page.getByText(/^Notifications are switched off for Slancio/)).toBeVisible();
  await page.context().close();

  // Closing the prompt without choosing: nothing changes, and the next tap asks again.
  const skip = await open(browser, baseURL, 'notifyskip@example.com');
  await skip.addInitScript(fakePush, 'default');
  await skip.reload();
  await reminders(skip, { on: false });
  const m = skip.getByRole('switch', { name: 'Notifications on this phone' });
  await m.click();
  await expect(skip.getByRole('status').filter({ hasText: /weren’t allowed, so they’re still off/ })).toBeVisible();
  await expect(m).toHaveAttribute('aria-checked', 'false');
  await expect(skip.getByRole('switch', { name: 'Today’s plan' })).toHaveCount(0);
  await skip.context().close();

  const ios = await open(browser, baseURL, 'notifyios@example.com', {
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await ios.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).PushManager;
  });
  await ios.reload();
  await reminders(ios);
  await expect(ios.getByText(/notifications work once Slancio is on your Home Screen/)).toBeVisible();
  await expect(ios.getByRole('switch', { name: 'Notifications on this phone' })).toHaveCount(0);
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
  await switchOnAt(page, 'Today’s plan', '07:30');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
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
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveAttribute('aria-checked', 'true');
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
  // No Friends profile yet: no Feed switches (nothing could come).
  await reminders(page);
  await expect(page.getByRole('heading', { name: 'Feed' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Follow requests' })).toHaveCount(0);
  await friendsProfile(page, 'nt_kim');
  await reminders(page);
  await expect(page.getByRole('heading', { name: 'Feed' })).toBeVisible();
  // Kudos and comments come as one, at most an hour apart (Tom, 28 Dec); requests at once.
  await expect(page.locator('#ntf-fr-w')).toHaveText('“New follow request”');
  await expect(page.locator('#ntf-fk-w')).toHaveText('“New on your posts”');
  await expect(page.locator('#ntf-fc-w')).toHaveText('“New on your posts”');
  await expect(page.getByText('At most one notification an hour for kudos and comments.')).toBeVisible();
  const req = page.getByRole('switch', { name: 'Follow requests' }),
    kudos = page.getByRole('switch', { name: 'Kudos on your posts' }),
    comments = page.getByRole('switch', { name: 'Comments on your posts' });
  for (const s of [req, kudos, comments]) await expect(s).toHaveAttribute('aria-checked', 'false');
  // On alone, with no reminder times.
  await kudos.click();
  await expect(kudos).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveAttribute('aria-checked', 'false');
  await req.click();
  await expect(req).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(req).toHaveAttribute('aria-checked', 'true');
  await expect(kudos).toHaveAttribute('aria-checked', 'true');
  await expect(comments).toHaveAttribute('aria-checked', 'false');
  // Both off, nothing else on: this phone is forgotten.
  await req.click();
  await expect(req).toHaveAttribute('aria-checked', 'false');
  await kudos.click();
  await expect(page.getByRole('status').filter({ hasText: 'Nothing chosen yet.' })).toBeVisible();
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
  const work = page.getByRole('switch', { name: 'Before each workout' });
  await expect(work).toHaveAttribute('aria-checked', 'false');
  // Nothing pre-selected (Tom, 28 Dec): the three leads, none chosen, and a tap on one switches it on.
  await switchOnChoice(page, 'Before each workout', '15 min');
  await expect(work).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  // The lead time is a chip on the row; it opens 15, 30 or 60 minutes.
  await page.getByRole('button', { name: 'How long before: 15 min' }).click();
  await page.getByRole('radiogroup', { name: 'How long before' }).getByRole('radio', { name: '30 min' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  // The schedule: kinds and times only, never a workout's name.
  await expect.poll(() => schedule.length).toBeGreaterThan(0);
  const sent = JSON.parse(schedule.at(-1) ?? '{}') as { stamp: number; items: [string, string][] };
  // Workouts, study blocks and quiet hours (phase 3.4) as date and time; days with something left, and weigh-in days, as a date.
  expect(
    sent.items.every(
      ([at, k]) =>
        (['w', 'y', 'q', 'u'].includes(k) && /T\d\d:\d\d$/.test(at)) ||
        (['x', 'g'].includes(k) && at.length === 10) ||
        (k === 'h' && /^\d{4}-\d\d-\d\d\|/.test(at)),
    ),
  ).toBe(true);
  expect(sent.items.some(([, k]) => k === 'q')).toBe(true);
  expect(schedule.at(-1)).not.toMatch(/Gym|Upper|Lower|Push|Pull|Legs/);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'How long before: 30 min' })).toBeVisible();
  await page.context().close();
});

/** Ticks the first open row on Today, then opens the notices row if there is one, so every notice shows. */
async function tickThenNotices(page: Page): Promise<void> {
  await toTab(page, 'Today');
  const before = await page.locator('#app li.row button.rowbtn[aria-pressed="true"]').count();
  await page.locator('#app li.row button.rowbtn[aria-pressed="false"]').first().click();
  await expect(page.locator('#app li.row button.rowbtn[aria-pressed="true"]')).toHaveCount(before + 1);
  if (await page.locator('button.noticerow').count()) await openNotices(page);
}

// End-to-end review #17 (28 Dec): the offer of a reminder before workouts pre-dated "nothing new on Today", so it went.
// Reminders are offered in Notification settings.
test('Today never offers a reminder, even after the first tick; Notification settings has them', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'remindoffer@example.com');
  await page.addInitScript(fakePush, 'default');
  await page.reload();
  await tickThenNotices(page);
  await expect(page.getByText(/reminder before your/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Turn on' })).toHaveCount(0);
  await reminders(page, { on: false });
  await expect(page.getByRole('switch', { name: 'Notifications on this phone' })).toBeVisible();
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
  expect(items.every(([, k]) => ['w', 'x', 'o', 'y', 'g', 'q', 'u', 'h'].includes(k))).toBe(true);
  await page.context().close();
});

// 17 Dec (owner): one main switch. Off keeps the choices, sends nothing and hides every section;
// on again brings them back. No count, quiet-hours or "can arrive late" lines. Made-up plan only.
test('the main switch: off hides the sections and is kept; on brings the choices back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifypause@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  // Nothing chosen: off, with nothing under it.
  await reminders(page, { on: false });
  const main = page.getByRole('switch', { name: 'Notifications on this phone' });
  await expect(main).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveCount(0);
  expect((await main.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await main.click();
  // The sections, named as the tabs, as Settings' lists; nothing written under the reminders.
  for (const h of ['Today', 'Exercise', 'Nutrition'])
    await expect(page.getByRole('heading', { level: 2, name: h, exact: true })).toBeVisible();
  // Feed only once there is a Friends profile (Tom, 28 Dec).
  await expect(page.getByRole('heading', { level: 2, name: 'Feed', exact: true })).toHaveCount(0);
  await switchOnAt(page, 'Today’s plan', '07:30');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  // Quiet hours say tonight's times and what doesn't come then (ranked list 4, 17 Dec); under each reminder only the
  // words that arrive (Tom, 28 Dec), apart from the one note beside a time inside quiet hours.
  await expect(page.getByRole('heading', { level: 2, name: 'Quiet hours', exact: true })).toBeVisible();
  for (const t of await page
    .locator('.ntfpage section.sgroup:not([aria-labelledby="ntf-quiet"]) small:not(.ntfnote small)')
    .allInnerTexts())
    expect(t).toMatch(/^“.+”$/);
  await expect(page.getByText(/busy day|arrive late|Discreet/)).toHaveCount(0);
  // Off: sent to the server, said, the sections go, and it's kept after a reload.
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await main.click();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ paused: true, morning: '07:30' });
  await expect(page.getByRole('status').filter({ hasText: 'Notifications are off on this phone.' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveCount(0);
  await page.reload();
  // Notification settings load this phone's state asynchronously: the CI dev container is slower than 5 s here.
  await expect(page.getByRole('switch', { name: 'Notifications on this phone' })).toHaveAttribute(
    'aria-checked',
    'false',
    { timeout: 15000 },
  );
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveCount(0);
  // On again: the choices come back as they were.
  await page.getByRole('switch', { name: 'Notifications on this phone' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Notifications are on.' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveAttribute('aria-checked', 'true');
  await expect(timeField(page, 'Today’s plan time', '07:30')).toBeVisible();
  // Each reminder is one line: its name, its time and its switch side by side, all 44px or more to tap.
  const sw = await page.getByRole('switch', { name: 'Today’s plan' }).boundingBox(),
    chip = await timeField(page, 'Today’s plan time', '07:30').boundingBox();
  expect(sw?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(chip?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(Math.abs((sw?.y ?? 0) + (sw?.height ?? 0) / 2 - ((chip?.y ?? 0) + (chip?.height ?? 0) / 2))).toBeLessThan(4);
  expect((chip?.x ?? 0) + (chip?.width ?? 0)).toBeLessThanOrEqual(sw?.x ?? 0);
  await page.context().close();
});

// Nor on an iPhone not yet on the Home Screen (it had "Show me how"): Notification settings has the steps.
test('no offer on an iPhone not on the Home Screen either', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'remindofferios@example.com', {
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).PushManager;
  });
  await page.reload();
  await tickThenNotices(page);
  await expect(page.getByText(/reminder before your/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show me how' })).toHaveCount(0);
  await page.context().close();
});

// Phase 3.4 (16 Dec): the evening check-in starts 90 minutes before the Planner's bedtime. (Quiet hours still keep
// Friends and the evening check-in quiet at night; the page no longer says so: owner, 17 Dec.)
test('the evening check-in offers 90 minutes before bed as a choice, and quiet hours are shown with a note for a time in them', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyquiet@example.com');
  await page.addInitScript(fakePush, 'granted');
  // A Tuesday: the made-up plan's Planner has bed at 22:30 on weekdays.
  await page.clock.setFixedTime(new Date('2026-12-08T12:00:00'));
  await page.reload();
  await reminders(page);
  // The plan's time is offered as a labelled choice, never filled in: nothing is chosen until it is tapped.
  await page.getByRole('switch', { name: 'Anything left to tick' }).click();
  const sheet = page.locator('#sheet'),
    offer = sheet.getByRole('radio', { name: /^90 min before bed/ });
  await expect(offer).toHaveAttribute('aria-checked', 'false');
  await expect(offer).toContainText('21:00');
  await expect(sheet.getByRole('button', { name: 'Set', exact: true })).toBeDisabled();
  await offer.click();
  await expect(sheet.getByRole('spinbutton', { name: 'Hours', exact: true })).toHaveAttribute('aria-valuetext', '21');
  await sheet.getByRole('button', { name: 'Set', exact: true }).click();
  await expect(timeField(page, 'Anything left to tick time', '21:00')).toBeVisible();
  // Ranked list 4 (17 Dec): tonight's quiet hours, from an hour before bed to waking, and no note while 21:00 is before
  // them.
  const quiet = page.getByRole('region', { name: 'Quiet hours' });
  await expect(quiet).toContainText('Tonight 21:30 – 07:00');
  await expect(quiet).toContainText('Times you set yourself still come.');
  await expect(page.getByText(/^In quiet hours/)).toHaveCount(0);
  // A time in them: the evening check-in waits, so it says when to pick it before; a time you chose still comes.
  await pickTime(page, 'Anything left to tick time', '22:00');
  await expect(page.getByText('In quiet hours, so it won’t come. Pick a time before 21:30.')).toBeVisible();
  await switchOnAt(page, 'Today’s plan', '06:30');
  await expect(page.getByText('In quiet hours. It still comes.')).toBeVisible();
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
  await switchOnAt(page, 'Today’s plan', '07:30');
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

// Habits (Tom, 28 Dec): a habit's reminder comes at its time each day, ticked or not, and says only "Habits".
test('a habit’s reminder: at this time each day, ticked or not; sent and kept', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'notifyhabit@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.track.habits = true;
      c.habits = [{ k: 'rd', label: 'Read', start: 'read', size: 10 }];
    }),
  );
  await page.addInitScript(fakePush, 'granted');
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await reminders(page);
  const group = page.locator('section.sgroup', { has: page.locator('#ntf-habits') });
  await expect(group).toContainText('At this time each day, ticked or not.');
  await expect(group).not.toContainText(/isn’t ticked|if not done/);
  const sw = page.getByRole('switch', { name: 'Read: remind me' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await switchOnAt(page, 'Read: remind me', '20:00');
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ habits: { rd: '20:00' } });
  await expect(timeField(page, 'Read, reminder time', '20:00')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Read: remind me' })).toHaveAttribute('aria-checked', 'true');
  await ctx.close();
});

// Phase 3.2 (16 Dec): before study blocks, at the start; 10 minutes before as well only if asked. Kept on the server.
// One row with a chip since 17 Dec (owner): it follows the plan, so the choice is when, not a clock time.
test('each study block: at the start, then also 10 minutes before; sent and kept', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifystudy@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  const study = page.getByRole('switch', { name: 'Each study block' });
  await expect(page.getByRole('button', { name: /^When, for each study block/ })).toHaveCount(0);
  let put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await switchOnChoice(page, 'Each study block', 'At the start');
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ study: 0 });
  const chip = page.getByRole('button', { name: 'When, for each study block: At the start' });
  await expect(chip).toBeVisible();
  put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/push'));
  await chip.click();
  await page
    .getByRole('radiogroup', { name: 'When, for each study block' })
    .getByRole('radio', { name: 'Also 10 min before' })
    .click();
  expect(JSON.parse((await put).postData() ?? '{}')).toMatchObject({ study: 10 });
  for (const s of [study, page.getByRole('button', { name: /^When, for each study block/ })])
    expect((await s.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.reload();
  await expect(page.getByRole('button', { name: 'When, for each study block: Also 10 min before' })).toBeVisible();
  // Off: the chip goes too.
  await page.getByRole('switch', { name: 'Each study block' }).click();
  await expect(page.getByRole('button', { name: /^When, for each study block/ })).toHaveCount(0);
  await page.context().close();
});

// No flash (owner, 17 Dec): opened while the check is slow, the page shows what this phone last saved, never "all off".
test('opening the page shows the saved switches straight away, while it checks', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'notifyflash@example.com');
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await reminders(page);
  await switchOnAt(page, 'Today’s plan', '07:30');
  await expect(page.getByRole('status').filter({ hasText: 'Notifications saved.' })).toBeVisible();
  // The check held back until released: the page reads this phone's reminders from the server (POST /api/push/get).
  let release: () => void = () => {};
  const held = new Promise<void>((ok) => {
    release = ok;
  });
  await page.route('**/api/push/get', async (r) => {
    await held;
    return r.continue();
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  // Still checking: the rows are inert while the check is held.
  await expect(page.locator('.ntfpage[aria-busy="true"]')).toHaveCount(1);
  await expect(page.getByRole('switch', { name: 'Notifications on this phone' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveAttribute('aria-checked', 'true');
  // Not greyed while it checks: the rows are drawn at full strength.
  const op = await page
    .locator('.ntfpage .group')
    .first()
    .evaluate((e) => getComputedStyle(e).opacity);
  expect(op).toBe('1');
  release();
  await expect(page.locator('.ntfpage[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toHaveAttribute('aria-checked', 'true');
  await page.context().close();
});

// Batch J at 320 px in dark, with the app's largest type and the phone's text at 200% (Tom's rules): Notification
// settings with its second lines and the 4-week check, the empty time wheels, and the people-first Notifications page
// fit the screen, with 44 px targets.
test('at 320 px and 200% text: Notification settings, its time sheet and Notifications fit, 44 px targets', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' });
  await ctx.addCookies([{ name: 'testuser', value: 'notifybig@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, fixturePlan());
  await page.addInitScript(fakePush, 'granted');
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await reminders(page);
  await switchOnAt(page, 'Today’s plan', '07:30');
  await switchOnAt(page, 'Dinner reminder', '19:00');
  // On for 5 weeks: the check shows at the top.
  await page.evaluate(() => {
    const who = localStorage.getItem('plantracker:who'),
      since = new Date(Date.now() - 35 * 86_400_000).toISOString().slice(0, 10);
    localStorage.setItem(
      'plantracker:remindask',
      JSON.stringify({ account: who, r: { morning: { since }, 'meal:dinner': { since } } }),
    );
  });
  await page.reload();
  await expect(page.locator('section.ntfcheck')).toBeVisible();
  const big = () =>
    page.evaluate(() => {
      document.documentElement.style.setProperty('--fs', '1.35');
      document.documentElement.style.fontSize = '200%';
    });
  const fits = async (where: string): Promise<void> => {
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const w = document.documentElement.clientWidth,
        out: string[] = [];
      for (const e of document.querySelectorAll<HTMLElement>('#app button, #app [role="switch"], #sheet button')) {
        const b = e.getBoundingClientRect();
        if (!b.width) continue;
        const name = (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30);
        if (b.right > w + 0.5) out.push(`${name}: off the screen`);
        if (b.height < 43.5) out.push(`${name}: under 44px`);
      }
      return { over: document.documentElement.scrollWidth - w, out };
    });
    expect(r.over, where).toBeLessThanOrEqual(0);
    expect(r.out, where).toEqual([]);
  };
  await big();
  await fits('Notification settings');
  // The empty wheels, with the plan's time offered.
  await page.getByRole('switch', { name: 'Anything left to tick' }).click();
  await expect(page.locator('#sheet').getByText('Nothing chosen.', { exact: false })).toBeVisible();
  await fits('the time sheet');
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  // Notifications, people first, with made-up people and reminders sent.
  await friendsProfile(page, 'nt_big');
  const now = Date.now(),
    pid = 'c'.repeat(16),
    post = { kind: 'w', d: '2026-12-14', data: { name: 'Lower A', mins: 52 } };
  await page.route('**/api/social/activity', (r) =>
    r.fulfill({
      json: {
        seen: 0,
        items: [
          { kind: 'r', handle: 'pri_m', name: 'Priya Mahalingam', at: now - 30 * 60_000 },
          { kind: 'k', handle: 'sam_k', name: 'Sam Kerr', pid, post, at: now - 60 * 60_000 },
          { kind: 'k', handle: 'al_x', name: 'Al', pid, post, at: now - 2 * 3_600_000 },
          { kind: 'c', handle: 'jo_b', name: 'Jo', pid, post, text: 'Strong work today', at: now - 3 * 3_600_000 },
        ],
      },
    }),
  );
  await page.route('**/api/push/sent', (r) =>
    r.fulfill({ json: { items: [{ k: 'w', a: '18:00', at: now - 3_600_000, title: 'Workout at 18:00' }] } }),
  );
  await page.goto('/#friends/notifications');
  await expect(page.getByRole('region', { name: 'Requests' })).toBeVisible();
  await page.getByRole('button', { name: /^Sent to this phone/ }).click();
  await big();
  await fits('Notifications');
  await ctx.close();
});
