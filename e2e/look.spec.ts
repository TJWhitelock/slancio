// Phase 11a, the visual pass: one plan line and one day strip at the top (no repeated dates), tabs in their area's
// colour, tinted top cards, an empty weight box that says "kg", nothing spilling sideways at double text size, and
// no tick animation when the phone asks for reduced motion.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toWorkout, openSettings, goTab } from './shell.ts';

const USER = 'look@example.com';

async function open(browser: Browser, baseURL: string, reduced = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
    await expect
      .poll(async () =>
        ((await (await page.request.get('/__db')).json()) as { user: string; name: string }[]).some(
          (r) => r.user === USER && r.name === 'cfg',
        ),
      )
      .toBe(true);
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const tab = (p: Page, name: string): Promise<void> => goTab(p, name);
/** Opens today's workout full screen, whether or not an earlier test already started it. */
const startWorkout = toWorkout;

// The owner's navigation (11 Dec), deliberately changed: a slim top bar with the tab's name, which stays at the top.
test('the top bar shows the tab’s name and stays; the day is shown once', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await tab(page, 'Today');
  // No global header, plan bar or 26-week strip: each tab has its own top bar.
  await expect(page.locator('#top, .planbar, .strip')).toHaveCount(0);
  await expect(page.locator('.topbar')).toHaveCount(1);
  // Today says its day (combined review, 14 Dec), with Today chosen under it.
  await expect(page.locator('.topbar').getByRole('heading', { level: 1 })).toHaveText(
    /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/,
  );
  await expect(page.getByRole('tab', { name: 'Today', selected: true })).toBeVisible();
  // No "date · Week x of y" overline (the owner's decision, 10 Dec): the strip says which day it is.
  await expect(page.locator('.topbar .over')).toHaveCount(0);
  // The bar stays at the top as the page scrolls.
  await page.evaluate(() => window.scrollTo(0, 400));
  expect(await page.locator('.topbar').evaluate((h) => Math.round(h.getBoundingClientRect().top))).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  // The day: the strip only. No second date line under it, and no date above the greeting.
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toBeVisible();
  await expect(page.locator('.daynav')).toHaveCount(1);
  for (const n of ['Previous day', 'Next day']) await expect(page.getByRole('button', { name: n })).toHaveCount(0);
  await expect(page.locator('.todayhero')).not.toContainText('Today ·');
  await expect(page.getByRole('button', { name: 'Back to today' })).toHaveCount(0);
  // Week arrows sit at the ends of the strip; away from today, a way back appears under it.
  await page.locator('.daynav').getByRole('button', { name: 'Next week' }).click();
  const back = page.getByRole('button', { name: 'Back to today' });
  await expect(back).toBeVisible();
  // A button, not a text link: it sits on a fill.
  expect(await back.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await back.click();
  await expect(page.locator('.daynav .dayb.tdy')).toHaveAttribute('aria-current', 'true');
  await expect(back).toHaveCount(0);
  await page.context().close();
});

test('the open tab has an ink label and an accent icon, whichever tab it is', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const varOf = (name: string): Promise<string> =>
    page.evaluate((n) => {
      const el = document.createElement('i');
      el.style.color = `var(--${n})`;
      document.body.append(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    }, name);
  const accent = await varOf('accent'),
    ink = await varOf('ink');
  for (const name of ['Today', 'Exercise', 'Study', 'Nutrition']) {
    await tab(page, name);
    const on = page.locator('#tabs button[aria-current="page"]');
    await expect(on.locator('svg'), name).toHaveCSS('color', accent);
    await expect(on, name).toHaveCSS('color', ink);
  }
  await page.context().close();
});

test('each tab has one line at the top and no title, and a see-through tab bar with plain labels', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  for (const [name, title] of [
    ['Today', 'Home'],
    ['Exercise', 'Health'],
    ['Study', 'Study'],
    ['Nutrition', 'Health'],
  ] as const) {
    await tab(page, name);
    // The owner's navigation (11 Dec), deliberately: the tab's name is its visible heading (bold, at the title size
    // less the density), and no "date · Week x of y" line; the shortcuts are 44px.
    const h1 = page.getByRole('heading', { level: 1 });
    // Today says its day (combined review, 14 Dec).
    await expect(h1, name).toHaveText(name === 'Today' ? /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/ : title);
    await expect(h1, name).not.toHaveClass('sr');
    await expect(h1, name).toHaveCSS('font-weight', '700');
    await expect(page.locator('.topbar .over'), name).toHaveCount(0);
    const fs = Number.parseFloat(await h1.evaluate((e) => getComputedStyle(e).fontSize));
    expect(fs, name).toBeGreaterThanOrEqual(18);
    // Each icon button is 44px square; Study's Log time is named in the bar (14 Dec), so it is 44px tall and wider.
    for (const b of await page.locator('.topbar .iconbtn').all()) {
      const box = await b.boundingBox(),
        text = await b.evaluate((e) => e.classList.contains('tbtext'));
      expect(Math.round(box?.height ?? 0), name).toBe(44);
      if (text) expect(Math.round(box?.width ?? 0), name).toBeGreaterThan(44);
      else expect(Math.round(box?.width ?? 0), name).toBe(44);
    }
  }
  const bar = page.locator('#tabs');
  expect(await bar.evaluate((b) => getComputedStyle(b).backdropFilter)).toContain('blur(20px)');
  expect(await bar.evaluate((b) => getComputedStyle(b).backgroundColor)).toMatch(/[ ,] ?0\.86\)$/);
  // A hairline: half a pixel, which a screen of one pixel per point draws as one.
  expect(await bar.evaluate((b) => Number.parseFloat(getComputedStyle(b).borderTopWidth))).toBeLessThanOrEqual(1);
  const on = page.locator('#tabs button[aria-current="page"]'),
    off = page.locator('#tabs button:not([aria-current])').first();
  const ink = await page.evaluate(() => getComputedStyle(document.body).color);
  await expect(on).toHaveCSS('color', ink);
  await expect(on).toHaveCSS('font-size', '11px');
  await expect(off).not.toHaveCSS('color', ink);
  // No tinted pill behind the open tab's icon.
  await expect(on.locator('svg')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  for (const b of await page.locator('#tabs button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.context().close();
});

test('at very large text sizes, paired buttons wrap inside their card and nothing scrolls sideways', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const big = async (where: string): Promise<void> => {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '40px';
    });
    await page.waitForTimeout(100);
    // Measured once the page has finished sliding in (a pushed page starts 24px to the right).
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${where}: sideways scroll`).toBeLessThanOrEqual(1);
    // Each paired button stays inside the card it sits in.
    const spill = await page.locator('#app .btns.fill > *').evaluateAll((els) =>
      els
        .filter((e) => {
          const r = e.getBoundingClientRect(),
            c = (e.closest('.card') ?? document.getElementById('app'))?.getBoundingClientRect();
          return !!c && (r.right > c.right + 0.5 || r.left < c.left - 0.5);
        })
        .map((e) => e.textContent),
    );
    expect(spill, `${where}: buttons out of their card`).toEqual([]);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  };
  await startWorkout(page);
  await big('Workout');
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await big('Exercise');
  await openSettings(page);
  await page.getByRole('button', { name: /^Backup, export and delete/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Backup, export and delete' })).toBeVisible();
  // Measured with the longest sync badge there is once saved (it was flaky: "Saving…" fits, this one did not wrap).
  await expect(page.locator('#syncnote .badge')).toHaveText('Saved to your account');
  await big('Backup, export and delete');
  await page.context().close();
});

test('an empty weight box says kg', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await startWorkout(page);
  await expect(page.getByLabel(/set 1 weight in kg/).first()).toHaveAttribute('placeholder', 'kg');
  await page.context().close();
});

test('nothing spills sideways at double text size', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  for (const name of ['Today', 'Exercise', 'Study', 'Nutrition']) {
    await tab(page, name);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(100);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${name} at 200%`).toBeLessThanOrEqual(1);
    // Day names stay inside their own day in the strip.
    const spill = await page.evaluate(() =>
      [...document.querySelectorAll('.daynav .dayb')].some((b) => {
        const l = b.querySelector('.dl')?.getBoundingClientRect(),
          r = b.getBoundingClientRect();
        return !!l && (l.left < r.left - 0.5 || l.right > r.right + 0.5);
      }),
    );
    expect(spill, `${name}: day names fit at 200%`).toBe(false);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  }
  await page.context().close();
});

