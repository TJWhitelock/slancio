// Ranked list 3 (17 Dec): the wind-down is protected. Plan week says when study sits in the hour before bed (with a
// free time, never moved by itself). A short night in bed is not asked about (final walkthrough, 23 Dec: no health
// questions).
import { test, expect } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';

test('Plan week: study in the wind-down says so, and a short night in bed is not asked about', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'winddown@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  // This week's Monday, or the first with a wind-down (planner.ts WIND_FROM) if that is later.
  const n = new Date(),
    now = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0),
    from = new Date(2026, 11, 21, 9, 0),
    mon = now < from ? from : now;
  await page.clock.setFixedTime(mon);
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      // Wednesday's study runs into the hour before bed (22:30); Thursday night is 23:45 to 06:00 in bed.
      for (const b of c.schedule[3] ?? []) if (b.kind === 'study') Object.assign(b, { s: '21:45', e: '22:30' });
      for (const b of c.schedule[4] ?? []) if (/bed/i.test(b.label)) b.s = '23:45';
      for (const b of c.schedule[5] ?? []) if (/^wake/i.test(b.label)) b.s = '06:00';
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  await expect(page.locator('#app')).toContainText('In wind-down');
  await expect(page.locator('#app')).not.toContainText('In bed Thu');
  await expect(page.locator('#app')).not.toContainText(/under 7 hours|usual sleep/i);
  await ctx.close();
});
