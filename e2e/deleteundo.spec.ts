// Delete with a 7-day undo: deleting keeps you signed in and lands on set-up with a card to restore the old data until
// a date; Restore brings it back exactly (and, after a new set-up, says so and keeps what it replaced); "Delete for
// good now" from the delete sheet and from the card; another phone with an old copy, unsaved changes included, never
// brings deleted data back, and saves shaped like the older apps' are refused; someone else's data is untouched; the
// sheets and the card at 320px, with 44px targets and the focus where it should be. Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureBackup, MARK, fixtureProfile } from './fixture.ts';
import { openSettings, openYou, firstRun } from './shell.ts';

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The date 7 days from now, as the card says it ("Fri 18 Dec"). */
function inAWeek(): string {
  const d = new Date(Date.now() + 7 * 86_400_000);
  return `${DN[d.getDay()]} ${d.getDate()} ${MN[d.getMonth()]}`;
}
/** Monday of this week at 09:00: a weekday, so the plan has rows to tick whatever day the tests run (the starter
 *  plan's weekend has none: final review r1 S1). */
function monday(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0);
}

/** Signs in as `user` (letters only, @example.com) on a phone, with a month of made-up logs (or just the test plan). */
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { size?: { width: number; height: number }; dark?: boolean; plan?: 'backup' | 'profile'; at?: Date } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: o.size ?? { width: 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // The phone's clock, fixed at `at` (and the made-up month ending the day before it).
  if (o.at) await page.clock.setFixedTime(o.at);
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill(
      'textarea[aria-label="Profile text"]',
      o.plan === 'profile' ? fixtureProfile() : fixtureBackup(iso(o.at ?? new Date())),
    );
    await page.getByRole('button', { name: 'Import and start' }).click();
  }
  await expect(page.locator('#tabs')).toBeVisible();
  await expect.poll(() => pending(page)).toBe(0);
  return page;
}
/** Documents changed on this phone and not yet saved to the account. */
const pending = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('plantracker:pending') ?? '[]') as unknown[]).length);
/** The account as the app loads it: each document's data (not its version), the account name, and the restore offer. */
async function account(page: Page) {
  return page.evaluate(async () => {
    const r = await fetch('/api/docs', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const j = (await r.json()) as {
      docs: Record<string, { t: number; data: unknown }>;
      user: string;
      restore?: { until: number };
    };
    const data: Record<string, unknown> = {};
    for (const [n, d] of Object.entries(j.docs)) data[n] = d.data;
    return { data, user: j.user, restore: j.restore };
  });
}
const db = async (page: Page): Promise<{ user: string; name: string }[]> => (await page.request.get('/__db')).json();
const sheet = (page: Page) => page.locator('#sheet');
const app = (page: Page) => page.locator('#app');
const card = (page: Page) => page.getByRole('region', { name: /^Your old data can be restored until/ });

/** Settings → Backup, export and delete → "Delete all my data" → "Delete all data": the page reloads into set-up. */
async function deleteAll(page: Page): Promise<void> {
  await openSettings(page);
  // Delete all my data is in Backup, export and delete only (14 Dec).
  await app(page)
    .getByRole('button', { name: /^Backup, export and delete/ })
    .click();
  await app(page).getByRole('button', { name: 'Delete all my data' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Delete all data' })).toBeVisible();
  await Promise.all([
    page.waitForEvent('load'),
    sheet(page).getByRole('button', { name: 'Delete all data', exact: true }).click(),
  ]);
  await expect(page.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
}
/** The card's Restore, then the sheet's: the page reloads into the restored account. */
async function restore(page: Page, replaces: boolean): Promise<void> {
  await card(page).getByRole('button', { name: 'Restore' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Restore your old data' })).toBeVisible();
  await expect(sheet(page).getByText("What you've set up since will be replaced.")).toHaveCount(replaces ? 1 : 0);
  // Reminders aren't kept with the data, so they don't come back (review r1).
  await expect(
    sheet(page).getByText("Notifications don't come back: switch them on again in Settings › Notification settings."),
  ).toBeVisible();
  await Promise.all([page.waitForEvent('load'), sheet(page).getByRole('button', { name: 'Restore' }).click()]);
  await expect(page.locator('#tabs')).toBeVisible();
}

test('delete keeps you signed in, lands on set-up with Restore, and Restore brings it all back exactly', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'delundo@example.com');
  const before = await account(page);
  expect(Object.keys(before.data).length).toBeGreaterThan(2);
  expect(before.restore).toBeUndefined();

  await openSettings(page);
  // Delete all my data is in Backup, export and delete only (14 Dec).
  await app(page)
    .getByRole('button', { name: /^Backup, export and delete/ })
    .click();
  await app(page).getByRole('button', { name: 'Delete all my data' }).click();
  const s = sheet(page);
  // The owner's words, with the backup offered right there.
  await expect(s.getByText('Delete all your data?')).toBeVisible();
  await expect(
    s.getByText(
      "You'll go back to set-up and start again. You can undo this for 7 days; after that it's gone for good.",
    ),
  ).toBeVisible();
  const dl = page.waitForEvent('download');
  await s.getByRole('button', { name: 'Download a backup first' }).click();
  expect((await dl).suggestedFilename()).toMatch(/^slancio-backup-\d{4}-\d\d-\d\d\.json$/);
  await Promise.all([
    page.waitForEvent('load'),
    s.getByRole('button', { name: 'Delete all data', exact: true }).click(),
  ]);

  // Set-up, still signed in, with the card.
  await expect(page.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
  expect(page.url()).not.toContain('logout');
  // Still signed in: About you says as whom (14 Dec).
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(app(page).getByText('Signed in as delundo@example.com')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(card(page)).toContainText(`Your old data can be restored until ${inAWeek()}`);
  const gone = await account(page);
  expect(gone.data).toEqual({});
  expect(gone.restore).toBeTruthy();
  expect((await db(page)).filter((r) => r.user === 'delundo@example.com')).toEqual([]);

  await restore(page, false);
  const back = await account(page);
  expect(back.data).toEqual(before.data);
  expect(back.restore).toBeUndefined();
  // Nothing left to restore: no card on You or Settings.
  await openYou(page);
  await expect(card(page)).toHaveCount(0);
  await openSettings(page);
  await expect(card(page)).toHaveCount(0);
  // Privacy says plainly what stays after a delete for good: the count is of deletes and restores (review r1).
  await app(page)
    .getByRole('button', { name: /^Privacy/ })
    .click();
  await expect(app(page).getByText(/a count of how many times you've deleted or restored your data/)).toBeVisible();
  await page.context().close();
});

test('Restore after a new set-up says so, keeps what it replaced, and can be undone the same way', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'delsetup@example.com', { plan: 'profile' });
  const old = await account(page);
  await deleteAll(page);
  // A new plan through set-up.
  await firstRun(page, { first: 'Newname' });
  await expect.poll(() => pending(page)).toBe(0);
  const fresh = await account(page);
  expect(fresh.data).not.toEqual(old.data);
  // You and Settings both show the card.
  await openSettings(page);
  await expect(card(page)).toBeVisible();
  await openYou(page);
  await restore(page, true);
  expect((await account(page)).data).toEqual(old.data);
  await expect(app(page)).toContainText(MARK.block);
  // What it replaced is kept for 7 days: Restore again undoes it.
  await openYou(page);
  await expect(card(page)).toContainText(inAWeek());
  await restore(page, true);
  expect((await account(page)).data).toEqual(fresh.data);
  await openYou(page);
  await expect(app(page).locator('.youprof')).toContainText('Newname');
  // Deleting again now would keep this data and erase the older kept copy: the sheet says so first.
  await openSettings(page);
  // Delete all my data is in Backup, export and delete only (14 Dec).
  await app(page)
    .getByRole('button', { name: /^Backup, export and delete/ })
    .click();
  await app(page).getByRole('button', { name: 'Delete all my data' }).click();
  await expect(sheet(page)).toContainText(
    `The older data you could restore until ${inAWeek()} is erased for good, and this is kept in its place.`,
  );
  await page.context().close();
});

test('"Delete for good now": from the delete sheet, and from the card, each with a typed confirm', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'delforever@example.com', { plan: 'profile' });
  await openSettings(page);
  // Delete all my data is in Backup, export and delete only (14 Dec).
  await app(page)
    .getByRole('button', { name: /^Backup, export and delete/ })
    .click();
  await app(page).getByRole('button', { name: 'Delete all my data' }).click();
  await sheet(page).getByRole('button', { name: 'Delete for good now' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Delete for good now' })).toBeVisible();
  await expect(sheet(page)).toContainText("This can't be undone.");
  const go = sheet(page).getByRole('button', { name: 'Delete for good', exact: true });
  await expect(go).toBeDisabled();
  await sheet(page).getByLabel('Type DELETE to confirm').fill('delete');
  await Promise.all([page.waitForEvent('load'), go.click()]);
  await expect(page.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  expect((await account(page)).restore).toBeUndefined();

  // The card's: erases the kept copy only.
  const other = await open(browser, baseURL, 'delcard@example.com', { plan: 'profile' });
  await deleteAll(other);
  await card(other).getByRole('button', { name: 'Delete for good now' }).click();
  await expect(sheet(other).getByRole('heading', { name: 'Delete old data for good' })).toBeVisible();
  await expect(sheet(other)).toContainText(`kept until ${inAWeek()}`);
  const erase = sheet(other).getByRole('button', { name: 'Delete for good', exact: true });
  await expect(erase).toBeDisabled();
  await sheet(other).getByLabel('Type DELETE to confirm').fill('DELETE');
  await erase.click();
  await expect(sheet(other)).toHaveCount(0);
  await expect(other.locator('#toast')).toContainText('Your old data has been deleted for good');
  await expect(card(other)).toHaveCount(0);
  expect((await account(other)).restore).toBeUndefined();
  // The focus is not lost with the card: it lands on the screen's heading.
  await expect.poll(() => other.evaluate(() => document.activeElement?.tagName.toLowerCase() ?? '')).toMatch(/^h[12]$/);
  await page.context().close();
  await other.context().close();
});

test('another phone never brings deleted data back: its old copy and unsaved changes go; old-app saves are refused', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const someone = await open(browser, baseURL, 'delbystander@example.com', { plan: 'profile' });
  const theirs = (await db(someone)).filter((r) => r.user === 'delbystander@example.com');
  // Both phones on a weekday, so B has a row to tick today.
  const at = monday();
  const a = await open(browser, baseURL, 'delother@example.com', { at });
  const b = await open(browser, baseURL, 'delother@example.com', { at });
  const before = await account(a);
  const oldName = before.user;
  const month = Object.keys(before.data).find((n) => n.startsWith('m-')) ?? '';
  const oldT = await b.evaluate(
    (n) => (JSON.parse(localStorage.getItem('plantracker:sv') ?? '{}') as Record<string, number>)[n],
    month,
  );

  // Phone B goes offline and ticks something: a change only it has.
  await b.context().setOffline(true);
  await b.evaluate(() => window.dispatchEvent(new Event('offline')));
  const row = b.locator(':is(ul.timeline, ul.habits) li.row:not(.done) > button.rowbtn[aria-pressed]').first();
  await row.click();
  await expect.poll(() => pending(b)).toBeGreaterThan(0);

  // Phone A deletes everything.
  await deleteAll(a);
  await expect(card(a)).toBeVisible();

  // Saves shaped exactly as the older apps send them, from before the delete, are refused.
  const put = (data: unknown, body: Record<string, unknown>) =>
    a.request.put(`/api/docs/${month}`, {
      headers: { 'Content-Type': 'application/json', Origin: new URL(baseURL).origin, 'X-Slancio-Account': oldName },
      data: JSON.stringify({ t: Date.now(), data, ...body }),
    });
  for (const shape of [{ base: oldT, fmt: 8 }, { base: oldT }, { base: 0, fmt: 8 }, { base: 0 }]) {
    const r = await put(before.data[month], shape);
    expect(r.status()).toBe(403);
    expect(((await r.json()) as { error: string }).error).toBe('wrong account');
  }
  expect((await db(a)).filter((r) => r.user === 'delother@example.com')).toEqual([]);

  // Phone B comes back online: it loads, drops its copy (the unsaved tick too) and lands on set-up with the card.
  await Promise.all([b.waitForEvent('load'), b.context().setOffline(false)]);
  await expect(b.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
  await expect(card(b)).toBeVisible();
  expect(await pending(b)).toBe(0);
  await b.waitForTimeout(1500); // anything it might still send
  expect((await db(a)).filter((r) => r.user === 'delother@example.com')).toEqual([]);

  // Restore on A: exactly what was deleted (B's offline tick never reached the account). B follows on its next load.
  await restore(a, false);
  expect((await account(a)).data).toEqual(before.data);
  await Promise.all([b.waitForEvent('load'), b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))]);
  await expect(b.locator('#tabs')).toBeVisible();
  expect((await account(b)).data).toEqual(before.data);
  // Someone else's account was never touched.
  expect((await db(someone)).filter((r) => r.user === 'delbystander@example.com')).toEqual(theirs);
  expect((await account(someone)).restore).toBeUndefined();
  for (const p of [a, b, someone]) await p.context().close();
});

test('at 320px: the sheets and the card fit, targets are 44px, and the focus and names are right', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'delnarrow@example.com', {
    size: { width: 320, height: 640 },
    plan: 'profile',
  });
  const fits = async () => {
    // Measured once the sheet has slid in.
    await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => undefined))));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    for (const b of await page.locator('#sheet button:visible, #app .keptcard button:visible').all()) {
      const box = await b.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
    }
  };
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Backup, export and delete/ })
    .click();
  const opener = app(page).getByRole('button', { name: 'Delete all my data' });
  await opener.click();
  // A dialog named by its title, with the focus in it.
  await expect(page.getByRole('dialog', { name: 'Delete all data' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('#sheet'))).toBe(true);
  await fits();
  // The confirm step: focus on the field; Escape goes back, onto the button that opened it.
  const forever = sheet(page).getByRole('button', { name: 'Delete for good now' });
  await forever.click();
  await expect(sheet(page).getByLabel('Type DELETE to confirm')).toBeFocused();
  await fits();
  await page.keyboard.press('Escape');
  await expect(forever).toBeFocused();
  // Escape again closes the sheet, back onto its row.
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  await deleteAll(page);
  await fits();
  const c = card(page);
  await expect(c).toBeVisible();
  // On set-up's card it takes the card's width, like the rest of set-up (not squeezed to a narrow column).
  const inner = await page.locator('.welcome2 .wbody').evaluate((el) => {
    const cs = getComputedStyle(el);
    return el.clientWidth - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight);
  });
  expect((await c.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(inner - 1);
  // Each button is read with the card's line, so "Restore" says what it restores and until when.
  await expect(c.getByRole('button', { name: 'Restore' })).toHaveAccessibleDescription(
    `Your old data can be restored until ${inAWeek()}`,
  );
  await c.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('dialog', { name: 'Restore your old data' })).toBeVisible();
  await fits();
  await page.keyboard.press('Escape');
  await expect(c.getByRole('button', { name: 'Restore' })).toBeFocused();
  await c.getByRole('button', { name: 'Delete for good now' }).click();
  await expect(page.getByRole('dialog', { name: 'Delete old data for good' })).toBeVisible();
  await fits();
  await page.keyboard.press('Escape');
  await expect(c.getByRole('button', { name: 'Delete for good now' })).toBeFocused();
  await page.context().close();
});
