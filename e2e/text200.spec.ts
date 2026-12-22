// 200% text (owner, 22 Dec: the Recommended mockups). At 320 px with the app's largest type, and with the phone's text
// at 200% as well, a sheet's header buttons (Cancel and Save, and the trainer's long "Use Push, pull, legs, 3 days")
// keep whole words, inside the sheet, 44 px each, with nothing scrolling sideways: the action takes a line of its own
// when it no longer fits beside Cancel. A toast with only Undo puts Undo under its words when they don't fit beside it,
// and a toast over a full-height sheet sits just under the sheet's header at the toast's usual width (it was squeezed to
// 112 px at the top), also after a switch to another sheet with a taller header, and above the on-screen keyboard. At
// the usual sizes the header and a short toast are as they were. The clock is a fixed date and stands still once the
// app is open, so a toast is still up when it is measured. Each test signs in as its own made-up person.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { type CardioPlan, defaultCardio } from '../src/shared/model/cardio.ts';
import { addD, iso, wkStart } from '../src/shared/model/dates.ts';
import { chooseSplit, saveCardio } from '../src/shared/model/exerciseplan.ts';
import { buildGoal, type Goal } from '../src/shared/model/goalplan.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed } from './fixture.ts';
import { toTab } from './shell.ts';

// Screenshots go with the test results, as the other specs' do.
const SHOTS = 'test-results/text200';
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
/** The phone's clock, the same on every run: Tuesday 15 Dec 2026, 08:08. It stands still once the app is open (see
 *  `open`), so a toast stays up while it is measured rather than racing its own 7 seconds. */
const AT = new Date(2026, 11, 15, 8, 8);
/** A goal starting this week's Monday less `back` weeks, with race day 15 weeks on from its start (a Saturday). */
const goalFrom = (back: number): Goal => {
  const start = addD(wkStart(iso(AT)), -7 * back);
  return { dist: 'half', date: addD(start, 7 * 15 + 5), days: [2, 4, 6], longDay: 6, from: 60, start };
};
/** Push, pull, legs on Monday, Wednesday and Friday, a half marathon in a build week with a hard session, in dark. */
function plan(): string {
  const probe = goalFrom(0),
    i = buildGoal(probe).weeks.findIndex((w) => w.kind === 'build' && w.hard),
    g = goalFrom(Math.max(0, i));
  return fixturePlan(AT, (c) => {
    c.settings.look = 'night';
    for (const d of [0, 2, 4, 6]) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    let x = ok(chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 5], level: 'some' }, g.start));
    const cardio: CardioPlan = { ...defaultCardio(g.start), own: true, goal: g };
    x = ok(saveCardio(x, cardio, g.start));
    Object.assign(c, x);
  });
}
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  w: number,
  h: number,
  fakeKeyboard = false,
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  if (fakeKeyboard)
    // As keyboard.spec.ts: the page keeps its height and only the visual viewport shrinks. A stand-in visualViewport
    // whose height the test sets with keyboard(h).
    await ctx.addInitScript(() => {
      const t = new EventTarget() as EventTarget & { height: number; offsetTop: number; scale: number };
      t.height = window.innerHeight;
      t.offsetTop = 0;
      t.scale = 1;
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => t });
      (window as unknown as { keyboard: (h: number) => void }).keyboard = (h: number) => {
        t.height = window.innerHeight - h;
        t.dispatchEvent(new Event('resize'));
      };
    });
  const page = await ctx.newPage();
  await page.clock.install({ time: AT });
  await seed(page, plan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  // From here the clock moves only in `settle`.
  await page.clock.pauseAt(new Date(AT.getTime() + 60_000));
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const toast = (p: Page): Locator => p.locator('#toast.on');
/** Lets the page come to rest: the clock moves on 400 ms (well inside a toast's 7 s), then a moment for layout. */
async function settle(p: Page): Promise<void> {
  await p.clock.runFor(400);
  await p.waitForTimeout(150);
}
/** The app's largest type, and with `x2` the phone's text at 200% too. */
async function textSize(page: Page, x2: boolean): Promise<void> {
  await page.evaluate((big) => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = big ? '200%' : '';
  }, x2);
}
/** The page under the sheet held to the screen's width. At 200% most pages have a word too wide for 320 px (the
 *  plan's "Half marathon" heading, Today's day strip): on a phone that widens the page, and the sheet and toast with it.
 *  Those pages are a test of their own; here only the sheet and the toast count. The app sets #app's style again on
 *  each new page, so this goes after each one. */
