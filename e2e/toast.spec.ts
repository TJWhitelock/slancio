// Messages at the bottom on a phone and with a mouse. On a phone a tap used to count as the pointer resting on the
// message, and no tap ever ended that, so after one tap (on Undo, say) every later message stayed up for good.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { addToToday, toTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, touch: boolean): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: touch, isMobile: touch });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    // Track macros meal by meal (18 Dec): its quick protein chips make the messages here.
    await page.fill(
      'textarea[aria-label="Profile text"]',
      fixtureProfile(undefined, (c) => {
        c.settings.track.food = 'mfp';
        c.settings.macroBy = 'meal';
      }),
    );
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  await toTab(page, 'Nutrition');
  return page;
}
const shown = (page: Page) => page.locator('#toast.on');

test('on a phone, tapping Undo does not keep that message or later ones up', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toasttouch@example.com', true);
  const add = page.getByRole('button', { name: '+20 g protein' });
  await add.tap();
  await expect(shown(page)).toContainText('Added 20 g protein');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).tap();
  await expect(shown(page)).toContainText('Put back');
  // "Put back" goes on its own time (4 s), and so does the next message (7 s with Undo).
  await expect(shown(page)).toHaveCount(0, { timeout: 6000 });
  await add.tap();
  await expect(shown(page)).toContainText('Added 20 g protein');
  await expect(shown(page)).toHaveCount(0, { timeout: 9000 });
  await page.context().close();
});

test('on a phone, tapping a message closes it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toasttap@example.com', true);
  await page.getByRole('button', { name: '+20 g protein' }).tap();
  await expect(shown(page)).toContainText('Added 20 g protein');
  await page.locator('#toast span').tap();
  await expect(shown(page)).toHaveCount(0, { timeout: 1000 });
  // The protein stays added: closing the message is not Undo.
  await expect(page.getByRole('region', { name: 'Protein today' }).getByRole('heading', { level: 2 })).toHaveText(
    /^20 of /,
  );
  await page.context().close();
});

test('with a mouse, a message waits while the pointer is over it, then goes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toastmouse@example.com', false);
  await page.getByRole('button', { name: '+20 g protein' }).click();
  await expect(shown(page)).toContainText('Added 20 g protein');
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
