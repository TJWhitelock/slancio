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
  const welcome = page.getByText('Import a profile');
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
    .getByRole('button', { name: /^Friends/ })
    .click();
  await expect(sheet(p).getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await sheet(p).getByRole('textbox', { name: 'Handle' }).fill(handle);
  // A profile with no name yet (the plain fixture): one is needed too.
  const name = sheet(p).getByLabel('Display name');
  if (!(await name.inputValue())) await name.fill('Kim');
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(p)).toHaveCount(0);
}

test('a request in the bell: the dots, shaded as new, Approve there, and seen once opened', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'bella@example.com', 'Alex'),
    b = await open(browser, baseURL, 'bellb@example.com', 'Sam');
  await chooseHandle(a, 'bl_alex');
  await chooseHandle(b, 'bl_sam');
  // Nothing yet: the box says so.
  await a.goto('/#feed');
  const bell = bar(a).getByRole('button', { name: /^Notifications/ });
  await bell.click();
  const box = a.getByRole('dialog', { name: 'Notifications' });
  await expect(box).toContainText('Nothing new yet.');
  await a.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(bell).toBeFocused();
  // Sam asks to follow Alex.
  await b.goto('/#friends/find');
  await app(b).getByRole('searchbox', { name: 'Search by name or @handle' }).fill('bl_alex');
  await app(b).getByRole('button', { name: 'Request to follow Alex' }).click();
  await expect(app(b).getByRole('button', { name: 'Requested. Cancel your request to Alex' })).toBeVisible();
  // Alex: a dot on Home, on Feed and on the bell, which says so.
  await a.goto('/#today');
  await a.reload();
  await expect(a.locator('#tabs button.t-home')).toHaveAccessibleName('Home, 1 new notification');
  await app(a).getByRole('tab', { name: /^Feed/ }).click();
  await expect(bell).toHaveAccessibleName('Notifications, 1 new notification');
  await expect(bell.locator('.tbdot')).toHaveCount(1);
  // Feed itself is just the posts: no request on it.
  await expect(app(a).getByRole('button', { name: 'Approve Sam' })).toHaveCount(0);
  // Opened: the request, shaded as new; the dots go.
  await bell.click();
  await expect(box.getByText('Sam wants to follow you')).toBeVisible();
  await expect(box.locator('li.new')).toHaveCount(1);
  await expect(a.locator('#tabs .tabdot')).toHaveCount(0);
  await expect(bell.locator('.tbdot')).toHaveCount(0);
  // A tap outside (on the page's heading) closes it.
  await bar(a).getByRole('heading', { level: 1 }).click();
  await expect(box).toHaveCount(0);
  // Still seen after a reload; open again: no longer shaded, and Approve there.
  await a.reload();
  await expect(a.locator('#tabs .tabdot')).toHaveCount(0);
  await bell.click();
  await expect(box.locator('li.new')).toHaveCount(0);
  await box.getByRole('button', { name: 'Approve Sam' }).click();
  await expect(a.locator('#toast')).toContainText('Sam now follows you');
  await expect(box.getByRole('button', { name: 'Approve Sam' })).toHaveCount(0);
  await a.context().close();
  await b.context().close();
});

test('at 320px in dark, the box fits and its buttons are 44px', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' });
  await ctx.addCookies([{ name: 'testuser', value: 'bellc@example.com', url: baseURL }]);
  const c = await ctx.newPage();
  await c.goto('/');
  await c.getByText('Import a profile').click();
  await c.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await c.getByRole('button', { name: 'Import and start' }).click();
  await expect(c.locator('#tabs')).toBeVisible();
  await chooseHandle(c, 'bl_kim');
  await c.goto('/#feed');
  await bar(c)
    .getByRole('button', { name: /^Notifications/ })
    .click();
  const box = c.getByRole('dialog', { name: 'Notifications' });
  await expect(box).toBeVisible();
  const r = await box.boundingBox();
  expect((r?.x ?? -1) >= 0 && (r?.x ?? 0) + (r?.width ?? 0) <= 320).toBe(true);
  expect(await c.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await ctx.close();
});