async function clipPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const a = document.getElementById('app');
    if (a) a.style.overflowX = 'clip';
  });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBe(0);
}
/** The words of each element that break over two lines, and controls clipped, outside `box` or under 44 px. */
async function problems(page: Page, sel: string, box: string): Promise<string[]> {
  return page.evaluate(
    ({ sel, box }) => {
      const out: string[] = [];
      const b = document.querySelector(box)?.getBoundingClientRect();
      if (!b) return [`no ${box}`];
      for (const e of document.querySelectorAll<HTMLElement>(sel)) {
        const r = e.getBoundingClientRect();
        if (!r.width) continue;
        const name = e.textContent ?? '';
        if (r.left < b.left - 0.5 || r.right > b.right + 0.5) out.push(`${name}: outside ${box}`);
        // The screen's width: on a phone, something too wide makes the page (and innerWidth) wider than the screen.
        if (r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5) out.push(`${name}: off the screen`);
        if (e.scrollWidth > e.clientWidth + 0.5) out.push(`${name}: clipped`);
        if (e.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) out.push(`${name}: under 44px`);
        // Each word on one line.
        const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const s = t.textContent ?? '';
          for (const m of s.matchAll(/\S+/g)) {
            const rg = document.createRange();
            rg.setStart(t, m.index);
            rg.setEnd(t, m.index + m[0].length);
            const lines = new Set([...rg.getClientRects()].map((q) => Math.round(q.top)));
            if (lines.size > 1) out.push(`${name}: "${m[0]}" split over lines`);
          }
        }
      }
      return out;
    },
    { sel, box },
  );
}
/** Nothing on the page or in the sheet scrolls sideways. */
async function sideways(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const over = (e: Element | null): number => (e ? e.scrollWidth - e.clientWidth : 0);
    return [
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      over(document.querySelector('#sheet .spage')),
      over(document.querySelector('#sheet .shead')),
    ].map((n) => Math.max(0, n));
  });
}
/** The header's buttons don't overlap each other. */
async function overlaps(page: Page, sel: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const rs = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    for (const [i, a] of rs.entries())
      for (const b of rs.slice(i + 1))
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)
          return true;
    return false;
  }, sel);
}
/** Where the toast is, beside the open sheet's header and its buttons. */
async function placeOf(page: Page): Promise<{
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
  head: number;
  headHeight: number;
  keys: number;
  over: boolean;
  screen: number;
}> {
  const place = await page.evaluate(() => {
    const t = document.querySelector('#toast.on')?.getBoundingClientRect(),
      h = document.querySelector('#sheet .shead')?.getBoundingClientRect(),
      keys = [...document.querySelectorAll('#sheet .shead button')].map((e) => e.getBoundingClientRect());
    if (!t || !h) return null;
    return {
      top: t.top,
      bottom: t.bottom,
      left: t.left,
      width: t.width,
      height: t.height,
      head: h.bottom,
      headHeight: h.height,
      keys: Math.max(...keys.map((r) => r.bottom)),
      over: keys.some((r) => r.left < t.right && t.left < r.right && r.top < t.bottom && t.top < r.bottom),
      screen: document.documentElement.clientHeight,
    };
  });
  if (!place) throw new Error('no toast or header');
  return place;
}
/** Workouts (#gym/workouts): the exercise with the longest name opens Edit exercise, a full-height sheet. Its name. */
async function exerciseSheet(page: Page): Promise<string> {
  await page.evaluate(() => {
    location.hash = '#gym/workouts';
  });
  await expect(app(page).locator('.navbar h1')).toHaveText('Workouts');
  const rows = app(page).locator('section[aria-labelledby="wx-h"] .rows button.rowbtn');
  await expect(rows.first()).toBeVisible();
  const names = await rows.evaluateAll((bs) => bs.map((b) => b.querySelector('.lbl > span')?.textContent ?? ''));
  const longest = names.reduce((a, b) => (b.length > a.length ? b : a), '');
  // Away from the toast at the foot of the screen.
  const row = rows.nth(names.indexOf(longest));
  await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await row.click();
  await expect(sheet(page).locator('#sheet-title')).toHaveText('Edit exercise');
  return longest;
}
async function cardioPage(page: Page): Promise<void> {
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Cardio plan');
}
/** The trainer's split chooser, and Push, pull, legs, 3 days' full-height sheet. */
async function trainerSheet(page: Page): Promise<void> {
  await page.evaluate(() => {
    location.hash = '#gym/trainer';
  });
  // At 200% the button and a toast still up (the clock stands still) can each take half the screen, so a tap could land
  // on the toast: the button is pressed from the keyboard's side, as "How to do it" is below.
  await app(page)
    .getByRole('button', { name: 'Choose Push, pull, legs, 3 days' })
    .evaluate((b: HTMLElement) => b.click());
  await expect(sheet(page).getByRole('button', { name: 'Use Push, pull, legs, 3 days' })).toBeVisible();
  await clipPage(page);
}

