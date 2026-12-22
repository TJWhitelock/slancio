// 200% text on the pages (owner, 22 Dec: the Recommended mockups). At 320 px in dark, with the app's largest type and
// the phone's text at 200% as well, no page is wider than the screen: a heading's action, count or key goes to a line of
// its own, segmented choices go one per row, a figure goes under its label, and the two tables (Trends, Body log)
// scroll sideways inside their own card as Blood results' does. A word breaks only when it alone is wider than its
// whole line. At the usual text size the same pages look as they did: headers on one row, the choices in one row with
// their thumb, the figures beside their labels, each table the card's full width. A month of made-up logs fills the
// tables, exams and week targets; the clock is a fixed date and stands still once the app is open. Each test signs in
// as its own made-up person.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { iso } from '../src/shared/model/dates.ts';
import { fixtureLogs, seed, who } from './fixture.ts';

const SHOTS = 'test-results/text200';
/** Tuesday 15 Dec 2026, 08:08, as text200.spec.ts. */
const AT = new Date(2026, 11, 15, 8, 8);
/** Every page: the tabs, You's views and pages, the tabs' own pages, two day pages, Friends and Settings' pages. */
const PAGES = [
  '#today',
  '#feed',
  '#exercise',
  '#study',
  '#diet',
  '#you',
  '#you/history',
  '#you/week',
  '#you/trends',
  '#you/body',
  '#today/plan',
  '#today/advent',
  '#exercise/programme',
  '#exercise/workouts',
  '#exercise/split',
  '#exercise/own',
  '#exercise/cardio',
  '#exercise/fixed',
  '#exercise/history',
  '#diet/recipes',
  '#exercise/day/2026-12-14',
  '#diet/day/2026-12-14',
  '#friends',
  '#friends/notifications',
  '#more',
  '#more/track',
  '#more/weighins',
  '#more/schedule',
  '#more/exercise',
  '#more/nutrition',
  '#more/habits',
  '#more/notify',
  '#more/data',
  '#more/privacy',
  '#more/health',
  '#more/guide',
  '#more/appearance',
  '#more/units',
  '#more/cardio',
  '#more/studyset',
  '#more/work',
] as const;

/** The month of logs in dark, with a line in the plan's one-page guide (its page shows only when there is one). */
function docs(): string {
  const o = JSON.parse(fixtureLogs(iso(AT))) as {
    docs: { cfg: { data: { settings: Record<string, unknown>; copy: { guide: unknown[] } } } };
  };
  o.docs.cfg.data.settings.look = 'night';
  // Stretch at the end of sessions chosen, so its choices have their thumb.
  o.docs.cfg.data.settings.stretchEnd = 5;
  o.docs.cfg.data.copy.guide = [{ t: 'Fixtureguide', b: 'A made-up line for the test.' }];
  return JSON.stringify(o);
}
async function open(browser: Browser, baseURL: string, user: string, w: number, h: number): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: AT });
  await seed(page, docs());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await page.clock.pauseAt(new Date(AT.getTime() + 60_000));
  return page;
}
/** The app's largest type with the phone's text at 200%. */
async function big(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
}
async function visit(page: Page, hash: string): Promise<void> {
  await page.evaluate((h) => {
    location.hash = h;
  }, hash);
  await page.clock.runFor(400);
  await page.waitForTimeout(150);
}
/** How far the page goes past the screen's width, and each piece of text that ends past the screen's right edge:
 *  text that runs out of its box leaves the box inside the screen, so the text itself is measured. Text cut off by a
 *  box of its own that ends on the screen (a card that scrolls sideways, the hidden labels) is on the screen. */
async function wide(page: Page): Promise<{ page: number; text: string[] }> {
  return page.evaluate(() => {
    const de = document.documentElement,
      w = de.clientWidth;
    const cut = (e: Element): boolean => {
      for (let x: Element | null = e; x; x = x.parentElement) {
        const cs = getComputedStyle(x);
        if (cs.visibility === 'hidden' || cs.display === 'none') return true;
        if (cs.overflowX !== 'visible' && x.getBoundingClientRect().right <= w + 0.5) return true;
      }
      return false;
    };
    const text: string[] = [];
    const walk = document.createTreeWalker(document.getElementById('app') ?? document.body, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      const s = t.textContent?.trim() ?? '';
      if (!s || !t.parentElement) continue;
      const rg = document.createRange();
      rg.selectNodeContents(t);
      const right = Math.max(...[...rg.getClientRects()].map((q) => q.right));
      if (right > w + 0.5 && !cut(t.parentElement)) text.push(`"${s.slice(0, 40)}" +${Math.round(right - w)}`);
    }
    return { page: de.scrollWidth - w, text };
  });
}
/** The words split over two lines inside `sel` or past the screen's edge, and its buttons off the screen or under
 *  44 px. */
