// Shopping lists (31 Dec), in a real browser: two made-up people side by side share a list (an invite in the bell,
// Accept), both add and tick and each sees the other's change; a tick and an add made offline reach the other once
// back online; a list of your own from You with food off (one list in the order added, suggestions, editing, deleting,
// Clear ticked);
// Nutrition's basket; leaving and being taken off; the opt-in notification row; narrow screens with 44px targets.
// Made-up people and items only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { fakePush } from './fakepush.ts';
import { openSettings } from './shell.ts';

/** Signs in as `user` on a phone with the test plan (named `name`), optionally with food off. */
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  name: string,
  o: { foodOff?: boolean; size?: { width: number; height: number }; dark?: boolean } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: o.size ?? { width: 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  const p = JSON.parse(fixturePlan()) as {
    docs: { cfg: { data: { settings: { name: string; track: Record<string, unknown> } } } };
  };
  p.docs.cfg.data.settings.name = name;
  if (o.foodOff) p.docs.cfg.data.settings.track.food = 'off';
  await seed(page, JSON.stringify(p));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page) => p.locator('#app');
const sheet = (p: Page) => p.locator('#sheet');

/** Straight to the account, as the app would: a change from this site for this account. */
async function api(p: Page, method: 'PUT' | 'POST', path: string, data: unknown): Promise<void> {
  const base = new URL(p.url()).origin;
  const email = decodeURIComponent((await p.context().cookies()).find((c) => c.name === 'testuser')?.value ?? '');
  const r = await p.request.fetch(path, {
    method,
    data,
    headers: { 'X-Slancio-Account': email, Origin: base, 'Content-Type': 'application/json' },
  });
  expect(r.status(), `${method} ${path}: ${await r.text()}`).toBe(200);
}
/** Handles for both, and `b` following `a` (approved). */
async function friends(a: Page, ah: string, b: Page, bh: string): Promise<void> {
  await api(a, 'PUT', '/api/social/me', { handle: ah, name: 'Tom' });
  await api(b, 'PUT', '/api/social/me', { handle: bh, name: 'Meha' });
  await api(b, 'POST', '/api/social/request', { handle: ah });
  await api(a, 'POST', '/api/social/approve', { handle: bh });
  // Loaded again, so each app knows its handle and its people.
  await a.reload();
  await b.reload();
  await expect(b.locator('#tabs')).toBeVisible({ timeout: 15000 });
}
/** You › Lists. */
async function toLists(p: Page): Promise<void> {
  await p.goto('/#you');
  await app(p)
    .getByRole('button', { name: /^Lists/ })
    .click();
  await expect(p).toHaveURL(/#you\/lists$/);
  await expect(app(p).getByRole('heading', { level: 1, name: 'Lists' })).toBeVisible();
}
async function newList(p: Page, name: string): Promise<void> {
  await app(p).getByRole('button', { name: 'New list' }).first().click();
  await sheet(p).getByRole('textbox', { name: 'Name' }).fill(name);
  await sheet(p).getByRole('button', { name: 'Make list' }).click();
  await expect(p).toHaveURL(/#you\/lists\/[0-9a-f]{16}$/);
  await expect(app(p).getByRole('heading', { level: 1, name })).toBeVisible();
}
const box = (p: Page) => app(p).getByRole('textbox', { name: 'Add an item' });
async function add(p: Page, text: string): Promise<void> {
  await box(p).fill(text);
  await box(p).press('Enter');
  await expect(box(p)).toHaveValue('');
}
const row = (p: Page, text: string) => app(p).locator('li.lirow').filter({ hasText: text });
/** The items under a heading ("In the trolley"). */
const under = (p: Page, heading: string) =>
  app(p)
    .locator('section.lstrolley')
    .filter({ has: p.getByRole('heading', { name: heading, exact: true }) });

test('two people share a list: invite, accept in the bell, both edit, each sees the other’s change', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'listsharea@example.com', 'Tom');
  const b = await open(browser, baseURL, 'listshareb@example.com', 'Meha');
  await friends(a, 'ls_tom', b, 'ls_meha');
  await toLists(a);
  await newList(a, 'Weekly shop');
  // Share: only people you follow or who follow you; Meha follows Tom.
  await app(a).getByRole('button', { name: 'List options' }).click();
  await sheet(a).getByRole('button', { name: 'Share' }).click();
  await sheet(a).getByRole('textbox', { name: 'Their username' }).fill('ls_me');
  await sheet(a).getByRole('button', { name: 'Invite Meha' }).click();
  await expect(sheet(a)).toContainText('@ls_meha · Invited');
  await sheet(a).getByRole('button', { name: 'Done' }).click();
  // Meha: the bell has it; Accept opens the list.
  await b.goto('/#friends/notifications');
  await expect(app(b)).toContainText('Tom shared Weekly shop with you');
  await app(b).getByRole('button', { name: 'Accept Weekly shop' }).click();
  await expect(b).toHaveURL(/#you\/lists\/[0-9a-f]{16}$/);
  await expect(app(b).getByRole('heading', { level: 1, name: 'Weekly shop' })).toBeVisible();
  // Both add.
  await add(a, 'Bananas');
  await add(b, 'Bin bags');
  // Each sees the other's within the 5-second look, with who added it.
  await expect(row(a, 'Bin bags')).toBeVisible({ timeout: 15000 });
  await expect(row(b, 'Bananas')).toBeVisible({ timeout: 15000 });
  await expect(row(a, 'Bin bags')).toContainText('added by Meha');
  // Meha ticks: Tom sees it in the trolley; Tom clears ticked: Meha sees it go.
  await row(b, 'Bananas').getByRole('button', { name: 'Bananas', exact: true }).click();
  await expect(under(b, 'In the trolley')).toContainText('Bananas');
  await expect(under(a, 'In the trolley')).toContainText('Bananas', { timeout: 15000 });
  await app(a).getByRole('button', { name: 'Clear ticked' }).click();
  await expect(row(a, 'Bananas')).toHaveCount(0);
  await expect(row(b, 'Bananas')).toHaveCount(0, { timeout: 15000 });
  await a.context().close();
  await b.context().close();
});

test('offline in the shop: a tick and an add show at once, and reach the other once back online', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'listoffa@example.com', 'Tom');
  const b = await open(browser, baseURL, 'listoffb@example.com', 'Meha');
  await friends(a, 'lo_tom', b, 'lo_meha');
  await toLists(a);
  await newList(a, 'Big shop');
  await add(a, 'Eggs');
  await app(a).getByRole('button', { name: 'List options' }).click();
  await sheet(a).getByRole('button', { name: 'Share' }).click();
  await sheet(a).getByRole('textbox', { name: 'Their username' }).fill('lo_me');
  await sheet(a).getByRole('button', { name: 'Invite Meha' }).click();
  await expect(sheet(a)).toContainText('Invited');
  await sheet(a).getByRole('button', { name: 'Done' }).click();
  await toLists(b);
  await app(b).getByRole('button', { name: 'Accept' }).click();
  await expect(row(b, 'Eggs')).toBeVisible();
  // Meha loses signal.
  await b.context().setOffline(true);
  await row(b, 'Eggs').getByRole('button', { name: 'Eggs', exact: true }).click();
  await add(b, 'Bread');
  await expect(under(b, 'In the trolley')).toContainText('Eggs');
  await expect(row(b, 'Bread')).toBeVisible();
  // Said once the changes can't be sent (persona walkthrough, 31 Dec).
  const cue = app(b).getByText('Offline. Changes will sync when you’re back online.');
  await expect(cue).toBeVisible({ timeout: 5000 });
  await b.waitForTimeout(1500);
  await expect(row(a, 'Bread')).toHaveCount(0);
  // Back online: the line goes, and Tom sees both.
  await b.context().setOffline(false);
  await expect(cue).toHaveCount(0, { timeout: 20000 });
  await expect(row(a, 'Bread')).toBeVisible({ timeout: 20000 });
  await expect(under(a, 'In the trolley')).toContainText('Eggs', { timeout: 20000 });
  await a.context().close();
  await b.context().close();
});

