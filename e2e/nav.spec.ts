// Phase B, the app shell: Back (the browser's, or the phone's back gesture) closes a sheet, then a page, then Settings,
// and never leaves the app; the address names the page, so a reload stays put; each tab keeps its scroll; Settings
// closes with Done and gives the focus back; old links still open the right tab.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { goTab, here } from './shell.ts';
import { fixtureProfile } from './fixture.ts';

async function open(browser: Browser, baseURL: string, user = 'nav@example.com'): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
const title = (p: Page, name: string) => p.getByRole('heading', { level: 1, name, exact: true });
// Layout D: where you are is the segment chosen (or You).
const current = (p: Page) => here(p);
/** You's tab and the gear in its top bar (the owner's navigation, 11 Dec: You was a layer behind an initial button). */
const youTab = (p: Page) => p.locator('#tabs').getByRole('button', { name: 'You', exact: true });
const gear = (p: Page) => p.locator('#app .topbar').getByRole('button', { name: 'Settings', exact: true });
/** Settings: the You tab, then its gear. */
async function toHub(p: Page): Promise<void> {
  await youTab(p).click();
  await expect(title(p, 'You')).toBeVisible();
  await gear(p).click();
  await expect(title(p, 'Settings')).toBeVisible();
}
/** Back, as the browser's button or Android's back gesture does it. */
const goBack = (p: Page) => p.evaluate(() => history.back());
/** How many Settings entries deep the browser's current history entry is (0 on a tab). */
const settingsDepth = (p: Page) => p.evaluate(() => (history.state as { sd?: number } | null)?.sd ?? 0);
const scrollY = (p: Page) => p.evaluate(() => Math.round(window.scrollY));

