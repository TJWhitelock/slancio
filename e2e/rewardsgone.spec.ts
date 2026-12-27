// The rewards, the Advent calendar and its games went on 26 Dec: in December, with festive mode on, nothing of them is
// on Today, You or in the bell, and the calendar's old address opens Today. Made-up data only.
import { test, expect } from '@playwright/test';
import { fixtureLogs, seed } from './fixture.ts';

/** 9 December 2026, midday in London: once door 9 of the calendar. */
const DEC9 = new Date('2026-12-09T12:00:00Z');

test('in December: no Advent row, Milestones or good weeks on You, nothing in the bell, and #today/advent opens Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'rewardsgone@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(DEC9);
  // A month of workouts: once a 10th workout milestone and the good weeks' line.
  await seed(page, fixtureLogs('2026-12-09', 'mfp'));
  await page.goto('/#today/advent');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#app.v-today')).toBeVisible();
  // Festive mode is on, as it is by default in December.
  await expect(page.locator('html')).toHaveAttribute('data-season', 'festive');
  await expect(page.getByRole('heading', { name: 'Advent calendar' })).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText(/Advent/);
  // The bell: nothing from Slancio.
  await page
    .locator('#app .topbar')
    .getByRole('button', { name: /^Notifications/ })
    .click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Notifications');
  await expect(page.locator('#app')).not.toContainText(/Advent|From Slancio/);
  // You: no Advent row, no Milestones, no good weeks.
  await page.goto('/#you');
  await expect(page.locator('#app.v-you')).toBeVisible();
  await expect(page.getByText('Week review')).toBeVisible();
  await expect(page.locator('#app')).not.toContainText(/Advent|Milestones|good week/i);
  await ctx.close();
});