async function split(page: Page, sel: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const out: string[] = [],
      w = document.documentElement.clientWidth;
    for (const e of document.querySelectorAll<HTMLElement>(sel)) {
      const r = e.getBoundingClientRect();
      if (!r.width) continue;
      const name = (e.textContent ?? '').trim();
      if (r.left < -0.5 || r.right > w + 0.5) out.push(`${name}: off the screen`);
      if (e.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) out.push(`${name}: under 44px`);
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
          const rg = document.createRange();
          rg.setStart(t, m.index);
          rg.setEnd(t, m.index + m[0].length);
          const rs = [...rg.getClientRects()];
          if (new Set(rs.map((q) => Math.round(q.top))).size > 1) out.push(`${name}: "${m[0]}" split over lines`);
          if (rs.some((q) => q.right > w + 0.5)) out.push(`${name}: "${m[0]}" off the screen`);
        }
      }
    }
    return out;
  }, sel);
}
/** The table's scrolling card: whether it scrolls, where it ends, and whether the hidden column header is inside it. */
async function tableBox(page: Page, heading: string) {
  return page.evaluate((heading) => {
    const sec = [...document.querySelectorAll('#app section h2')]
        .find((e) => e.textContent === heading)
        ?.closest('section'),
      // Not a chart's table for screen readers (.sr), which is hidden.
      t = [...(sec?.querySelectorAll('table') ?? [])].find((e) => !e.closest('.sr')),
      box = t?.parentElement;
    if (!t || !box) return null;
    const b = box.getBoundingClientRect(),
      // A hidden column header is placed by the scrolling box, so it scrolls and is cut off with the table.
      hid = [...t.querySelectorAll<HTMLElement>('th .sr')];
    return {
      scroll: box.classList.contains('scroll'),
      scrolls: box.scrollWidth > box.clientWidth,
      right: Math.round(b.right),
      hiddenIn: hid.every((e) => e.offsetParent === box),
      focus: box.tabIndex,
      role: box.getAttribute('role'),
      label: box.getAttribute('aria-labelledby'),
    };
  }, heading);
}

test('at 320px in dark with the largest type and 200% text, no page is wider than the screen', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(480_000);
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'textwidea@example.com', 320, 640);
  await big(page);
  for (const h of PAGES) {
    await visit(page, h);
    if (h === '#more/guide') await expect(page.locator('#app .navbar h1')).toHaveText('The plan in one page');
    const r = await wide(page);
    expect.soft(r.page, `${h}: wider than the screen by`).toBeLessThanOrEqual(0);
    expect.soft(r.text, `${h}: text past the screen`).toEqual([]);
    // Segmented choices, a hero's main button and the split picker's week strip keep whole words: they go one per
    // row, the "···" to a line of its own, four days to a row.
    expect
      .soft(
        (await split(page, '#app .seg button, #app .heroact > .btn, #app .wkstrip i')).filter(
          (x) => !x.endsWith('under 44px'),
        ),
        `${h}: choices`,
      )
      .toEqual([]);
    if (['#you/trends', '#you/body', '#study', '#you/week'].includes(h))
      await page.screenshot({ path: `${SHOTS}/pages-${h.replace(/\W+/g, '-').slice(1)}.png`, fullPage: true });
  }
  // The tables scroll inside their card, which ends on the screen; a hidden column header ("Remove") goes with them.
  for (const [h, id] of [
    ['#you/trends', 'Waist and hips'],
    ['#you/body', 'Weight'],
    ['#you/body', 'Measurements'],
  ] as const) {
    await visit(page, h);
    const t = await tableBox(page, id);
    expect(t, `${h} table`).not.toBeNull();
    expect.soft(t?.scroll, `${h}: the table in a scrolling card`).toBe(true);
    expect.soft(t?.scrolls, `${h}: the table scrolls`).toBe(true);
    expect.soft(t?.right, `${h}: the card on the screen`).toBeLessThanOrEqual(320);
    expect.soft(t?.hiddenIn, `${h}: the hidden header inside the card`).toBe(true);
  }
  // Trends' table and Body log's weekly weights have nothing to focus, so their box takes focus to scroll from the
  // keyboard, named by the section's heading.
  await visit(page, '#you/trends');
  expect.soft(await tableBox(page, 'Waist and hips')).toMatchObject({ focus: 0, role: 'region', label: 'wh-h' });
  await visit(page, '#you/body');
  expect.soft(await tableBox(page, 'Weight')).toMatchObject({ focus: 0, role: 'region', label: 'blw-h' });
  await page.context().close();
});

