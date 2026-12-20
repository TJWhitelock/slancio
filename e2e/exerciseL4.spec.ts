// Phase L4 screens on a touch phone: the split picker (days a week → the suggested split and the others, weekdays,
// Pick a programme dropping the split with Undo), "Your own" split by a real touch drag (reorder, between days, out,
// in from the library) and by its buttons (the keyboard and screen-reader way), the cardio plan (fixed sessions, the
// clash card's Make it easy / Not now, the legs switch), the legs clash card (C7: swap, a free day, Keep it) and
// ticking a session off with its time on Exercise. Made-up
// data only.
import { type Browser, type CDPSession, expect, type Locator, type Page, test } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { lastWeek, openSettings, toTab } from './shell.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number): Date {
  return lastWeek(plus, h);
}
async function open(browser: Browser, baseURL: string, user: string, at: Date, width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile(day(0, 12)));
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const toast = (p: Page): Locator => p.locator('#toast');

/** A finger put down on `from`'s middle, moved in small steps to the point `to` gives (asked again on the way, as the
 *  page may scroll under it), held a moment and lifted: a real touch drag (pointer events of type touch). While `to`
 *  says it isn't there yet (`wait`), the finger stays where it is told (near an edge, where the page scrolls). */
async function touchDrag(
  page: Page,
  from: Locator,
  to: () => Promise<{ x: number; y: number; wait?: boolean }>,
): Promise<void> {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  await from.scrollIntoViewIfNeeded();
  const b = await from.boundingBox();
  if (!b) throw new Error('nothing to drag');
  const x0 = b.x + b.width / 2,
    y0 = b.y + b.height / 2;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', x0, y0);
  let x = x0,
    y = y0;
  for (let i = 1; i <= 14; i++) {
    const t = await to();
    x += (t.x - x) / (15 - i);
    y += (t.y - y) / (15 - i);
    await touch('touchMove', x, y);
    await page.waitForTimeout(20);
  }
  // Held at the edge while the page scrolls, up to about 6 seconds.
  for (let i = 0; i < 300; i++) {
    const t = await to();
    if (!t.wait) break;
    await touch('touchMove', t.x, t.y);
    await page.waitForTimeout(20);
  }
  // Onto the target, again until it stays put (the page may still have been scrolling a frame ago).
  for (let i = 0; i < 6; i++) {
    const t = await to();
    await touch('touchMove', t.x, t.y);
    await page.waitForTimeout(80);
    const u = await to();
    if (Math.abs(u.y - t.y) < 2 && !u.wait) break;
  }
  await touch('touchEnd');
  await cdp.detach();
}
/** The top quarter of an element: dropping there puts the dragged one before it. */
async function topOf(el: Locator): Promise<{ x: number; y: number }> {
  const b = await el.boundingBox();
  if (!b) throw new Error('no target');
  return { x: b.x + b.width / 2, y: b.y + b.height * 0.25 };
}
const names = (dayCard: Locator): Promise<string[]> => dayCard.locator('li.ownex .what').allInnerTexts();