test('a list of your own with food off: from You, in the order added, suggestions, edit, delete, clear; Today unchanged', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = await open(browser, baseURL, 'listsolo@example.com', 'Sam', { foodOff: true });
  // The clock on Today ("Now, 08:44") moves on during the test, so times are left out of the comparison.
  const noClock = (s: string): string => s.replace(/\b\d{2}:\d{2}\b/g, 'HH:MM');
  const todayBefore = noClock(await app(p).innerText());
  await toLists(p);
  await expect(app(p)).toContainText('No lists yet.');
  await newList(p, 'Weekly shop');
  await add(p, 'chia seeds');
  // Kept as typed; one list in the order added, no headings by type (31 Dec).
  await add(p, 'Greek yoghurt');
  await expect(app(p).locator('li.lirow')).toHaveText([/^chia seeds/, /^Greek yoghurt/]);
  await expect(app(p).getByRole('heading', { level: 2 })).toHaveCount(0);
  // Tap the words: edit, with a note; no aisle to choose.
  await row(p, 'Greek yoghurt')
    .getByRole('button', { name: /^Edit Greek yoghurt/ })
    .click();
  await sheet(p).getByRole('textbox', { name: 'Note or amount' }).fill('2 × 500 g');
  await expect(sheet(p).getByRole('radio')).toHaveCount(0);
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await expect(row(p, 'Greek yoghurt')).toContainText('Greek yoghurt2 × 500 g');
  // No initials on a list of your own.
  await expect(app(p).locator('.liwho')).toHaveCount(0);
  // "···" opens the item's sheet (review, 31 Dec); Delete there, with Undo.
  await row(p, 'chia seeds').getByRole('button', { name: 'Options for chia seeds' }).click();
  await expect(sheet(p).getByRole('heading', { name: 'Edit item' })).toBeVisible();
  await sheet(p).getByRole('button', { name: 'Delete' }).click();
  await expect(row(p, 'chia seeds')).toHaveCount(0);
  await p.getByRole('button', { name: 'Undo' }).click();
  await expect(row(p, 'chia seeds')).toBeVisible();
  await row(p, 'chia seeds').getByRole('button', { name: 'Options for chia seeds' }).click();
  await sheet(p).getByRole('button', { name: 'Delete' }).click();
  await expect(row(p, 'chia seeds')).toHaveCount(0);
  // Off the list, it is suggested again from what you added before, from two letters; a tap adds it back.
  await box(p).fill('c');
  await expect(app(p).getByRole('list', { name: 'Suggestions' })).toHaveCount(0);
  await box(p).fill('ch');
  await expect(app(p).getByRole('list', { name: 'Suggestions' })).toContainText('chia seedsRecent');
  await app(p).getByRole('button', { name: 'Add chia seeds' }).click();
  await expect(row(p, 'chia seeds')).toBeVisible();
  await expect(app(p).getByRole('list', { name: 'Suggestions' })).toHaveCount(0);
  await row(p, 'chia seeds').getByRole('button', { name: 'Options for chia seeds' }).click();
  await sheet(p).getByRole('button', { name: 'Delete' }).click();
  await expect(row(p, 'chia seeds')).toHaveCount(0);
  // Tick, then Clear ticked.
  await expect(app(p).getByRole('button', { name: 'Clear ticked' })).toHaveCount(0);
  await row(p, 'Greek yoghurt').getByRole('button', { name: 'Greek yoghurt', exact: true }).click();
  const cleared = p.waitForResponse((r) => r.url().endsWith('/ops') && r.request().method() === 'POST');
  await app(p).getByRole('button', { name: 'Clear ticked' }).click();
  await expect(app(p).locator('li.lirow')).toHaveCount(0);
  // Undo brings it back as it was, ticked in the trolley (persona walkthrough, 31 Dec; re-check, 1 Jan); cleared again.
  // After the clear reached the account: a restore there, kept after a reload (final re-check, 1 Jan).
  await expect(p.getByRole('status').filter({ hasText: 'Cleared 1 item' })).toBeVisible();
  expect((await cleared).status()).toBe(200);
  const restored = p.waitForResponse((r) => r.url().endsWith('/ops') && r.request().method() === 'POST');
  await p.getByRole('button', { name: 'Undo' }).click();
  await expect(under(p, 'In the trolley')).toContainText('Greek yoghurt');
  expect((await restored).status()).toBe(200);
  await p.reload();
  await expect(under(p, 'In the trolley')).toContainText('Greek yoghurt');
  await app(p).getByRole('button', { name: 'Clear ticked' }).click();
  await expect(app(p).locator('li.lirow')).toHaveCount(0);
  // Kept after a reload.
  await add(p, 'Rice');
  await p.waitForTimeout(1500);
  await p.reload();
  await expect(row(p, 'Rice')).toBeVisible();
  // Today: the same as before.
  await p.goto('/#today');
  await expect(app(p).getByRole('heading', { level: 1 })).toBeVisible();
  expect(noClock(await app(p).innerText())).toBe(todayBefore);
  await p.context().close();
});

