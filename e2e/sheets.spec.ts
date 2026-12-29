// Redesign C: one sheet (a header with Cancel and Save, a grabber, dragged down to close, the page behind held still,
import { pickTime } from './pick.ts';
// toasts kept off its buttons), a "···" menu on Today's rows that never changes every week in one tap, the phone's own
// time box, the calendar as a step with a back chevron, ticks that draw themselves in place, and reduced motion.
import { test, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { fixturePlan, MARK, seed, who } from './fixture.ts';
import {
  said,
  addToToday,
  closeSettings,
  swapWorkout,
  toTab,
  toWorkout,
  openSettings,
  openFriendsSettings,
  goTab,
  dayOff,
  firstRun,
  switchOn,
} from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, opts: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  // Notes each buzz, so a test can see a tick asked for one.
  await ctx.addInitScript(() => {
    const w = window as unknown as { buzzes: unknown[] };
    w.buzzes = [];
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (p: unknown) => {
        w.buzzes.push(p);
        return true;
      },
    });
  });
  const page = await ctx.newPage();
  // Users named "…macros@" track macros meal by meal (18 Dec): Tick it's done shows none.
  const macros = user.includes('macros@');
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      if (!macros) return;
      c.settings.track.food = 'mfp';
      c.settings.macroBy = 'meal';
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (p: Page) => p.locator('#sheet');
/** The phone's clock fixed at 09:00 on Monday of this week, then the page loaded again: a weekday, so the test plan has
 *  study rows to tick on Today and Study whatever day the tests run (its weekend has none: final review r1 S1). */
async function onMonday(page: Page): Promise<void> {
  const n = new Date();
  await page.clock.setFixedTime(new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0));
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
}
/** Where something is once it has stopped moving (a sheet's slide-in has finished): the same place on two reads
 *  150 ms apart. A fixed wait raced the animation on a busy machine (K-int r1b #5). */
async function steadyBox(l: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  let box: { x: number; y: number; width: number; height: number } | null = null;
  await expect
    .poll(async () => {
      const a = await l.boundingBox();
      await new Promise((r) => setTimeout(r, 150));
      box = await l.boundingBox();
      return !!a && !!box && Math.abs(a.y - box.y) < 0.5 && Math.abs(a.height - box.height) < 0.5;
    })
    .toBe(true);
  if (!box) throw new Error('not shown');
  return box;
}
/** The fixture's own schedule block on Today, and its "···" button. */
const fixtureRow = (p: Page) => p.locator('ul.timeline li.row', { hasText: MARK.block }).first();
const menuOf = (p: Page) => fixtureRow(p).getByRole('button', { name: `Options for ${MARK.block}` });

test('a sheet has Cancel and Save at the top, and drags down to close from its grabber or header', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheet@example.com');
  await toTab(page, 'Today');
  await addToToday(page);
  const box = sheet(page).locator('.in');
  await expect(box).toBeVisible();
  // The header: Cancel, the title, Save (here "Add"). No stacked Cancel button at the bottom.
  const head = box.locator('.shead');
  await expect(head.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(head.getByRole('heading', { name: 'Add to your day' })).toBeVisible();
  await expect(head.getByRole('button', { name: 'Add' })).toBeVisible();
  await expect(box.getByRole('button', { name: 'Cancel' })).toHaveCount(1);
  expect(await box.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('28px');
  const grab = await box.locator('.grab').evaluate((el) => {
    const r = getComputedStyle(el, '::before');
    return [r.width, r.height];
  });
  expect(grab).toEqual(['36px', '5px']);
  // Once it has finished sliding up.
  const at = await steadyBox(box);

  // A short drag springs back.
  // Off-centre: over a full sheet, a message sits in the middle of the top.
  const gx = at.x + 40,
    gy = at.y + 6;
  await page.mouse.move(gx, gy);
  await page.mouse.down();
  await page.mouse.move(gx, gy + 40, { steps: 8 });
  // It follows the finger (on the next frame).
  await expect.poll(async () => (await box.boundingBox())?.y ?? 0).toBeGreaterThan(at.y + 30);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await box.boundingBox())?.y ?? 0)).toBe(Math.round(at.y));
  await expect(box).toBeVisible();

  // Past 30% of its height, it closes; the history entry goes with it.
  await page.mouse.move(gx, gy);
  await page.mouse.down();
  await page.mouse.move(gx, gy + at.height * 0.5, { steps: 12 });
  await page.mouse.up();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => !!(history.state as { sheet?: 1 } | null)?.sheet)).toBe(false);
  // Back to the add button that opened it (the To-do sheet took the add menu's place).
  await expect(page.getByRole('button', { name: 'Add to today' })).toBeFocused();

  // The first tap in the next sheet works. (A sheet closed by a drag once left its "this was a drag, not a tap" flag
  // set, and the next sheet swallowed its first tap: frame.tsx now clears it on every press.) Here that first tap is
  // To-do in the add menu, and it must open the To-do sheet at once.
  await page.getByRole('button', { name: 'Add to today' }).click();
  await sheet(page)
    .getByRole('button', { name: /^To-do/ })
    .click();
  await expect(sheet(page).getByLabel('What is it')).toBeVisible();

  // From the header too, and a quick flick closes it even when it is short. (Once the welcome message has gone: over
  // a full sheet it sits by the title.)
  await expect(page.locator('#toast.on')).toHaveCount(0, { timeout: 10000 });
  const t = await steadyBox(box.locator('.shead h2'));
  await page.mouse.move(t.x + 4, t.y + 4);
  await page.mouse.down();
  await page.mouse.move(t.x + 4, t.y + 64, { steps: 2 });
  await page.mouse.up();
  await expect(sheet(page)).toHaveCount(0);

  // A tap on the header's buttons still works (a few pixels of wobble is not a drag).
  await addToToday(page);
  await page.waitForTimeout(400); // let it finish sliding up
  const cancel = head.getByRole('button', { name: 'Cancel' });
  const c = await cancel.boundingBox();
  if (!c) throw new Error('no cancel');
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2 + 3);
  await page.mouse.up();
  await expect(sheet(page)).toHaveCount(0);
  await page.context().close();
});