for (const x2 of [false, true])
  test(`at 320px with the largest type${x2 ? ' and 200% text' : ''}: the header's buttons and Undo fit`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const k = x2 ? '200' : 'large',
      page = await open(browser, baseURL, x2 ? 'textdoublea@example.com' : 'textlargea@example.com', 320, 640);
    // The text grows once on the plan page (the tab bar at 200% is a test of its own).
    await cardioPage(page);
    await textSize(page, x2);
    await clipPage(page);
    // Lighter this week: a toast with only Undo.
    await app(page).getByRole('button', { name: 'Make this week lighter' }).tap();
    await expect(toast(page)).toContainText('Lighter this week');
    await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeVisible();
    expect.soft(await problems(page, '#toast.on > *', '#toast.on'), `${k} toast on the page`).toEqual([]);
    expect.soft(await problems(page, '#toast.on', 'body'), `${k} toast on the page`).toEqual([]);
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${k}-01-toast.png` });
    // Train for something: Cancel and Save, the toast still up over the sheet.
    await app(page).getByRole('button', { name: 'Change the plan' }).tap();
    await expect(sheet(page).locator('#sheet-title')).toHaveText('Train for something');
    await settle(page);
    expect.soft(await problems(page, '#sheet .shead .hb', '#sheet .in'), `${k} goal sheet header`).toEqual([]);
    expect.soft(await overlaps(page, '#sheet .shead .hb'), `${k} goal sheet buttons overlap`).toBe(false);
    expect.soft(await sideways(page), `${k} goal sheet sideways`).toEqual([0, 0, 0]);
    // The clock stands still, so the toast is still up: it must be, or the checks below would check nothing.
    await expect(toast(page)).toContainText('Lighter this week');
    expect.soft(await problems(page, '#toast.on > *', '#toast.on'), `${k} toast over the sheet`).toEqual([]);
    expect.soft(await problems(page, '#toast.on', 'body'), `${k} toast over the sheet`).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/${k}-02-goal-sheet.png` });
    await sheet(page).getByRole('button', { name: 'Cancel' }).tap();
    await expect(sheet(page)).toHaveCount(0);
    // The trainer's sheet: full height, with a long action.
    await trainerSheet(page);
    await settle(page);
    expect.soft(await problems(page, '#sheet .shead .hb', '#sheet .in'), `${k} trainer header`).toEqual([]);
    expect.soft(await overlaps(page, '#sheet .shead .hb'), `${k} trainer buttons overlap`).toBe(false);
    expect.soft(await sideways(page), `${k} trainer sideways`).toEqual([0, 0, 0]);
    await page.screenshot({ path: `${SHOTS}/${k}-03-trainer.png` });
    // Use it (a toast with Undo), then open it again while the toast is up: the toast sits under the sheet's header,
    // at its usual width, clear of the header's buttons.
    await sheet(page).getByRole('button', { name: 'Use Push, pull, legs, 3 days' }).tap();
    await expect(toast(page)).toContainText('Done. Your past workouts are kept.');
    await trainerSheet(page);
    await settle(page);
    await expect(toast(page)).toContainText('Done. Your past workouts are kept.');
    expect.soft(await problems(page, '#toast.on > *', '#toast.on'), `${k} toast over a full sheet`).toEqual([]);
    expect.soft(await problems(page, '#toast.on', 'body'), `${k} toast over a full sheet`).toEqual([]);
    const place = await placeOf(page);
    // Under the header, or (at 200%, with the trainer's header taller than the room under it) over its title, never
    // over its buttons, and on the screen.
    expect.soft(place.over, `${k} toast over the header's buttons`).toBe(false);
    expect.soft(place.top, `${k} toast under the header's buttons`).toBeGreaterThanOrEqual(place.keys);
    if (!x2) expect.soft(place.top, `${k} toast under the header`).toBeGreaterThanOrEqual(place.head);
    expect.soft(place.bottom, `${k} toast on the screen`).toBeLessThanOrEqual(place.screen);
    expect.soft(Math.round(place.width), `${k} toast at its usual width`).toBeGreaterThan(320 * 0.6);
    await page.screenshot({ path: `${SHOTS}/${k}-04-toast-full-sheet.png` });
    await page.context().close();
  });

