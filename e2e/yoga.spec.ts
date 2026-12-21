// Yoga batch A in the browser, on a phone: a Yoga habit from the ready-made start; its menu on Today opens the routines
// (length chips, none chosen); a routine shows its whole list first, with "How to do it" for each position and
// "Anything to leave out?"; the player goes one position at a time, timed or at your own pace; finishing ticks Yoga for
// today; a tap on the row still just ticks it. Made-up data only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { openSettings, toTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.tap();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.getByRole('button', { name: 'Import and start' }).tap();
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('a Yoga habit: routines from its menu, the list first, leave-outs, the player, and the tick', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'yogaroutine@example.com'),
    sheet = page.locator('#sheet');
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).tap();
  await page.getByRole('button', { name: 'Add a habit' }).tap();
  await sheet.getByRole('radio', { name: 'Yoga' }).tap();
  await expect(sheet.getByLabel('Name')).toHaveValue('Yoga');
  await sheet.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(sheet).toHaveCount(0);

  await toTab(page, 'Today');
  await page.getByRole('button', { name: 'Routines for Yoga' }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Yoga');
  const chips = sheet.getByRole('group', { name: 'How long' });
  for (const r of await chips.getByRole('button').all()) await expect(r).toHaveAttribute('aria-pressed', 'false');
  await expect(sheet.locator('.rowb .what')).toHaveCount(7);
  await chips.getByRole('button', { name: '20 min' }).tap();
  await expect(sheet.locator('.rowb .what')).toHaveText(['Whole body']);
  await chips.getByRole('button', { name: '20 min' }).tap();
  await expect(sheet.locator('.rowb .what')).toHaveCount(7);
  await sheet.screenshot({ path: 'test-results/yoga-routines.png' });
  await sheet.getByRole('button', { name: /^On the floor/ }).tap();

  // The whole list first.
  await expect(sheet.locator('.shead h2')).toHaveText('On the floor');
  await expect(sheet).toContainText('13 positions · 10 min');
  await sheet.getByRole('button', { name: /^6\. Downward dog/ }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Downward dog');
  await expect(sheet.getByRole('img', { name: 'Downward dog: the position to hold' })).toBeVisible();
  await expect(sheet).toContainText('Where you feel it:');
  await expect(sheet.getByRole('link', { name: 'Watch a video' })).toBeVisible();
  await sheet.screenshot({ path: 'test-results/yoga-howto.png' });
  await sheet.getByRole('button', { name: 'Back to the routine' }).tap();

  // Anything to leave out? None ticked; ticking one swaps or skips, and says so.
  await sheet.getByRole('button', { name: /^Anything to leave out\?/ }).tap();
  const boxes = sheet.getByRole('checkbox');
  await expect(boxes).toHaveCount(6);
  for (const b of await boxes.all()) await expect(b).toHaveAttribute('aria-checked', 'false');
  await sheet.getByRole('checkbox', { name: 'Weight on your wrists' }).tap();
  await sheet.getByRole('button', { name: 'Back to the routine' }).tap();
  await expect(sheet).toContainText('Downward dog is left out.');
  await sheet.screenshot({ path: 'test-results/yoga-list.png' });

  // At my own pace: Next through it; finishing ticks Yoga.
  await sheet.getByRole('button', { name: 'At my own pace' }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('On the floor · 1 of 12');
  await expect(sheet.locator('.rtname')).toContainText('Sit tall');
  await expect(sheet.locator('.rtcount')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'How to do it' }).tap();
  await expect(sheet).toContainText('Where you feel it:');
  for (let i = 1; i < 12; i++) await sheet.getByRole('button', { name: 'Next' }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('On the floor · 12 of 12');
  await sheet.getByRole('button', { name: 'Finish' }).tap();
  await expect(sheet).toContainText('Yoga is ticked for today.');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  const row = page.locator('li.row', { has: page.getByRole('button', { name: 'Routines for Yoga' }) });
  await expect(row).toHaveClass(/\bdone\b/);

  // Timed: the count runs, +15 s adds to it, Pause holds it.
  await page.getByRole('button', { name: 'Routines for Yoga' }).tap();
  await sheet
    .getByRole('button', { name: /^Standing/ })
    .first()
    .tap();
  await sheet.getByRole('button', { name: 'Start', exact: true }).tap();
  await expect(sheet.locator('.rtcount')).toHaveText(/^0:(30|29)$/);
  await sheet.getByRole('button', { name: '+15 s' }).tap();
  await expect(sheet.locator('.rtcount')).toHaveText(/^0:4[3-5]$/);
  await sheet.getByRole('button', { name: 'Pause' }).tap();
  await expect(sheet.getByRole('button', { name: 'Carry on' })).toBeVisible();
  await sheet.screenshot({ path: 'test-results/yoga-player.png' });
  // The phone locked mid-position (review, 21 Dec): paused, the time as it was, Carry on on return.
  await sheet.getByRole('button', { name: 'Carry on' }).tap();
  await expect(sheet.getByRole('button', { name: 'Pause' })).toBeVisible();
  const seen = (v: 'hidden' | 'visible'): Promise<void> =>
    page.evaluate((x) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x });
      document.dispatchEvent(new Event('visibilitychange'));
    }, v);
  await seen('hidden');
  const was = await sheet.locator('.rtcount').innerText();
  await page.waitForTimeout(2500);
  await seen('visible');
  await expect(sheet.locator('.rtcount')).toHaveText(was);
  await expect(sheet.getByRole('button', { name: 'Carry on' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Stop' }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Standing');
  await sheet.getByRole('button', { name: 'Done' }).tap();

  // A tap on the row still just ticks it (off again here).
  await row.getByRole('button', { name: /Yoga/ }).first().tap();
  await expect(row).not.toHaveClass(/\bdone\b/);
  await page.context().close();
});
