// "Different time at weekends" follows the days the person could lift (31 Dec, Tom from his phone: all 7 "Days you
// could lift", 3 sessions, Start time 21:00, and the switch never appeared, as the 3 workouts landed on weekdays). In
// the browser on a touch phone at 390 px, light and dark: the switch is there for his exact answers, and a weekend time
// set with no weekend workout this week is still there after Next and coming back. Screenshots go to SHOTS. Made-up
// people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { addSubject, pickChip, pickTime } from './pick.ts';
import { aboutYou, openSettings, setupFlow, stepTo, toTab } from './shell.ts';

const SHOTS = process.env.WK_SHOTS ?? 'test-results/weekendavail';

async function phone(browser: Browser, baseURL: string, user: string, at?: Date): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  if (at) await page.clock.install({ time: at });
  await page.goto('/');
  return page;
}
/** A shot of the screen in light, then in dark. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png` });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png` });
  await page.emulateMedia({ colorScheme: 'light' });
}
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
const days = (page: Page) => page.getByRole('group', { name: 'Days you could lift', exact: true });
const weekendRow = (page: Page) => page.getByRole('switch', { name: 'Different time at weekends' });
const weekendTime = (page: Page) => page.getByRole('button', { name: /^Weekend start time/ });
const ALL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

test('Tom’s case: all 7 lift days, 3 sessions at 21:00 shows Different time at weekends; a weekend time is kept after Next, coming back and a reload', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Monday morning: Your first week is the whole week (it shows what is left of it, set-up audit C16), so the
  // walk doesn't hang on the time of day.
  const page = await phone(browser, baseURL, 'weekendall@example.com', new Date(2027, 0, 11, 9, 0));
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training'] }, until: 'ex-lift-week' });
  // Weekdays only first: no switch.
  for (const d of ALL.slice(0, 5)) await days(page).getByRole('button', { name: d }).click();
  await stepTo(page, 'Weight training sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'How long', exact: true }), '45 min');
  await pickTime(page, 'Start time (optional)', '21:00');
  await expect(weekendRow(page)).toHaveCount(0);
  // Saturday and Sunday too: all 7, as Tom ticked them. The 3 workouts still land on weekdays, and the switch is there.
  for (const d of ALL.slice(5)) await days(page).getByRole('button', { name: d }).click();
  for (const d of ALL)
    await expect(days(page).getByRole('button', { name: d })).toHaveAttribute('aria-pressed', 'true');
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'false');
  await expect(weekendTime(page)).toHaveCount(0);
  expect(((await weekendRow(page).boundingBox())?.height ?? 0) >= 44).toBe(true);
  await weekendRow(page).scrollIntoViewIfNeeded();
  await shoot(page, 'tom-switch-off');
  await weekendRow(page).click();
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'true');
  await expect(weekendTime(page)).toContainText('Not set');
  // On: the pair reads Weekday … and Weekend …, with what blank means under the weekend one (walkthrough, 31 Dec).
  await expect(page.getByRole('button', { name: /^Weekday start time/ })).toContainText('21:00');
  await expect(weekendTime(page)).toHaveAccessibleDescription('Leave blank for any time at weekends.');
  await weekendTime(page).scrollIntoViewIfNeeded();
  await shoot(page, 'tom-labels');
  await pickTime(page, 'Weekend start time (optional)', '10:00');
  await expect(weekendTime(page)).toContainText('10:00');
  await expect(weekendTime(page)).toHaveAccessibleDescription('');
  // Off and on again on the same visit: the 10:00 typed comes back.
  await weekendRow(page).click();
  await expect(weekendTime(page)).toHaveCount(0);
  await weekendRow(page).click();
  await expect(weekendTime(page)).toContainText('10:00');
  await weekendTime(page).scrollIntoViewIfNeeded();
  await shoot(page, 'tom-switch-on');
  await next(page).click();
  // Your day was asked first (set-up audit C2): on to Your first week.
  await setupFlow(page, { until: 'Your first week' });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  // No workout at the weekend this week: the week's workouts at 21:00, none at 10:00.
  const week = page.getByRole('list', { name: 'Your first week' });
  await expect(week).toContainText('21:00');
  await expect(week).not.toContainText('10:00');
  // The Times row says the weekend time kept, though no workout is at the weekend this week (walkthrough, 31 Dec).
  const times = page.getByRole('button', { name: /^Change times\./ });
  await expect(times).toHaveAccessibleName('Change times. Gym 21:00, weekends 10:00');
  await times.scrollIntoViewIfNeeded();
  await shoot(page, 'tom-times-row');
  // Coming back to Your training week: the switch is still on, with 10:00.
  await page.getByRole('button', { name: /^Change times\./ }).click();
  await expect(page.locator('section.flowstep[data-page="ex-lift-week"]')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Weekday start time/ })).toContainText('21:00');
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'true');
  await expect(weekendTime(page)).toContainText('10:00');
  await weekendTime(page).scrollIntoViewIfNeeded();
  await shoot(page, 'tom-switch-back');
  // Set-up finished and the app opened again: Settings › Exercise › Your training week, and the weekend time is still
  // there with no weekend workout to hold it.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  // As on another phone, or once this phone's set-up answers have gone (a week): only what is saved is left to read.
  await page.evaluate(() => localStorage.removeItem('plantracker:setupdraft'));
  await page.reload();
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Exercise/ })
    .click();
  await page
    .locator('#app')
    .getByRole('button', { name: /^Days and times/ })
    .click();
  await expect(page.locator('section.flowstep[data-page="ex-lift-week"]')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Weekday start time/ })).toContainText('21:00');
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'true');
  await expect(weekendTime(page)).toContainText('10:00');
  await page.context().close();
});

test('Settings › Study: a study time set after set-up, weekends 10:00, and Saturday’s and Sunday’s study at 10:00 on Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Wednesday morning: the test reads the coming Saturday and Sunday, and today must be a weekday (it failed on a real Saturday after 10:00).
  const page = await phone(browser, baseURL, 'studysetwkend@example.com', new Date(2027, 0, 13, 8, 0));
  await aboutYou(page, { areas: ['Study'], quick: true });
  await setupFlow(page, { until: 'study' });
  // Every day, study time left blank.
  await addSubject(page, 'Spanish', 'Day', 1, 0, { days: 'Every day' });
  await expect(page.getByRole('button', { name: /^Study time/ })).toContainText('Not set');
  await next(page).click();
  await setupFlow(page, { until: 'Your first week' });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).click();
  const app = page.locator('#app');
  await expect(app.getByRole('button', { name: /^Study time/ })).toContainText('Not set');
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'false');
  await weekendRow(page).click();
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'true');
  await expect(app.getByRole('button', { name: /^Weekday study time/ })).toContainText('Not set');
  await pickTime(page, 'Weekend study time (optional)', '10:00');
  await expect(app.getByRole('button', { name: /^Weekend study time/ })).toContainText('10:00');
  await app.getByRole('button', { name: /^Weekend study time/ }).scrollIntoViewIfNeeded();
  await shoot(page, 'settings-study-time');
  // Today: Saturday's and Sunday's study at 10:00; today's (a weekday) still any time.
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await toTab(page, 'Today');
  const strip = page.getByRole('navigation', { name: 'Choose a day' });
  for (const day of [/^Saturday /, /^Sunday /]) {
    await strip.getByRole('button', { name: day }).click();
    await expect(app.getByRole('region', { name: 'Any time today' })).toHaveCount(0);
    await expect(
      app.getByRole('region', { name: 'Schedule' }).getByRole('button', { name: '10:00 Spanish Until 11:00 · 1 h' }),
    ).toBeVisible();
  }
  await shoot(page, 'today-sunday-study');
  await page.context().close();
});

const FULL: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};
/** The study plan's days, set in its sheet on Settings › Study (the chips Mon to Sun), and saved. */
async function planDays(page: Page, want: string[]): Promise<void> {
  await page.getByRole('button', { name: /^Spanish, .*edit subject$/ }).click();
  const chips = page.locator('#sheet').getByRole('group', { name: 'Days you study' });
  for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
    // Round letters, each named in full (review nit, 1 Jan).
    const chip = chips.getByRole('button', { name: FULL[d] ?? d, exact: true });
    if (((await chip.getAttribute('aria-pressed')) === 'true') !== want.includes(d)) await chip.click();
  }
  await page.locator('#sheet').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
}
/** Set-up's kept study times, as this phone holds the plan. */
const keptStudy = (page: Page) =>
  page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem('plantracker:cfg') ?? 'null'),
      st = (v?.data ?? v)?.settings?.setup ?? {};
    return { at: st.studyAt ?? null, we: st.studyAtWeekend ?? null };
  });