test('the page behind a sheet stays still, and Tab stays inside the sheet', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheet@example.com');
  await toTab(page, 'Today');
  // Scrolled down the page, to where the row is (so opening its menu scrolls nothing itself): to the middle, as just
  // in view it can sit under the sticky top bar on some days, and the click would scroll to reach it (15 Dec).
  await menuOf(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const y0 = await page.evaluate(() => Math.round(window.scrollY));
  expect(y0).toBeGreaterThan(0);
  await menuOf(page).click();
  await expect(sheet(page)).toBeVisible();
  // The wheel over the dimmed page, and a script scrolling the page, both leave it where it was.
  await page.mouse.move(195, 100);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(y0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');
  // Tab and Shift+Tab go round inside the sheet.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('#sheet'))).toBe(true);
  }
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('#sheet'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  // Unlocked again, where it was.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
  expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(y0);
  await expect(menuOf(page)).toBeFocused();
  await page.context().close();
});

test('a toast while a sheet is open sits above it, never over its buttons', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheet@example.com');
  // A Friends handle, so Friends settings offers a profile picture.
  const me = await page.request.put('/api/social/me', {
    headers: {
      'Content-Type': 'application/json',
      Origin: new URL(baseURL).origin,
      'X-Slancio-Account': 'sheet@example.com',
    },
    data: { handle: 'sh_toast', name: 'Sam' },
  });
  expect(me.status()).toBe(200);
  await page.reload();
  await openFriendsSettings(page);
  await expect(sheet(page)).toBeVisible();
  await page.waitForTimeout(400);
  // A file that isn't a photo: a toast says so, and the sheet stays open.
  await sheet(page)
    .getByLabel('Choose a photo')
    .setInputFiles({ name: 'not.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  const toast = page.locator('#toast.on');
  await expect(toast).toHaveText('That photo can’t be used. Try another.');
  const tb = await toast.boundingBox(),
    top = (await sheet(page).locator('.in').boundingBox())?.y ?? 0;
  if (!tb) throw new Error('no toast');
  expect(tb.y + tb.height).toBeLessThanOrEqual(top);
  for (const b of await sheet(page).getByRole('button').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    const overlap = r.x < tb.x + tb.width && tb.x < r.x + r.width && r.y < tb.y + tb.height && tb.y < r.y + r.height;
    expect(overlap, (await b.innerText()) || 'a button').toBe(false);
  }
  await page.context().close();
});

test('"···" on a row is a short menu for today; nothing changes every week in one tap', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetmenu@example.com');
  await toTab(page, 'Today');
  const weekday = await page.evaluate(() => new Date().toLocaleDateString('en-GB', { weekday: 'long' }));
  await menuOf(page).click();
  const menu = sheet(page);
  await expect(menu.getByRole('heading', { name: MARK.block })).toBeVisible();
  const rows = menu.locator('.sbody:not([hidden]) button.row');
  // "Mark as done" too, as the hero's "···" opens this menu (L1 r1a #3).
  await expect(rows).toHaveText(['Mark as done', 'Skip today', `Edit ${weekday}s…`, 'Delete']);
  // Delete asks first, in a second step with a back chevron; going back changes nothing.
  await menu.getByRole('button', { name: 'Delete' }).click();
  await expect(menu.getByRole('heading', { name: 'Delete' })).toBeVisible();
  await expect(menu.getByRole('button', { name: `Delete from every ${weekday}` })).toBeVisible();
  await menu.getByRole('button', { name: `Back to ${MARK.block}` }).click();
  await expect(rows.first()).toHaveText('Mark as done');
  await expect(menu.getByRole('button', { name: 'Delete' })).toBeFocused();
  // "Edit Tuesdays…" opens the weekly block's editor, which saves for every week.
  await menu.getByRole('button', { name: `Edit ${weekday}s…` }).click();
  await expect(menu.getByText(`Changes every ${weekday}`)).toBeVisible();
  await expect(menu.getByLabel('Name')).toHaveValue(MARK.block);
  await menu.getByRole('button', { name: 'Cancel' }).click();
  // Skip today skips it today only.
  await menuOf(page).click();
  await menu.getByRole('button', { name: 'Skip today' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(fixtureRow(page)).toContainText('Skipped today');
  // The weekly schedule still has it (Edit is in This day, on the top bar, since 14 Dec).
  await page.getByRole('button', { name: 'This day', exact: true }).click();
  await sheet(page)
    .getByRole('button', { name: `Edit ${weekday}s…` })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit a day' })).toBeVisible();
  await expect(page.locator('#app')).toContainText(MARK.block);
  await page.context().close();
});

test('times: two wheels in a step of the sheet, saved and shown in 24-hour form', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'timein@example.com');
  await toTab(page, 'Today');
  await addToToday(page);
  await sheet(page).getByLabel('What is it').fill('Timebox check');
  await pickTime(page, 'Start', '18:30');
  await pickTime(page, 'End', '19:05');
  // The fields read the times back.
  await expect(sheet(page).getByRole('button', { name: 'Start 18:30' })).toBeVisible();
  // The keyboard: a spin button for each wheel. Up and Down move by one, Page Down by 3 hours or 15 minutes.
  await sheet(page).getByRole('button', { name: 'End 19:05' }).click();
  const hours = page.getByRole('spinbutton', { name: 'Hours', exact: true }),
    minutes = page.getByRole('spinbutton', { name: 'Minutes', exact: true });
  await hours.focus();
  await page.keyboard.press('ArrowDown');
  await expect(hours).toHaveAttribute('aria-valuetext', '20');
  await minutes.focus();
  await page.keyboard.press('PageDown');
  await expect(minutes).toHaveAttribute('aria-valuetext', '20');
  // Back without Set keeps the time as it was.
  await sheet(page).getByRole('button', { name: /^Back/ }).click();
  await expect(sheet(page).getByRole('button', { name: 'End 19:05' })).toBeVisible();
  // An optional time can be cleared from its picker.
  await sheet(page).getByRole('button', { name: 'End 19:05' }).click();
  await sheet(page).getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: 'End Not set' })).toBeVisible();
  await pickTime(page, 'End', '19:05');
  await sheet(page).locator('.shead').getByRole('button', { name: 'Add' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // In 24-hour form: the start in the time column, the end under the title.
  const row = page.locator('ul.timeline li.row', { hasText: 'Timebox check' });
  await expect(row.locator('.at')).toHaveText('18:30');
  await expect(row).toContainText('Until 19:05');
  await page.context().close();
});