test('Back closes the sheet, then the page, then Settings, and stays in the app', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await expect(current(page)).toHaveText('Today');
  await toHub(page);
  expect(page.url()).toMatch(/#more$/);
  await page.getByRole('button', { name: /^Habits/ }).click();
  await expect(title(page, 'Habits')).toBeVisible();
  expect(page.url()).toMatch(/#more\/habits$/);
  await page.getByRole('button', { name: 'Add a habit' }).click();
  await expect(page.locator('#sheet')).toBeVisible();

  await goBack(page);
  await expect(page.locator('#sheet')).toHaveCount(0);
  await expect(title(page, 'Habits')).toBeVisible();
  expect(page.url()).toMatch(/#more\/habits$/);
  await goBack(page);
  await expect(title(page, 'Settings')).toBeVisible();
  expect(page.url()).toMatch(/#more$/);
  // Settings was opened from You: Back goes there. You is a tab since the owner's navigation (11 Dec), and switching
  // tab replaces the entry (as tab bars do), so the entry under Settings is You's.
  await goBack(page);
  await expect(title(page, 'You')).toBeVisible();
  await expect(current(page)).toContainText('You');
  expect(page.url()).toMatch(/#you$/);
  expect(page.url().startsWith(baseURL)).toBe(true);
  await goTab(page, 'Today');
  await expect(current(page)).toHaveText('Today');

  // The chevron goes back the same way, to where the page was opened from: the shopping list from Eat goes back to Eat.
  await goTab(page, 'Nutrition');
  await page.locator('#app .topbar').getByRole('button', { name: 'Shopping list' }).click();
  await expect(title(page, 'Shopping list')).toBeVisible();
  expect(page.url()).toMatch(/#diet\/shopping$/);
  await page.getByRole('button', { name: 'Back to Nutrition' }).click();
  await expect(current(page)).toHaveText('Nutrition');
  expect(page.url()).toMatch(/#diet$/);
  // Settings › Meals: the chevron goes back one page at a time, then the hub's back button closes Settings, back to You (the tab it
  // opens from since the owner's navigation, 11 Dec).
  await toHub(page);
  // Meals is under Settings › Nutrition (14 Dec).
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  await page.getByRole('button', { name: /^Meals/ }).click();
  await expect(title(page, 'Meals')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Nutrition' }).click();
  await expect(title(page, 'Nutrition')).toBeVisible();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await expect(title(page, 'Settings')).toBeVisible();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(current(page)).toContainText('You');
  // Back went back through Settings' own entries: the app is on its tab's entry again, not on a Settings one.
  await expect.poll(() => settingsDepth(page)).toBe(0);
  await page.context().close();
});

test('a reload on a Settings page stays on it, and old page names still open it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.goto('/#more/habits');
  await expect(title(page, 'Habits')).toBeVisible();
  await page.reload();
  await expect(title(page, 'Habits')).toBeVisible();
  await expect(page.locator('#tabs')).toHaveCount(0);
  // Opened from an address, there is no page behind it: the chevron goes up to Settings, and then to You.
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await expect(title(page, 'Settings')).toBeVisible();
  // And from Settings, up to You (Phase L1), a tab with the tab bar since the owner's navigation (11 Dec). (A second
  // "up" within 400ms is taken for a double tap and ignored: see the double-tap test below.)
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(title(page, 'You')).toBeVisible();
  await expect(page.locator('#tabs')).toBeVisible();
  // Habits used to be called "look".
  await page.goto('about:blank');
  await page.goto('/#more/look');
  await expect(title(page, 'Habits')).toBeVisible();
  await expect.poll(() => page.url()).toMatch(/#more\/habits$/);
  await page.context().close();
});

test('each tab keeps its scroll, and tapping the open tab goes to the top', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await expect(current(page)).toHaveText('Today');
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => scrollY(page)).toBe(600);
  await goTab(page, 'Study');
  await expect(current(page)).toHaveText('Study');
  await expect.poll(() => scrollY(page)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 200));
  await goTab(page, 'Today');
  await expect.poll(() => scrollY(page)).toBe(600);
  await goTab(page, 'Study');
  await expect.poll(() => scrollY(page)).toBe(200);
  await goTab(page, 'Today');
  await expect.poll(() => scrollY(page)).toBe(600);
  // A Settings page opened from further down Today (This day's Edit row, 14 Dec) starts at its top, and Back gives
  // Today back where it was.
  await page.evaluate(() => window.scrollTo(0, 300));
  const y = await scrollY(page);
  expect(y).toBeGreaterThan(100);
  // Tapped as a finger does (Playwright's click scrolls a sticky bar's button to its own place, the top, first).
  await page.getByRole('button', { name: 'This day', exact: true }).dispatchEvent('click');
  // Opening a sheet from the top bar leaves the page where it was.
  expect(await scrollY(page)).toBe(y);
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Edit \w+days…$/ })
    .click();
  await expect(title(page, 'Edit a day')).toBeVisible();
  await expect.poll(() => scrollY(page)).toBe(0);
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(current(page)).toHaveText('Today');
  await expect.poll(() => scrollY(page)).toBe(y);
  // The open tab again: to the top.
  await goTab(page, 'Today');
  await expect.poll(() => scrollY(page)).toBe(0);
  await expect(current(page)).toHaveText('Today');
  await page.context().close();
});

// The owner's navigation (11 Dec), deliberately changed: You is a tab (the focus stays on the tab bar, as for any tab);
// Settings is the layer, opened from You's gear, and Back or Escape close it with the focus back on the gear.
test('Settings is a layer over You: focus goes in, and Back or Escape close it with the focus back on the gear', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await youTab(page).click();
  await expect(youTab(page)).toBeFocused();
  await expect(page.locator('#tabs')).toBeVisible();
  await gear(page).click();
  await expect(title(page, 'Settings')).toBeFocused();
  // It covers the tabs: no tab bar and no tab title underneath.
  await expect(page.locator('#tabs')).toHaveCount(0);
  await expect(page.locator('.topbar')).toHaveCount(0);
  // Its one way out is the back button (Done went, 15 Dec: it did the same).
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0);
  const done = page.getByRole('button', { name: 'Back to You' });
  const box = await done.boundingBox();
  expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await done.click();
  await expect(gear(page)).toBeFocused();
  await expect(page.locator('#tabs')).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(title(page, 'Settings')).toBeFocused();
  await page.getByRole('button', { name: /^Habits/ }).click();
  await expect(title(page, 'Habits')).toBeFocused();
  // Escape with a sheet open closes only the sheet.
  await page.getByRole('button', { name: 'Add a habit' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await expect(title(page, 'Habits')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(gear(page)).toBeFocused();
  await expect(title(page, 'You')).toBeVisible();
  // And nothing of Settings is left behind in the history.
  await expect.poll(() => settingsDepth(page)).toBe(0);
  expect(page.url()).toMatch(/#you$/);
  await page.context().close();
});

test('old links open the right tab inside the app; a fresh start opens on Today', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  for (const [hash, tab, h1] of [
    ['#gym', 'Exercise', 'Health'],
    ['#train', 'Exercise', 'Health'],
    ['#food', 'Nutrition', 'Health'],
    ['#eat', 'Nutrition', 'Health'],
    ['#study', 'Study', 'Study'],
    ['#feed', 'Feed', 'Home'],
    ['#home', 'Today', 'Home'],
  ] as const) {
    // A fresh start from a tab's link opens on Today (owner, 16 Dec: a new tab offered #study every time); the same
    // link followed inside the app opens its tab.
    await page.goto('about:blank');
    await page.goto(`/${hash}`);
    await expect(current(page), hash).toHaveText('Today');
    // Today says its day (combined review, 14 Dec).
    await expect(
      page.getByRole('heading', { level: 1, name: /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/ }),
      hash,
    ).toBeVisible();
    await page.goto('/#study');
    await page.goto(`/${hash}`);
    await expect(current(page), `${hash} in the app`).toHaveText(tab);
    await expect(
      tab === 'Today'
        ? page.getByRole('heading', { level: 1, name: /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/ })
        : title(page, h1),
      `${hash} in the app`,
    ).toBeVisible();
  }
  expect(page.url()).toMatch(/#today$/);
  await page.goto('/#more');
  await expect(title(page, 'Settings')).toBeVisible();
  await page.context().close();
});

test('from a plain start at /, a page opened from Today goes back to Today, with the focus on what opened it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // As the Home Screen app opens: start_url is "/", with no hash.
  await page.goto('about:blank');
  await page.goto('/');
  await expect(current(page)).toHaveText('Today');
  // Editing the weekday is in This day, on the top bar (14 Dec): back on Today, the focus is on This day.
  const opener = page.getByRole('button', { name: 'This day', exact: true });
  await opener.click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Edit \w+days…$/ })
    .click();
  await expect(title(page, 'Edit a day')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(current(page)).toHaveText('Today');
  await expect(opener).toBeFocused();
  await page.context().close();
});

test('closing a page puts the focus back on the button that opened it, and Back after a reload goes to that tab', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await goTab(page, 'Nutrition');
  // The top bar's shortcut (13 Dec: the one way in).
  const shop = page.locator('#app .topbar').getByRole('button', { name: 'Shopping list' });
  await shop.click();
  await expect(title(page, 'Shopping list')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Nutrition' }).click();
  await expect(shop).toBeFocused();
  // Escape closes the page too, with the same focus.
  await shop.click();
  await expect(title(page, 'Shopping list')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shop).toBeFocused();
  // Settings opened over You (its only way in since 11 Dec), then reloaded: Back still goes back to You.
  await toHub(page);
  await page.reload();
  await expect(title(page, 'Settings')).toBeVisible();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(current(page)).toContainText('You');
  await page.context().close();
});

test('a double tap on the back chevron goes up one page, not two', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toHub(page);
  // Phase L2: a group page of the hub (Workouts moved under it).
  await page.getByRole('button', { name: /^Exercise/ }).click();
  await expect(title(page, 'Exercise')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Settings' }).dblclick();
  await expect(title(page, 'Settings')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(title(page, 'Settings')).toBeVisible();
  // Opened from a link, with nothing behind it in the history: the same. Your programme lives on Exercise, so its
  // chevron goes up to Exercise.
  await page.goto('about:blank');
  await page.goto('/#gym/programme');
  await expect(title(page, 'Your programme')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Exercise' }).dblclick();
  await expect(title(page, 'Health')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(title(page, 'Health')).toBeVisible();
  await expect(current(page)).toHaveText('Exercise');
  await page.context().close();
});

test('Forward does not reopen a closed sheet, and the next Back still goes back', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toHub(page);
  await page.getByRole('button', { name: /^Habits/ }).click();
  await page.getByRole('button', { name: 'Add a habit' }).click();
  await expect(page.locator('#sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => !!(history.state as { sheet?: 1 } | null)?.sheet)).toBe(false);
  await page.evaluate(() => history.forward());
  await page.waitForTimeout(300);
  await expect.poll(() => page.evaluate(() => !!(history.state as { sheet?: 1 } | null)?.sheet)).toBe(false);
  await expect(page.locator('#sheet')).toHaveCount(0);
  await goBack(page);
  await expect(title(page, 'Settings')).toBeVisible();
  await page.context().close();
});

test('focus goes back to the row that opened a page after its value changed, and to the same one of repeated buttons', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'navfocus@example.com');
  // The Habits row shows how many habits there are, so adding one changes the row's text.
  await toHub(page);
  const row = page.getByRole('button', { name: /^Habits/ });
  const before = (await row.innerText()).trim();
  await row.click();
  await expect(title(page, 'Habits')).toBeVisible();
  await page.getByRole('button', { name: 'Add a habit' }).click();
  await page.locator('#sheet').getByRole('textbox', { name: 'Name' }).fill('Stretch');
  await page.locator('#sheet').getByRole('button', { name: 'Add' }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await expect(title(page, 'Settings')).toBeVisible();
  await expect(row).not.toHaveText(before);
  await expect(row).toBeFocused();
  await page.getByRole('button', { name: 'Back to You' }).click();

  // Your programme has a row for each workout (14 Dec): back from the third goes to the third.
  await goTab(page, 'Exercise');
  await page.getByRole('button', { name: /^Your programme/ }).click();
  const edits = page.locator('#app section[aria-labelledby="pg-wk"]').getByRole('button');
  expect(await edits.count()).toBeGreaterThanOrEqual(3);
  await edits.nth(2).click();
  await expect(title(page, 'Workouts')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Your programme' }).click();
  await expect(edits.nth(2)).toBeFocused();
  await page.context().close();
});