test('at the usual text size the header stays one row and a short toast one line, as before', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const boxes: Record<string, unknown> = {};
  for (const [w, h, user] of [
    [390, 844, 'textusuala@example.com'],
    [320, 640, 'textusualb@example.com'],
  ] as const) {
    const page = await open(browser, baseURL, user, w, h);
    await cardioPage(page);
    await app(page).getByRole('button', { name: 'Make this week lighter' }).tap();
    // A short toast with Undo: one line, as tall as its Undo and the toast's padding.
    await expect(toast(page)).toContainText('Lighter this week');
    const t = await toast(page).boundingBox(),
      u = await toast(page).getByRole('button', { name: 'Undo' }).boundingBox();
    if (!t || !u) throw new Error('no toast');
    expect.soft(Math.round(t.height - u.height), `${w}px toast one line`).toBeLessThanOrEqual(8);
    boxes[`${w}-toast`] = t;
    await app(page).getByRole('button', { name: 'Change the plan' }).tap();
    await expect(sheet(page).locator('#sheet-title')).toHaveText('Train for something');
    await settle(page);
    // Cancel, the title and Save on one row, Cancel at the left and Save at the right, as before.
    const row = async (k: string): Promise<void> => {
      const r = await page.evaluate(() => {
        const q = (s: string) => document.querySelector(`#sheet ${s}`)?.getBoundingClientRect();
        const [c, t, s, hd, sh] = [q('.shead .hl .hb'), q('.shead h2'), q('.shead .hr .hb'), q('.shead'), q('.in')];
        if (!c || !t || !s || !hd || !sh) return null;
        const mid = (b: DOMRect) => b.top + b.height / 2;
        return {
          rows: Math.round(Math.max(mid(c), mid(t), mid(s)) - Math.min(mid(c), mid(t), mid(s))),
          left: Math.round(c.left - sh.left),
          right: Math.round(sh.right - s.right),
          order: c.right <= t.left + 0.5 && t.right <= s.left + 0.5,
          height: Math.round(hd.height),
          boxes: { cancel: c.toJSON(), title: t.toJSON(), save: s.toJSON(), head: hd.toJSON() },
        };
      });
      if (!r) throw new Error('no header');
      expect.soft(r.rows, `${k} one row`).toBeLessThanOrEqual(1);
      expect.soft(r.order, `${k} Cancel, title, Save`).toBe(true);
      expect.soft(r.left, `${k} Cancel at the left`).toBe(r.right);
      boxes[k] = r.boxes;
    };
    await row(`${w}-goal`);
    await page.screenshot({ path: `${SHOTS}/usual-${w}-goal-sheet.png` });
    await sheet(page).getByRole('button', { name: 'Cancel' }).tap();
    await page.context().close();
  }
  // What the boxes were, to set beside another run's (the before and after of a change).
  await test.info().attach('boxes.json', { body: JSON.stringify(boxes, null, 1), contentType: 'application/json' });
  const { writeFileSync, mkdirSync } = await import('node:fs');
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(`${SHOTS}/usual-boxes.json`, JSON.stringify(boxes, null, 1));
});

