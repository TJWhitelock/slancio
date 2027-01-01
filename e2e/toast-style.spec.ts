// Fewer, quieter messages (toast plan, 22 Dec; the owner answered "Recommended" to all three questions). A change that
// is there on screen (a row added) shows no message, and a screen reader still hears its words from the hidden live
// region. A removal keeps its message with Undo, now a light card with the Undo in the accent, 44 px to tap, above the
// tab bar. A note the screen can't show (a target that counts from next week, with Undo) stays a message too, and in
// Night it is a dark card with a faint edge whose words and Undo read clearly. The clock is a fixed date and stands
// still once the app is open. Each test signs in as its own made-up person. Screenshots go with the test results.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { pickChoice } from './pick.ts';
import { addToToday, lastWeek, openSettings, said, toTab } from './shell.ts';

const SHOTS = 'test-results/toast-after';
/** Last week's Wednesday, mid-morning: a raise to the week's target counts from next week. */
const AT = lastWeek(2, 10);
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function open(browser: Browser, baseURL: string, user: string, night = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  await seed(
    page,
    fixturePlan(AT, (c) => {
      c.settings.start = iso(lastWeek(-14, 12));
      c.settings.lifts = 4;
      if (night) c.settings.look = 'night';
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Today');
  return page;
}
const shown = (p: Page) => p.locator('#toast.on');
const row = (p: Page, name: string) => p.locator('ul.timeline li.row', { hasText: name });
async function add(page: Page, name: string): Promise<void> {
  await addToToday(page);
  await page.locator('#sheet').getByLabel('What is it').fill(name);
  await page.locator('#sheet .shead').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
}
/** WCAG contrast of two CSS colours (rgb or rgba over the second). */
async function contrast(page: Page, fg: string, bg: string): Promise<number> {
  return page.evaluate(
    ({ a, b }) => {
      const rgb = (c: string): number[] => (c.match(/[\d.]+/g) ?? []).map(Number);
      const lum = ([r = 0, g = 0, bl = 0]: number[]): number => {
        const f = (v: number): number => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
      };
      const [l1, l2] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
      return ((l1 ?? 0) + 0.05) / ((l2 ?? 0) + 0.05);
    },
    { a: fg, b: bg },
  );
}
const styleOf = (page: Page, sel: string, prop: string): Promise<string> =>
  page.locator(sel).evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);

test('a row added shows no message, and the live region reads its words', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toastquieta@example.com');
  await add(page, 'Quiet test');
  await expect(row(page, 'Quiet test')).toHaveCount(1);
  await expect(said(page)).toHaveText('Added');
  await expect(said(page)).toHaveAttribute('role', 'status');
  await expect(shown(page)).toHaveCount(0);
  // Hidden from sight: no room taken on the screen.
  const box = await said(page).boundingBox();
  expect(Math.round(box?.width ?? 0)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${SHOTS}/390-b-added.png` });
  await page.context().close();
});

test('a removal keeps its Undo: a light card, Undo in the accent and 44 px, above the tab bar, and it works', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toastundoa@example.com');
  await add(page, 'Undo test');
  await row(page, 'Undo test')
    .getByRole('button', { name: /^Options for/ })
    .click();
  await page.locator('#sheet').getByRole('button', { name: 'Remove from today' }).click();
  await expect(row(page, 'Undo test')).toHaveCount(0);
  await expect(shown(page)).toContainText('Removed');
  const undo = shown(page).getByRole('button', { name: 'Undo' });
  const u = await undo.boundingBox(),
    t = await shown(page).boundingBox(),
    tabs = await page.locator('#tabs').boundingBox();
  if (!u || !t || !tabs) throw new Error('no toast, Undo or tab bar');
  expect(Math.round(u.height)).toBeGreaterThanOrEqual(44);
  expect(Math.round(u.width)).toBeGreaterThanOrEqual(44);
  expect(t.y + t.height).toBeLessThanOrEqual(tabs.y);
  // The surface colour with a hairline edge, ink words at 400, the Undo in the accent at 600 and not underlined.
  const [bg, surface, accent] = await page.evaluate(() => {
    const r = getComputedStyle(document.documentElement),
      probe = document.createElement('i');
    document.body.append(probe);
    const to = (v: string): string => {
      probe.style.color = v;
      return getComputedStyle(probe).color;
    };
    const out = [
      getComputedStyle(document.querySelector('#toast.on') as Element).backgroundColor,
      to(r.getPropertyValue('--surface')),
      to(r.getPropertyValue('--accent')),
    ];
    probe.remove();
    return out;
  });
  expect(bg).toBe(surface);
  expect(await styleOf(page, '#toast.on button', 'color')).toBe(accent);
  expect(await styleOf(page, '#toast.on', 'font-weight')).toBe('400');
  expect(await styleOf(page, '#toast.on button', 'text-decoration-line')).toBe('none');
  expect(await styleOf(page, '#toast.on', 'border-top-width')).toBe('1px');
  await page.screenshot({ path: `${SHOTS}/390-a-removed.png` });
  await undo.click();
  await expect(row(page, 'Undo test')).toHaveCount(1);
  await expect(shown(page)).toHaveCount(0);
  await expect(said(page)).toHaveText('Put back');
  await page.context().close();
});

test('in Night, a next-week note is a dark card whose words read clearly, with Undo (a planned change)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toastnighta@example.com', true);
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Your day/ })
    .click();
  await page.getByRole('button', { name: 'Add a workout day' }).click();
  await pickChoice(page, 'Day', 'Tuesday');
  await page.locator('#sheet').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Raise to 5' }).click();
  await expect(shown(page).locator('span')).toHaveText('From next week: five workouts a week.');
  await expect(shown(page).getByRole('button', { name: 'Undo' })).toHaveCount(1);
  const bg = await styleOf(page, '#toast.on', 'background-color'),
    ink = await styleOf(page, '#toast.on', 'color');
  // A dark card, not a white slab: darker than its words, and its words at least 4.5:1 on it.
  expect(await contrast(page, ink, bg)).toBeGreaterThanOrEqual(4.5);
  expect(await contrast(page, bg, 'rgb(0, 0, 0)')).toBeLessThan(2);
  await page.screenshot({ path: `${SHOTS}/390-c-night-next-week.png` });
  await page.context().close();
});

test('in Night, the Undo is the accent on a dark card (not an underlined word on a white slab), and reads clearly', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'toastnightb@example.com', true);
  await add(page, 'Night undo');
  await row(page, 'Night undo')
    .getByRole('button', { name: /^Options for/ })
    .click();
  await page.locator('#sheet').getByRole('button', { name: 'Remove from today' }).click();
  await expect(shown(page)).toContainText('Removed');
  const bg = await styleOf(page, '#toast.on', 'background-color'),
    accent = await styleOf(page, '#toast.on button', 'color'),
    ink = await styleOf(page, '#toast.on', 'color');
  // A dark card: near black, as the page is; before, Night's bar was near-white.
  expect(await contrast(page, bg, 'rgb(0, 0, 0)')).toBeLessThan(2);
  // The Undo in the palette's accent, not underlined, unlike the words beside it.
  const want = await page.evaluate(() => {
    const probe = document.createElement('i');
    document.body.append(probe);
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--accent');
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  expect(accent).toBe(want);
  expect(accent).not.toBe(ink);
  expect(await styleOf(page, '#toast.on button', 'text-decoration-line')).toBe('none');
  expect(await contrast(page, accent, bg)).toBeGreaterThanOrEqual(4.5);
  expect(await contrast(page, ink, bg)).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: `${SHOTS}/390-a-night-removed.png` });
  await page.context().close();
});
