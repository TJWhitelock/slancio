// Redesign H, swipe on Today's schedule: a swipe right ticks a row, a swipe left shows its main actions (Skip today,
// Move…, Delete; for a workout the workout menu's own), each of which is also in the row's menu. Delete still asks
// first and has Undo; a workout starts or changes only on today; and a vertical scroll is never taken for a row's
// swipe. A row's swipe is the row's (there is no page swipe between subtabs since 28 Dec).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, MARK, seed } from './fixture.ts';
import { swipe, here } from './shell.ts';

/** This week's Monday plus `plus` days, at a time. */
function day(plus: number, h: number, m = 0): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + plus, h, m);
}
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  at: Date,
  o: { width?: number; profile?: string } = {},
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: o.width ?? 390, height: 844 }, hasTouch: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await seed(page, o.profile ?? fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (p: Page) => p.locator('#sheet');
const row = (p: Page, name: string) => p.locator('ul.timeline > li.row', { hasText: name });
const block = (p: Page) => row(p, 'Fixtureblock Reading');
const tickOf = (p: Page) => block(p).locator('button.rowbtn');
const gymRow = (p: Page) => p.locator('ul.timeline > li.row.gym');
/** The day the week strip has chosen. */
const chosen = (p: Page) => p.locator('.daynav [aria-current="true"] .dn');

test('a swipe right ticks a row (and unticks a done one); a swipe left shows its actions, and Skip today skips it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'swipetick@example.com', day(0, 11, 10));
  const was = (await chosen(page).textContent()) ?? '';
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'false');
  // Nothing extra is on the page until a row is swiped: no hidden buttons in the tab order.
  await expect(page.locator('.swa')).toHaveCount(0);
  await swipe(page, block(page), 130);
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'true');
  // The row springs back into place.
  await expect(page.locator('.swa')).toHaveCount(0);
  await swipe(page, block(page), 130);
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'false');
  // A short swipe is neither a tick nor a tap.
  await swipe(page, block(page), 30);
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'false');
  // Left: the row's actions. A routine block can be skipped or deleted (Move… is for study).
  await swipe(page, block(page), -170);
  const tray = block(page).locator('.swa');
  await expect(tray.getByRole('button', { name: 'Skip today' })).toBeVisible();
  // Still on Today: a swipe left on a row is the row's.
  await expect(here(page)).toHaveText('Today');
  await expect(tray.getByRole('button', { name: 'Delete' })).toBeVisible();
  await expect(tray.getByRole('button', { name: /^Move/ })).toHaveCount(0);
  // A tap on the row while it is open only closes it: nothing is ticked. (On the part of the row still showing: its
  // middle is under the actions.)
  await block(page).tap({ position: { x: 20, y: 20 } });
  await expect(page.locator('.swa')).toHaveCount(0);
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'false');
  // So does a tap anywhere else.
  await swipe(page, block(page), -170);
  await expect(tray.getByRole('button', { name: 'Skip today' })).toBeVisible();
  // (The top bar's edge, beside its title: the title is a button that opens the calendar since 28 Dec.)
  await page.locator('#app .topbar').tap({ position: { x: 3, y: 10 } });
  await expect(page.locator('.swa')).toHaveCount(0);
  // Skip today.
  await swipe(page, block(page), -170);
  await tray.getByRole('button', { name: 'Skip today' }).tap();
  await expect(block(page)).toContainText('Skipped today');
  // A skipped row has no swipe of its own, but it is still a row: a swipe on it stays on Today (review, 15 Dec).
  await swipe(page, block(page), -170);
  await expect(here(page)).toHaveText('Today');
  await block(page).getByRole('button', { name: 'Undo skipping Fixtureblock Reading' }).click();
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'false');
  // None of this moved the week strip or opened anything.
  await expect(chosen(page)).toHaveText(was);
  await expect(sheet(page)).toBeHidden();
  await page.context().close();
});

test('Delete from a swipe asks first, and Undo puts the block back', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'swipedel@example.com', day(0, 11, 10));
  await swipe(page, block(page), -170);
  await block(page).locator('.swa').getByRole('button', { name: 'Delete' }).tap();
  await expect(sheet(page).getByRole('heading', { name: 'Delete' })).toBeVisible();
  await expect(sheet(page)).toContainText('“Fixtureblock Reading” comes off every Monday.');
  await expect(sheet(page)).toContainText('To leave it out just today, skip it instead.');
  // Cancel keeps it.
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(block(page)).toHaveCount(1);
  // Confirmed, it goes; Undo brings it back.
  await swipe(page, block(page), -170);
  await block(page).locator('.swa').getByRole('button', { name: 'Delete' }).tap();
  await sheet(page).getByRole('button', { name: 'Delete from every Monday' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(block(page)).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(block(page)).toHaveCount(1);
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'false');
  await page.context().close();
});

