// Stage 4 (approved 13 Dec): the bell on Feed's top bar. A small box at the top right with what friends did: a follow
// request (Approve there), kudos and comments. New since it was last opened is shaded; opening it clears the dot on
// the bell, Feed and Home. Escape or a tap outside closes it. Feed itself is just the posts. Made-up people.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { said } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, name: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  const p = JSON.parse(fixturePlan()) as { docs: { cfg: { data: { settings: { name: string } } } } };
  p.docs.cfg.data.settings.name = name;
  await seed(page, JSON.stringify(p));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page) => p.locator('#app');
const sheet = (p: Page) => p.locator('#sheet');
const bar = (p: Page) => p.locator('#app .topbar');
async function chooseHandle(p: Page, handle: string): Promise<void> {
  await p.goto('/#feed');
  await bar(p)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(sheet(p).getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await sheet(p).getByRole('textbox', { name: 'Username' }).fill(handle);
  // A named plan only shows its name (owner, 16 Dec); one with none types it here. The sheet is open (above).
  const name = sheet(p).getByLabel('Name shown to friends');
  if (await name.count()) await name.fill('Kim');
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(p)).toHaveCount(0);
}

test('a request in Notifications: the dots, shaded as new, Approve there, and seen once opened (a page, 13 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'bella@example.com', 'Alex'),
    b = await open(browser, baseURL, 'bellb@example.com', 'Sam');
  await chooseHandle(a, 'bl_alex');
  await chooseHandle(b, 'bl_sam');
  // Nothing yet: the page says so, and Back goes to Feed with the focus on the bell.
  await a.goto('/#feed');
  const bell = bar(a).getByRole('button', { name: /^Notifications/ });
  await bell.click();
  await expect(a).toHaveURL(/#friends\/notifications$/);
  await expect(a.locator('#app .navbar h1')).toHaveText('Notifications');
  // Nothing from Friends.
  await expect(app(a).locator('.empty[aria-busy]')).toHaveCount(0);
  await expect(app(a).getByText(/wants to follow you|New kudos|New comment/)).toHaveCount(0);
  await app(a).getByRole('button', { name: 'Back to Feed' }).click();
  await expect(a).toHaveURL(/#feed$/);
  await expect(bell).toBeFocused();
  // Sam asks to follow Alex, from Friends' search (Feed's magnifying glass: ready to type, 14 Dec).
  await b.goto('/#feed');
  await bar(b).getByRole('button', { name: 'Search people' }).click();
  const search = app(b).getByRole('searchbox', { name: 'Search by name or username' });
  await expect(search).toBeFocused();
  await search.fill('bl_alex');
  await app(b).getByRole('button', { name: 'Request to follow Alex' }).click();
  await expect(app(b).getByRole('button', { name: 'Requested. Cancel your request to Alex' })).toBeVisible();
  await app(b).getByRole('button', { name: 'Back to Feed' }).click();
  await expect(b).toHaveURL(/#feed$/);
  // Alex: a dot on Home, and on the bell, which says so.
  await a.goto('/#today');
  await a.reload();
  await expect(a.locator('#tabs button.t-home')).toHaveAccessibleName('Home, 1 new notification');
  await app(a).getByRole('tab', { name: /^Feed/ }).click();
  await expect(bell).toHaveAccessibleName('Notifications, 1 new notification');
  await expect(bell.locator('.tbdot')).toHaveCount(1);
  // The request is at the top of Feed too, to answer there (14 Dec).
  await expect(app(a).getByRole('button', { name: 'Approve Sam' })).toBeVisible();
  // Opened: the request with its face, title, line and when, shaded as new; the dots go.
  await bell.click();
  // People first (Tom, 28 Dec): requests under their own heading.
  const list = app(a).getByRole('region', { name: 'Requests' });
  await expect(list.getByText('Sam wants to follow you')).toBeVisible();
  await expect(list.getByText('@bl_sam')).toBeVisible();
  // A request waits until answered, so it shows who, not when (the approved mockup, 28 Dec).
  await expect(list.locator('li.new')).toHaveCount(1);
  // Approve and Decline are 44px tall.
  for (const n of ['Approve Sam', 'Decline Sam'])
    expect(
      Math.round((await list.getByRole('button', { name: n }).boundingBox())?.height ?? 0),
      n,
    ).toBeGreaterThanOrEqual(44);
  // Still seen after a reload: no longer shaded, and Approve there.
  await a.reload();
  await expect(list.locator('li')).toHaveCount(1);
  await expect(list.locator('li.new')).toHaveCount(0);
  await list.getByRole('button', { name: 'Approve Sam' }).click();
  await expect(said(a)).toContainText('Sam now follows you');
  // Nothing from Friends.
  await expect(app(a).locator('.empty[aria-busy]')).toHaveCount(0);
  await expect(app(a).getByText(/wants to follow you|New kudos|New comment/)).toHaveCount(0);
  // The last one answered: the focus goes to the list (a reminder sent can still be in it) or, with the list gone,
  // the page's heading; never lost (review r1).
  expect(await a.evaluate(() => !!document.activeElement?.matches('#app .navbar h1, #app .ntlists'))).toBe(true);
  // Back on Feed, no dots anywhere.
  await app(a).getByRole('button', { name: 'Back to Feed' }).click();
  await expect(bell).toHaveAccessibleName('Notifications');
  await expect(bell.locator('.tbdot')).toHaveCount(0);
  await expect(a.locator('#tabs button.t-home')).toHaveAccessibleName('Home');
  await a.context().close();
  await b.context().close();
});

test('at 320px in dark, Notifications fits and its buttons are 44px', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' });
  await ctx.addCookies([{ name: 'testuser', value: 'bellc@example.com', url: baseURL }]);
  const c = await ctx.newPage();
  await seed(c, fixturePlan());
  await c.goto('/');
  await expect(c.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await chooseHandle(c, 'bl_kim');
  await c.goto('/#feed');
  for (const name of [/^Search people/, /^Notifications/]) {
    const r = await bar(c).getByRole('button', { name }).boundingBox();
    expect([Math.round(r?.width ?? 0), Math.round(r?.height ?? 0)], String(name)).toEqual([44, 44]);
  }
  await bar(c)
    .getByRole('button', { name: /^Notifications/ })
    .click();
  // Nothing from Friends.
  await expect(app(c).locator('.empty[aria-busy]')).toHaveCount(0);
  await expect(app(c).getByText(/wants to follow you|New kudos|New comment/)).toHaveCount(0);
  // Once the page has slid in.
  await c.waitForFunction(() => document.getAnimations().length === 0);
  const wide = await c.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > 321)
      .map((e) => `${e.tagName}.${e.className}#${e.id}:${Math.round(e.getBoundingClientRect().right)}`)
      .slice(0, 8),
  );
  expect(wide).toEqual([]);
  await ctx.close();
});