test('at 320px with 200% text, headings, their actions and the choices keep whole words', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'textwideb@example.com', 320, 640);
  await big(page);
  for (const h of ['#you', '#today', '#today/plan', '#more/exercise', '#you/history']) {
    await visit(page, h);
    expect.soft(await split(page, '#app .secth > *'), `${h} headings`).toEqual([]);
    expect.soft(await split(page, '#app .seg button'), `${h} choices`).toEqual([]);
  }
  // The choices go one per row, each 44 px, the chosen one filled.
  await visit(page, '#more/exercise');
  const stretch = page.getByRole('radiogroup', { name: 'Stretch at the end of sessions?' });
  const tops = await stretch
    .getByRole('radio')
    .evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().top)));
  expect(new Set(tops).size, 'Stretch one per row').toBe(tops.length);
  await page.screenshot({ path: `${SHOTS}/pages-more-exercise.png`, fullPage: true });
  await page.context().close();
});

test('at the usual text size the pages look as before', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const [w, user] of [
    [390, 'textwidec@example.com'],
    [320, 'textwided@example.com'],
  ] as const) {
    const page = await open(browser, baseURL, user, w, 844);
    /** The middles of the children of `sel` are on one line. */
    const oneRow = async (sel: string): Promise<number> =>
      page.locator(sel).evaluate((e) => {
        const mids = [...e.children]
          .map((c) => c.getBoundingClientRect())
          .filter((r) => r.width)
          .map((r) => r.top + r.height / 2);
        return Math.round(Math.max(...mids) - Math.min(...mids));
      });
    // Headings with a key, a count and an action, and a heading with its button: one row.
    await visit(page, '#you');
    expect.soft(await oneRow('#app .youheat .secth'), `${w} You's key`).toBeLessThanOrEqual(1);
    await visit(page, '#today');
    expect
      .soft(await oneRow('#app section[aria-labelledby="hb-h"] .secth'), `${w} Habits' Edit`)
      .toBeLessThanOrEqual(1);
    await visit(page, '#today/plan');
    expect.soft(await oneRow('#app .secth:has(#pw-work)'), `${w} Plan week's Work pattern`).toBeLessThanOrEqual(1);
    // Segmented choices in one row, with the thumb that slides.
    await visit(page, '#more/exercise');
    const seg = page.getByRole('radiogroup', { name: 'Stretch at the end of sessions?' });
    await expect.soft(seg, `${w} Stretch with its thumb`).toHaveClass(/\bthumb\b/);
    expect.soft(await oneRow('#app [aria-label="Stretch at the end of sessions?"]'), `${w} Stretch`).toBe(0);
    expect
      .soft(await seg.evaluate((e) => getComputedStyle(e, '::before').display), `${w} Stretch's thumb shows`)
      .not.toBe('none');
    await visit(page, '#you/history');
    expect.soft(await split(page, '#app .seg button'), `${w} History's Show`).toEqual([]);
    // Week review: each figure on its label's line.
    await visit(page, '#you/week');
    const lines = await page.locator('#app .targets .lbl').evaluateAll((ls) =>
      ls.map((l) => {
        const [a, b] = [...l.children].map((c) => c.getBoundingClientRect());
        return a && b ? Math.round(Math.abs(a.top - b.top)) : -1;
      }),
    );
    expect(lines.length, `${w} week targets`).toBeGreaterThan(0);
    expect.soft(lines, `${w} figures on their labels' lines`).toEqual(lines.map(() => 0));
    // Each table the full width of its card.
    for (const [h, id] of [
      ['#you/trends', 'Waist and hips'],
      ['#you/body', 'Weight'],
      ['#you/body', 'Measurements'],
    ] as const) {
      await visit(page, h);
      const fit = await page.evaluate((id) => {
        const sec = [...document.querySelectorAll('#app section h2')]
            .find((e) => e.textContent === id)
            ?.closest('section'),
          t = [...(sec?.querySelectorAll('table') ?? [])].find((e) => !e.closest('.sr')),
          card = t?.closest('.surf');
        if (!t || !card) return null;
        const cs = getComputedStyle(card),
          inner = card.clientWidth - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight);
        return Math.round(t.getBoundingClientRect().width - inner);
      }, id);
      expect.soft(fit, `${w} ${h} table the card's width`).toBe(0);
    }
    // And none of these pages is wider than the screen.
    for (const h of ['#you', '#today', '#today/plan', '#more/exercise', '#you/history', '#you/week', '#you/trends'])
      expect.soft((await visit(page, h).then(() => wide(page))).page, `${w} ${h} wider`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/usual-${w}-pages-trends.png`, fullPage: true });
    await page.context().close();
  }
});
