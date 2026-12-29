// Yoga batch B in the browser, on a phone: a Meditate habit from the ready-made start; its menu on Today opens the
// techniques (length chips, none chosen; six techniques; "Not for me right now"); a technique shows its steps first;
// Slow breathing's counts arrive with none picked, Even first and Box fourth (2 or 5 minutes only); the cues are off;
// the practice settles in for 10 seconds, can hide its time, keeps Stop in view, paces "In" and "Out", and ends with
// "Done." and a tick the person taps. Stopping early says how long it ran, with Tick and Close; "Not for me right now"
// takes Meditate off Today and says so. A tap on the row still just ticks it. Made-up data only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { openSettings, toTab } from './shell.ts';

/** Every control on show is at least 44px tall and wide (the agreed rule), counting a chip's hit area. */
async function big(page: Page, where: string): Promise<void> {
  for (const b of await page.locator(`${where} button:visible, ${where} [role="switch"]:visible`).all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    // The hit area the button's ::after adds above and below, as drawn (L1 review: read, not assumed from the class).
    const pad = await b.evaluate((e) => {
      const a = getComputedStyle(e, '::after');
      return a.content !== 'none' && a.display !== 'none' && a.position === 'absolute'
        ? Math.max(0, -(Number.parseFloat(a.top) || 0) - (Number.parseFloat(a.bottom) || 0))
        : 0;
    });
    expect(Math.round(r.height + pad), `${await b.innerText()} height`).toBeGreaterThanOrEqual(44);
    expect(Math.round(r.width), `${await b.innerText()} width`).toBeGreaterThanOrEqual(44);
  }
}

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  // 13:00 today, not the time now: the practices run the clock on nearly 4 minutes, so a test started just before
  // midnight paused Meditate from the new day while Today still showed the old one, and its row stayed (CI, 22 Dec).
  const now = new Date();
  await page.clock.install({ time: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 13, 0, 0) });
  await seed(page, fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}

