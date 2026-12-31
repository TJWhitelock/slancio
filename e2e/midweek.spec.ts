// A plan that starts mid-week (G3a, 31 Dec: a new plan starts the day set-up finishes), from a real first run on a
// Wednesday, at 390 px in light and dark: Monday and Tuesday are before the plan, to read only, and every page shows
// the first week's share of the targets (M1). The e2e fixture's plans start on a Monday, so this is the one walk of a
// first run that starts mid-week. Screenshots go to SHOTS. Made-up person only.
import { expect, type Locator, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { firstRun, goTab, openYou, setupFlow, toTab, toWeekReview } from './shell.ts';

const SHOTS = process.env.MIDWEEK_SHOTS ?? 'shots/midweek';
/** Wednesday 13 Jan 2027, 09:00. */
const WED = new Date(2027, 0, 13, 9, 0);
const STARTS = 'Your plan starts Wed 13 Jan';

/** A full-page shot in light, then in dark. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
}
/** No "0 of 0" on the page (H4: a figure with nothing to count isn't shown). */
const noZeroOfZero = (app: Locator): Promise<void> => expect.soft(app).not.toContainText(/\b0 of 0\b/);
/** A workout figure of the whole week's 3: "of 3", not "of 3 h …" (study's share is 3 h 35). */
const OF_THREE = /\bof 3(?!\s*h)\b/;

test('a plan set up on a Wednesday: Monday and Tuesday before it, to read; the first week’s figures everywhere', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who('midweek@example.com'), url: baseURL }]);
  const page = await ctx.newPage(),
    app = page.locator('#app');
  await page.clock.setFixedTime(WED);
  await page.goto('/');
  // Welcome through set-up: weights on Monday, Wednesday and Friday (3 a week), 5 h of study a week, Your day.
  await firstRun(page, { first: 'Mo', areas: ['Exercise', 'Study', 'Your week'], flow: 'stay' });
  await setupFlow(page);
  await expect(page.locator('#tabs')).toBeVisible();

  // Today: the strip's Monday and Tuesday are before the plan, with nothing counted on them; Wednesday is today and
  // Friday, a gym day, has its plan.
  const strip = page.locator('.daynav .days .dayb'),
    said = (i: number): Locator => strip.nth(i).locator('.sr');
  await expect(strip).toHaveCount(7);
  for (const i of [0, 1]) {
    await expect.soft(said(i)).not.toContainText(/done|planned|today|day off/);
    await expect.soft(strip.nth(i)).not.toHaveClass(/\bfull\b/);
  }
  await expect.soft(said(2)).toContainText(/today, 0 of \d+ done/);
  await expect.soft(said(4)).toContainText(/\d+ planned/);
  await expect.soft(app.getByRole('heading', { name: STARTS })).toHaveCount(0);
  await noZeroOfZero(app);
  await shoot(page, 'today-wed');

  // Monday's day: read-only, saying when the plan starts.
  await strip.nth(0).click();
  await expect(app.getByRole('heading', { name: STARTS, exact: true })).toBeVisible();
  await expect
    .soft(app.locator('main button[aria-pressed], ul.timeline button, ul.habits button, ul.habits input'))
    .toHaveCount(0);
  await expect.soft(page.locator('.fab')).toHaveCount(0);
  await expect.soft(app.getByRole('button', { name: /^(Start workout|Mark as done|Start timer)$/ })).toHaveCount(0);
  await noZeroOfZero(app);
  await shoot(page, 'today-mon');
  await strip.nth(2).click();
  await expect(app.getByRole('heading', { name: STARTS })).toHaveCount(0);

  // Plan week: nothing to tap for Monday or Tuesday (the days to fit start today), and the first week's share of the
  // workouts: Wednesday's and Friday's, 2.
  await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).tap();
  await expect(app.locator('.navbar h1')).toHaveText('Plan week');
  await expect(app.locator('.fitday h3').first()).toContainText('Wed 13 Jan');
  for (const d of ['2027-01-11', '2027-01-12']) {
    await expect.soft(app.locator(`#pw-d-${d}, [data-opener^="pw-${d}"], [data-opener="pw-work-${d}"]`)).toHaveCount(0);
  }
  await expect.soft(app.getByRole('button', { name: /Mon 11 Jan|Tue 12 Jan/ })).toHaveCount(0);
  await expect.soft(app.getByRole('radio', { name: /^Normal/ })).toContainText('2 workouts');
  // Busy takes one off those two, as off a whole week's (31 Dec loose ends).
  await expect.soft(app.getByRole('radio', { name: /^Busy/ })).toContainText('1 workout ·');
  await expect.soft(app).not.toContainText('3 workouts');
  await noZeroOfZero(app);
  await shoot(page, 'planweek');

  // Exercise: Lifts 0 of 2.
  await toTab(page, 'Today');
  await goTab(page, 'Exercise');
  await expect(app.locator('.thisweek .row', { hasText: 'Lifts' }).locator('.val')).toHaveText('0 of 2');
  await noZeroOfZero(app);
  await shoot(page, 'exercise');

  // You: Workouts 0 of 2, and no whole-week figure.
  await openYou(page);
  const figs = app.locator('dl.figs');
  await expect(figs.locator('> div', { has: page.locator('dt', { hasText: /^Workouts$/ }) })).toContainText('0 of 2');
  await expect.soft(figs).not.toContainText(OF_THREE);
  await expect.soft(figs).not.toContainText('of 5 h');
  await noZeroOfZero(app);
  await shoot(page, 'you');

  // Week review: the lines are the first week's (they add up to its score).
  await toWeekReview(page);
  const lines = app.locator('ul.targets');
  await expect(lines).toContainText('0 of 2');
  await expect.soft(lines).not.toContainText(OF_THREE);
  await expect.soft(lines).not.toContainText('of 5 h');
  await noZeroOfZero(app);
  await shoot(page, 'weekreview');
  await ctx.close();
});
