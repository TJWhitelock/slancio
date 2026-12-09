// Phase 12, quick fixes on screen: swipe only on the day strip, full-size week arrows, no popup over a new plan,
// the streak explained, a quiet profile-file link on the welcome screen, and missed days drawn neutrally.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const USER = 'quick@example.com';

async function open(browser: Browser, baseURL: string, user = USER, mobile = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: mobile, isMobile: mobile });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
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

test('the welcome screen leads with one button, and the rest is quiet', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'new@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Build my plan' })).toBeVisible({ timeout: 15000 });
  // The profile file is a quiet text button, not a second big button: no ground behind it.
  const link = page.getByRole('button', { name: 'Import a profile file' });
  await expect(link).toBeVisible();
  expect(await link.evaluate((el) => el.classList.contains('text'))).toBe(true);
  expect(await link.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  // The admin-access line stays visible (honesty first), but comes last, after "How your data is handled".
  const admin = page.getByText(/admin access/);
  await expect(admin).toBeVisible();
  const rowY = (await page.getByRole('button', { name: 'How your data is handled' }).boundingBox())?.y ?? 0;
  expect((await admin.boundingBox())?.y ?? 0).toBeGreaterThan(rowY);
  await ctx.close();
});

test('swiping changes the week on the day strip, on Today and Train, and nothing elsewhere', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, USER, true);
  await page.click('#tabs button:has-text("Today")');
  const chosen = page.locator('.daynav .dayb[aria-current="true"]');
  const label = async (): Promise<string> => (await chosen.locator('.sr').textContent()) ?? '';
  const iso = (n: number): Promise<string> =>
    page.evaluate((k) => {
      const d = new Date();
      d.setHours(12);
      d.setDate(d.getDate() + k);
      return `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' }).replace('Sept', 'Sep')}`;
    }, n);
  // Swiping the strip moves exactly a week.
  await swipe(page, '.daynav .days', -150);
  await expect(chosen).toContainText(await iso(7));
  // Swiping the page body does nothing: still a week on, even after a moment to redraw.
  const before = await label();
  await swipe(page, '#app section.card', 150);
  await page.waitForTimeout(300);
  expect(await label()).toBe(before);
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.getByText(/Swipe left or right/)).toHaveCount(0);
  // Train has the same strip, and swiping it moves a week too.
  await page.click('#tabs button:has-text("Train")');
  await swipe(page, '.daynav .days', -150);
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toContainText(await iso(7));
  await page.context().close();
});

test('week arrows are full size, and the streak explains itself', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  for (const n of ['Last week', 'Next week']) {
    const b = await page.locator('.daynav').getByRole('button', { name: n }).boundingBox();
    expect(b?.width ?? 0, n).toBeGreaterThanOrEqual(44);
    expect(b?.height ?? 0, n).toBeGreaterThanOrEqual(44);
  }
  // Earn a two-day streak: tick something yesterday and today. Then the pill is a button that explains itself.
  const tick = (): Promise<void> =>
    page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
  const isMonday = await page.evaluate(() => new Date().getDay() === 1);
  if (isMonday) await page.locator('.daynav').getByRole('button', { name: 'Last week' }).click();
  const yday = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' }).replace('Sept', 'Sep')}`;
  });
  await page
    .locator('.daynav')
    .getByRole('button', { name: new RegExp(`^\\w+ ${yday}`) })
    .first()
    .click();
  await tick();
  await page.getByRole('button', { name: 'Back to today' }).click();
  await tick();
  const pill = page.getByRole('button', { name: /^\d+-day streak$/ });
  await expect(pill).toBeVisible();
  const box = await pill.boundingBox();
  // The visible pill is small, but its tap area is full size.
  const tapH = await pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const b = getComputedStyle(el, '::after');
    return r.height + Number.parseFloat(b.top) * -1 + Number.parseFloat(b.bottom) * -1;
  });
  expect(tapH).toBeGreaterThanOrEqual(44);
  expect(box).not.toBeNull();
  await pill.click();
  const why = page.getByText('One rest day a week is built in, and days off pause it.');
  await expect(why).toBeVisible();
  await page.waitForTimeout(4000);
  await expect(why).toBeVisible(); // long enough to read
  await page.context().close();
});

test('the day strip fits a 320 px phone at large text', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.click('#tabs button:has-text("Today")');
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
  await page.getByRole('button', { name: 'Build my plan' }).click({ timeout: 15000 });
  for (let i = 0; i < 10; i++) {
    const create = page.getByRole('button', { name: 'Create my plan' });
    if (await create.isVisible().catch(() => false)) {
      await create.click();
      break;
    }
    await page.getByRole('button', { name: /^Next/ }).click();
  }
  await expect(page.locator('#tabs')).toBeVisible();
  // Nothing pops up over the first rows for the next couple of seconds.
  for (let i = 0; i < 8; i++) {
    expect(await page.locator('#toast.on').count(), 'no popup').toBe(0);
    await page.waitForTimeout(250);
  }
  await ctx.close();
});

test('missed days look the same as days with nothing planned, and can still be seen', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // Draw a "missed" and a "nothing planned" day as the Days on plan chart does, and compare them.
  const look = await page.evaluate(() => {
    const probe = (cls: string): CSSStyleDeclaration => {
      const ol = document.createElement('ol');
      ol.className = 'dgrid';
      const li = document.createElement('li');
      li.className = cls;
      ol.append(li);
      document.body.append(ol);
      const s = getComputedStyle(li);
      setTimeout(() => ol.remove());
      return s;
    };
    const m = probe('missed'),
      n = probe('none');
    return { same: `${m.backgroundColor}|${m.boxShadow}` === `${n.backgroundColor}|${n.boxShadow}`, ring: m.boxShadow };
  });
  expect(look.same).toBe(true);
  expect(look.ring).not.toBe('none'); // an outline, so the square shows on dark palettes too
  await page.click('#tabs button:has-text("Progress")');
  await page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Trends' }).click();
  const key = page.locator('.dkey');
  if ((await key.count()) > 0) await expect(key).toHaveText(/On plan\s*Today\s*Other days/);
  await page.context().close();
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
  const welcome = page.getByText('Import a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  await page.click('#tabs button:has-text("Train")');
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

test('a number typed on one day and left by swiping the strip stays on that day', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'saveday@example.com', true);
  await page.click('#tabs button:has-text("Today")');
  const box = page.getByLabel('Brisk walking minutes');
  await box.fill('33');
  await expect(box).toBeFocused();
  // Still typing (no blur): the strip moves a week on, and the box for today goes away with what was typed.
  await page.evaluate(() => window.scrollTo(0, 0));
  await swipe(page, '.daynav .days', -150);
  await expect(page.getByRole('button', { name: 'Back to today' })).toBeVisible();
  await expect(page.getByLabel('Brisk walking minutes')).toHaveValue('');
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.getByLabel('Brisk walking minutes')).toHaveValue('33');
  await page.context().close();
});

test('a weight typed in the Body log and left by swiping the strip stays on its own day', async ({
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
  await swipe(page, '.daynav .days', -150);
  await expect(page.getByRole('button', { name: 'Back to today' })).toBeVisible();
  await expect(page.getByLabel(/^Weight on .* in kg$/)).toHaveValue('');
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.getByLabel(/^Weight on .* in kg$/)).toHaveValue('64.3');
  await page.context().close();
});
