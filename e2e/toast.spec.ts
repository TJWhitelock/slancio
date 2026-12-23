// Messages at the bottom on a phone and with a mouse. On a phone a tap used to count as the pointer resting on the
// message, and no tap ever ended that, so after one tap (on Undo, say) every later message stayed up for good.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { addToToday, lastWeek, said, toTab } from './shell.ts';

/** The phone's clock, the same on every run: last week's Wednesday, mid-morning. Timers still run, so messages go on
 *  their own time. */
const AT = lastWeek(2, 10);

async function open(browser: Browser, baseURL: string, user: string, touch: boolean): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: touch, isMobile: touch });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  // Track macros meal by meal (18 Dec): its quick protein chips make no message any more (toast plan, 22 Dec).
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.macroBy = 'meal';
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Today');
  return page;
}
const shown = (page: Page) => page.locator('#toast.on');
const row = (page: Page, name: string) => page.locator('ul.timeline li.row', { hasText: name });
/** Adds `name` to today, then removes it from its menu: "Removed", with Undo (a message that stays, toast plan). */
async function addThenRemove(page: Page, name: string, touch: boolean): Promise<void> {
  if (!(await row(page, name).count())) {
    await addToToday(page);
    await page.locator('#sheet').getByLabel('What is it').fill(name);
    await page.locator('#sheet .shead').getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.locator('#sheet')).toHaveCount(0);
  }
  const menu = row(page, name).getByRole('button', { name: /^Options for/ });
  if (touch) await menu.tap();
  else await menu.click();
  const remove = page.locator('#sheet').getByRole('button', { name: 'Remove from today' });
  if (touch) await remove.tap();
  else await remove.click();
  await expect(row(page, name)).toHaveCount(0);
  await expect(shown(page)).toContainText('Removed');
}

test('on a phone, tapping Undo does not keep that message or later ones up', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toasttouch@example.com', true);
  // A quick add is there on screen: no message, the words read out.
  await toTab(page, 'Nutrition');
  await page.getByRole('button', { name: '+20 g protein' }).tap();
  await expect(said(page)).toContainText('Added 20 g protein');
  await expect(shown(page)).toHaveCount(0);
  await toTab(page, 'Today');
  await addThenRemove(page, 'Touch test', true);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).tap();
  // Put back: the row is there again, so the message goes at once and "Put back" is read out.
  await expect(row(page, 'Touch test')).toHaveCount(1);
  await expect(shown(page)).toHaveCount(0, { timeout: 1000 });
  await expect(said(page)).toHaveText('Put back');
  // The next message goes on its own time (7 s with Undo).
  await addThenRemove(page, 'Touch test', true);
  await expect(shown(page)).toHaveCount(0, { timeout: 9000 });
  await page.context().close();
});

test('on a phone, tapping a message closes it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toasttap@example.com', true);
  await addThenRemove(page, 'Tap test', true);
  await page.locator('#toast span').tap();
  await expect(shown(page)).toHaveCount(0, { timeout: 1000 });
  // It stays removed: closing the message is not Undo.
  await expect(row(page, 'Tap test')).toHaveCount(0);
  await page.context().close();
});

test('with a mouse, a message waits while the pointer is over it, then goes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toastmouse@example.com', false);
  await addThenRemove(page, 'Mouse test', false);
  await page.locator('#toast span').hover();
  await page.waitForTimeout(8000);
  await expect(shown(page)).toHaveCount(1);
  // Let go, it gets the time it had left (about 7 s with Undo), and all of it within the 15 s cap.
  await page.mouse.move(10, 10);
  await expect(shown(page)).toHaveCount(0, { timeout: 8000 });
  await page.context().close();
});

test('Escape on a focused Undo closes only the message, not the sheet behind it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toastesc@example.com', false);
  await toTab(page, 'Today');
  await addToToday(page);
  await page.locator('#sheet').getByLabel('What is it').fill('Escape test');
  await page.locator('#sheet .shead').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page
    .locator('ul.timeline li.row', { hasText: 'Escape test' })
    .getByRole('button', { name: /^Options for/ })
    .click();
  await page.locator('#sheet').getByRole('button', { name: 'Remove from today' }).click();
  const undo = page.locator('#toast').getByRole('button', { name: 'Undo' });
  await expect(undo).toBeVisible();
  await addToToday(page);
  let found = false;
  for (let i = 0; i < 20 && !found; i++) {
    await page.keyboard.press('Tab');
    found = await undo.evaluate((b) => b === document.activeElement);
  }
  expect(found).toBe(true);
  await page.keyboard.press('Escape');
  await expect(shown(page)).toHaveCount(0);
  await expect(page.locator('#sheet').getByLabel('What is it')).toBeVisible();
  // The focus goes back into the sheet, not to the page behind it.
  expect(await page.evaluate(() => !!document.activeElement?.closest('#sheet'))).toBe(true);
  await page.context().close();
});