test('the basket on Nutrition’s top bar opens Lists', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = await open(browser, baseURL, 'listfood@example.com', 'Sam');
  await p.goto('/#diet');
  await app(p).locator('.topbar').getByRole('button', { name: 'Shopping lists' }).click();
  await expect(p).toHaveURL(/#you\/lists$/);
  await app(p)
    .getByRole('button', { name: /^Back to/ })
    .click();
  await expect(p).toHaveURL(/#diet$/);
  await p.context().close();
});

test('a member leaves; the owner takes someone off and their open list goes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'listleavea@example.com', 'Tom');
  const b = await open(browser, baseURL, 'listleaveb@example.com', 'Meha');
  await friends(a, 'll_tom', b, 'll_meha');
  await toLists(a);
  await newList(a, 'Party food');
  const share = async (): Promise<void> => {
    await app(a).getByRole('button', { name: 'List options' }).click();
    await sheet(a).getByRole('button', { name: 'Share' }).click();
    await sheet(a).getByRole('textbox', { name: 'Their username' }).fill('ll_me');
    await sheet(a).getByRole('button', { name: 'Invite Meha' }).click();
    await expect(sheet(a)).toContainText('Invited');
    await sheet(a).getByRole('button', { name: 'Done' }).click();
  };
  await share();
  // Meha declines first: Tom's Share sheet says so, with Invite again (persona walkthrough, 31 Dec).
  await toLists(b);
  await app(b).getByRole('button', { name: 'Decline Party food' }).click();
  await expect(app(b)).not.toContainText('Party food');
  await a.reload();
  await expect(app(a).getByRole('heading', { level: 1, name: 'Party food' })).toBeVisible();
  await app(a).getByRole('button', { name: 'List options' }).click();
  await sheet(a).getByRole('button', { name: 'Share' }).click();
  await expect(sheet(a)).toContainText('Meha declined');
  await sheet(a).getByRole('button', { name: 'Invite Meha again' }).click();
  await expect(sheet(a)).toContainText('@ll_meha · Invited');
  await sheet(a).getByRole('button', { name: 'Done' }).click();
  await toLists(b);
  await app(b).getByRole('button', { name: 'Accept Party food' }).click();
  await expect(app(b).getByRole('heading', { level: 1, name: 'Party food' })).toBeVisible();
  // Meha leaves: always to Lists.
  await app(b).getByRole('button', { name: 'List options' }).click();
  await sheet(b).getByRole('button', { name: 'Leave list' }).click();
  await sheet(b).getByRole('button', { name: 'Leave list' }).click();
  await expect(b).toHaveURL(/#you\/lists$/);
  await expect(app(b)).not.toContainText('Party food');
  // Invited again; Tom takes her off while her list is open.
  await share();
  await toLists(b);
  await app(b).getByRole('button', { name: 'Accept' }).click();
  await expect(app(b).getByRole('heading', { level: 1, name: 'Party food' })).toBeVisible();
  await app(a)
    .getByRole('button', { name: /^With Meha/ })
    .click({ timeout: 15000 });
  // Remove asks first (persona walkthrough, 31 Dec).
  await sheet(a).getByRole('button', { name: 'Remove Meha' }).click();
  await expect(sheet(a).getByRole('heading', { name: 'Remove Meha from Party food?' })).toBeVisible();
  await sheet(a).getByRole('button', { name: 'Remove', exact: true }).click();
  // Said which, and to Lists (persona walkthrough, 31 Dec).
  await expect(b).toHaveURL(/#you\/lists$/, { timeout: 15000 });
  await expect(b.getByRole('status').filter({ hasText: 'You were removed from Party food' })).toBeVisible();
  await expect(app(b)).not.toContainText('Party food');
  await a.context().close();
  await b.context().close();
});

test('Notification settings: “Changes to shared lists”, off at first, with a username; on and kept', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = await open(browser, baseURL, 'listnotify@example.com', 'Kim');
  await p.addInitScript(fakePush, 'granted');
  await api(p, 'PUT', '/api/social/me', { handle: 'ln_kim', name: 'Kim' });
  await p.reload();
  await openSettings(p);
  await app(p)
    .getByRole('button', { name: /^Notifications$/ })
    .click();
  await expect(p.getByText('Checking this phone…')).toHaveCount(0, { timeout: 15000 });
  const main = p.getByRole('switch', { name: 'Notifications on this phone' });
  if ((await main.getAttribute('aria-checked')) !== 'true') await main.click();
  const sw = p.getByRole('switch', { name: 'Changes to shared lists' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(p.locator('#ntf-fl-w')).toHaveText('“Shared list updated”');
  // Quiet hours say lists wait too (persona walkthrough, 31 Dec).
  await expect(p.locator('.ntfquiet')).toContainText('Feed and shared list notifications');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await p.reload();
  await expect(p.getByRole('switch', { name: 'Changes to shared lists' })).toHaveAttribute('aria-checked', 'true');
  await p.context().close();
});

test('narrow and large text: 44px targets on a list and its sheets', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = await open(browser, baseURL, 'listnarrow@example.com', 'Sam', { size: { width: 320, height: 640 } });
  await toLists(p);
  await newList(p, 'Weekly shop for the whole family, Sunday');
  await add(p, 'Wholemeal bread');
  await row(p, 'Wholemeal bread').getByRole('button', { name: 'Wholemeal bread', exact: true }).click();
  await p.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const targets = async (where: string): Promise<void> => {
    for (const b of await p.locator(`${where} button:visible, ${where} input:visible`).all()) {
      const r = await b.boundingBox();
      if (!r) continue;
      const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
      expect(r.height, `${where}: ${name}`).toBeGreaterThanOrEqual(44);
      expect(r.x + r.width, `${where}: ${name}`).toBeLessThanOrEqual(321);
    }
  };
  await targets('#app');
  // And each of its sheets: the item, the list's "···", sharing, deleting.
  const inSheet = async (button: () => Promise<void>, heading: string | RegExp): Promise<void> => {
    await button();
    await expect(sheet(p).getByRole('heading', { name: heading })).toBeVisible();
    await targets('#sheet');
    await p.keyboard.press('Escape');
    await expect(p.locator('#sheet .in')).toHaveCount(0);
  };
  await inSheet(
    () => row(p, 'Wholemeal bread').getByRole('button', { name: 'Options for Wholemeal bread' }).click(),
    'Edit item',
  );
  await inSheet(() => app(p).getByRole('button', { name: 'List options' }).click(), /^Weekly shop/);
  await app(p).getByRole('button', { name: 'List options' }).click();
  await sheet(p).getByRole('button', { name: 'Share' }).click();
  await expect(sheet(p).getByRole('heading', { name: /^Share/ })).toBeVisible();
  await targets('#sheet');
  await p.keyboard.press('Escape');
  await expect(p.locator('#sheet .in')).toHaveCount(0);
  await app(p).getByRole('button', { name: 'List options' }).click();
  await sheet(p).getByRole('button', { name: 'Delete list' }).click();
  await expect(sheet(p).getByRole('heading', { name: /^Delete/ })).toBeVisible();
  await targets('#sheet');
  await p.context().close();
});
