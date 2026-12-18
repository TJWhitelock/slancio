// iPhone details: fields big enough that Safari doesn't zoom in, ticks readable in dark mode, "Mark as done" only for
// what is happening now, week-1 notes folded, and wording that follows the plan's own settings.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile, MARK } from './fixture.ts';
import { hadIdea, toTab, openSettings } from './shell.ts';

const USER = 'phone@example.com';

/** A profile like the test fixture, but with 2 lifts a week (the starter plan says 3). */
function profile(): string {
  const p = JSON.parse(fixtureProfile()) as { docs: { cfg: { data: { settings: { lifts: number } } } } };
  p.docs.cfg.data.settings.lifts = 2;
  return JSON.stringify(p);
}

async function phone(browser: Browser, baseURL: string, dark = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  // Either the account already has the test plan (the tabs show), or this is its first visit (set-up shows).
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', profile());
    await page.click('text=Import and start');
    // Wait until the plan has reached the account, so the next test's phone loads it.
    await expect
      .poll(async () =>
        ((await (await page.request.get('/__db')).json()) as { user: string; name: string }[]).some(
          (r) => r.user === USER && r.name === 'cfg',
        ),
      )
      .toBe(true);
  }
  await expect(page.locator('#tabs')).toBeVisible();
  // These checks are about Today and the screens from it.
  await toTab(page, 'Today');
  return page;
}

/** The font sizes of every visible field someone types into or picks from (iPhone zooms on these), in px. */
const fieldSizes = (page: Page): Promise<number[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('input, select, textarea')]
      .filter((e) => (e as HTMLElement).offsetParent !== null)
      .filter((e) => !['checkbox', 'radio', 'range', 'file', 'button', 'submit'].includes((e as HTMLInputElement).type))
      .map((e) => Number.parseFloat(getComputedStyle(e).fontSize)),
  );
async function expectFieldsBigEnough(page: Page): Promise<void> {
  const sizes = await fieldSizes(page);
  expect(sizes.length, 'there are fields on screen to check').toBeGreaterThan(0);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
}

test('form fields are at least 16 px, so iPhone does not zoom in on them', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL);
  await toTab(page, 'Nutrition');
  // "Type what you had" is in each meal's sheet.
  await page.locator('ul.meals li.row button.rowbtn').first().click();
  await page.locator('#sheet').getByText('Type what you had').click();
  await expectFieldsBigEnough(page);
  await page.keyboard.press('Escape');
  // The food targets are on Settings → Nutrition (14 Dec), with Track macros (18 Dec); each row opens a sheet with
  // its one field.
  await page.goto('/#more/track');
  await page.getByLabel('Track macros').check();
  await page.goto('/#more/nutrition');
  await page.getByRole('button', { name: /^Protein a day/ }).click();
  await expectFieldsBigEnough(page);
  // Back to Tick it's done, which the other tests here read.
  await page.keyboard.press('Escape');
  await page.goto('/#more/track');
  await page.getByLabel('Tick it’s done').check();
  await expect(page.getByLabel('Tick it’s done')).toBeChecked();
  await page.context().close();
});

/** Contrast between a tick's check mark and the green behind it (WCAG asks at least 4.5 for small marks). */
const tickContrast = (page: Page, selector: string): Promise<number> =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
      };
      const svg = el.querySelector('svg');
      const a = lum(rgb(getComputedStyle(svg ?? el).stroke)),
        b = lum(rgb(getComputedStyle(el).backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });

/** Text contrast of an element on its own background (the "Logged" mark). */
const markContrast = (page: Page, selector: string): Promise<number> =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
      };
      const cs = getComputedStyle(el),
        a = lum(rgb(cs.color)),
        b = lum(rgb(cs.backgroundColor));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });

