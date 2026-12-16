// Stage 4 (approved 13 Dec): the bell on Feed's top bar. A small box at the top right with what friends did: a follow
// request (Approve there), kudos and comments. New since it was last opened is shaded; opening it clears the dot on
// the bell, Feed and Home. Escape or a tap outside closes it. Feed itself is just the posts. Made-up people.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

async function open(browser: Browser, baseURL: string, user: string, name: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    const p = JSON.parse(fixtureProfile()) as { docs: { cfg: { data: { settings: { name: string } } } } };
    p.docs.cfg.data.settings.name = name;
    await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(p));
    await page.getByRole('button', { name: 'Import and start' }).click();
  }
  await expect(page.locator('#tabs')).toBeVisible();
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
  await expect(sheet(p).getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await sheet(p).getByRole('textbox', { name: 'Handle' }).fill(handle);
  // A named plan only shows its name (owner, 16 Dec); one with none types it here. The sheet is open (above).
  const name = sheet(p).getByLabel('Display name');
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
  // Nothing from Friends (in December the Advent door can be here too: the bell holds it, 16 Dec).
  await expect(app(a).locator('.empty[aria-busy]')).toHaveCount(0);
  await expect(app(a).getByText(/wants to follow you|New kudos|New comment/)).toHaveCount(0);
  await app(a).getByRole('button', { name: 'Back to Feed' }).click();
  await expect(a).toHaveURL(/#feed$/);
  await expect(bell).toBeFocused();
  // Sam asks to follow Alex, from Friends' search (Feed's magnifying glass: ready to type, 14 Dec).
  await b.goto('/#feed');
  await bar(b).getByRole('button', { name: 'Search people' }).click();
  const search = app(b).getByRole('searchbox', { name: 'Search by name or @handle' });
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
  const list = app(a).getByRole('list', { name: 'Notifications' });
  await expect(list.getByText('Sam wants to follow you')).toBeVisible();
  await expect(list.getByText('@bl_sam')).toBeVisible();
  // When, in words: "Just now", or a minute or two on a slow runner (the clock is real here; the release run failed on
  // "1 minute ago", 16 Dec). The words themselves are unit-tested (ago()).
  await expect(list.getByText(/^(Just now|\d+ minutes? ago)$/)).toBeVisible();
  await expect(list.locator('li.new')).toHaveCount(1);
  // Approve and Decline are 44px tall.
  for (const n of ['Approve Sam', 'Decline Sam'])
    expect(
      Math.round((await list.getByRole('button', { name: n }).boundingBox())?.height ?? 0),
      n,
    ).toBeGreaterThanOrEqual(44);
  // Still seen after a reload: no longer shaded, and Approve there.
  await a.reload();
  await expect(list.locator('li:not(:has(.ntic))')).toHaveCount(1);
  await expect(list.locator('li.new')).toHaveCount(0);
  await list.getByRole('button', { name: 'Approve Sam' }).click();
  await expect(a.locator('#toast')).toContainText('Sam now follows you');
  // Nothing from Friends (in December the Advent door can be here too: the bell holds it, 16 Dec).
  await expect(app(a).locator('.empty[aria-busy]')).toHaveCount(0);
  await expect(app(a).getByText(/wants to follow you|New kudos|New comment/)).toHaveCount(0);
  // The last one answered: the focus goes to the list (the Advent notice can still be in it, 16 Dec) or, with the list
  // gone, the page's heading; never lost (review r1).
  expect(await a.evaluate(() => !!document.activeElement?.matches('#app .navbar h1, #app .ntlist'))).toBe(true);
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
  await c.goto('/');
  await c.getByText('I was sent a profile file').click();
  await c.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await c.getByRole('button', { name: 'Import and start' }).click();
  await expect(c.locator('#tabs')).toBeVisible();
  await chooseHandle(c, 'bl_kim');
  await c.goto('/#feed');
  for (const name of [/^Search people/, /^Notifications/]) {
    const r = await bar(c).getByRole('button', { name }).boundingBox();
    expect([Math.round(r?.width ?? 0), Math.round(r?.height ?? 0)], String(name)).toEqual([44, 44]);
  }
  await bar(c)
    .getByRole('button', { name: /^Notifications/ })
    .click();
  // Nothing from Friends (in December the Advent door can be here too: the bell holds it, 16 Dec).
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
