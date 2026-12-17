// Profile pictures (approved 13 Dec), in a real browser: chosen from a photo in Friends settings, made small and
// square on the phone with nothing but the picture sent, seen by someone who finds you, and removed. Made-up people only.
import { deflateSync } from 'node:zlib';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { openFriendsSettings, openYou } from './shell.ts';

/** Signs in as `user` (letters only, @example.com) on a phone with the test plan, its Slancio name set to `name`. */
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  name: string,
  o: { size?: { width: number; height: number }; dark?: boolean } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: o.size ?? { width: 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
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
const app = (page: Page) => page.locator('#app');
const sheet = (page: Page) => page.locator('#sheet');
const bar = (page: Page) => page.locator('#app .topbar');

/** Feed's Friends button (layout D; it was on You), then the first-time sheet: the handle (the name is already filled in). */
async function chooseHandle(page: Page, handle: string, name: string): Promise<void> {
  // Layout D (13 Dec): Friends is Home's Feed's top-bar button.
  await page.goto('/#feed');
  await bar(page)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
  await expect(sheet(page).getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await expect(sheet(page)).toContainText(`Shown as ${name}`);
  await sheet(page).getByRole('textbox', { name: 'Handle' }).fill(handle);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // Friends has no profile header since 17 Dec: its Following tab shows once the handle is saved.
  await expect(app(page).getByRole('tab', { name: 'Following', exact: true })).toBeVisible();
}
/** Feed, then Friends from its top bar (loading the lists afresh, as opening it does). */
async function toFriends(page: Page): Promise<void> {
  // Layout D (13 Dec): Friends is Home's Feed's top-bar button.
  await page.goto('/#feed');
  await bar(page)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
}
/** Friends' search (Find people's page went, 14 Dec), and a search. */
async function search(page: Page, q: string): Promise<void> {
  if (!/#friends$/.test(page.url())) {
    await toFriends(page);
    await app(page).getByRole('searchbox', { name: 'Search by name or @handle' }).click();
  }
  await expect(page).toHaveURL(/#friends$/);
  // Cleared first, so the same search again looks again.
  const box = app(page).getByRole('searchbox', { name: 'Search by name or @handle' });
  await box.fill('');
  await box.fill(q);
}
const toast = (page: Page) => page.locator('#toast');

/** A photo as a phone would have it: a PNG, wider than tall (the app takes its middle square). */
function photo(w = 400, h = 300): Buffer {
  const crc = (b: Buffer): number => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const t = Buffer.from(type),
      len = Buffer.alloc(4),
      sum = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) rows.set([(x * 255) / w, (y * 255) / h, 160], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('a profile picture: chosen from a photo, made small and square, seen by others, and removed', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'pica@example.com', 'Alex'),
    b = await open(browser, baseURL, 'picb@example.com', 'Sam');
  await chooseHandle(a, 'pic_alex', 'Alex');
  await chooseHandle(b, 'pic_sam', 'Sam');
  // Friends settings: choose a photo.
  await openFriendsSettings(a);
  await expect(sheet(a).getByRole('heading', { name: 'Profile picture' })).toBeVisible();
  const sent = a.waitForRequest((r) => r.method() === 'PUT' && new URL(r.url()).pathname === '/api/social/pic');
  await sheet(a).getByLabel('Choose a photo').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: photo() });
  const req = await sent;
  await expect(toast(a)).toContainText('Profile picture saved');
  // What went: a 192-pixel JPEG and nothing else (no EXIF or other metadata).
  const img = Buffer.from(JSON.parse(req.postData() ?? '{}').img, 'base64');
  expect([...img.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect(img.includes(Buffer.from('Exif'))).toBe(false);
  expect(img.includes(Buffer.from('ICC_PROFILE'))).toBe(false);
  expect(img.length).toBeLessThan(24_000);
  await expect(sheet(a).getByRole('button', { name: 'Remove' })).toBeVisible();
  await sheet(a).getByRole('button', { name: 'Done' }).click();
  // On Alex's own You page (Friends has no profile header since 17 Dec), and for Sam in search (not following).
  await openYou(a);
  await expect(app(a).locator('.youprof .av img')).toHaveJSProperty('complete', true);
  expect(
    await app(a)
      .locator('.youprof .av img')
      .evaluate((e) => (e as HTMLImageElement).naturalWidth),
  ).toBe(192);
  await search(b, 'pic_alex');
  const row = app(b).locator('.frrow', { hasText: '@pic_alex' });
  await expect(row.locator('.av img')).toBeVisible();
  expect(await row.locator('.av img').evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(192);
  // Removed: the letter again.
  await openFriendsSettings(a);
  await sheet(a).getByRole('button', { name: 'Remove' }).click();
  await expect(toast(a)).toContainText('Profile picture removed');
  await expect(sheet(a).getByLabel('Choose a photo')).toBeAttached();
  // By keyboard, the hidden picker shows its focus on its button.
  const pick = sheet(a).locator('.picrow label.btn');
  await expect(pick).toHaveCSS('outline-style', 'none');
  await sheet(a).getByLabel('Choose a photo').focus();
  await a.keyboard.press('Shift+Tab');
  await a.keyboard.press('Tab');
  await expect(sheet(a).getByLabel('Choose a photo')).toBeFocused();
  await expect(pick).toHaveCSS('outline-style', 'solid');
  await sheet(a).getByRole('button', { name: 'Done' }).click();
  await openYou(a);
  await expect(app(a).locator('.youprof .av img')).toHaveCount(0);
  await expect(app(a).locator('.youprof .av')).toHaveText('A');
  await a.context().close();
  await b.context().close();
});