test('ticks do not animate when the phone asks for reduced motion', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, true);
  await startWorkout(page);
  const set = page.getByRole('button', { name: 'Set 1 done' }).first();
  if ((await set.getAttribute('aria-pressed')) !== 'true') await set.click();
  await expect(set).toHaveAttribute('aria-pressed', 'true');
  // It fills and the check is there at once: no drawing, no bounce.
  const look = await set.evaluate((el) => {
    const p = el.querySelector('path') as Element;
    return [
      getComputedStyle(p).transitionDuration,
      getComputedStyle(p).strokeDashoffset,
      getComputedStyle(el).animationName,
    ];
  });
  expect(look).toEqual(['0s', '0px', 'none']);
  await set.click();
  await page.context().close();
});

test('set ticks fill and draw their check when motion is allowed', async ({ browser, baseURL }) => {
  // The other half of the reduced-motion check, so a missing animation can't pass it by accident.
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await startWorkout(page);
  const set = page.getByRole('button', { name: 'Set 1 done' }).first();
  if ((await set.getAttribute('aria-pressed')) === 'true') await set.click();
  const path = set.locator('path');
  expect(await path.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe('1px');
  await set.click();
  await expect(set).toHaveAttribute('aria-pressed', 'true');
  expect(await path.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.2s');
  await expect.poll(() => path.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe('0px');
  // The square kind, 44px, for set rows; no bounce.
  const box = await set.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(44);
  expect(await set.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  await set.click();
  await page.context().close();
});

test('Quiet Ledger surfaces and type, light and dark (redesign A)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const color = (v: string): Promise<string> =>
    page.evaluate((n) => {
      const el = document.createElement('i');
      el.style.color = n;
      document.body.append(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    }, v);
  for (const dark of [false, true]) {
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-mode', dark ? 'dark' : 'light');
    await tab(page, 'Today');
    const m = dark ? 'dark' : 'light';
    // A 20px page gutter; cards 16px inside, 18px corners, no outline, on a different colour from the page. Drawn at
    // the 90% density since Phase L1: 18px and 14.4px.
    const app = await page.locator('#app').evaluate((e) => getComputedStyle(e).paddingLeft);
    expect(app, m).toBe('18px');
    // Cards and grouped lists (the schedule, the habits) alike.
    const cards = await page.locator('#app .card:not(.hero):not(.navlist), #app .group').evaluateAll((els) =>
      els.map((e) => {
        const s = getComputedStyle(e);
        return {
          border: s.borderTopWidth,
          radius: s.borderTopLeftRadius,
          pad: s.paddingLeft,
          bg: s.backgroundColor,
          shadow: s.boxShadow,
        };
      }),
    );
    expect(cards.length, m).toBeGreaterThan(0);
    const page_ = await color('var(--bg)');
    for (const c of cards)
      expect(c, m).toEqual({ border: '0px', radius: '18px', pad: '14.4px', bg: c.bg, shadow: 'none' });
    expect(
      cards.every((c) => c.bg !== page_),
      `${m}: cards stand apart from the page by colour`,
    ).toBe(true);
    // The hero alone has the resting shadow.
    const hero = await page.locator('.todayhero').evaluate((e) => getComputedStyle(e).boxShadow);
    expect(hero, m).not.toBe('none');
    // One font: headings use the same family as the body, and card headings are 17px at 600 (at 90%: 15.3px).
    const fonts = await page.evaluate(() => ({
      body: getComputedStyle(document.body).fontFamily,
      h1: getComputedStyle(document.querySelector('#app h1') as Element).fontFamily,
    }));
    expect(fonts.h1, m).toBe(fonts.body);
    expect(fonts.body, m).not.toContain('ui-rounded');
    const h2 = await page
      .locator('#app .secth h2, #app .card:not(.hero) > .head h2, #app .card:not(.hero) > h2')
      .first()
      .evaluate((e) => {
        const s = getComputedStyle(e);
        return [s.fontSize, s.fontWeight];
      });
    expect(h2, m).toEqual(['15.3px', '600']);
    // The add button is ink, not berry.
    const add = page.getByRole('button', { name: 'Add to today' });
    await expect(add, m).toHaveCSS('background-color', await color('var(--ink)'));
    // Rows are at least 48px tall (52 before the 90% density), more than a 44px tap.
    const rows = await page
      .locator('#app li.row:not(.plain)')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(Math.min(...rows), m).toBeGreaterThanOrEqual(48);
  }
  await page.context().close();
});

test('Exercise’s hero: one main button and "···" for the rest, each label on one line (Phase L1)', async ({
  browser,
  baseURL,
}) => {
  // It had "Choose another" and "Not training today" as a pair under Start; they are in the "···" sheet now.
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // Today's workout (started by an earlier test, or now) cancelled, so Exercise offers a new one.
  await startWorkout(page);
  await page.getByRole('button', { name: 'More for this workout' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Cancel workout' }).click();
  // With sets logged it asks first, in a step (its back chevron shows); with none it cancels at once. Wait for one
  // or the other rather than for a fixed time.
  const step = page.locator('#sheet').getByRole('button', { name: /^Back to / }),
    card = page.locator('.traincard');
  await expect(step.or(card)).toBeVisible();
  if (await step.isVisible())
    await page.locator('#sheet .sbody:not([hidden])').getByRole('button', { name: 'Cancel workout' }).click();
  await expect(page.locator('#app.v-workout')).toHaveCount(0);
  // One filled button on the card; the rest behind "···".
  await expect(card.locator('.btn:not(.tonal):not(.text)')).toHaveText(['Start workout']);
  await expect(card.getByRole('button', { name: 'Choose another' })).toHaveCount(0);
  const btns = card.locator('.heroact > button');
  const sizes = await btns.evaluateAll((els) =>
    els.map((e) => ({
      label: e.getAttribute('aria-label') ?? e.textContent,
      width: Math.round(e.getBoundingClientRect().width),
      height: Math.round(e.getBoundingClientRect().height),
      cut: e.scrollWidth > e.clientWidth,
    })),
  );
  expect(sizes).toHaveLength(2);
  for (const s of sizes) {
    expect(s.cut, `${s.label} cut off`).toBe(false);
    expect(s.height, `${s.label} on one line`).toBeLessThanOrEqual(50);
    expect(s.height, `${s.label} big enough to tap`).toBeGreaterThanOrEqual(44);
    expect(s.width, `${s.label} big enough to tap`).toBeGreaterThanOrEqual(44);
  }
  await card.getByRole('button', { name: 'More for this workout' }).click();
  const sheet = page.locator('#sheet');
  for (const n of ['Choose another', 'Not training today', 'Change your week'])
    await expect(sheet.getByRole('button', { name: n })).toBeVisible();
  await sheet.getByRole('button', { name: 'Choose another' }).click();
  await expect(sheet.getByRole('heading', { name: 'Choose another workout' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card.getByRole('button', { name: 'More for this workout' })).toBeFocused();
  await page.context().close();
});