test('Back from a second step goes back one step and keeps what was typed', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetstep@example.com');
  await toTab(page, 'Today');
  await addToToday(page);
  const name = sheet(page).getByLabel('What is it');
  await name.fill('Kept across steps');
  await sheet(page)
    .getByRole('button', { name: /^Type\b/ })
    .click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Type');
  // The phone's back gesture (the browser's Back) leaves the step, not the sheet.
  await page.evaluate(() => history.back());
  await expect(sheet(page).locator('.shead h2')).toHaveText('Add to your day');
  await expect(name).toHaveValue('Kept across steps');
  await expect(sheet(page).getByRole('button', { name: /^Type\b/ })).toBeFocused();
  // The step's own back chevron takes its history entry away too: the next Back closes the sheet.
  await sheet(page)
    .getByRole('button', { name: /^Type\b/ })
    .click();
  await sheet(page).getByRole('button', { name: 'Back to Add to your day' }).click();
  await expect(name).toHaveValue('Kept across steps');
  await page.waitForTimeout(300);
  await page.evaluate(() => history.back());
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Today', selected: true })).toBeVisible();
  // Picking in the step goes back too, and Back afterwards closes the sheet, not a step that has gone.
  await addToToday(page);
  await sheet(page)
    .getByRole('button', { name: /^Type\b/ })
    .click();
  await sheet(page)
    .getByRole('radio', { name: /^Study/ })
    .click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Add to your day');
  await page.waitForTimeout(300);
  await page.evaluate(() => history.back());
  await expect(sheet(page)).toHaveCount(0);
  await page.context().close();
});

test('a date opens as the calendar, a step inside its sheet (Back keeps the date), and a choice as a step', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'timein@example.com');
  await openSettings(page);
  // The plan's start is on What you track since 14 Dec.
  await page.getByRole('button', { name: /^What you track/ }).click();
  // The plan's dates are edited in the Plan sheet; the calendar is a second step inside it.
  await page.getByRole('button', { name: /^Plan, From/ }).click();
  const field = sheet(page).getByRole('button', { name: /^Plan start date\b/ });
  const was = await field.innerText();
  await field.click();
  const cal = page.getByRole('group', { name: 'Plan start date: choose a date' });
  await expect(cal).toBeVisible();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Plan start date');
  await expect(cal.locator('.calw span').first()).toHaveText('Mo');
  // Focus starts on the chosen day.
  await expect(cal.locator('.cald button[tabindex="0"]')).toBeFocused();
  // A step: its chevron goes back to the sheet without changing the date.
  await expect(sheet(page).getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Back to Plan' }).click();
  await expect(cal).toHaveCount(0);
  await expect(field).toHaveText(was);
  await expect(field).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // In a sheet, a picker is a step in place of the body: back returns to the body with the focus on its field.
  await closeSettings(page);
  await toTab(page, 'Today');
  await addToToday(page);
  const type = sheet(page).getByRole('button', { name: /^Type\b/ });
  await type.click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Type');
  await expect(sheet(page).getByLabel('What is it')).toBeHidden();
  await sheet(page).getByRole('button', { name: 'Back to Add to your day' }).click();
  await expect(sheet(page).getByLabel('What is it')).toBeVisible();
  await expect(type).toBeFocused();
  await page.context().close();
});

