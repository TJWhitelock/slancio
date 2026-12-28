// Today's week strip (owner, 28 Dec: layout B, the week arrows dropped). Seven days in one row across the width, each at
// least 44px wide and tall, nothing scrolling sideways: at 390px, and at 320px with the app's largest type and the
// phone's text at 200%, dark. The week changes by a swipe across the strip (a vertical scroll or a tap is not one), by
// the arrow keys on a day (past Monday or Sunday into the next week), and, for screen readers, by Last week and Next
// week buttons that are not on the screen or in the Tab order. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { lastWeek, swipe } from './shell.ts';

const AT = lastWeek(2, 9); // a Wednesday
const date = (plus: number): string => String(lastWeek(plus, 9).getDate());

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  w: number,
  h: number,
  o: { large?: boolean; motion?: 'reduce' | 'no-preference'; mouse?: boolean } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: !o.mouse,
    isMobile: !o.mouse,
    colorScheme: 'dark',
    reducedMotion: o.motion ?? 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  await seed(page, fixturePlan(lastWeek(0, 12)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  if (o.large)
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--fs', '1.35');
      document.documentElement.style.fontSize = '200%';
    });
  await expect(page.locator('.daynav .days .dayb')).toHaveCount(7);
  return page;
}
async function measure(page: Page) {
  return page.evaluate(() => {
    const de = document.documentElement,
      w = de.clientWidth,
      nav = document.querySelector('.daynav') as HTMLElement,
      box = (e: Element) => {
        const r = e.getBoundingClientRect();
        return { w: r.width, h: r.height, l: r.left, r: r.right };
      };
    return {
      sideways: de.scrollWidth - w,
      w,
      days: [...nav.querySelectorAll('.days .dayb')].map(box),
      // Buttons on the screen other than the days: only "Back to today" (the week arrows went).
      others: [...nav.querySelectorAll('button:not(.dayb)')]
        .filter((b) => b.getBoundingClientRect().width > 2)
        .map((b) => (b.textContent ?? '').trim()),
      inner: [...nav.querySelectorAll<HTMLElement>('.dayrow, .days')].map((e) => e.scrollWidth - e.clientWidth),
    };
  });
}
function check(m: Awaited<ReturnType<typeof measure>>, tag: string, back: boolean): void {
  expect(m.sideways, `${tag} sideways`).toBeLessThanOrEqual(0);
  expect(m.days, tag).toHaveLength(7);
  for (const [i, b] of m.days.entries()) {
    expect(b.w, `${tag} day ${i} width`).toBeGreaterThanOrEqual(44);
    expect(b.h, `${tag} day ${i} height`).toBeGreaterThanOrEqual(44);
    expect(b.l, `${tag} day ${i} left`).toBeGreaterThanOrEqual(-0.5);
    expect(b.r, `${tag} day ${i} right`).toBeLessThanOrEqual(m.w + 0.5);
  }
  expect(m.others, tag).toEqual(back ? ['Back to today'] : []);
  for (const x of m.inner) expect(x, `${tag} inner scroll`).toBeLessThanOrEqual(0);
}
const chosen = (page: Page) => page.locator('.daynav .dayb[aria-current="true"] .dn');

for (const [w, h, large, user] of [
  [390, 844, false, 'weekstripa@example.com'],
  [320, 640, true, 'weekstripb@example.com'],
] as const)
  test(`the week strip at ${w}px${large ? ' with 200% text' : ''}: seven days of 44px or more, no arrows, all on the screen`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await open(browser, baseURL, user, w, h, { large });
    check(await measure(page), `${w} today`, false);
    // Another week (a swipe): "Back to today" shows under the strip, and everything still fits.
    await swipe(page, page.locator('.daynav .days'), -120);
    await expect(chosen(page)).toHaveText(date(9));
    check(await measure(page), `${w} next week`, true);
    await page.locator('.daynav').getByRole('button', { name: 'Back to today' }).click();
    await expect(page.locator('.daynav .dayb.tdy')).toHaveAttribute('aria-current', 'true');
    await page.context().close();
  });