// People first (Tom, 28 Dec): requests, then a post's kudos grouped in one row ("Sam and 2 others gave you kudos") and
// each comment, newest first, then the reminders sent, folded. Made-up people, as the account would list them.
test('people first: requests, then kudos grouped per post and comments, newest first; a row opens its post', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'bellk@example.com', 'Alex');
  await chooseHandle(a, 'bl_kudo');
  const now = Date.now(),
    pid = 'b'.repeat(16),
    post = { kind: 'w', d: '2026-12-14', data: { name: 'Lower A', mins: 52 } };
  await a.route('**/api/social/activity', (r) =>
    r.fulfill({
      json: {
        seen: now - 90 * 60_000,
        items: [
          { kind: 'k', handle: 'sam_k', name: 'Sam Kerr', pid, post, at: now - 60 * 60_000 },
          { kind: 'r', handle: 'pri_m', name: 'Priya M', at: now - 30 * 60_000 },
          { kind: 'c', handle: 'jo_b', name: 'Jo', pid, post, text: 'Strong work', at: now - 3 * 3_600_000 },
          { kind: 'k', handle: 'al_x', name: 'Al', pid, post, at: now - 4 * 3_600_000 },
          { kind: 'k', handle: 'lee_m', name: 'Lee', pid, post, at: now - 5 * 3_600_000 },
        ],
      },
    }),
  );
  await a.goto('/#friends/notifications');
  const req = app(a).getByRole('region', { name: 'Requests' }),
    posts = app(a).getByRole('region', { name: 'On your posts' });
  await expect(req.locator('li')).toHaveCount(1);
  await expect(req).toContainText('Priya M wants to follow you');
  await expect(posts.locator('li')).toHaveCount(2);
  await expect(posts.locator('li').nth(0)).toContainText('Sam and 2 others gave you kudos');
  await expect(posts.locator('li').nth(0)).toContainText('Finished Lower A · 1 hour ago');
  await expect(posts.locator('li').nth(1)).toContainText('Jo: “Strong work”');
  await expect(posts.locator('li').nth(1)).toContainText('Finished Lower A · 3 hours ago');
  // New since last opened: shaded (the kudos row, by its newest; the comment came before).
  await expect(posts.locator('li.new')).toHaveCount(1);
  await expect(posts.locator('li').nth(0)).toHaveClass(/new/);
  expect((await posts.locator('li').nth(0).getByRole('button').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await posts.locator('li').nth(0).getByRole('button').click();
  await expect(a).toHaveURL(new RegExp(`#friends/post/${pid}$`));
  await a.context().close();
});
