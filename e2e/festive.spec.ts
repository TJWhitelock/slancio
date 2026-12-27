// Festive mode on a phone (owner, 15 Dec; Fable's review): on by default in December, pine buttons, the snow pattern
// and a hat on each picture loading under the real CSP, Today's countdown and Christmas Eve, the switch in Appearance
// saying until when, and gone by itself on 1 January. Off from its switch, it all goes; on again, it is back. London
// dates fixed in December. Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureLogs, seed } from './fixture.ts';

/** 9 December 2026, midday in London. */
const DEC9 = new Date('2026-12-09T12:00:00Z');

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(DEC9);
  // A month of logs: a first day's Start here has no countdown (readiness P11).
  await seed(page, fixtureLogs('2026-12-09'));
  return page;
}
/** Settings › Appearance, from You's gear. */
async function toAppearance(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'You', exact: true }).tap();
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  await page.getByRole('button', { name: /^Appearance/ }).tap();
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
}
const accent = (page: Page): Promise<string> =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase());

test('pine, with snow, hats and the countdown under the real CSP; the switch says until when; gone on 1 January', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'festivelook@example.com');
  const blocked: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to load/i.test(m.text())) blocked.push(m.text());
  });
  const pics = new Map<string, number>();
  page.on('response', (r) => {
    if (/\.svg(\?|$)/.test(r.url())) pics.set(r.url().split('/').pop() ?? '', r.status());
  });
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  // On by default in December: the attribute, Sage's pine buttons, the page pattern and the countdown.
  await expect(page.locator('html')).toHaveAttribute('data-season', 'festive');
  expect(await accent(page)).toBe('#2f6b4f');
  await expect(page.getByText('16 days to Christmas')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toMatch(/snow-light.*\.svg/);
  // The hat on You's picture (the tab bar's).
  const hat = await page.evaluate(
    () => getComputedStyle(document.querySelector('#tabs .avt') as Element, '::after').backgroundImage,
  );
  expect(hat).toMatch(/hat.*\.svg/);
  await expect
    .poll(() => [...pics.entries()].filter(([n]) => /snow-light|hat/.test(n)).every(([, s]) => s === 200))
    .toBe(true);
  // Christmas Eve: the line says so (the app moves to the new day on a reload).
  await page.clock.setFixedTime(new Date('2026-12-24T12:00:00Z'));
  await page.reload();
  await expect(page.getByText('Christmas Eve', { exact: true })).toBeVisible();
  // Appearance: no Festive colour; the switch says until when.
  await toAppearance(page);
  await expect(page.getByRole('radio', { name: 'Festive' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Festive mode' })).toHaveAccessibleDescription('Until 31 Dec');
  // 1 January: gone by itself, no switch, Berry again.
  await page.clock.setFixedTime(new Date('2027-01-01T12:00:00Z'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-season', 'festive');
  await expect(page.getByRole('switch', { name: 'Festive mode' })).toHaveCount(0);
  expect(await accent(page)).not.toBe('#2f6b4f');
  expect(blocked).toEqual([]);
  await page.context().close();
});

test('switched off, the look and the countdown go; on again, they are back', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'festiveoff@example.com');
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('16 days to Christmas')).toBeVisible();
  await toAppearance(page);
  const sw = page.getByRole('switch', { name: 'Festive mode' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.tap();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('html')).not.toHaveAttribute('data-season', 'festive');
  // Saved: still off after a reload, with no countdown on Today.
  await page.goto('/#today');
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-season', 'festive');
  await expect(page.getByText('16 days to Christmas')).toHaveCount(0);
  await toAppearance(page);
  await page.getByRole('switch', { name: 'Festive mode' }).tap();
  await expect(page.getByRole('switch', { name: 'Festive mode' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-season', 'festive');
  await page.goto('/#today');
  await expect(page.getByText('16 days to Christmas')).toBeVisible();
  await page.context().close();
});