test('a vertical scroll over the rows is a scroll: nothing is ticked, opened or swiped, and a swipe off the rows changes no subtab', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'swipescroll@example.com', day(0, 11, 10));
  const was = (await chosen(page).textContent()) ?? '';
  await page.evaluate(() => window.scrollTo(0, 0));
  const y0 = await page.evaluate(() => window.scrollY);
  // Straight up, and up with a little sideways drift: both scroll the page.
  await swipe(page, block(page), 0, -220);
  await swipe(page, block(page), 25, -200);
  await swipe(page, block(page), -25, -200);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(y0);
  await expect(tickOf(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.swa')).toHaveCount(0);
  await expect(sheet(page)).toBeHidden();
  await expect(here(page)).toHaveText('Today');
  await expect(block(page)).not.toContainText('Skipped');
  await expect(chosen(page)).toHaveText(was);
  // Off the rows, a sideways swipe changes no subtab (owner, 28 Dec: tabs change by a tap); on the week strip it is the
  // strip's (a week on).
  await page.evaluate(() => window.scrollTo(0, 0));
  await swipe(page, page.locator('.daynav .days'), -120);
  await expect(here(page)).toHaveText('Today');
  await expect(page.getByRole('button', { name: 'Back to today' })).toBeVisible();
  await swipe(page, page.locator('#app h1'), -120);
  await page.waitForTimeout(300);
  await expect(here(page)).toHaveText('Today');
  await page.context().close();
});

test('a workout row: a swipe left offers the workout menu’s options, a swipe right does nothing, and nothing starts on another day', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Monday morning: the 18:00 workout is still to come today.
  const page = await open(browser, baseURL, 'swipegym@example.com', day(0, 11, 10));
  // Centred, as below: with the top of Today shorter (no Check these notice, 28 Dec), the row can sit under the add
  // button or the tab bar, which take the touch.
  await gymRow(page).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  // Right: a workout is ticked off by finishing it, so nothing happens (and Train does not open).
  await swipe(page, gymRow(page), 130);
  await expect(here(page)).toHaveText('Today');
  await expect(gymRow(page).locator('.tick.on')).toHaveCount(0);
  // Left: today's workout menu.
  await swipe(page, gymRow(page), -200);
  const tray = gymRow(page).locator('.swa');
  await expect(tray.getByRole('button', { name: 'Not training today' })).toBeVisible();
  await expect(tray.getByRole('button', { name: 'Different workout today' })).toBeVisible();
  await expect(tray.getByRole('button', { name: 'Delete' })).toBeVisible();
  await tray.getByRole('button', { name: 'Different workout today' }).tap();
  await expect(sheet(page).getByRole('heading', { name: 'Choose another workout' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await swipe(page, gymRow(page), -200);
  await tray.getByRole('button', { name: 'Not training today' }).tap();
  await expect(gymRow(page)).toContainText('Not training today');
  await gymRow(page).getByRole('button', { name: 'Undo' }).click();
  await expect(gymRow(page)).not.toContainText('Not training today');
  // Wednesday, to come: no other workout to start there, only "No workout this day" and Delete.
  await page.locator('.daynav .dayb').nth(2).click();
  // Since the L6 merge this day's page is longer: scrolled only just into view, the workout row sits under the tab bar,
  // which takes the touch. Centred, the swipe lands on the row (the swipe itself is what is tested here).
  await gymRow(page).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await swipe(page, gymRow(page), -200);
  await expect(tray.getByRole('button', { name: 'No workout this day' })).toBeVisible();
  await expect(tray.getByRole('button', { name: 'Delete' })).toBeVisible();
  await expect(tray.getByRole('button', { name: /Different workout|Start/ })).toHaveCount(0);
  await page.context().close();
});

test('every swipe action is in the row menu too (the "···", a hold, the context-menu key), and Escape closes an open row', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'swipekeys@example.com', day(0, 11, 10));
  // A block that lives on Today (today's study is ticked on the Study tab: option A, 16 Dec): Skip today and Delete
  // on a swipe...
  const study = block(page);
  await swipe(page, study, -220);
  const tray = study.locator('.swa');
  for (const n of ['Skip today', 'Delete']) await expect(tray.getByRole('button', { name: n })).toBeVisible();
  await tray.getByRole('button', { name: 'Delete' }).tap();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  // The focus comes back to the row (the action's button has gone).
  await expect(study.locator('button.rowbtn')).toBeFocused();
  // ...and in its "···" menu.
  await study.getByRole('button', { name: `Options for ${MARK.block}` }).click();
  for (const n of ['Skip today', 'Delete']) await expect(sheet(page).getByRole('button', { name: n })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  // The workout row's options are in its menu, from the context-menu key.
  await gymRow(page).locator('button.rowbtn').focus();
  await page.keyboard.press('ContextMenu');
  for (const n of ['Not training today', 'Different workout today', 'Delete'])
    await expect(sheet(page).getByRole('button', { name: n })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  // An open row closes with Escape, and the focus goes to the row.
  await swipe(page, block(page), -170);
  await block(page).locator('.swa').getByRole('button', { name: 'Skip today' }).focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.swa')).toHaveCount(0);
  await expect(tickOf(page)).toBeFocused();
  await page.context().close();
});

/** The starter plan (fixturePlan's) with a note added to one day only, as the account's documents. */
function withNoteOn(d: Date): string {
  const p = JSON.parse(fixturePlan()) as { docs: { cfg: unknown } };
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const month = {
    t: 1,
    data: { [iso]: { extra: [{ id: 'nt1', label: 'Fixturenote', kind: 'note', mins: 0, s: '10:30', e: '' }] } },
  };
  return JSON.stringify({
    app: 'plan-tracker',
    v: 1,
    exported: iso,
    docs: { cfg: p.docs.cfg, [`m-${iso.slice(0, 7)}`]: month },
  });
}

test('H review: the now line shows above the first row, and the actions are out of reach until the row is open', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // 05:30, before waking: the now line is the first thing in the schedule.
  const page = await open(browser, baseURL, 'swipenow@example.com', day(0, 5, 30));
  const pill = page.locator('.timeline .nowline .nl b');
  await pill.scrollIntoViewIfNeeded();
  // Its label is drawn whole, not cut off at the top of the list (H r1 #1).
  const seen = await pill.evaluate((el) => {
    // The part of it no box around it clips away.
    const r = el.getBoundingClientRect();
    let top = r.top,
      bottom = r.bottom;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue;
      const ar = a.getBoundingClientRect();
      top = Math.max(top, ar.top);
      bottom = Math.min(bottom, ar.bottom);
    }
    return Math.round(bottom - top) >= Math.floor(r.height);
  });
  expect(seen).toBe(true);
  // Half swiped, finger still down: the actions show but can't be focused or heard yet (H r1 #5).
  const lift = await swipe(page, block(page), -60, 0, true);
  const btn = block(page).locator('.swa.end button').first();
  await expect(btn).toBeAttached();
  await btn.evaluate((el) => (el as HTMLElement).focus());
  await expect(btn).not.toBeFocused();
  await lift();
  await page.context().close();
});