test('Auto shows Berry dark on a dark phone, and Light keeps Berry light', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, true);
  const look = () =>
    page.evaluate(() => ({
      bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
      mode: document.documentElement.getAttribute('data-mode'),
      bar: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content')),
    }));
  expect(await look()).toEqual({ bg: '#0e0d10', mode: 'dark', bar: ['#0e0d10', '#0e0d10'] });
  // When the plan was last saved to the account, so each switch change can be waited for before going on.
  const saved = async (): Promise<number> =>
    ((await (await page.request.get('/__db')).json()) as { user: string; name: string; t: number }[]).find(
      (r) => r.user === USER && r.name === 'cfg',
    )?.t ?? 0;
  await openSettings(page);
  await page.getByRole('button', { name: /^Appearance/ }).click();
  const theme = (n: string) => page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: n });
  await expect(theme('Auto')).toHaveAttribute('aria-checked', 'true');
  let t = await saved();
  await theme('Light').click();
  await expect.poll(async () => (await look()).bg).toBe('#f6f4ef');
  expect((await look()).mode).toBe('light');
  await expect.poll(saved, { timeout: 10000 }).not.toBe(t);
  t = await saved();
  await theme('Auto').click(); // back to Auto, as the other tests on this account expect
  await expect.poll(async () => (await look()).bg).toBe('#0e0d10');
  await expect.poll(saved, { timeout: 10000 }).not.toBe(t);
  await page.context().close();
});

test('ticks are readable in dark mode', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, true);
  // Check it really is showing a dark palette, so this test can't quietly end up testing a light one.
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-mode'))).toBe('dark');
  // Breakfast logged (its idea): Today is a day plan (option A, 16 Dec), so Today's row says "Logged" and the tick is
  // on Eat.
  await hadIdea(page);
  await expect(page.locator('ul.timeline li.row.plan.done', { hasText: 'Breakfast' })).toContainText('Logged');
  // "Logged" is readable: its text on its own ground.
  expect(await markContrast(page, 'ul.timeline li.row.plan.done .okmark')).toBeGreaterThanOrEqual(4.5);
  // The meal tick on Eat.
  await toTab(page, 'Nutrition');
  await expect.poll(() => tickContrast(page, 'ul.meals li.row.done .tick.on')).toBeGreaterThanOrEqual(4.5);
  // Put it back for the other tests on this account.
  await page.locator('ul.meals li.row.done button.rowbtn').first().click();
  await page.locator('#sheet').getByRole('button', { name: 'Not had after all' }).click();
  await expect(page.locator('ul.meals li.row.done')).toHaveCount(0);
  await page.context().close();
});

test('"Mark as done" is offered only for what is happening now', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL);
  const today = new Date();
  const at = (h: number, m: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m);
  // 11:55: the test profile's 12:00–12:30 block is next, not yet started (and it is not a gym session, which never
  // offers "Mark as done" anyway, so the check below means something).
  await page.clock.setFixedTime(at(11, 55));
  await page.reload();
  await expect(page.locator('.todayhero')).toContainText(MARK.block);
  expect(await page.locator('.todayhero').getByRole('button', { name: 'Mark as done' }).count()).toBe(0);
  // 12:15: the 12:00–12:30 block in the test profile is happening now.
  await page.clock.setFixedTime(at(12, 15));
  await page.reload();
  await expect(page.locator('.todayhero')).toContainText(MARK.block);
  await expect(page.locator('.todayhero').getByRole('button', { name: 'Mark as done' })).toBeVisible();
  await page.context().close();
});

test('week-1 notes start folded', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL);
  const notes = page.getByRole('button', { name: /Notes for today/ });
  await expect(notes).toBeVisible();
  await expect(notes).toHaveAttribute('aria-expanded', 'false');
  await page.context().close();
});

test('"not training today" follows the lifts-a-week setting', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL);
  // On a Monday, which has a gym session in the test profile (a workout's menu is for its own day).
  const n = new Date();
  await page.clock.setFixedTime(new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 10, 0));
  await page.reload();
  // The row's menu: a right click (or a press and hold) on the workout row.
  await page.locator('ul.timeline li.row.gym button.rowbtn').click({ button: 'right' });
  await page.locator('#sheet').getByRole('button', { name: 'Not training today' }).click();
  // The row stays in place, done, saying so, with its own Undo.
  const row = page.locator('ul.timeline li.row.done', { hasText: 'Not training today' });
  await expect(row.getByText('Any two days a week works.')).toBeVisible();
  await row.getByRole('button', { name: 'Undo' }).click(); // put it back
  await page.context().close();
});
