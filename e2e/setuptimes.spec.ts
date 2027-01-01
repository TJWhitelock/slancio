// Times in set-up (onboarding feedback, 30 Dec, points 3, 3b and 4), in the browser on a touch phone at 390 px, light
// and dark: Your training week's Start time is optional and, with a Saturday or Sunday workout, "Different time at
// weekends" opens an optional Weekend start time; once a time is set, Your day (wake-up, bedtime, work) is asked in
// set-up (31 Dec: no Plan by question); Your first week's Times row says both gym times; a workout with no time is under Today's "Any time today".
// Screenshots go to SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { pickChip, pickTime } from './pick.ts';
import { aboutYou, closeSettings, openSettings, setupFlow, stepTo, toTab } from './shell.ts';

const SHOTS = process.env.O2_SHOTS ?? 'test-results/setuptimes';
/** A Monday morning, so Today is a gym day (Monday, Wednesday and Friday). */
const MONDAY = new Date('2026-12-28T09:00:00');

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
/** A full-page shot in light, then in dark. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
}
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
const days = (page: Page) => page.getByRole('group', { name: 'Days you could lift', exact: true });
const tap = async (page: Page, ds: string[]): Promise<void> => {
  for (const d of ds) await days(page).getByRole('button', { name: d }).click();
};
const weekendRow = (page: Page) => page.getByRole('switch', { name: 'Different time at weekends' });

test('Your training week: Start time optional; Different time at weekends only with a weekend workout, its time empty; Your day asked; the Times row says both', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Monday morning: Your first week is the whole week (set-up audit C16 shows what is left of it).
  const page = await phone(browser, baseURL, 'timesa@example.com', new Date(2027, 0, 11, 9, 0));
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training'] }, until: 'ex-lift-week' });
  await tap(page, ['Monday', 'Wednesday', 'Friday']);
  await stepTo(page, 'Weight training sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'How long', exact: true }), '45 min');
  // No weekend workout: no switch.
  await expect(weekendRow(page)).toHaveCount(0);
  await tap(page, ['Friday', 'Saturday']);
  // A Saturday workout: the switch, off; the Start time empty, with its one line.
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'false');
  const start = page.getByRole('button', { name: /^Start time/ });
  await expect(start).toContainText('Not set');
  await expect(start).toHaveAccessibleDescription(
    'Leave blank for any time that day. Study and cardio can’t be planned around a workout with no time.',
  );
  await expect(page.getByRole('button', { name: /^Weekend start time/ })).toHaveCount(0);
  expect(((await weekendRow(page).boundingBox())?.height ?? 0) >= 44).toBe(true);
  await weekendRow(page).scrollIntoViewIfNeeded();
  await shoot(page, 'training-week-weekend-off');
  await pickTime(page, 'Start time (optional)', '18:00');
  // A time set (Tom, 01:42): no line about no time under it.
  await expect(start).toHaveAccessibleDescription('');
  await expect(page.locator('#app [data-q="gym-time"]')).not.toContainText('with no time');
  await weekendRow(page).click();
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'true');
  const weekend = page.getByRole('button', { name: /^Weekend start time/ });
  await expect(weekend).toContainText('Not set');
  await weekend.scrollIntoViewIfNeeded();
  await shoot(page, 'training-week-weekend-on');
  await pickTime(page, 'Weekend start time (optional)', '10:00');
  await next(page).click();
  // On to Your day (point 4): asked, nothing filled in; wake-up and bedtime needed.
  await setupFlow(page, { until: 'week' });
  const day = page.locator('section.flowstep[data-page="week"]');
  await expect(day).toBeVisible();
  await expect(page.getByRole('button', { name: /^Wake up/ })).toContainText('Not set');
  await expect(page.getByRole('button', { name: /^Go to bed/ })).toContainText('Not set');
  await expect(page.getByRole('radiogroup', { name: 'Do you work set hours? (optional)', exact: true })).toBeVisible();
  await shoot(page, 'your-day-setup');
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose when you wake up');
  // "Do you work set hours?" left blank (Tom, 30 Dec: optional): no work.
  await pickTime(page, 'Wake up', '07:00');
  await pickTime(page, 'Go to bed', '22:30');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const times = page.getByRole('button', { name: /^Change times\./ });
  await expect(times).toHaveAccessibleName('Change times. Gym 18:00, weekends 10:00');
  const week = page.getByRole('list', { name: 'Your first week' });
  await expect(week).toContainText('18:00');
  await expect(week).toContainText('10:00');
  await expect(week).not.toContainText(/\bWork\b|09:00|17:30/);
  await times.scrollIntoViewIfNeeded();
  await shoot(page, 'first-week-times');
  await page.context().close();
});

test('No Start time: Next goes on, and the workout is under Any time today on Today, with no time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'timesb@example.com', MONDAY);
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training'] }, until: 'ex-lift-week' });
  await tap(page, ['Monday', 'Wednesday', 'Friday']);
  await stepTo(page, 'Weight training sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'How long', exact: true }), '45 min');
  await expect(page.getByRole('button', { name: /^Start time/ })).toContainText('Not set');
  await page.getByRole('button', { name: /^Start time/ }).scrollIntoViewIfNeeded();
  await shoot(page, 'training-week-blank-start');
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('section.flowstep[data-page="ex-lift-week"]')).toHaveCount(0);
  await setupFlow(page, { until: 'Your first week' });
  // No gym time: the Times row has none to say.
  await expect(page.getByRole('button', { name: /^(Add|Change) times\./ })).not.toContainText('Gym');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  const app = page.locator('#app'),
    any = app.locator('section[aria-labelledby="at-h"]'),
    sched = app.locator('section[aria-labelledby="yd-h"]');
  await expect(any.getByRole('heading', { name: 'Any time today' })).toBeVisible();
  const row = any.locator('li.row').first();
  await expect(row).toBeVisible();
  await expect(row.locator('.at')).toHaveText('');
  // Nothing timed: no schedule under it, so the workout is in no schedule.
  await expect(sched.filter({ hasText: /Full body|Gym session|Workout/ })).toHaveCount(0);
  // No time set anywhere: Your day was never asked, so no wake-up either.
  await expect(app.getByText('Wake up', { exact: true })).toHaveCount(0);
  await shoot(page, 'today-any-time-gym');
  await page.context().close();
});

/** A lifter with no time set (Monday, Wednesday and Friday) through set-up to Your first week. */
async function daysLifter(page: Page): Promise<void> {
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training'] }, until: 'ex-lift-week' });
  await tap(page, ['Monday', 'Wednesday', 'Friday']);
  await stepTo(page, 'Weight training sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'How long', exact: true }), '45 min');
  await next(page).click();
  await setupFlow(page, { until: 'Your first week' });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
}

test('Your day switched on in Settings: its card starts blank, and Done with nothing touched writes no time or work', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'timesc@example.com', MONDAY);
  await daysLifter(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  const sw = page.getByRole('switch', { name: /^Your day/ });
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await closeSettings(page);
  await toTab(page, 'Today');
  await page
    .getByRole('region', { name: /fill in your day|New in your plan/ })
    .getByRole('button', { name: 'Set up Your day' })
    .click();
  const card = page.locator('section.setupcard');
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: /^Wake up/ })).toContainText('Not set');
  await expect(card.getByRole('button', { name: /^Go to bed/ })).toContainText('Not set');
  await expect(card).not.toContainText(/07:00|22:30|09:00|17:30|18:00|10:00/);
  await card.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(card.getByRole('alert')).toHaveText('Choose when you wake and go to bed');
  await shoot(page, 'your-day-card-blank');
  await toTab(page, 'Today');
  const app = page.locator('#app');
  for (const w of ['Wake up', 'Go to bed', 'Work']) await expect(app.getByText(w, { exact: true })).toHaveCount(0);
  await expect(app.getByText(/^(07:00|22:30|09:00|18:00)$/)).toHaveCount(0);
  await page.context().close();
});

test('A Start time set from Your first week opens Your day: no Don’t plan link, and Back goes to Your first week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'timesd@example.com');
  await daysLifter(page);
  await expect(page.getByRole('button', { name: /^Change plan by\./ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Add times\./ }).click();
  await expect(page.locator('section.flowstep[data-page="ex-lift-week"]')).toBeVisible();
  await pickTime(page, 'Start time (optional)', '18:00');
  await page.getByRole('button', { name: 'Save and see your plan', exact: true }).click();
  await expect(page.locator('section.flowstep[data-page="week"]')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Don’t plan/ })).toHaveCount(0);
  const back = page.getByRole('button', { name: 'Back to Your first week', exact: true });
  await expect(back).toBeVisible();
  const box = await back.boundingBox();
  expect((box?.height ?? 0) >= 44 && (box?.width ?? 0) >= 44).toBe(true);
  await shoot(page, 'your-day-from-times');
  await back.click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.context().close();
});