test('a tick fills and draws its check in place, with a short buzz', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tickfx@example.com');
  await onMonday(page);
  await toTab(page, 'Study');
  const row = page
    .locator('ul.timeline li.row:not(.done)')
    .filter({ has: page.locator('button.rowbtn') })
    .first();
  await expect(row).toBeVisible();
  const what = (await row.locator('.what').innerText()).trim();
  const li = page.locator('ul.timeline li.row', { hasText: what }).first();
  // Where the row is on the page (not in the window: tapping may scroll it into view).
  const at = () => li.evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
  const before = await at();
  const path = li.locator('.tick path');
  // It draws: the check's stroke is hidden by its dash, and comes in over 200ms after the ring fills.
  expect(await path.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe('1px');
  await li.locator('button.rowbtn').click();
  await expect(li.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'true');
  const tr = await path.evaluate((el) => [
    getComputedStyle(el).transitionDuration,
    getComputedStyle(el).transitionDelay,
  ]);
  expect(tr).toEqual(['0.2s', '0.12s']);
  await expect.poll(() => path.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe('0px');
  // The row stays where it was, and its title dims.
  expect(await at()).toBe(before);
  const [title, ink2] = await li.evaluate((el) => [
    getComputedStyle(el.querySelector('.what') as Element).color,
    getComputedStyle(document.body).getPropertyValue('--ink2'),
  ]);
  const probe = await page.evaluate((c) => {
    const s = document.createElement('span');
    s.style.color = c;
    document.body.append(s);
    const v = getComputedStyle(s).color;
    s.remove();
    return v;
  }, ink2.trim());
  await expect
    .poll(async () => li.evaluate((el) => getComputedStyle(el.querySelector('.what') as Element).color))
    .toBe(probe);
  expect(title).toBeTruthy();
  // One short buzz, once.
  expect(await page.evaluate(() => (window as unknown as { buzzes: unknown[] }).buzzes)).toEqual([10]);
  await li.locator('button.rowbtn').click(); // put it back
  await expect(li.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'false');
  await page.context().close();
});

test('motion: sheets slide up, pages push and tabs fade; reduced motion only fades, and ticks do not draw', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const reduce of [false, true]) {
    const page = await open(browser, baseURL, 'motion@example.com', {
      reducedMotion: reduce ? 'reduce' : 'no-preference',
    });
    await onMonday(page);
    const anim = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => getComputedStyle(el).animationName);
    // A tab fades in; nothing slides. A segment of the same tab is drawn at once (layout D: no flicker).
    await page.locator('#tabs button.t-health').click();
    await expect(page.locator('#app')).toHaveCSS('animation-name', 'fade');
    await toTab(page, 'Nutrition');
    await expect(page.locator('#app')).toHaveCSS('animation-name', 'none');
    // Settings and its pages push on and slide back (reduced: fade only).
    await openSettings(page);
    expect(await anim('#app')).toBe(reduce ? 'fade' : 'fwd');
    await page.getByRole('button', { name: /^Habits/ }).click();
    expect(await anim('#app')).toBe(reduce ? 'fade' : 'fwd');
    await page.getByRole('button', { name: 'Back to Settings' }).click();
    expect(await anim('#app')).toBe(reduce ? 'fade' : 'bwd');
    // The old rise on every screen change is gone.
    expect(await page.locator('#app.enter').count()).toBe(0);
    // A sheet slides up (reduced: fades), and its toast rises (reduced: fades).
    await page.getByRole('button', { name: /^Habits/ }).click();
    await page.getByRole('button', { name: '+ Add a habit' }).click();
    expect(await anim('#sheet .in')).toBe(reduce ? 'fade' : 'up');
    await page.keyboard.press('Escape');
    await closeSettings(page);
    // Ticks: drawn with motion, simply filled without.
    await toTab(page, 'Study');
    const path = page.locator('ul.timeline li.row .tick path').first();
    expect(await path.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe(reduce ? '0s' : '0s');
    const on = await page
      .locator('ul.timeline li.row .tick')
      .first()
      .evaluate((el) => {
        el.classList.add('on');
        const p = el.querySelector('path') as Element,
          d = getComputedStyle(p).transitionDuration;
        el.classList.remove('on');
        return d;
      });
    expect(on).toBe(reduce ? '0s' : '0.2s');
    // The pop bounce is gone everywhere.
    expect(
      await page.evaluate(() =>
        [...document.styleSheets].some((s) =>
          [...s.cssRules].some((r) => r instanceof CSSKeyframesRule && r.name === 'pop'),
        ),
      ),
    ).toBe(false);
    await page.context().close();
  }
});

/** Opens today's workout full screen (starting it if need be) and ticks set 1. */
async function logASet(page: Page): Promise<void> {
  await toWorkout(page);
  const set = page.getByRole('button', { name: 'Set 1 done' }).first();
  if ((await set.getAttribute('aria-pressed')) !== 'true') await set.click();
  await expect(set).toHaveAttribute('aria-pressed', 'true');
}

