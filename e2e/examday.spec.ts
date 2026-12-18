// Ranked list 2 (17 Dec): nothing proposed on an exam day. The plan's study block is off Today and Study that day,
// Study says "Exam day", and a block can still be added by hand.
import { test, expect } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { openSettings, toTab } from './shell.ts';
import { setExamDate } from './pick.ts';

test('an exam day proposes no study for its plan, says so on Study, and a block can be added anyway', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'examday@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  // A weekday (the starter plan studies Monday to Friday) on or after the first day the rule applies (dated.ts
  // EXAM_DAY_FROM, a Friday).
  const n = new Date(),
    from = new Date(2026, 11, 18, 9, 0),
    day = n < from ? from : new Date(n.getFullYear(), n.getMonth(), n.getDate(), 9, 0);
  while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
  await page.clock.setFixedTime(day);
  const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  // Before the exam is set: today's study block is there.
  await toTab(page, 'Study');
  const todaySec = page.getByRole('region', { name: 'Today', exact: true });
  await expect(todaySec).not.toContainText('No study planned today');
  await expect(page.getByRole('group', { name: 'Exam day' })).toHaveCount(0);
  // The exam is today.
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).click();
  await setExamDate(page, iso);
  await toTab(page, 'Study');
  const card = page.getByRole('group', { name: 'Exam day' });
  await expect(card).toContainText('No study is proposed for it today.');
  await expect(todaySec).toContainText('No study planned today');
  // Today's day plan has no study row either (the starter plan's study is at 19:30).
  await toTab(page, 'Today');
  const plan = page.locator('#app ul.timeline');
  await expect(plan.first()).toBeVisible();
  await expect(plan.getByText('19:30')).toHaveCount(0);
  // A block can still be added by hand, with Study chosen.
  await toTab(page, 'Study');
  await card.getByRole('button', { name: 'Add a block anyway' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Add to your day' })).toBeVisible();
  await expect(page.locator('#sheet').getByLabel('Study minutes (if you have not set times)')).toBeVisible();
  await ctx.close();
});
