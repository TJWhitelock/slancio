// 200% text (owner, 22 Dec: the Recommended mockups). At 320 px with the app's largest type, and with the phone's text
// at 200% as well, a sheet's header buttons (Cancel and Save, and the trainer's long "Use Push, pull, legs, 3 days")
// keep whole words, inside the sheet, 44 px each, with nothing scrolling sideways: the action takes a line of its own
// when it no longer fits beside Cancel. A toast with only Undo puts Undo under its words when they don't fit beside it,
// and a toast over a full-height sheet sits just under the sheet's header at the toast's usual width (it was squeezed to
// 112 px at the top). At the usual sizes the header and a short toast are as they were. Each test signs in as its own
// made-up person.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { type CardioPlan, defaultCardio } from '../src/shared/model/cardio.ts';
import { addD, iso, wkStart } from '../src/shared/model/dates.ts';
import { chooseSplit, saveCardio } from '../src/shared/model/exerciseplan.ts';
import { buildGoal, type Goal } from '../src/shared/model/goalplan.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed } from './fixture.ts';
import { lastWeek, toTab } from './shell.ts';

// Screenshots go with the test results, as the other specs' do.
const SHOTS = 'test-results/text200';
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
/** A goal starting this week's Monday less `back` weeks, with race day 15 weeks on from its start (a Saturday). */
const goalFrom = (back: number): Goal => {
  const start = addD(wkStart(iso(new Date())), -7 * back);
  return { dist: 'half', date: addD(start, 7 * 15 + 5), days: [2, 4, 6], longDay: 6, from: 60, start };
};
/** Push, pull, legs on Monday, Wednesday and Friday, a half marathon in a build week with a hard session, in dark. */
function plan(): string {
  const probe = goalFrom(0),
    i = buildGoal(probe).weeks.findIndex((w) => w.kind === 'build' && w.hard),
    g = goalFrom(Math.max(0, i));
  return fixturePlan(undefined, (c) => {
    c.settings.look = 'night';
    for (const d of [0, 2, 4, 6]) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    let x = ok(chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 5], level: 'some' }, g.start));
    const cardio: CardioPlan = { ...defaultCardio(g.start), own: true, goal: g };
    x = ok(saveCardio(x, cardio, g.start));
    Object.assign(c, x);
  });
}
async function open(browser: Browser, baseURL: string, user: string, w: number, h: number): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(lastWeek(8, 8));
  await seed(page, plan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const toast = (p: Page): Locator => p.locator('#toast.on');
const settle = (p: Page) => p.waitForTimeout(400);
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
  await app(page).getByRole('button', { name: 'Choose Push, pull, legs, 3 days' }).click();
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
    if (await toast(page).count()) {
      expect.soft(await problems(page, '#toast.on > *', '#toast.on'), `${k} toast over the sheet`).toEqual([]);
      expect.soft(await problems(page, '#toast.on', 'body'), `${k} toast over the sheet`).toEqual([]);
    }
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
    await expect(toast(page)).toBeVisible();
    await settle(page);
    expect.soft(await problems(page, '#toast.on > *', '#toast.on'), `${k} toast over a full sheet`).toEqual([]);
    expect.soft(await problems(page, '#toast.on', 'body'), `${k} toast over a full sheet`).toEqual([]);
    const place = await page.evaluate(() => {
      const t = document.querySelector('#toast.on')?.getBoundingClientRect(),
        h = document.querySelector('#sheet .shead')?.getBoundingClientRect(),
        keys = [...document.querySelectorAll('#sheet .shead button')].map((e) => e.getBoundingClientRect());
      if (!t || !h) return null;
      return {
        top: t.top,
        bottom: t.bottom,
        width: t.width,
        head: h.bottom,
        keys: Math.max(...keys.map((r) => r.bottom)),
        over: keys.some((r) => r.left < t.right && t.left < r.right && r.top < t.bottom && t.top < r.bottom),
        screen: document.documentElement.clientHeight,
      };
    });
    if (!place) throw new Error('no toast or header');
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
