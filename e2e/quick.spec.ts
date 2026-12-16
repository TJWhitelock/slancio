// Phase 12, quick fixes on screen: a swipe changes subtab, never the day (15 Dec; it was the day strip's), full-size
// week arrows, no popup over a new plan, the streak explained, a quiet profile-file link on the welcome screen, and
// missed days drawn neutrally.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { goTab, firstRun } from './shell.ts';

const USER = 'quick@example.com';

async function open(
  browser: Browser,
  baseURL: string,
  user = USER,
  mobile = false,
  tweak?: Parameters<typeof fixtureProfile>[1],
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: mobile, isMobile: mobile });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile(undefined, tweak));
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
/** A quick horizontal swipe starting on an element. */
async function swipe(page: Page, sel: string, dx: number): Promise<void> {
  const box = await page.locator(sel).first().boundingBox();
  if (!box) throw new Error(`no ${sel}`);
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.evaluate(
    ({ x, y, dx }) => {
      const el = document.elementFromPoint(x, y) as Element;
      const t = (cx: number): Touch => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
      el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(x)], changedTouches: [t(x)] }));
      el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(x + dx)] }));
    },
    { x, y, dx },
  );
}

/** The strip's next-week arrow, pressed without taking the focus from a box still being typed in. */
async function nextWeek(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.querySelector<HTMLButtonElement>('.daynav button[aria-label="Next week"]')?.click(),
  );
}

test('the welcome screen leads with one button, and the rest is quiet', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'new@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible({ timeout: 15000 });
  // The profile file is a quiet text button, not a second big button: no ground behind it.
  const link = page.getByRole('button', { name: 'I was sent a profile file' });
  await expect(link).toBeVisible();
  expect(await link.evaluate((el) => el.classList.contains('text'))).toBe(true);
  expect(await link.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  // Who can see what, and the admin access, are in "How your data is handled" (first-run review, 14 Dec).
  await page.getByRole('button', { name: 'How your data is handled' }).click();
  await expect(page.getByText(/admin access/)).toBeVisible();
  await expect(page.getByText(/find you on Friends by your name, @handle and photo/)).toBeVisible();
  await ctx.close();
});

test('a swipe on the page changes subtab, never the day; Study has none to change', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, USER, true);
  await goTab(page, 'Today');
  const chosen = page.locator('.daynav .dayb[aria-current="true"]');
  const tab = (name: string) => page.locator('#app .segtabs [role="tab"]', { hasText: name });
  // The week strip's swipe went (the owner, 15 Dec): a swipe there, as anywhere on the page, goes on to Feed.
  await swipe(page, '.daynav .days', -150);
  await expect(tab('Feed')).toHaveAttribute('aria-selected', 'true');
  // At the end: another swipe left stays on Feed; a swipe right comes back to Today, on today.
  await swipe(page, '#app h1', -150);
  await expect(tab('Feed')).toHaveAttribute('aria-selected', 'true');
  await swipe(page, '#app h1', 150);
  await expect(tab('Today')).toHaveAttribute('aria-selected', 'true');
  await expect(chosen).toContainText('today');
  // A short swipe is not one: nothing changes. Nor is one from the screen's edge (the phone's own back gesture).
  await swipe(page, '#app h1', -40);
  await expect(tab('Today')).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => {
    const el = document.querySelector('#app h1') as Element,
      y = el.getBoundingClientRect().top + 10,
      t = (cx: number): Touch => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(5)], changedTouches: [t(5)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(200)] }));
  });
  await page.waitForTimeout(300);
  await expect(tab('Today')).toHaveAttribute('aria-selected', 'true');
  // Study has no subtabs: a swipe changes nothing.
  await goTab(page, 'Study');
  await swipe(page, '#app h1', -150);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/#study/);
  await page.context().close();
});