test('at 320px with the largest type, a toast over one full-height sheet goes under the next sheet’s taller header, and stays off it as it grows', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'textswitcha@example.com', 320, 640);
  await cardioPage(page);
  await textSize(page, false);
  await app(page).getByRole('button', { name: 'Make this week lighter' }).tap();
  await expect(toast(page)).toContainText('Lighter this week');
  // Edit exercise (Cancel, Save, a one-line title), then its "How to do it" in the same panel: the exercise's long
  // name under Back and Done, a taller header, and a sheet of the same height.
  const name = await exerciseSheet(page);
  await settle(page);
  await expect(toast(page)).toContainText('Lighter this week');
  const a = await placeOf(page);
  expect.soft(a.over, 'toast over Edit exercise’s buttons').toBe(false);
  expect.soft(a.top, 'toast under Edit exercise’s header').toBeGreaterThanOrEqual(a.head);
  await page.screenshot({ path: `${SHOTS}/switch-01-edit-exercise.png` });
  // The toast under the header lies over "How to do it" (the top of the sheet's content), so a tap would land on the
  // toast: the button is pressed from the keyboard's side.
  await sheet(page)
    .getByRole('button', { name: 'How to do it' })
    .evaluate((b: HTMLElement) => b.click());
  await expect(sheet(page).locator('#sheet-title')).toHaveText(name);
  await settle(page);
  await expect(toast(page)).toContainText('Lighter this week');
  const b = await placeOf(page);
  expect(b.headHeight, 'the demo’s header is the taller').toBeGreaterThan(a.headHeight + 8);
  expect.soft(b.over, 'toast over the demo’s buttons').toBe(false);
  expect.soft(b.top, 'toast under the demo’s buttons').toBeGreaterThanOrEqual(b.keys);
  expect.soft(b.top, 'toast under the demo’s header').toBeGreaterThanOrEqual(b.head);
  expect.soft(b.bottom, 'toast on the screen').toBeLessThanOrEqual(b.screen);
  await page.screenshot({ path: `${SHOTS}/switch-02-demo.png` });
  // The phone's text goes up to 200% with the demo open: its header grows (the sheet stays full height), and the
  // toast moves down with it, off its buttons. (Chrome tells the old sheet's header that it went, which happens to
  // place the toast once after the switch; only the new header being watched keeps it right after that.)
  await textSize(page, true);
  await clipPage(page);
  await settle(page);
  await expect(toast(page)).toContainText('Lighter this week');
  const c = await placeOf(page);
  expect(c.headHeight, 'the demo’s header grew').toBeGreaterThan(b.headHeight + 8);
  expect.soft(c.over, '200%: toast over the demo’s buttons').toBe(false);
  expect.soft(c.top, '200%: toast under the demo’s buttons').toBeGreaterThanOrEqual(c.keys);
  // There is room under the whole header here, so that is where it goes.
  expect(c.head + 4 + c.height + 8, 'room under the grown header').toBeLessThanOrEqual(c.screen);
  expect.soft(c.top, '200%: toast under the demo’s header').toBeGreaterThanOrEqual(c.head);
  expect.soft(c.bottom, '200%: toast on the screen').toBeLessThanOrEqual(c.screen);
  await page.screenshot({ path: `${SHOTS}/switch-03-demo-200.png` });
  await page.context().close();
});