test('a swipe across the strip changes week; a scroll or a tap does not, and the page keeps its tab', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekswipe@example.com', 390, 844);
  const days = page.locator('.daynav .days');
  await expect(chosen(page)).toHaveText(date(2));
  // To the left: next week, the same weekday chosen; Today is still the tab.
  await swipe(page, days, -120);
  await expect(chosen(page)).toHaveText(date(9));
  await expect(page.locator('#app').getByRole('tab', { name: 'Today' })).toHaveAttribute('aria-selected', 'true');
  // To the right, twice: last week.
  await swipe(page, days, 120);
  await swipe(page, days, 120);
  await expect(chosen(page)).toHaveText(date(-5));
  // Mostly down (a scroll), or too short: no change.
  await swipe(page, days, -60, 160);
  await swipe(page, days, -25);
  await expect(chosen(page)).toHaveText(date(-5));
  // A tap still chooses a day.
  await page.locator('.daynav .dayb').nth(4).tap();
  await expect(chosen(page)).toHaveText(date(-3));
  await page.context().close();
});

test('with a mouse: a drag sideways across the strip changes week, a drag mostly down does not', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekmouse@example.com', 1024, 800, { mouse: true });
  const b = await page.locator('.daynav .days').boundingBox();
  if (!b) throw new Error('no strip');
  const drag = async (dx: number, dy: number): Promise<void> => {
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 10 });
    await page.mouse.up();
  };
  const monday = page.locator('.daynav .dayb .dn').first();
  // Far enough sideways, but more than half as far down: not a swipe (kept inside the strip's height). The week stays.
  await drag(-51, 26);
  await expect(monday).toHaveText(date(0));
  await drag(-120, 0);
  await expect(monday).toHaveText(date(7));
  await drag(120, 10);
  await expect(monday).toHaveText(date(0));
  await page.context().close();
});

test('the arrow keys cross into the next or last week; screen readers have Last week and Next week, off the screen', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekkeysb@example.com', 390, 844);
  const cur = page.locator('.daynav .dayb[aria-current="true"]');
  await cur.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  await expect(chosen(page)).toHaveText(date(7));
  await expect(cur).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(chosen(page)).toHaveText(date(5));
  // The strip says how to change week, to a screen reader only.
  await expect(page.locator('.daynav')).toHaveAccessibleDescription(
    'Use the arrow keys, Last week and Next week, or the date at the top for another week.',
  );
  // Last week and Next week: buttons a screen reader finds, not on the screen and not in the Tab order.
  for (const n of ['Last week', 'Next week']) {
    const b = page.locator('.daynav').getByRole('button', { name: n });
    await expect(b).toHaveAttribute('tabindex', '-1');
    expect((await b.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
  }
  await page.locator('.daynav').getByRole('button', { name: 'Last week' }).dispatchEvent('click');
  await expect(chosen(page)).toHaveText(date(-2));
  await page.locator('.daynav').getByRole('button', { name: 'Next week' }).dispatchEvent('click');
  await expect(chosen(page)).toHaveText(date(5));
  await page.context().close();
});

test('the strip follows the finger, except with reduced motion', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const [motion, user] of [
    ['no-preference', 'weekslidea@example.com'],
    ['reduce', 'weekslideb@example.com'],
  ] as const) {
    const page = await open(browser, baseURL, user, 390, 844, { motion });
    const days = page.locator('.daynav .days');
    const lift = await swipe(page, days, -60, 0, true);
    const moved = await days.evaluate((e) => getComputedStyle(e).transform);
    if (motion === 'reduce') expect(moved === 'none' || moved === 'matrix(1, 0, 0, 1, 0, 0)', motion).toBe(true);
    else expect(moved, motion).toMatch(/^matrix\(1, 0, 0, 1, -\d/);
    await lift();
    await page.context().close();
  }
});

