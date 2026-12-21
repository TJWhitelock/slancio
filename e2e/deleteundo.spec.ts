// Delete all my data (owner, 21 Dec: it can't be undone): one sheet that says so, then everything is erased at once
// and you land on set-up, still signed in, with nothing offered to restore; another phone with an old copy, unsaved
// changes included, never brings deleted data back, and saves shaped like the older apps' are refused; someone else's
// data is untouched; the sheet at 320px, with 44px targets and the focus where it should be. Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureLogs, fixturePlan, seed } from './fixture.ts';
import { openSettings } from './shell.ts';

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
  o: { size?: { width: number; height: number }; dark?: boolean; plan?: 'logs' | 'plan'; at?: Date } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: o.size ?? { width: 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // The phone's clock, fixed at `at` (and the made-up month ending the day before it).
  if (o.at) await page.clock.setFixedTime(o.at);
  await seed(page, o.plan === 'plan' ? fixturePlan() : fixtureLogs(iso(o.at ?? new Date())));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect.poll(() => pending(page)).toBe(0);
  return page;
}
/** Documents changed on this phone and not yet saved to the account. */
const pending = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('plantracker:pending') ?? '[]') as unknown[]).length);
/** The account as the app loads it: each document's data (not its version), the account name, and any restore offer. */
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

/** Settings → Export and delete → "Delete all my data" → "Delete all data": the page reloads into set-up. */
async function deleteAll(page: Page): Promise<void> {
  await openSettings(page);
  // Delete all my data is in Export and delete only (14 Dec).
  await app(page)
    .getByRole('button', { name: /^Export and delete/ })
    .click();
  await app(page).getByRole('button', { name: 'Delete all my data' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Delete all data' })).toBeVisible();
  await Promise.all([
    page.waitForEvent('load'),
    sheet(page).getByRole('button', { name: 'Delete all data', exact: true }).click(),
  ]);
  await expect(page.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
}
test('delete says it can’t be undone, erases everything at once, and lands on set-up still signed in', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'delundo@example.com');
  const before = await account(page);
  expect(Object.keys(before.data).length).toBeGreaterThan(2);

  await openSettings(page);
  // Delete all my data is in Export and delete only (14 Dec).
  await app(page)
    .getByRole('button', { name: /^Export and delete/ })
    .click();
  await app(page).getByRole('button', { name: 'Delete all my data' }).click();
  const s = sheet(page);
  await expect(s.getByText('Delete all your data?')).toBeVisible();
  await expect(s.getByText("You'll go back to set-up and start again. This can't be undone.")).toBeVisible();
  // One way to delete: no backup to download, no "for good" step, nothing about restoring.
  await expect(s.getByRole('button', { name: /Delete/ })).toHaveText(['Delete all data']);
  await expect(s.getByText(/backup|restore|7 days/i)).toHaveCount(0);
  await Promise.all([
    page.waitForEvent('load'),
    s.getByRole('button', { name: 'Delete all data', exact: true }).click(),
  ]);

  // Set-up, still signed in, and nothing to restore.
  await expect(page.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
  expect(page.url()).not.toContain('logout');
  await expect(page.getByText(/restore/i)).toHaveCount(0);
  const gone = await account(page);
  expect(gone.data).toEqual({});
  expect(gone.restore).toBeUndefined();
  expect((await db(page)).filter((r) => r.user === 'delundo@example.com')).toEqual([]);
  // Still signed in: About you says as whom (14 Dec).
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(app(page).getByText('Signed in as delundo@example.com')).toBeVisible();
  // There is no restore address any more.
  const r = await page.request.post('/api/kept/restore', {
    headers: { Origin: new URL(baseURL).origin, 'X-Slancio-Account': gone.user },
  });
  expect(r.status()).toBe(404);
  await page.context().close();
});

test('another phone never brings deleted data back: its old copy and unsaved changes go; old-app saves are refused', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const someone = await open(browser, baseURL, 'delbystander@example.com', { plan: 'plan' });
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

  // Phone B comes back online: it loads, drops its copy (the unsaved tick too) and lands on set-up, clean.
  await Promise.all([b.waitForEvent('load'), b.context().setOffline(false)]);
  await expect(b.getByRole('heading', { name: 'Your whole day, on one plan' })).toBeVisible();
  expect(await pending(b)).toBe(0);
  await b.waitForTimeout(1500); // anything it might still send
  expect((await db(a)).filter((r) => r.user === 'delother@example.com')).toEqual([]);

  expect((await account(b)).data).toEqual({});
  expect(await b.evaluate(() => Object.keys(localStorage).filter((k) => /^plantracker:(cfg|body|m-)/.test(k)))).toEqual(
    [],
  );
  // Someone else's account was never touched.
  expect((await db(someone)).filter((r) => r.user === 'delbystander@example.com')).toEqual(theirs);
  for (const p of [a, b, someone]) await p.context().close();
});

test('at 320px: the sheet fits, targets are 44px, and the focus and names are right', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'delnarrow@example.com', {
    size: { width: 320, height: 640 },
    plan: 'plan',
  });
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Export and delete/ })
    .click();
  const opener = app(page).getByRole('button', { name: 'Delete all my data' });
  await opener.click();
  // A dialog named by its title, with the focus in it.
  await expect(page.getByRole('dialog', { name: 'Delete all data' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('#sheet'))).toBe(true);
  // Measured once the sheet has slid in.
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => undefined))));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const b of await page.locator('#sheet button:visible').all()) {
    const box = await b.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  }
  // Escape closes the sheet, back onto its row.
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(opener).toBeFocused();
  await page.context().close();
});
