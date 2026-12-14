// The on-screen keyboard never covers a sheet's field or its Save (13 Dec: on Android the keyboard hid the weigh-in).
// iPhone Safari and Android Chrome lay the keyboard over the page and only the visual viewport shrinks (and may scroll
// down the page); the app fits the sheet to that. A stand-in visualViewport acts it out.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { weighToday } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, fakeKeyboard = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  if (fakeKeyboard)
    // The page keeps its height and only the visual viewport shrinks (and may start further down the page). A stand-in
    // visualViewport whose height and offset the test sets.
    await ctx.addInitScript(() => {
      const t = new EventTarget() as EventTarget & { height: number; offsetTop: number; scale: number };
      t.height = window.innerHeight;
      t.offsetTop = 0;
      t.scale = 1;
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => t });
      (window as unknown as { keyboard: (h: number, top?: number) => void }).keyboard = (h: number, top = 0) => {
        t.height = window.innerHeight - h - top;
        t.offsetTop = top;
        t.dispatchEvent(new Event('resize'));
        t.dispatchEvent(new Event('scroll'));
      };
    });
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
/** The element is wholly on screen above `bottom` (the keyboard's top). */
async function above(sel: ReturnType<Page['locator']>, bottom: number): Promise<void> {
  await expect
    .poll(async () => {
      const b = await sel.boundingBox();
      return b ? b.y >= 0 && b.y + b.height <= bottom + 0.5 : false;
    })
    .toBe(true);
}

test('the page is not resized for the keyboard, so the tabs and the + stay under it', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL ?? '', 'kbmeta@example.com');
  await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute('content', /interactive-widget/);
});

test('with the keyboard over the page, the sheet lifts above it, and comes down when it goes', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL ?? '', 'kbiphone@example.com', true);
  await weighToday(page);
  const sheet = page.locator('#sheet'),
    box = sheet.getByLabel('Weight in kg'),
    inner = sheet.locator('.in');
  await box.focus();
  await page.evaluate(() => (window as unknown as { keyboard: (h: number) => void }).keyboard(364));
  await above(box, 480);
  await above(sheet.getByRole('button', { name: 'Save' }), 480);
  await above(inner, 480);
  // The keyboard goes: the sheet sits on the bottom again.
  await page.evaluate(() => (window as unknown as { keyboard: (h: number) => void }).keyboard(0));
  await expect
    .poll(async () => Math.round(((await inner.boundingBox())?.y ?? 0) + ((await inner.boundingBox())?.height ?? 0)))
    .toBe(844);
});

test('with a big keyboard, the sheet shrinks to the room left and keeps the field in view', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL ?? '', 'kbtall@example.com', true);
  await weighToday(page);
  const sheet = page.locator('#sheet'),
    box = sheet.getByLabel('Weight in kg');
  await box.focus();
  // A big keyboard: only 300px left.
  await page.evaluate(() => (window as unknown as { keyboard: (h: number) => void }).keyboard(544));
  await above(sheet.locator('.in'), 300);
  await above(box, 300);
});

test('with the page scrolled up under the keyboard, the sheet starts where the screen does: Save stays in view', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL ?? '', 'kbscroll@example.com', true);
  await weighToday(page);
  const sheet = page.locator('#sheet'),
    box = sheet.getByLabel('Weight in kg');
  await box.focus();
  // A 364px keyboard, with the page scrolled 300px up under it: the screen shows the page from 300px to 780px (and
  // the keyboard covers its last 64px).
  await page.evaluate(() => (window as unknown as { keyboard: (h: number, top?: number) => void }).keyboard(64, 300));
  const save = sheet.getByRole('button', { name: 'Save' });
  await expect
    .poll(async () => {
      const b = await save.boundingBox();
      return b ? b.y >= 300 && b.y + b.height <= 780 : false;
    })
    .toBe(true);
  await expect
    .poll(async () => {
      const b = await box.boundingBox();
      return b ? b.y >= 300 && b.y + b.height <= 780 : false;
    })
    .toBe(true);
});

test('with the page scrolled up by the keyboard’s whole height (iPhone, often), Save and the field stay in view (review r2)', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL ?? '', 'kbwhole@example.com', true);
  await weighToday(page);
  const sheet = page.locator('#sheet'),
    box = sheet.getByLabel('Weight in kg');
  await box.focus();
  // The screen shows the page from 364px down to its bottom (844px).
  await page.evaluate(() => (window as unknown as { keyboard: (h: number, top?: number) => void }).keyboard(0, 364));
  for (const el of [sheet.getByRole('button', { name: 'Save' }), box])
    await expect
      .poll(async () => {
        const b = await el.boundingBox();
        return b ? b.y >= 364 && b.y + b.height <= 844 : false;
      })
      .toBe(true);
  // The field loses focus (the keyboard is put away): the sheet sits on the bottom of the whole screen again.
  await box.blur();
  await page.evaluate(() => (window as unknown as { keyboard: (h: number, top?: number) => void }).keyboard(0, 0));
  await expect
    .poll(async () => {
      const b = await sheet.locator('.in').boundingBox();
      return b ? Math.round(b.y + b.height) : 0;
    })
    .toBe(844);
});