test('Settings › Study: a weekend time dropped by a plan edit on the same visit stays dropped when a weekend day comes back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'studystale@example.com', new Date(2027, 0, 13, 8, 0));
  await aboutYou(page, { areas: ['Study'], quick: true });
  await setupFlow(page, { until: 'study' });
  await addSubject(page, 'Spanish', 'Day', 1, 0, { days: 'Every day' });
  await next(page).click();
  await setupFlow(page, { until: 'Your first week' });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).click();
  // Monday and Saturday, weekends at 10:00.
  await planDays(page, ['Mon', 'Sat']);
  await weekendRow(page).click();
  await pickTime(page, 'Weekend study time (optional)', '10:00');
  await expect.poll(() => keptStudy(page)).toEqual({ at: null, we: '10:00' });
  // Monday only: no weekend day, so the weekend time goes (and its switch).
  await planDays(page, ['Mon']);
  await expect(weekendRow(page)).toHaveCount(0);
  await expect.poll(() => keptStudy(page)).toEqual({ at: null, we: null });
  // Sunday added back on the same visit: the switch is off, not the old 10:00, and a weekday time saves none.
  await planDays(page, ['Mon', 'Sun']);
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('button', { name: /^Weekend study time/ })).toHaveCount(0);
  await pickTime(page, 'Study time (optional)', '19:30');
  await expect.poll(() => keptStudy(page)).toEqual({ at: '19:30', we: null });
  await page.context().close();
});