test('the week arrows sit at the ends of the strip, and the top of Today counts good weeks, not a streak', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await goTab(page, 'Today');
  // Phase L1: the arrows are inside the strip, at its two ends (no row of their own), as tall as the days. At 390px the
  // seven days keep 44px each and the arrows take what is left (41px wide, 58 tall: more than a 44px square to tap).
  const days = await page.locator('.daynav .dayb').evaluateAll((b) => b.map((x) => x.getBoundingClientRect()));
  for (const [n, end] of [
    ['Last week', 'left'],
    ['Next week', 'right'],
  ] as const) {
    const b = await page.locator('.daynav').getByRole('button', { name: n }).boundingBox();
    expect(b?.width ?? 0, n).toBeGreaterThanOrEqual(40);
    expect(b?.height ?? 0, n).toBeGreaterThanOrEqual(44);
    expect((b?.width ?? 0) * (b?.height ?? 0), n).toBeGreaterThanOrEqual(44 * 44);
    const first = days[0],
      last = days[6];
    if (end === 'left') expect((b?.x ?? 0) + (b?.width ?? 0), n).toBeLessThanOrEqual((first?.left ?? 0) + 0.5);
    else expect(b?.x ?? 0, n).toBeGreaterThanOrEqual((last?.right ?? 0) - 0.5);
    expect(Math.abs((b?.y ?? 0) - (first?.top ?? 0)), `${n} on the strip's row`).toBeLessThanOrEqual(8);
  }
  await expect(page.locator('.weekbar')).toHaveCount(0);
  // Good weeks replaced the streak (the owner's decision): a line that never shows a broken run, and no pill. On the
  // You tab's profile row since the owner's navigation (11 Dec; it was Today's top line).
  await goTab(page, 'You');
  await expect(page.locator('#app .youprof .gw')).toHaveText(
    /^(\d+ good weeks?( · \d+ in a row)?|\d+% this week · a good week is 75%)$/,
  );
  await expect(page.getByRole('button', { name: /streak/ })).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText(/day streak/);
  await page.context().close();
});

test('the day strip fits a 320 px phone at large text', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.setViewportSize({ width: 320, height: 640 });
  await goTab(page, 'Today');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  const spill = await page.evaluate(() =>
    [...document.querySelectorAll('.daynav .dayb')].some((b) =>
      [...b.querySelectorAll('.dl,.dn')].some((t) => {
        const r = t.getBoundingClientRect(),
          o = b.getBoundingClientRect();
        return r.left < o.left - 0.5 || r.right > o.right + 0.5;
      }),
    ),
  );
  expect(spill).toBe(false);
  await page.context().close();
});

test('a new plan opens with no popup over it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'fresh@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible({ timeout: 15000 });
  await firstRun(page);
  // Nothing pops up over the first rows for the next couple of seconds.
  for (let i = 0; i < 8; i++) {
    expect(await page.locator('#toast.on').count(), 'no popup').toBe(0);
    await page.waitForTimeout(250);
  }
  await ctx.close();
});

test('the screen stays on during a workout, and is let go after', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // A stand-in wake lock that records what the app asks for.
  await ctx.addInitScript(() => {
    const w = window as unknown as { wl: string[] };
    w.wl = [];
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          w.wl.push('on');
          return { release: async () => void w.wl.push('off') };
        },
      },
    });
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
  }
  await expect(page.locator('#tabs')).toBeVisible();
  await goTab(page, 'Exercise');
  const start = page.locator('#app').getByRole('button', { name: 'Start workout' }),
    resume = page.locator('#app').getByRole('button', { name: 'Resume workout' }),
    going = page.locator('#app.v-workout');
  await expect(start.or(resume).first()).toBeVisible();
  if (await start.isVisible())
    expect(await page.evaluate(() => (window as unknown as { wl: string[] }).wl.length)).toBe(0); // not on "Next up"
  await ((await start.isVisible()) ? start : resume).click();
  await expect(going).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { wl: string[] }).wl.at(-1))).toBe('on');
  // Minimised, the screen may sleep again.
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { wl: string[] }).wl.at(-1))).toBe('off');
  await ctx.close();
});

test('a number typed on one day and left by the week arrow, still typing, stays on that day', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A habit timed in minutes (16 Dec: brisk minutes left Today's habits).
  const page = await open(browser, baseURL, 'saveday@example.com', true, (c) => {
    c.habits.push({ k: 'read', label: 'Read', sub: '', t: 'mins', goal: 20 });
  });
  await goTab(page, 'Today');
  const box = page.getByLabel(/^Read, minutes/);
  await box.fill('33');
  await expect(box).toBeFocused();
  // Still typing (no blur, as the strip's swipe did before it went, 15 Dec): the strip moves a week on, and the box for
  // today goes away with what was typed.
  await page.evaluate(() => window.scrollTo(0, 0));
  await nextWeek(page);
  await expect(page.getByRole('button', { name: 'Back to today' })).toBeVisible();
  await expect(page.getByLabel(/^Read, minutes/)).toHaveValue('');
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.getByLabel(/^Read, minutes/)).toHaveValue('33');
  await page.context().close();
});

test('a weight typed in the Body log and left by the week arrow, still typing, stays on its own day', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'saveweigh@example.com', true);
  await page.goto('/#progress/body');
  const box = page.getByLabel(/^Weight on .* in kg$/);
  await box.fill('64.3');
  await expect(box).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await nextWeek(page);
  await expect(page.getByRole('button', { name: 'Back to today' })).toBeVisible();
  await expect(page.getByLabel(/^Weight on .* in kg$/)).toHaveValue('');
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.getByLabel(/^Weight on .* in kg$/)).toHaveValue('64.3');
  await page.context().close();
});