test('clearing a workout with sets logged asks first, and can be undone', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetgym@example.com');
  await logASet(page);
  await swapWorkout(page);
  // The choices are radios, the current one checked.
  const group = sheet(page).getByRole('radiogroup', { name: 'Choose another workout' });
  await expect(group.getByRole('radio', { checked: true })).toHaveCount(1);
  await sheet(page).getByRole('button', { name: 'No workout today' }).click();
  // A step says what goes, with a way back that changes nothing.
  await expect(sheet(page).locator('.shead h2')).toHaveText('No workout today');
  await expect(sheet(page)).toContainText('This clears the sets you logged.');
  await sheet(page).getByRole('button', { name: 'Back to Choose another workout' }).click();
  await sheet(page).getByRole('button', { name: 'No workout today' }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('No workout today');
  await sheet(page).locator('.sbody:not([hidden])').getByRole('button', { name: 'No workout today' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveCount(0);
  // Out of workout mode, back on Train.
  await expect(page.locator('#app.v-workout')).toHaveCount(0);
  // Undo puts the workout and its sets back.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await toWorkout(page);
  await expect(page.getByRole('button', { name: 'Set 1 done' }).first()).toHaveAttribute('aria-pressed', 'true');
  // With nothing logged, it goes at once (and still offers Undo).
  await page.getByRole('button', { name: 'Set 1 done' }).first().click();
  await swapWorkout(page);
  await sheet(page).getByRole('button', { name: 'No workout today' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('#toast').getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.context().close();
});

test('"Not training today" from a row menu asks first when sets are logged, and Undo puts the set back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetrest@example.com');
  // Late on Monday of this week: the test plan's 18:00 gym session is over but not finished, so it is still open.
  const n = new Date();
  await page.clock.setFixedTime(new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 23, 0));
  await page.reload();
  await logASet(page);
  await toTab(page, 'Today');
  const hero = page.locator('.todayhero');
  // The 12:00 reading block is open first: deal with it, and the gym session comes up with "Skip or change".
  await hero.getByRole('button', { name: 'Mark as done' }).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText(MARK.workout);
  await hero.getByRole('button', { name: 'Skip or change' }).click();
  await sheet(page).getByRole('button', { name: 'Not training today' }).click();
  // A step says what goes; nothing has changed yet.
  await expect(sheet(page).locator('.shead h2')).toHaveText('Not training today');
  await expect(sheet(page)).toContainText('This clears the sets you logged.');
  await sheet(page).locator('.sbody:not([hidden])').getByRole('button', { name: 'Not training today' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('Not training today');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await toWorkout(page);
  await expect(page.getByRole('button', { name: 'Set 1 done' }).first()).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});

test('switching workout with sets logged asks first; Undo puts back the weights, reps, ticks and clock', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetswap@example.com');
  await logASet(page);
  // A weight and reps of its own, so Undo has something exact to put back.
  const set1 = page.getByRole('button', { name: 'Set 1 done' }).first(),
    kg = page.getByLabel(/ set 1 weight in kg$/).first(),
    reps = page.getByLabel(/ set 1 reps$/).first();
  await set1.click();
  await kg.fill('42.5');
  await kg.press('Enter');
  await reps.fill('9');
  await reps.press('Enter');
  await set1.click();
  await expect(set1).toHaveAttribute('aria-pressed', 'true');
  // The workout's times (start, finish) for each day. The rest under way is kept beside them, but a switch ends the
  // rest, and Undo doesn't start it again.
  const clock = () =>
    page.evaluate(() => {
      const raw = Object.entries(localStorage).find(([k]) => k.endsWith('clock'))?.[1] ?? '{}';
      const all = JSON.parse(raw) as Record<string, { s?: number; e?: number }>;
      return JSON.stringify(Object.fromEntries(Object.entries(all).map(([d, t]) => [d, { s: t.s, e: t.e }])));
    });
  const was = await clock();
  expect(was).toContain('"s":');
  // A different workout asks first.
  await swapWorkout(page);
  const other = sheet(page).getByRole('radio', { checked: false }).first();
  const otherName = (await other.innerText()).trim();
  await other.click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Different workout');
  await expect(sheet(page)).toContainText('This clears the sets you logged.');
  await sheet(page).getByRole('button', { name: 'Back to Choose another workout' }).click();
  await expect(sheet(page).getByRole('radio', { name: otherName })).toHaveAttribute('aria-checked', 'false');
  await sheet(page).getByRole('radio', { name: otherName }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Different workout');
  await sheet(page).locator('.sbody:not([hidden])').getByRole('button', { name: 'Switch workout' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(kg).not.toHaveValue('42.5');
  // Undo: the same workout, the same numbers, the same tick, the same clock.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(set1).toHaveAttribute('aria-pressed', 'true');
  await expect(kg).toHaveValue('42.5');
  await expect(reps).toHaveValue('9');
  expect(await clock()).toBe(was);
  // No workout today, then Undo: the clock comes back too.
  await swapWorkout(page);
  await sheet(page).getByRole('button', { name: 'No workout today' }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('No workout today');
  await sheet(page).locator('.sbody:not([hidden])').getByRole('button', { name: 'No workout today' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await toWorkout(page);
  await expect(kg).toHaveValue('42.5');
  expect(await clock()).toBe(was);
  // With nothing logged, a different workout goes at once, and can still be undone.
  await set1.click();
  await kg.fill('');
  await kg.press('Enter');
  await swapWorkout(page);
  await sheet(page).getByRole('radio', { checked: false }).first().click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('#toast').getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.context().close();
});

test('Forward onto a closed step keeps the sheet open, and only the checked choice is in the Tab order', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetstep@example.com');
  await toTab(page, 'Today');
  await addToToday(page);
  await sheet(page).getByLabel('What is it').fill('Still here');
  await sheet(page)
    .getByRole('button', { name: /^Type\b/ })
    .click();
  await sheet(page).getByRole('button', { name: 'Back to Add to your day' }).click();
  await page.waitForTimeout(300);
  await page.evaluate(() => history.forward());
  await page.waitForTimeout(300);
  await expect(sheet(page)).toHaveCount(1);
  await expect(sheet(page).getByLabel('What is it')).toHaveValue('Still here');
  // And the next Back closes the sheet.
  await page.evaluate(() => history.back());
  await expect(sheet(page)).toHaveCount(0);
  // Choice rows: one tab stop, on the checked one (or the first).
  await dayOff(page);
  const radios = sheet(page).getByRole('radiogroup').getByRole('radio');
  const stops = () => radios.evaluateAll((els) => els.map((e) => (e as HTMLElement).tabIndex));
  const n = await radios.count();
  expect(await stops()).toEqual(Array.from({ length: n }, (_, i) => (i === 0 ? 0 : -1)));
  await radios.nth(1).click();
  await dayOff(page);
  expect(await stops()).toEqual(Array.from({ length: n }, (_, i) => (i === 1 ? 0 : -1)));
  // Arrows move the tab stop with the focus.
  await radios.nth(1).focus();
  await page.keyboard.press('ArrowDown');
  await expect(radios.nth(2)).toBeFocused();
  expect(await stops()).toEqual(Array.from({ length: n }, (_, i) => (i === 2 ? 0 : -1)));
  await page.keyboard.press('Escape');
  await page.context().close();
});

test('choices in a sheet are radios, and the arrow keys move between them', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetundo@example.com');
  await toTab(page, 'Today');
  await dayOff(page);
  const group = sheet(page).getByRole('radiogroup');
  await expect(group).toHaveAccessibleName(/^Day off on /);
  const radios = group.getByRole('radio');
  expect(await radios.count()).toBeGreaterThanOrEqual(2);
  await radios.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(radios.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(radios.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await page.context().close();
});

test('Undo can be reached and kept: Ctrl+Z, a pause while focused, and Tab from an open sheet', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetundo@example.com');
  await toTab(page, 'Today');
  const add = async (name: string): Promise<void> => {
    await addToToday(page);
    await sheet(page).getByLabel('What is it').fill(name);
    await sheet(page).locator('.shead').getByRole('button', { name: 'Add', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
  };
  const remove = async (name: string): Promise<void> => {
    await page
      .locator('ul.timeline li.row', { hasText: name })
      .getByRole('button', { name: /^Options for/ })
      .click();
    await sheet(page).getByRole('button', { name: 'Remove from today' }).click();
    await expect(page.locator('ul.timeline li.row', { hasText: name })).toHaveCount(0);
  };
  await add('Undo by keys');
  await remove('Undo by keys');
  // The shortcut, named on the button for screen readers.
  const undo = page.locator('#toast').getByRole('button', { name: 'Undo' });
  await expect(undo).toHaveAttribute('aria-keyshortcuts', 'Control+Z Meta+Z');
  await page.keyboard.press('Control+z');
  await expect(page.locator('ul.timeline li.row', { hasText: 'Undo by keys' })).toHaveCount(1);
  // A message the pointer rests on is held past its 7 s; Ctrl+Z then puts the row back, and the message goes, as the
  // row is there again: "Put back" is read out only (toast plan, 22 Dec).
  await remove('Undo by keys');
  const tb = await page.locator('#toast').boundingBox();
  if (!tb) throw new Error('no toast');
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await page.waitForTimeout(7600);
  await expect(page.locator('#toast.on')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('ul.timeline li.row', { hasText: 'Undo by keys' })).toHaveCount(1);
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await expect(said(page)).toHaveText('Put back');
  await page.mouse.move(5, 5);
  // Ctrl+Z inside a box being typed in undoes the typing, not the last change.
  await remove('Undo by keys');
  await addToToday(page);
  await sheet(page).getByLabel('What is it').fill('typing');
  await sheet(page).getByLabel('What is it').press('Control+z');
  await page.keyboard.press('Escape');
  await expect(page.locator('ul.timeline li.row', { hasText: 'Undo by keys' })).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(page.locator('ul.timeline li.row', { hasText: 'Undo by keys' })).toHaveCount(1);
  // With a sheet open over it, Tab reaches the Undo too; while it has the focus, the message stays.
  await remove('Undo by keys');
  await addToToday(page);
  let found = false;
  for (let i = 0; i < 20 && !found; i++) {
    await page.keyboard.press('Tab');
    found = await undo.evaluate((b) => b === document.activeElement);
  }
  expect(found).toBe(true);
  await page.waitForTimeout(7600);
  await expect(undo).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('ul.timeline li.row', { hasText: 'Undo by keys' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await remove('Undo by keys');
  await page.context().close();
});

test('a full sheet is full height, and a step never makes a sheet shorter', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetundo@example.com', { reducedMotion: 'reduce' });
  await toTab(page, 'Today');
  // "Add to your day" is a full sheet: up to 12px under the top, however little is in it.
  await addToToday(page);
  await expect
    .poll(async () => Math.round((await sheet(page).locator('.in').boundingBox())?.height ?? 0))
    .toBe(844 - 12);
  // The form keeps its own spacing at the top of the tall sheet: nothing stretches to fill it.
  const nameBox = await sheet(page).getByLabel('What is it').boundingBox(),
    startBox = await sheet(page).getByLabel('Start', { exact: true }).boundingBox();
  expect((startBox?.y ?? 0) - ((nameBox?.y ?? 0) + (nameBox?.height ?? 0))).toBeLessThan(60);
  await page.keyboard.press('Escape');
  // A short menu: opening its Delete step keeps (at least) its height.
  await menuOf(page).click();
  const h0 = (await sheet(page).locator('.in').boundingBox())?.height ?? 0;
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Delete');
  expect((await sheet(page).locator('.in').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(h0 - 0.5);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.context().close();
});

test('one sheet opening another does not slide in again, and every close slides away', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, who('sheetundo@example.com'));
  await toTab(page, 'Today');
  const weekday = await page.evaluate(() => new Date().toLocaleDateString('en-GB', { weekday: 'long' }));
  await menuOf(page).click();
  // Once it has slid up (its animation finished, not a fixed wait), the panel is marked.
  await sheet(page)
    .locator('.in')
    .evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
      el.setAttribute('data-was', '1');
    });
  await sheet(page)
    .getByRole('button', { name: `Edit ${weekday}s…` })
    .click();
  await expect(sheet(page).getByText(`Changes every ${weekday}`)).toBeVisible();
  // The same panel, so it does not replay its slide up.
  await expect(sheet(page).locator('.in[data-was="1"]')).toHaveCount(1);
  // Cancel: the sheet goes at once for the app (and screen readers), and a copy slides away. The copy lives for 0.2s,
  // less than a round trip to a busy browser, so the page notes each copy as it is added rather than the test looking
  // for it afterwards.
  await page.evaluate(() => {
    const w = window as unknown as { ghosts: (string | null)[][] };
    w.ghosts = [];
    new MutationObserver((list) => {
      for (const m of list)
        for (const n of m.addedNodes)
          if (n instanceof HTMLElement && n.matches('.sheet.out'))
            w.ghosts.push([
              n.getAttribute('aria-hidden'),
              getComputedStyle(n.querySelector('.in') as Element).animationName,
            ]);
    }).observe(document.body, { childList: true });
  });
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { ghosts: unknown[] }).ghosts))
    .toEqual([['true', 'down']]);
  await expect(page.locator('.sheet.out')).toHaveCount(0);
  await page.context().close();
});

test('the sheet drag: one finger only, cheap to follow, and a close that cannot hit the next sheet', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetundo@example.com');
  await toTab(page, 'Today');
  const opener = page.getByRole('button', { name: 'Add to today' });
  await addToToday(page);
  await page.waitForTimeout(400);
  const box = sheet(page).locator('.in');
  const y0 = (await box.boundingBox())?.y ?? 0;
  // Pointer events by hand, so two pointers can be told apart. `y` is from where the grabber starts.
  const fire = (type: string, id: number, y: number) =>
    page.evaluate(
      ([type, id, y, top]) => {
        const t = document.querySelector('#sheet .grab') as Element;
        t.dispatchEvent(
          new PointerEvent(type as string, {
            bubbles: true,
            pointerId: id as number,
            clientX: 40,
            clientY: (y as number) + (top as number),
            button: 0,
            isPrimary: id === 1,
          }),
        );
      },
      [type, id, y, y0] as const,
    );
  // Count reads of the sheet's height while it follows the finger.
  await page.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight') as PropertyDescriptor;
    const w = window as unknown as { reads: number };
    w.reads = 0;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        if ((this as Element).matches('#sheet .in')) w.reads++;
        return d.get?.call(this);
      },
    });
  });
  await fire('pointerdown', 1, 2);
  for (let i = 1; i <= 10; i++) await fire('pointermove', 1, 2 + i * 6);
  // A second finger lifting or cancelling does not end the first one's drag.
  await fire('pointerup', 2, 60);
  await fire('pointercancel', 2, 60);
  await fire('pointermove', 1, 92);
  // Held still a moment, so letting go is not a flick.
  await page.waitForTimeout(100);
  await fire('pointermove', 1, 92);
  await expect.poll(async () => Math.round(((await box.boundingBox())?.y ?? 0) - y0)).toBeGreaterThan(80);
  expect(await page.evaluate(() => (window as unknown as { reads: number }).reads)).toBeLessThanOrEqual(1);
  // The scrim fades with its opacity, not by repainting a colour.
  expect(await sheet(page).evaluate((el) => (el as HTMLElement).style.backgroundColor)).toBe('');
  expect(Number(await sheet(page).evaluate((el) => getComputedStyle(el, '::before').opacity))).toBeLessThan(1);
  await fire('pointerup', 1, 92);
  await expect.poll(async () => Math.round((await box.boundingBox())?.y ?? 0)).toBe(Math.round(y0));
  // Let go past the line: the sheet slides away. Closed by Escape before that ends, and opened again at once, the
  // new sheet stays open.
  await fire('pointerdown', 1, 2);
  for (let i = 1; i <= 10; i++) await fire('pointermove', 1, 2 + i * 60);
  await fire('pointerup', 1, 602);
  await page.keyboard.press('Escape');
  await opener.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await expect(sheet(page)).toHaveCount(1);
  await page.context().close();
});

