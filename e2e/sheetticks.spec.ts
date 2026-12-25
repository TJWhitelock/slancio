// A sheet's choices with large text (review of the set-up fixes, 25 Dec): a choice sheet's and a tick list's words
// never run under the tick on the right, even a long choice that wraps. At 320 px with 200% text, and with 150% text at
// the app's largest type. Made-up people and plans only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { iso } from '../src/shared/model/dates.ts';
import { fixtureLogs, seed, who } from './fixture.ts';
import { firstRun, setupFlow } from './shell.ts';

const AT = new Date(2026, 11, 15, 8, 8);
const LONG = 'Run 9 min, walk 1 min each time, then repeat until the end';
const SIZES = [
  ['0.9', '200%'],
  ['1.35', '200%'],
  ['1.35', '150%'],
] as const;

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  return ctx.newPage();
}
/** The chosen row in the open sheet given a long name, then at each size how far its words reach against where its tick
 *  starts (the tick is drawn at the row's right edge). */
async function clearOfTick(page: Page, row: string): Promise<string[]> {
  await page.locator(row).evaluate((b, long) => {
    const t = [...b.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim());
    if (t) t.textContent = long;
  }, LONG);
  const out: string[] = [];
  for (const [fs, pct] of SIZES) {
    await page.evaluate(
      (o) => {
        document.documentElement.style.setProperty('--fs', o.fs);
        document.documentElement.style.fontSize = o.pct;
      },
      { fs, pct },
    );
    const m = await page.locator(row).evaluate((b) => {
      const r = b.getBoundingClientRect(),
        a = getComputedStyle(b, '::after'),
        // The tick is a 12 by 6 box turned 45°: a little wider than its box, so 2 px kept clear.
        tick = r.right - Number.parseFloat(a.right) - Number.parseFloat(a.width) - 2,
        words = document.createRange();
      words.selectNodeContents(b);
      const right = Math.max(...[...words.getClientRects()].map((q) => q.right));
      return { tick, right, lines: new Set([...words.getClientRects()].map((q) => Math.round(q.top))).size };
    });
    expect(m.lines, `${fs}/${pct}: the long choice wraps`).toBeGreaterThan(1);
    if (m.right > m.tick)
      out.push(`type ${fs}, ${pct}: words reach ${m.right.toFixed(1)}, tick from ${m.tick.toFixed(1)}`);
  }
  return out;
}

test('a choice sheet’s long choice stays clear of its tick with large text', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sheettick@example.com');
  await page.clock.install({ time: AT });
  await seed(page, fixtureLogs(iso(AT)));
  await page.goto('/#exercise/own');
  await expect(page.locator('#app h1').first()).toHaveText('Your own split');
  await page.getByRole('button', { name: /^Start from/ }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('radiogroup', { name: 'Start from' })).toBeVisible();
  expect(await clearOfTick(page, '#sheet .optlist button[aria-checked="true"]')).toEqual([]);
  await page.context().close();
});

test('a tick list’s long choice stays clear of its tick with large text', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sheettickb@example.com');
  await page.goto('/');
  await firstRun(page, { first: 'Alex', areas: ['Nutrition'], flow: 'stay' });
  await setupFlow(page, { until: 'diet-main' });
  await page
    .locator('#app')
    .getByRole('group', { name: 'Allergies', exact: true })
    .locator('button[aria-haspopup="dialog"]')
    .click();
  const list = page.locator('#sheet').getByRole('group', { name: 'Allergies', exact: true });
  await list.getByRole('checkbox').nth(1).click();
  await expect(list.getByRole('checkbox').nth(1)).toHaveAttribute('aria-checked', 'true');
  expect(await clearOfTick(page, '#sheet .ticklist .optlist button[aria-checked="true"]')).toEqual([]);
  await page.context().close();
});