test('H review: at 320px with large text a workout row still shows when open, and a note says what Remove does', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'swipenarrow@example.com', day(0, 11, 10), {
    width: 320,
    profile: withNoteOn(day(0, 11, 10)),
  });
  await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.3'));
  await swipe(page, gymRow(page), -260);
  const tray = gymRow(page).locator('.swa.end');
  await expect(tray.getByRole('button', { name: 'Not training today' })).toBeVisible();
  await page.waitForTimeout(300);
  // Some of the row shows beside the actions, and every action is on the screen, at least 44px wide (H r1 #2).
  const g = await gymRow(page).evaluate((li) => {
    const r = li.getBoundingClientRect(),
      t = li.querySelector('.swa.end')?.getBoundingClientRect(),
      bs = [...li.querySelectorAll('.swa.end button')].map((b) => b.getBoundingClientRect());
    return {
      shown: (t?.left ?? 0) - r.left,
      left: Math.min(...bs.map((b) => b.left)),
      narrow: Math.min(...bs.map((b) => b.width)),
    };
  });
  expect(g.shown).toBeGreaterThanOrEqual(40);
  expect(g.left).toBeGreaterThanOrEqual(0);
  expect(g.narrow).toBeGreaterThanOrEqual(44);
  // (The top bar's edge, beside its title: the title is a button that opens the calendar since 28 Dec.)
  await page.locator('#app .topbar').tap({ position: { x: 3, y: 10 } });
  // A note added to the day: its one action is named for what it does (H r1 #6).
  const note = row(page, 'Fixturenote');
  await swipe(page, note, -170);
  await expect(note.locator('.swa').getByRole('button', { name: 'Remove from today' })).toBeVisible();
  await page.context().close();
});

test('H review: a pen swipe that opens a row leaves it open (the click that ends it is not a tap)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'swipepen@example.com', day(0, 11, 10));
  await block(page).scrollIntoViewIfNeeded();
  const b = await block(page).boundingBox();
  if (!b) throw new Error('no row');
  const cdp = await page.context().newCDPSession(page);
  const x0 = b.x + 140,
    y = b.y + b.height / 2;
  const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, buttons: number) =>
    cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen' });
  await pen('mousePressed', x0, 1);
  for (let i = 1; i <= 12; i++) {
    await pen('mouseMoved', x0 - (170 * i) / 12, 1);
    await page.waitForTimeout(16);
  }
  await pen('mouseReleased', x0 - 170, 0);
  await page.waitForTimeout(400);
  await expect(block(page).locator('.swa').getByRole('button', { name: 'Skip today' })).toBeVisible();
  await page.context().close();
});
