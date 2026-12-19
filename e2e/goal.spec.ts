// Running batch 2, #14–#17 in the browser, on a touch phone: "Train for something" from the cardio plan, every answer
// needed, the plan shown before saving; a date 10 weeks away for a half marathon from a 1-hour run is short, so it says
// what it reaches and offers four choices with nothing picked; the walk-break plan saves; the cardio plan shows the
// goal, the week of the plan and the whole plan; stopping goes back to your own week. Made-up data only.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { lastWeek, toTab } from './shell.ts';
import { pickDate } from './pick.ts';

async function open(browser: Browser, baseURL: string, user: string, at: Date) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('I was sent a profile file').tap();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile(lastWeek(0, 12)));
  await page.getByRole('button', { name: 'Import and start' }).tap();
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('train for a half marathon: the date check, the walk-break plan, the plan page, and stopping', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Tuesday 08:00; race day the Saturday of the tenth week, this one being the first.
  const page = await open(browser, baseURL, 'goalplan@example.com', lastWeek(1, 8)),
    race = iso(lastWeek(9 * 7 + 5));
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).tap();
  await app(page).getByRole('button', { name: 'Train for something' }).tap();
  const s = sheet(page);
  await expect(s.locator('.shead h2')).toHaveText('Train for something');
  for (const r of await s.getByRole('radiogroup', { name: 'What for' }).getByRole('radio').all())
    await expect(r).toHaveAttribute('aria-checked', 'false');
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s.getByRole('alert')).toHaveText(
    'Choose what you’re training for, the date, your longest run, how long you’ve been running, the days you can run.',
  );
  await s.getByRole('radiogroup', { name: 'What for' }).getByRole('radio', { name: 'Half marathon' }).tap();
  await s.getByRole('radiogroup', { name: 'Race day' }).getByRole('radio', { name: 'On a date' }).tap();
  await pickDate(page, 'The date', race);
  await s.getByLabel('Your longest run in the last 30 days, in minutes').fill('60');
  await s
    .getByRole('radiogroup', { name: 'How long you’ve been running' })
    .getByRole('radio', { name: '6 months or more' })
    .tap();
  const days = s.getByRole('group', { name: 'Days you can run' });
  for (const d of ['Tue', 'Thu', 'Sat']) await days.getByRole('button', { name: d }).tap();
  await s.getByRole('radiogroup', { name: 'Long run on' }).getByRole('radio', { name: 'Sat' }).tap();
  // The date check: short, so what it reaches and four choices, nothing picked.
  const plan = s.getByRole('region', { name: 'Your plan' });
  await expect(plan).toContainText(
    'There are 10 weeks to go. Stepping up from your 1 hour run gets to about 1 h 35 min by then.',
  );
  const choose = plan.getByRole('radiogroup', { name: 'Choose one' });
  await expect(choose.getByRole('radio')).toHaveCount(4);
  for (const r of await choose.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose one of the options.');
  await choose.getByRole('radio', { name: /^Finish with planned walk breaks/ }).tap();
  await expect(plan.locator('.goalweeks li')).toHaveCount(10);
  await expect(plan.locator('.goalweeks li').last()).toContainText('Race week');
  await s.screenshot({ path: 'test-results/goal-sheet.png' });
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(page.locator('#toast')).toContainText('Plan saved');
  await expect(s).toHaveCount(0);

  // The cardio plan: the goal, the week of the plan, this week's runs, the whole plan.
  await expect(app(page).locator('#cp-h')).toContainText('Half marathon');
  await expect(app(page).locator('.cphero .hsub')).toContainText('Week 1 of 10 · 0 of 3 done');
  const wk = app(page).getByRole('region', { name: 'This week' });
  await expect(wk).toContainText('65 min: run 9 min, walk 1 min, chatty pace');
  await expect(app(page).getByRole('region', { name: 'The whole plan' }).locator('li')).toHaveCount(10);
  // Let the sheet's closing animation finish before the picture.
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/goal-page.png', fullPage: true });
  // Other sessions: running isn't offered (the plan has the runs).
  await app(page).getByRole('button', { name: 'Add a ride, swim, row or class' }).tap();
  await expect(
    sheet(page).getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }),
  ).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Cancel' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  // Stopping goes back to your own week.
  await app(page).getByRole('button', { name: 'Stop training for this' }).tap();
  await expect(page.locator('#toast')).toContainText('Plan stopped: your own week');
  await expect(app(page).locator('.cphero .over')).toContainText('Your own week');
  await page.context().close();
});