test('at 320px with 200% text and the keyboard up, a toast over a full-height sheet stays above the keyboard and off the header’s buttons', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'textkeysa@example.com', 320, 640, true);
  await cardioPage(page);
  await textSize(page, true);
  await clipPage(page);
  await app(page).getByRole('button', { name: 'Make this week lighter' }).tap();
  await expect(toast(page)).toContainText('Lighter this week');
  await exerciseSheet(page);
  await clipPage(page);
  await settle(page);
  await expect(toast(page)).toContainText('Lighter this week');
  const a = await placeOf(page);
  // With no keyboard the toast sits under the header. A keyboard whose top comes 24 px above the toast's bottom: the
  // toast no longer fits under the whole header, but does under the header's buttons (over the title).
  expect(a.top - a.keys, 'room between the buttons and the toast').toBeGreaterThan(40);
  const kb = Math.round(a.screen - (a.bottom - 24));
  await sheet(page).getByLabel('Name').focus();
  await page.evaluate((h) => (window as unknown as { keyboard: (h: number) => void }).keyboard(h), kb);
  await settle(page);
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb')))
    .toBe(`${kb}px`);
  await settle(page);
  await expect(toast(page)).toContainText('Lighter this week');
  const b = await placeOf(page);
  expect.soft(b.bottom, 'toast above the keyboard').toBeLessThanOrEqual(b.screen - kb + 0.5);
  expect.soft(b.over, 'toast over the header’s buttons').toBe(false);
  expect.soft(b.top, 'toast under the header’s buttons').toBeGreaterThanOrEqual(b.keys);
  await page.screenshot({ path: `${SHOTS}/200-05-toast-keyboard.png` });
  await page.context().close();
});

test('at the usual text size a toast over a full-height sheet sits just under its header at its usual width', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const boxes: Record<string, unknown> = {};
  for (const [w, h, user] of [
    [390, 844, 'textfulla@example.com'],
    [320, 640, 'textfullb@example.com'],
  ] as const) {
    const page = await open(browser, baseURL, user, w, h);
    await cardioPage(page);
    await app(page).getByRole('button', { name: 'Make this week lighter' }).tap();
    await expect(toast(page)).toContainText('Lighter this week');
    const usual = await toast(page).boundingBox();
    if (!usual) throw new Error('no toast');
    await exerciseSheet(page);
    await settle(page);
    await expect(toast(page)).toContainText('Lighter this week');
    const p = await placeOf(page);
    expect.soft(p.over, `${w}px toast over the header’s buttons`).toBe(false);
    expect.soft(p.top, `${w}px toast under the header`).toBeGreaterThanOrEqual(p.head);
    expect.soft(p.top - p.head, `${w}px toast just under the header`).toBeLessThanOrEqual(8);
    expect.soft(p.bottom, `${w}px toast on the screen`).toBeLessThanOrEqual(p.screen);
    expect.soft(Math.round(p.width), `${w}px toast at its usual width`).toBe(Math.round(usual.width));
    boxes[`${w}-full`] = { toast: p, usual };
    await page.screenshot({ path: `${SHOTS}/usual-${w}-toast-full-sheet.png` });
    await page.context().close();
  }
  await test
    .info()
    .attach('full-boxes.json', { body: JSON.stringify(boxes, null, 1), contentType: 'application/json' });
});