test('a Meditate habit: techniques from its menu, steps first, breathing counts, the practice, and the tick', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'meditate@example.com'),
    sheet = page.locator('#sheet');
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).tap();
  await page.getByRole('button', { name: '+ Add a habit' }).tap();
  await sheet.getByRole('button', { name: 'Meditate', exact: true }).tap();
  await expect(sheet.getByRole('heading', { name: 'Meditate' })).toBeVisible();
  // Daily, with a size to pick (Tom's review, 28 Dec): Add waits for one.
  await expect(sheet.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '2 min' }).tap();
  await sheet.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(sheet).toHaveCount(0);

  await toTab(page, 'Today');
  const menu = page.getByRole('button', { name: 'Options for Meditate' }),
    row = page.locator('li.row', { has: menu });
  // The row's own menu: the techniques, and "Not for me right now" (Q8, review).
  await menu.tap();
  await expect(sheet.getByRole('button', { name: /^Not for me right now/ })).toBeVisible();
  await sheet.getByRole('button', { name: 'Techniques', exact: true }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Meditate');
  const chips = sheet.getByRole('group', { name: 'How long' });
  for (const r of await chips.getByRole('button').all()) await expect(r).toHaveAttribute('aria-pressed', 'false');
  await expect(chips.getByRole('button')).toHaveText(['2 min', '5 min', '10 min']);
  await expect(sheet.locator('.medlist .rowb .what')).toHaveText([
    'Count the breath',
    'Slow breathing',
    'Body scan',
    'Just sit',
    'Slow walk',
    'Wind-down',
  ]);
  await expect(sheet.getByRole('button', { name: /^Not for me right now/ })).toContainText('Settings › Habits');
  await sheet.screenshot({ path: 'test-results/med-techniques.png' });

  // Slow breathing: the steps first, the counts with none picked, the cues off.
  await chips.getByRole('button', { name: '2 min' }).tap();
  await sheet.getByRole('button', { name: /^Slow breathing/ }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Slow breathing');
  await expect(sheet.locator('ol.points li')).toHaveCount(4);
  await expect(sheet).toContainText('If you feel light-headed or tingly, breathe normally.');
  const counts = sheet.getByRole('radiogroup', { name: 'Breathing count' });
  await expect(counts.getByRole('radio')).toHaveText([
    'Even: in 5, out 5',
    'Easier: in 4, out 4',
    'Longer out: in 4, out 6',
    'Box: in 3, hold 3, out 3, hold 3',
  ]);
  for (const r of await counts.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  for (const s of await sheet.getByRole('switch').all()) await expect(s).toHaveAttribute('aria-checked', 'false');
  await expect(sheet.getByRole('switch', { name: 'Soft tone at the end' })).toBeVisible();
  await expect(sheet.getByRole('switch', { name: 'Dark screen, eyes closed' })).toBeVisible();
  const len = sheet.getByRole('group', { name: 'How long' });
  await expect(len.getByRole('button', { name: '2 min' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
  // Box: 2 or 5 minutes only.
  await counts.getByRole('radio', { name: /^Box/ }).tap();
  await expect(len.getByRole('button')).toHaveText(['2 min', '5 min']);
  await expect(sheet).toContainText('Sit upright for this one.');
  await counts.getByRole('radio', { name: /^Even/ }).tap();
  await expect(len.getByRole('button')).toHaveText(['2 min', '5 min', '10 min']);
  await sheet.getByRole('switch', { name: 'Soft tone at the end' }).tap();
  await expect(sheet.getByRole('button', { name: 'Hear it' })).toBeVisible();
  await expect(sheet).toContainText('An iPhone on silent, or a locked screen, gives no tone or vibration.');
  await big(page, '#sheet .sbody');
  await sheet.getByRole('switch', { name: 'Soft tone at the end' }).tap();
  await sheet.screenshot({ path: 'test-results/med-card.png' });

  // The practice: settle in, then the pacer and the time; Stop always there; the time can be hidden.
  await sheet.getByRole('button', { name: 'Start', exact: true }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Slow breathing · 2 min');
  await expect(sheet.locator('.medword')).toHaveText(/^Settle in/);
  await expect(sheet.getByRole('button', { name: 'Stop', exact: true })).toBeFocused();
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await page.clock.runFor(11000);
  await expect(sheet.locator('.pacer')).toContainText(/In|Out/);
  await expect(sheet.locator('.medtime')).toHaveText(/^[12]:\d\d left$/);
  await expect(sheet).toContainText('If you feel light-headed or tingly, breathe normally.');
  await sheet.getByRole('button', { name: 'Hide the time' }).tap();
  await expect(sheet.locator('.medtime')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Show the time' }).tap();
  // Reduced motion: the shape stays still; the word and count carry it.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sheet.locator('.pacer .ring')).toHaveCSS('transform', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await big(page, '#sheet');
  await sheet.screenshot({ path: 'test-results/med-practice.png' });
  await sheet.getByRole('button', { name: 'Pause' }).tap();
  await expect(sheet.getByRole('button', { name: 'Carry on' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Carry on' }).tap();
  await page.clock.runFor(125000);
  await expect(sheet.locator('.medword')).toHaveText('Done.');
  await expect(sheet.getByRole('button', { name: 'Tick Meditate' })).toBeFocused();
  // The end waits for a tap: nothing is ticked yet.
  await sheet.screenshot({ path: 'test-results/med-done.png' });
  await sheet.getByRole('button', { name: 'Tick Meditate' }).tap();
  await expect(sheet).toContainText('Meditate is ticked for today.');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await expect(row).toHaveClass(/\bdone\b/);

  // A tap on the row still just ticks it (off again here).
  await row
    .getByRole('button', { name: /Meditate/ })
    .first()
    .tap();
  await expect(row).not.toHaveClass(/\bdone\b/);

  // Just sit, with the dark screen: stopped early, it says how long, with Tick and Close, and offers "Not for me right
  // now" the first time only; Close closes.
  await menu.tap();
  await sheet.getByRole('button', { name: 'Techniques', exact: true }).tap();
  await sheet.getByRole('button', { name: /^Just sit/ }).tap();
  await expect(sheet.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '5 min' }).tap();
  await sheet.getByRole('switch', { name: 'Dark screen, eyes closed' }).tap();
  await sheet.getByRole('button', { name: 'Start', exact: true }).tap();
  await expect(page.locator('.meddark')).toBeVisible();
  await page.clock.runFor(10000 + 65000);
  await expect(page.locator('.meddark .medtime')).toHaveText(/^3:5\d left$/);
  await big(page, '.meddark');
  await page.screenshot({ path: 'test-results/med-dark.png' });
  await page.locator('.meddark').getByRole('button', { name: 'Stop', exact: true }).tap();
  await expect(sheet).toContainText('Stopped at 1 minute.');
  await expect(sheet.getByRole('button', { name: 'Tick Meditate' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Tick Meditate' })).toBeFocused();
  await expect(sheet.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Not for me right now/ })).toBeVisible();
  await sheet.screenshot({ path: 'test-results/med-stopped.png' });
  await sheet.getByRole('button', { name: 'Close', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  // A second stop: no offer this time.
  await menu.tap();
  await sheet.getByRole('button', { name: 'Techniques', exact: true }).tap();
  await sheet.getByRole('button', { name: /^Count the breath/ }).tap();
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '2 min' }).tap();
  await sheet.getByRole('button', { name: 'Start', exact: true }).tap();
  await page.clock.runFor(10000 + 5000);
  await sheet.getByRole('button', { name: 'Stop', exact: true }).tap();
  await expect(sheet).toContainText('Stopped in the first minute.');
  await expect(sheet.getByRole('button', { name: /^Not for me right now/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Close', exact: true }).tap();
  // From the row's menu: paused, said in a short toast (shortened, 22 Dec).
  await menu.tap();
  await sheet.getByRole('button', { name: /^Not for me right now/ }).tap();
  await expect(page.locator('#toast')).toContainText('Meditate paused');
  await expect(sheet).toHaveCount(0);
  await page.screenshot({ path: 'test-results/med-paused-toast.png' });
  const box = await page.locator('#toast').boundingBox();
  expect(box?.height).toBeLessThan(60);
  await expect(menu).toHaveCount(0);
  await page.context().close();
});

test('Wind-down is read, then ticked: no timer, no tone; Stop during the end tone is finished', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'medwinddown@example.com'),
    sheet = page.locator('#sheet');
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).tap();
  await page.getByRole('button', { name: '+ Add a habit' }).tap();
  await sheet.getByRole('button', { name: 'Meditate', exact: true }).tap();
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '2 min' }).tap();
  await sheet.getByRole('button', { name: 'Add', exact: true }).tap();
  // The habit sheet offers the techniques too.
  await page.getByRole('button', { name: /^(Set up|Edit) Meditate/ }).tap();
  await sheet.getByRole('button', { name: 'Techniques' }).tap();
  await sheet.getByRole('button', { name: /^Wind-down/ }).tap();
  await expect(sheet.locator('ol.points li')).toHaveCount(5);
  await expect(sheet.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
  await expect(sheet.getByRole('switch')).toHaveCount(0);
  await expect(sheet.getByRole('group', { name: 'How long' })).toHaveCount(0);
  await sheet.screenshot({ path: 'test-results/med-winddown.png' });
  await sheet.getByRole('button', { name: 'Tick Meditate' }).tap();
  await expect(sheet).toContainText('Meditate is ticked for today.');

  // Stop while the end tone sounds counts as finished (review).
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await page.getByRole('button', { name: /^(Set up|Edit) Meditate/ }).tap();
  await sheet.getByRole('button', { name: 'Techniques' }).tap();
  await sheet.getByRole('button', { name: /^Count the breath/ }).tap();
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '2 min' }).tap();
  await sheet.getByRole('switch', { name: 'Soft tone at the end' }).tap();
  await sheet.getByRole('button', { name: 'Start', exact: true }).tap();
  await page.clock.runFor(10000 + 120000 + 300);
  await expect(sheet.locator('.medword')).toHaveText('Done.');
  await sheet.getByRole('button', { name: 'Stop', exact: true }).tap();
  await expect(sheet.locator('.medword')).toHaveText('Done.');
  await expect(sheet).not.toContainText('Stopped');
  await page.context().close();
});