test('copy: short titles and labels, with no "(optional)" or "every" sentences', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetundo@example.com');
  await toTab(page, 'Today');
  const weekday = await page.evaluate(() => new Date().toLocaleDateString('en-GB', { weekday: 'long' }));
  // Editing the weekday is in This day, on the top bar (14 Dec).
  await page.getByRole('button', { name: 'This day', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: `Edit ${weekday}s…` })).toBeVisible();
  await page.keyboard.press('Escape');
  await addToToday(page);
  await expect(sheet(page).getByLabel('Start', { exact: true })).toBeVisible();
  await expect(sheet(page)).not.toContainText('(optional)');
  await page.keyboard.press('Escape');
  // A meal's "Type what you had" (on Diet: Today is a day plan, option A, 16 Dec).
  await toTab(page, 'Nutrition');
  await page.locator('#app li.row.meal', { hasText: 'Breakfast' }).locator('button.rowbtn').first().click();
  await sheet(page).getByRole('button', { name: 'Type what you had' }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('What you had');
  // Tick it's done (18 Dec): a name only, no macros.
  await expect(sheet(page).getByRole('heading', { name: 'Macros', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Settings: the account sheets.
  await openSettings(page);
  // Sign out is on the hub; the rest are on Export and delete.
  await page.locator('#app').getByRole('button', { name: 'Sign out' }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Sign out');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Export and delete/ }).click();
  for (const [button, title] of [
    ['Delete all my data', 'Delete all data'],
    [/^Reset the plan settings/, 'Reset plan'],
  ] as const) {
    await page.locator('#app').getByRole('button', { name: button }).click();
    await expect(sheet(page).locator('.shead h2')).toHaveText(title);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.getByRole('button', { name: /^Habits/ }).click();
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  // A start picked: its size, nothing selected, and no "When will you do it?" (Tom's review, 28 Dec).
  await sheet(page).getByRole('button', { name: 'Read', exact: true }).click();
  const size = sheet(page).getByRole('group', { name: 'How long', exact: true });
  await expect(size.getByRole('button')).toHaveCount(3);
  await expect(size.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(sheet(page).getByText('When will you do it?', { exact: false })).toHaveCount(0);
  await page.context().close();
});

test('the delete step suggests skipping for a row that can be skipped; a note on Today opens nothing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetundo@example.com');
  await toTab(page, 'Today');
  // Today is a day plan (option A, 16 Dec): a note such as Wake up is read, not opened (it is changed in Your week).
  const note = page.locator('ul.timeline li.row', { hasText: 'Wake up' }).first();
  await expect(note).toBeVisible();
  await expect(note.locator('button')).toHaveCount(0);
  await menuOf(page).click();
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(sheet(page)).toContainText('skip it instead');
  await page.context().close();
});

test('chips look 36px tall and take a tap across 44px', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'sheetchipsmacros@example.com');
  // Today has no chips now (single choices are rows); a stretch from the library asks how long with chips.
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).click();
  await page.getByRole('button', { name: 'Stretches', exact: true }).click();
  await page.locator('#sheet .list button').first().click();
  const chip = page.locator('#sheet button.chip').first();
  // Into the middle of the screen: at its bottom edge the tab bar, which floats over the page, would take the taps.
  await chip.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const b = await chip.boundingBox();
  if (!b) throw new Error('no chip');
  expect(Math.round(b.height)).toBe(36);
  // 3px above and below its edge still lands on it.
  for (const y of [b.y - 3, b.y + b.height + 3])
    expect(
      await page.evaluate(
        ([x, y]) => !!document.elementFromPoint(x as number, y as number)?.closest('button.chip'),
        [b.x + b.width / 2, y],
      ),
    ).toBe(true);
  await page.context().close();
});