test('with a mouse: a stale drag never leaves the strip moved, a short drag on a day never chooses it, focus stays', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekmouseb@example.com', 1024, 800, {
    mouse: true,
    motion: 'no-preference',
  });
  const days = page.locator('.daynav .days'),
    monday = page.locator('.daynav .dayb .dn').first();
  const b = await days.boundingBox();
  if (!b) throw new Error('no strip');
  // Pressed near the strip's bottom, straight off it and let go there; then back over it sideways, no button held.
  await page.mouse.move(b.x + b.width / 2, b.y + b.height - 3);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height + 80);
  await page.mouse.up();
  await page.mouse.move(b.x + b.width / 2 - 100, b.y + b.height / 2, { steps: 10 });
  expect(await days.evaluate((e) => getComputedStyle(e).transform)).toBe('none');
  await expect(monday).toHaveText(date(0));
  // A 30px drag inside a day not chosen: neither a swipe nor a tap on it.
  const sat = await page.locator('.daynav .dayb').nth(5).boundingBox();
  if (!sat) throw new Error('no Saturday');
  await page.mouse.move(sat.x + 8, sat.y + sat.height / 2);
  await page.mouse.down();
  await page.mouse.move(sat.x + 38, sat.y + sat.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(chosen(page)).toHaveText(date(2));
  // A swipe that starts on a day leaves the focus on the strip's chosen day.
  const thu = await page.locator('.daynav .dayb').nth(3).boundingBox();
  if (!thu) throw new Error('no Thursday');
  await page.mouse.move(thu.x + thu.width / 2, thu.y + thu.height / 2);
  await page.mouse.down();
  await page.mouse.move(thu.x + thu.width / 2 - 120, thu.y + thu.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(chosen(page)).toHaveText(date(9));
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toBeFocused();
  // Nothing past the screen's edge while the strip is pulled.
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, { steps: 5 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
  await page.mouse.up();
  await page.context().close();
});

test('the date at the top is a button that opens the calendar: a date picked is the day shown, its week on the strip', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekdate@example.com', 390, 844);
  const title = page.locator('.topbar h1').getByRole('button');
  // Named by its date, so the heading reads as the date; what it does is its description (review 3).
  await expect(title).toHaveAccessibleName(new RegExp(`^\\w{3} ${date(2)} \\w{3}( \\d{4})?$`));
  await expect(title).toHaveAccessibleDescription('Choose a date');
  await expect(page.locator('.topbar').getByRole('heading', { level: 1 })).toHaveAccessibleName(
    new RegExp(`^\\w{3} ${date(2)} \\w{3}( \\d{4})?$`),
  );
  await expect(title).toHaveAttribute('aria-haspopup', 'dialog');
  const box = await title.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  // The app's own calendar (owner, 16 Dec: never the phone's date box); Cancel changes nothing.
  await title.click();
  const sheet = page.locator('#sheet');
  await expect(sheet.locator('.cal')).toBeVisible();
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(chosen(page)).toHaveText(date(2));
  // A date three weeks on: that day is shown, and the strip is on its week.
  const later = lastWeek(23, 9),
    iso = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(later.getDate()).padStart(2, '0')}`;
  await title.click();
  const day = sheet.locator(`.cald button[data-d="${iso}"]`);
  if (!(await day.count())) await sheet.getByRole('button', { name: 'Next month' }).click();
  await day.click();
  await expect(sheet).toHaveCount(0);
  await expect(chosen(page)).toHaveText(date(23));
  // The focus comes back to the date, where it shows (review 3); and a date in another year says its year.
  await expect(title).toBeFocused();
  const thisYear = await page.evaluate(() => new Date().getFullYear());
  await expect(title).toHaveText(
    later.getFullYear() === thisYear
      ? new RegExp(`${date(23)} \\w{3}$`)
      : new RegExp(`${date(23)} \\w{3} ${later.getFullYear()}$`),
  );
  await expect(page.locator('.daynav .dayb .dn').first()).toHaveText(date(21));
  await expect(page.getByRole('button', { name: 'Back to today' })).toBeVisible();
  // By the keyboard: Enter on the date, a day on with the arrow key, Enter; the focus is back on the date, with its ring.
  await title.focus();
  await page.keyboard.press('Enter');
  await expect(sheet.locator('.cald button[data-focus]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  await expect(chosen(page)).toHaveText(date(24));
  await expect(title).toBeFocused();
  expect(await title.evaluate((e) => e.matches(':focus-visible') && getComputedStyle(e).outlineStyle !== 'none')).toBe(
    true,
  );
  // The Body log's strip has no date at the top: its description says only what it has.
  await page.goto('/#you/body');
  await expect(page.locator('.daynav')).toHaveAccessibleDescription(
    'Use the arrow keys, or Last week and Next week, for another week.',
  );
  await page.context().close();
});

test('zoomed in, a swipe across the strip never changes week (a sideways drag pans then)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekzoom@example.com', 390, 844);
  // Pinched in to twice the size, as the phone reports it.
  await page.evaluate(() => {
    const w = window as unknown as { zoom: number };
    w.zoom = 2;
    if (window.visualViewport)
      Object.defineProperty(window.visualViewport, 'scale', { get: () => w.zoom, configurable: true });
  });
  await swipe(page, page.locator('.daynav .days'), -120);
  await expect(page.locator('.daynav .dayb .dn').first()).toHaveText(date(0));
  // Back at 1:1, the same swipe changes week.
  await page.evaluate(() => {
    (window as unknown as { zoom: number }).zoom = 1;
  });
  await swipe(page, page.locator('.daynav .days'), -120);
  await expect(page.locator('.daynav .dayb .dn').first()).toHaveText(date(7));
  await page.context().close();
});
