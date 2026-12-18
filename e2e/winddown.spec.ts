// Ranked list 3 (17 Dec): the wind-down is protected. Plan week says when study sits in the hour before bed (with a
// free time, never moved by itself), and asks once about a night under 7 hours in bed; the answer is only kept.
import { test, expect } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

test('Plan week: study in the wind-down says so, and a short night in bed is asked about once', async ({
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
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill(
    'textarea[aria-label="Profile text"]',
    fixtureProfile(undefined, (c) => {
      // Wednesday's study runs into the hour before bed (22:30); Thursday night is 23:45 to 06:00 in bed.
      for (const b of c.schedule[3] ?? []) if (b.kind === 'study') Object.assign(b, { s: '21:45', e: '22:30' });
      for (const b of c.schedule[4] ?? []) if (/bed/i.test(b.label)) b.s = '23:45';
      for (const b of c.schedule[5] ?? []) if (/^wake/i.test(b.label)) b.s = '06:00';
    }),
  );
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  await expect(page.locator('#app')).toContainText('In wind-down');
  const ask = page.getByRole('group', { name: 'In bed Thu 23:45–06:00' });
  await expect(ask).toContainText('That’s under 7 hours. Is this your usual sleep, or the time you’re in bed?');
  await ask.getByRole('button', { name: 'Time in bed' }).click();
  await expect(ask).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Usual sleep' }).click();
  await expect(ask).toHaveCount(0);
  await ctx.close();
});