test('on a set-up page, each list of choices and each calendar opens in a sheet of its own', async ({
  browser,
  baseURL,
}) => {
  // Since Phase G set-up's pickers open in sheets too (they opened below their fields), so two never stack up.
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'onelist@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  // The food targets' calculator is in Nutrition's set-up card, the exam's date in Study's: both switched on after the
  // first run (whose flow sets up the areas chosen at the start, 15 Dec).
  await firstRun(page, { areas: ['Your week'] });
  await switchOn(page, ['Nutrition', 'Study']);
  const sheet = page.locator('#sheet');
  await goTab(page, 'Nutrition');
  await expect(page.getByRole('region', { name: 'Set up Nutrition' })).toBeVisible();
  // The targets come with an answer that shows them (batch E).
  await page
    .getByRole('region', { name: 'Set up Nutrition' })
    .getByRole('radiogroup', { name: 'How you log food' })
    .getByRole('radio', { name: /^Enter the day’s totals/ })
    .click();
  // Sex is asked in About you now (15 Dec), so the calculator's first list is Your day, mostly (17 Dec).
  await expect(page.getByRole('button', { name: /^Sex/ })).toHaveCount(0);
  const week = page.getByRole('button', { name: /^Your day, mostly/ });
  await week.click();
  await expect(sheet.getByRole('heading', { name: 'Your day, mostly' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(week).toBeFocused();
  await week.click();
  await expect(sheet.getByRole('radiogroup')).toHaveCount(1);
  await expect(sheet.getByRole('radiogroup', { name: 'Your day, mostly' })).toBeVisible();
  await sheet.getByRole('radio').last().click();
  await expect(sheet).toHaveCount(0);
  await goTab(page, 'Study');
  await page.getByRole('button', { name: /^Exam date/ }).click();
  await expect(sheet.getByRole('group', { name: 'Exam date: choose a date' })).toBeVisible();
  await expect(page.locator('#app').getByRole('group', { name: 'Exam date: choose a date' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Exam date/ })).toBeFocused();
  await ctx.close();
});