test('the split picker: days a week, the suggested split and the others, and weekdays', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'splitpick@example.com', day(2, 9));
  await toTab(page, 'Exercise');
  // Your plan: the programme row names it and the workouts a week, and opens the split picker.
  await app(page).getByRole('button', { name: 'Your programme, Your own · 3 days' }).click();
  // Your programme first, then Change programme (14 Dec).
  await app(page).getByRole('button', { name: 'Change programme' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Change programme');
  await expect(page).toHaveURL(/#exercise\/split$/);
  await expect(page.locator('#tr-pick')).toHaveText('Full body, 3 days');
  await expect(app(page).getByRole('heading', { name: 'Also for three days' })).toBeVisible();
  const days = app(page).getByRole('radiogroup', { name: 'Days a week you can train' });
  for (const [n, pick] of [
    ['2', 'Full body, 2 days'],
    ['4', 'Upper/lower, 4 days'],
    ['5', 'Upper/lower and push, pull, legs'],
    ['6', 'Push, pull, legs, 6 days'],
  ] as const) {
    await days.getByRole('radio', { name: n, exact: true }).click();
    await expect(page.locator('#tr-pick')).toHaveText(pick);
  }
  await days.getByRole('radio', { name: '3', exact: true }).click();
  await app(page).getByRole('button', { name: 'Choose Push, pull, legs, 3 days' }).click();
  // The sheet: an honest note, the usual weekdays picked, three needed.
  await expect(sheet(page).locator('.callout')).toContainText('once a week');
  for (const d of ['Mon', 'Wed', 'Fri'])
    await expect(sheet(page).getByRole('button', { name: d, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await sheet(page).getByRole('button', { name: 'Wed', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Use Push, pull, legs, 3 days' }).click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Pick three different days.');
  await sheet(page).getByRole('button', { name: 'Thu', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Use Push, pull, legs, 3 days' }).click();
  await expect(toast(page)).toContainText('Done. Your past workouts are kept.');
  // Back on Exercise: the split's sessions are the lift days now.
  await expect(app(page).getByRole('button', { name: 'Your programme, Push, pull, legs, 3 days' })).toBeVisible();
  // Its sessions are Your programme's workouts (the lift days left the tab on 14 Dec).
  await app(page).getByRole('button', { name: 'Your programme, Push, pull, legs, 3 days' }).click();
  await expect
    .poll(() => app(page).locator('section[aria-labelledby="pg-wk"] .what').allInnerTexts())
    .toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Push/),
        expect.stringMatching(/^Pull/),
        expect.stringMatching(/^Legs/),
      ]),
    );
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  // Settings → Exercise → Your programme shows it, with the days picked; Change programme opens the same picker.
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Exercise/ })
    .click();
  await app(page).getByRole('button', { name: 'Your programme, Push, pull, legs, 3 days' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Your programme');
  await expect(app(page)).toContainText('Mon, Thu, Fri');
  await app(page).getByRole('button', { name: 'Change programme' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Change programme');
  // The ready-made programmes are gone (18 Dec): the splits are the one library.
  await expect(app(page).getByRole('button', { name: 'Ready-made programmes' })).toHaveCount(0);
  await page.context().close();
});

test('“Your own” split by a real touch drag: reorder, between days, out, and in from the library', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'owndrag@example.com', day(2, 9));
  await toTab(page, 'Exercise');
  await app(page)
    .getByRole('button', { name: /^Your programme, / })
    .click();
  // Change programme's "Your own" (14 Dec: one wizard), started from the suggested split.
  await app(page).getByRole('button', { name: 'Change programme' }).click();
  await app(page).getByRole('button', { name: 'Make your own' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Your own split');
  const d1 = app(page).locator('.ownday').nth(0),
    d2 = app(page).locator('.ownday').nth(1);
  // Reorder: the second exercise dragged above the first.
  const before = await names(d1);
  await touchDrag(page, d1.locator('li.ownex').nth(1).locator('.grab'), () => topOf(d1.locator('li.ownex').nth(0)));
  await expect.poll(() => names(d1)).toEqual([before[1], before[0], ...before.slice(2)]);
  await expect(app(page).locator('[aria-live="polite"]')).toContainText(`${before[1]} moved to place 1`);
  // Between days: one that day 2 doesn't have, dropped on top of day 2's list.
  // The last of day 1 that day 2 doesn't have, with day 2's top in the middle of the screen (away from the edges,
  // where the page scrolls by itself).
  const two = await names(d2),
    mover = [...(await names(d1))].reverse().find((n) => !two.includes(n)) ?? '';
  expect(mover).not.toBe('');
  const at = (await names(d1)).indexOf(mover);
  await d2
    .locator('li.ownex')
    .nth(0)
    .evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await touchDrag(page, d1.locator('li.ownex').nth(at).locator('.grab'), () => topOf(d2.locator('li.ownex').nth(0)));
  await expect.poll(() => names(d2)).toEqual([mover, ...two]);
  expect(await names(d1)).not.toContain(mover);
  // Out: dragged onto the area that appears at the foot of the screen.
  const gone = (await names(d2))[1] ?? '';
  await touchDrag(page, d2.locator('li.ownex').nth(1).locator('.grab'), async () => ({ x: 195, y: 844 - 44 }));
  await expect.poll(() => names(d2)).not.toContain(gone);
  // In: from the library, by its handle, into day 2 (the page scrolls up by itself near the top edge).
  await app(page)
    .getByRole('button', { name: /^Exercise library/ })
    .click();
  await app(page).getByLabel('Search').fill('Face pull');
  const lib = app(page).locator('.ownlib li.ownex').first();
  await expect(lib).toContainText('Face pull');
  await touchDrag(page, lib.locator('.grab'), async () => {
    const b = await d2.locator('li.ownex').nth(0).boundingBox();
    // Off screen above: hold near the top edge so the page scrolls.
    return b && b.y > 100 ? { x: b.x + b.width / 2, y: b.y + b.height * 0.25 } : { x: 195, y: 30, wait: true };
  });
  await expect.poll(async () => (await names(d2)).includes('Face pull')).toBe(true);
  // Nothing is stored until "Use this split".
  await app(page).getByRole('button', { name: 'Use this split' }).click();
  await expect(toast(page)).toContainText('Your own split is in use');
  await page.getByRole('button', { name: 'Back to Change programme' }).click();
  await expect(app(page)).toContainText('Your own');
  await page.context().close();
});

test('“Your own” split by its buttons: move up and down, to another day, add, rename, days and weekdays', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A small phone, so every control still fits.
  const page = await open(browser, baseURL, 'ownkeys@example.com', day(2, 9), 320);
  await page.goto('/#exercise/own');
  await expect(app(page).locator('.navbar h1')).toHaveText('Your own split');
  const d1 = app(page).locator('.ownday').nth(0),
    d2 = app(page).locator('.ownday').nth(1);
  const start = await names(d1);
  // Move down, by keyboard: the focus stays on the same exercise's button.
  const down = app(page).getByRole('button', { name: `Move ${start[0]} down` });
  await down.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => names(d1)).toEqual([start[1], start[0], ...start.slice(2)]);
  await expect(down).toBeFocused();
  await expect(app(page).getByRole('button', { name: `Move ${start[1]} up` })).toBeDisabled();
  await app(page)
    .getByRole('button', { name: `Move ${start[0]} up` })
    .click();
  await expect.poll(() => names(d1)).toEqual(start);
  // Every control is at least 44px.
  for (const b of await d1.locator('li.ownex').first().getByRole('button').all()) {
    const box = await b.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  // "···": to another day.
  const two = await names(d2),
    mover = start.find((n) => !two.includes(n)) ?? '';
  await app(page)
    .getByRole('button', { name: `More for ${mover}: move to another day or take out` })
    .click();
  const day2 = (await d2.locator('h2').innerText()).trim();
  await sheet(page)
    .getByRole('button', { name: `Move to ${day2}` })
    .click();
  await expect.poll(() => names(d2)).toEqual([...two, mover]);
  // Add from the library, by tapping.
  await app(page)
    .getByRole('button', { name: `Add exercise to ${day2}` })
    .click();
  await sheet(page).getByLabel('Search').fill('Plank');
  await sheet(page)
    .getByRole('button', { name: /^Plank/ })
    .first()
    .click();
  await expect.poll(async () => (await names(d2)).at(-1)).toMatch(/Plank/);
  // A day renamed, and a new one added: empty, so it can't be used yet.
  await app(page)
    .getByRole('button', { name: /^Day options: / })
    .first()
    .click();
  await sheet(page).getByLabel('Name').fill('Glutes and back');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(d1.locator('h2')).toHaveText('Glutes and back');
  await app(page).getByRole('button', { name: 'Add a day' }).click();
  await expect(app(page).locator('.ownday')).toHaveCount(3);
  await expect(app(page).getByRole('alert')).toHaveText('Day 3 has no exercises yet.');
  await app(page).getByRole('button', { name: 'Use this split' }).click();
  await expect(app(page).getByRole('alert')).toHaveText('Day 3 has no exercises yet.');
  // Its options take it out again; then two weekdays for two days.
  await app(page).getByRole('button', { name: 'Day options: Day 3' }).click();
  await sheet(page).getByRole('button', { name: 'Remove this day' }).click();
  await expect(app(page).locator('.ownday')).toHaveCount(2);
  await app(page).getByRole('button', { name: 'Tue', exact: true }).click();
  await expect(app(page).getByRole('alert')).toHaveText('Pick 2 different days.');
  await app(page).getByRole('button', { name: 'Use this split' }).click();
  await expect(app(page).getByRole('alert')).toHaveText('Pick 2 different days.');
  await expect(toast(page)).not.toContainText('Your own split is in use');
  await app(page).getByRole('button', { name: 'Mon', exact: true }).click();
  await app(page).getByRole('button', { name: 'Use this split' }).click();
  await expect(toast(page)).toContainText('Your own split is in use');
  // Nothing wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.context().close();
});

test('the cardio plan: fixed sessions, the clash card, the legs switch, and a session ticked with its time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Saturday morning.
  const page = await open(browser, baseURL, 'cardioplan@example.com', day(5, 8));
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Cardio plan');
  await app(page).getByRole('button', { name: 'Start a cardio plan' }).click();
  await expect(app(page).locator('#cp-h')).toHaveText('3 runs a week');
  await expect(app(page)).toContainText('Ongoing · no end date');
  // Two fixed sessions: a 10 km long run on Saturday, intervals on Sunday.
  await app(page).getByRole('button', { name: 'Fixed sessions, None' }).click();
  for (const [d, kind, km] of [
    ['Saturday', 'Long', '10'],
    ['Sunday', 'Intervals', ''],
  ] as const) {
    await app(page).getByRole('button', { name: 'Add a fixed session' }).click();
    await sheet(page).getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: d }).click();
    await sheet(page).getByRole('radiogroup', { name: 'Kind of session' }).getByRole('radio', { name: kind }).click();
    if (km) await sheet(page).getByLabel('Distance in km (optional)').fill(km);
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(toast(page)).toContainText('Fixed session added');
  }
  await page.getByRole('button', { name: 'Back to Cardio plan' }).click();
  // This week: the fixed ones pinned.
  await expect(app(page).locator('.cwk')).toContainText('10 km long run');
  await expect(app(page).locator('.cwk [aria-label="Fixed"]')).toHaveCount(2);
  // The clash: Saturday and Sunday both hard. Make it easy (with Undo), then Not now.
  const title = 'Saturday and Sunday are both hard sessions';
  const card = app(page).locator('.coachcard', { hasText: title });
  await expect(card.getByRole('button', { name: new RegExp(`^Move to \\w+: ${title}$`) })).toBeVisible();
  await card.getByRole('button', { name: `Make it easy: ${title}` }).click();
  await expect(toast(page)).toContainText('Made it an easy session');
  await expect(card).toHaveCount(0);
  await expect(app(page).locator('.cwk')).toContainText('Easy run');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: `Not now: ${title}` }).click();
  await expect(card).toHaveCount(0);
  // The legs switch, from today with Undo.
  const sw = app(page).getByRole('switch', { name: 'No hard run the day before legs' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(toast(page)).toContainText('Hard runs the day before legs allowed');
  // Exercise: today's long run, ticked with one tap and its time added; This week counts it.
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  const row = app(page).locator('li.row', { hasText: '10 km long run' });
  await row
    .getByRole('button', { name: /10 km long run/ })
    .first()
    .click();
  await expect(row.getByRole('button', { name: /10 km long run/ }).first()).toHaveAttribute('aria-pressed', 'true');
  await app(page).getByRole('button', { name: 'Time and distance: 10 km long run' }).click();
  await sheet(page).getByLabel('Minutes (optional)').fill('62');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('62 min');
  // The plan started today (Saturday), so this week has only today's and tomorrow's sessions: days gone by keep theirs.
  await expect(app(page).locator('.thisweek')).toContainText(/Cardio\s*1 of 2/);
  await page.context().close();
});

test('the legs clash card (C7): swap workouts, a free day or Keep it, all equal; the long run never moves', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'legscard@example.com', day(2, 9));
  await toTab(page, 'Exercise');
  // Push, pull, legs on Mon, Wed and Fri: legs on Friday.
  await app(page).getByRole('button', { name: 'Your programme, Your own · 3 days' }).click();
  await app(page).getByRole('button', { name: 'Change programme' }).click();
  await app(page).getByRole('button', { name: 'Choose Push, pull, legs, 3 days' }).click();
  await sheet(page).getByRole('button', { name: 'Use Push, pull, legs, 3 days' }).click();
  await expect(toast(page)).toContainText('Done. Your past workouts are kept.');
  await expect(app(page).getByRole('button', { name: 'Your programme, Push, pull, legs, 3 days' })).toBeVisible();
  // A 10 km long run every Saturday.
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await app(page).getByRole('button', { name: 'Start a cardio plan' }).click();
  await app(page).getByRole('button', { name: 'Fixed sessions, None' }).click();
  await app(page).getByRole('button', { name: 'Add a fixed session' }).click();
  await sheet(page).getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Saturday' }).click();
  await sheet(page).getByRole('radiogroup', { name: 'Kind of session' }).getByRole('radio', { name: 'Long' }).click();
  await sheet(page).getByLabel('Distance in km (optional)').fill('10');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('Fixed session added');
  await page.getByRole('button', { name: 'Back to Cardio plan' }).click();
  const title = 'Legs the day before your long run';
  const card = app(page).locator('.coachcard', { hasText: title });
  await expect(card).toContainText('Friday is legs and Saturday is your 10 km long run.');
  const btns = card.getByRole('button');
  await expect(btns).toHaveText([
    'Swap workouts: legs Monday, push Wednesday, pull Friday',
    'Move Friday’s workout to Thursday',
    'Keep it',
  ]);
  await expect(card.getByRole('button', { name: /^Not now/ })).toHaveCount(0);
  await expect(card.getByRole('button', { name: /Make it easy|Move to / })).toHaveCount(0);
  // Equal: the same look and the same width, each 44px or more to tap.
  const boxes = await Promise.all((await btns.all()).map((b) => b.boundingBox()));
  const classes = await Promise.all((await btns.all()).map((b) => b.getAttribute('class')));
  expect(new Set(classes).size).toBe(1);
  expect(new Set(boxes.map((b) => Math.round(b?.width ?? 0))).size).toBe(1);
  for (const b of boxes) expect(b?.height ?? 0).toBeGreaterThanOrEqual(44);
  // Swap: the days stay, the workouts turn round; with Undo.
  await card.getByRole('button', { name: /^Swap workouts/ }).click();
  await expect(toast(page)).toContainText('Gym days changed');
  await expect(card).toHaveCount(0);
  await expect(app(page).locator('.cwk')).toContainText('10 km long run');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(card).toBeVisible();
  // Keep it: the card goes, the days as they are.
  await card.getByRole('button', { name: `Keep it: ${title}` }).click();
  await expect(toast(page)).toContainText('Kept as it is');
  await expect(card).toHaveCount(0);
  await page.context().close();
});
