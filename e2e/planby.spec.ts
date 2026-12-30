// "How should it plan your days?" (owner, 26 Dec, the Recommended mockups). Days and times: set-up asks the gym time
// (optional, 30 Dec), a session's time (optional) and the study time (optional), then Your day (wake-up, bedtime and
// work, point 4, 30 Dec); Your first week shows the times, a Times row and Plan by, which switches. Just the days: no
// time asked or shown. The slim Your week names its split, and Change picks another. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSubject, pickOption, pickTime } from './pick.ts';
import { aboutYou, closeSettings, DEFAULTS, openSettings, stepTo, toTab } from './shell.ts';
import { who } from './fixture.ts';
import { fakePush } from './fakepush.ts';

const SHOTS = 'test-results/plan-by';
const q = (page: Page) => page.locator('#fl-q');
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
async function phone(browser: Browser, baseURL: string, user: string, width = 390, scheme: 'light' | 'dark' = 'light') {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: scheme,
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
/** Weight training and Your training answered, then Your training week with Monday, Wednesday and Friday, 45 min. */
async function toYourWeek(page: Page, planBy: 'Just the days' | 'Days and times'): Promise<void> {
  await aboutYou(page, { areas: ['Exercise', 'Study'], quick: true, planBy });
  await weightTraining(page);
  await expect(q(page)).toHaveText('Your training');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'General fitness');
  await next(page).click();
  await expect(q(page)).toHaveText('Your training week');
  for (const d of ['Monday', 'Wednesday', 'Friday'])
    await page
      .getByRole('group', { name: 'Days you could train', exact: true })
      .getByRole('button', { name: d })
      .click();
  // Not set to start with (L3, F2).
  await stepTo(page, 'Weight training sessions a week', '3');
  await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
}
/** "What do you want to plan?": Weight training, then Next. */
async function weightTraining(page: Page): Promise<void> {
  await expect(q(page)).toHaveText('What do you want to plan?');
  await page
    .getByRole('group', { name: 'What do you want to plan?' })
    .getByRole('button', { name: 'Weight training' })
    .click();
  await next(page).click();
}
/** Your day (point 4, 30 Dec: asked with Days and times): up at 07:00, to bed at 22:30, no set work hours. */
async function yourDay(page: Page): Promise<void> {
  await expect(page.locator('section.flowstep[data-page="week"]')).toBeVisible();
  await DEFAULTS.week?.(page, {});
  await next(page).click();
}
/** Set sessions with none (or as answered on the page), then the week as suggested. */
async function pastSets(page: Page): Promise<void> {
  await expect(q(page)).toHaveText('Set sessions');
  // Neither No nor Yes to start with (L3, F2).
  await DEFAULTS['ex-sets']?.(page, {});
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  await next(page).click();
}
const splitLine = (page: Page) => page.locator('#app [data-q="split-line"] .chgrow');
const firstWeek = (page: Page) => page.getByRole('list', { name: 'Your first week' });
const change = (page: Page, what: string) => page.getByRole('button', { name: new RegExp(`^(Change|Add) ${what}\\.`) });

test('Days and times: the gym, session and study times asked, shown on Your first week, and Plan by switches', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'planbya@example.com');
  await toYourWeek(page, 'Days and times');
  // The split line: the split for the sessions.
  // The split only: its days come with the cardio, on Your week (re-review, 27 Dec).
  await expect(splitLine(page)).toHaveText(/^Workouts: Full body, 3 days\s*Change$/);
  const first = (await splitLine(page).locator('.what').textContent()) ?? '';
  // Change: "Your workouts" over the page; a pick from the others sticks.
  await splitLine(page).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: 'See others' }).click();
  await expect(
    sheet.getByRole('group', { name: 'Others' }).getByRole('button', { name: /I’ll build my own/ }),
  ).toHaveCount(0);
  const other = sheet.getByRole('group', { name: 'Others' }).getByRole('button').first(),
    name = ((await other.locator('.what').textContent()) ?? '').trim();
  await other.click();
  await expect(sheet).toHaveCount(0);
  await expect(splitLine(page).locator('.what')).toHaveText(`Workouts: ${name}`);
  expect(`Workouts: ${name}`).not.toBe(first);
  // The workout time: one for every workout, optional (point 3b, 30 Dec).
  await pickTime(page, 'Start time', '18:00');
  await next(page).click();
  // Set sessions: one with its time (optional).
  await expect(q(page)).toHaveText('Set sessions');
  await page
    .getByRole('radiogroup', { name: 'Matches, team training or classes on set days?' })
    .getByRole('radio', { name: 'Yes, add them' })
    .click();
  await page.getByRole('button', { name: '+ Add a session' }).click();
  await sheet.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Cycle', exact: true }).click();
  await sheet.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Saturday' }).click();
  await sheet.getByRole('radiogroup', { name: 'How hard' }).getByRole('radio', { name: 'Hard' }).click();
  await pickTime(page, 'Time (optional)', '10:00');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#app [data-q="cardio-list"] .row.subjrow small')).toContainText('10:00');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-your-week-times.png`, fullPage: true });
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  await next(page).click();
  // Study: its time, optional.
  await expect(page.locator('#fl-h')).toHaveText('Study');
  await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
  await pickTime(page, 'Study time (optional)', '19:30');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-study-time.png`, fullPage: true });
  await next(page).click();
  await yourDay(page);
  // Your first week: the times beside the rows, the Times row and Plan by.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(firstWeek(page)).toContainText('18:00');
  await expect(firstWeek(page)).toContainText('19:30');
  await expect(firstWeek(page)).toContainText('10:00');
  await expect(change(page, 'times')).toContainText(/Gym 18:00 · study 19:30 · .+ Sat 10:00/);
  await expect(change(page, 'plan by')).toContainText('Days and times');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-first-week-times.png`, fullPage: true });
  // Times, with workouts and study to time: which, then that area's page.
  await change(page, 'times').click();
  await expect(sheet.getByRole('heading', { name: 'Times' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Change gym and sessions\. Gym 18:00/ })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-times-sheet.png`, fullPage: true });
  await sheet.getByRole('button', { name: /^Change study\. 19:30/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#fl-h')).toHaveText('Study');
  await expect(page.getByRole('button', { name: /^Study time/ })).toContainText('19:30');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  // Plan by to Just the days: no times shown, no Times row.
  await change(page, 'plan by').click();
  await sheet.getByRole('button', { name: /^Just the days/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(change(page, 'plan by')).toContainText('Just the days');
  await expect(change(page, 'times')).toHaveCount(0);
  await expect(firstWeek(page)).not.toContainText('18:00');
  // And back.
  await change(page, 'plan by').click();
  await sheet.getByRole('button', { name: /^Days and times/ }).click();
  await expect(change(page, 'times')).toContainText('Gym 18:00');
  await expect(firstWeek(page)).toContainText('18:00');
  await page.context().close();
});

test('Just the days: no time asked on Your week, the session sheet or Study, and none shown on Your first week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'planbyb@example.com');
  await toYourWeek(page, 'Just the days');
  // The split only: its days come with the cardio, on Your week (re-review, 27 Dec).
  await expect(splitLine(page)).toHaveText(/^Workouts: Full body, 3 days\s*Change$/);
  await expect(page.getByRole('button', { name: /^Start time/ })).toHaveCount(0);
  await next(page).click();
  await expect(q(page)).toHaveText('Set sessions');
  await page
    .getByRole('radiogroup', { name: 'Matches, team training or classes on set days?' })
    .getByRole('radio', { name: 'Yes, add them' })
    .click();
  await page.getByRole('button', { name: '+ Add a session' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('radiogroup', { name: 'Activity' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Time \(optional\)/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await page
    .getByRole('radiogroup', { name: 'Matches, team training or classes on set days?' })
    .getByRole('radio', { name: 'No' })
    .click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-your-week-days.png`, fullPage: true });
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Study');
  await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
  await expect(page.getByRole('button', { name: /^Study time/ })).toHaveCount(0);
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(firstWeek(page).locator('.fwrow small')).toHaveCount(0);
  await expect(change(page, 'times')).toHaveCount(0);
  await expect(change(page, 'plan by')).toContainText('Just the days');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-first-week-days.png`, fullPage: true });
  await page.context().close();
});

/** A Monday morning, so Today is a gym day (Monday, Wednesday and Friday are tapped) with study (weekdays). */
const MONDAY = new Date('2026-12-28T09:00:00');
/** Days and times through to Your first week: the gym at 18:00 and study on weekdays at 19:30. */
async function timedWeek(page: Page): Promise<void> {
  await toYourWeek(page, 'Days and times');
  await pickTime(page, 'Start time', '18:00');
  await next(page).click();
  await pastSets(page);
  await expect(page.locator('#fl-h')).toHaveText('Study');
  await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
  await pickTime(page, 'Study time (optional)', '19:30');
  await next(page).click();
  await yourDay(page);
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
}
const startToToday = async (page: Page) => {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await toTab(page, 'Today');
};

test('Days and times on Today: the gym and study at their times, wake and bed, and no work assumed', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'planbye@example.com');
  await page.clock.setFixedTime(MONDAY);
  await page.reload();
  await timedWeek(page);
  await startToToday(page);
  const day = page.locator('#app');
  await expect(day.getByText('Wake up', { exact: true })).toBeVisible();
  await expect(day.getByText('Go to bed', { exact: true })).toBeVisible();
  await expect(day.getByText(/^(Work|Start work|Finish work)$/)).toHaveCount(0);
  await expect(day.locator('.num, time, .at').filter({ hasText: '18:00' }).first()).toBeVisible();
  await expect(day.locator('.num, time, .at').filter({ hasText: '19:30' }).first()).toBeVisible();
  await page.context().close();
});

test('Just the days on Today: no gym or study time; Your week on again brings the same times back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'planbyf@example.com');
  await page.clock.setFixedTime(MONDAY);
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await timedWeek(page);
  await change(page, 'plan by').click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Just the days/ })
    .click();
  await expect(change(page, 'plan by')).toContainText('Just the days');
  await startToToday(page);
  const day = page.locator('#app');
  // The workout and study are there, at no time; nothing else at a planned time either.
  await expect(day.getByText(/Spanish/).first()).toBeVisible();
  await expect(day.getByText('18:00', { exact: true })).toHaveCount(0);
  await expect(day.getByText('19:30', { exact: true })).toHaveCount(0);
  await expect(day.getByText('Wake up', { exact: true })).toHaveCount(0);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-today-days.png`, fullPage: true });
  // Notification settings: with Just the days only the end-of-day reminder is offered (owner, 26 Dec), and nothing is
  // switched on by itself.
  const reminders = async (): Promise<void> => {
    await openSettings(page);
    await page
      .locator('#app')
      .getByRole('button', { name: /^Notifications$/ })
      .click();
    // Notification settings load this phone's state asynchronously: the CI dev container is slower than 5 s here.
    await expect(page.getByText('Checking this phone…')).toHaveCount(0, { timeout: 15000 });
    const main = page.getByRole('switch', { name: 'Notifications on this phone' });
    if ((await main.getAttribute('aria-checked')) !== 'true') await main.click();
    await expect(page.getByRole('switch', { name: 'Anything left to tick' })).toBeVisible();
  };
  await reminders();
  await expect(page.getByRole('switch', { name: 'Anything left to tick' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('With Just the days, Slancio only reminds you at the end of the day.')).toBeVisible();
  for (const name of ['Today’s plan', 'Breakfast', 'Before each workout', 'Each study block'])
    await expect(page.getByRole('switch', { name })).toHaveCount(0);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-notify-days.png`, fullPage: true });
  await closeSettings(page);
  // Your week on again (Settings › What you track): the times it kept are back at once, before its set-up card.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  const sw = page.getByRole('switch', { name: /^Your day/ });
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await closeSettings(page);
  await toTab(page, 'Today');
  await expect(
    page
      .getByRole('region', { name: /fill in your day|New in your plan/ })
      .getByRole('button', { name: 'Set up Your day' }),
  ).toBeVisible();
  await expect(day.getByText('18:00', { exact: true }).first()).toBeVisible();
  await expect(day.getByText('19:30', { exact: true }).first()).toBeVisible();
  await reminders();
  await expect(page.getByRole('switch', { name: 'Today’s plan' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Before each workout' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Each study block' })).toBeVisible();
  await page.context().close();
});

/** Weight training only, Just the days chosen straight away (the fine-comb audit's H1, 30 Dec): Gym, Some, General
 *  fitness, Monday, Wednesday and Friday, 45 min, no set sessions, through to Your first week. */
async function justTheDays(page: Page): Promise<void> {
  await aboutYou(page, { areas: ['Exercise'], quick: true, planBy: 'Just the days' });
  await weightTraining(page);
  await expect(q(page)).toHaveText('Your training');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'General fitness');
  await next(page).click();
  await expect(q(page)).toHaveText('Your training week');
  for (const d of ['Monday', 'Wednesday', 'Friday'])
    await page
      .getByRole('group', { name: 'Days you could train', exact: true })
      .getByRole('button', { name: d })
      .click();
  await stepTo(page, 'Weight training sessions a week', '3');
  await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
  await expect(page.getByRole('button', { name: /^Start time/ })).toHaveCount(0);
  await next(page).click();
  await pastSets(page);
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(firstWeek(page)).toContainText('Full body A');
}
/** Today's Any time today section, and its schedule. */
const anyTime = (page: Page) => page.locator('#app section[aria-labelledby="at-h"]');

test('Just the days chosen straight away: each workout on its day on Today, under Any time today, at no time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const scheme of ['light', 'dark'] as const) {
    const page = await phone(browser, baseURL, `planbyjust${scheme === 'dark' ? 'dark' : ''}@example.com`, 390, scheme);
    await page.clock.setFixedTime(MONDAY);
    await page.reload();
    await justTheDays(page);
    await expect(change(page, 'plan by')).toContainText('Just the days');
    await startToToday(page);
    const app = page.locator('#app');
    await expect(anyTime(page).getByRole('heading', { name: 'Any time today' })).toBeVisible();
    const row = anyTime(page).locator('li.row').first();
    await expect(row).toBeVisible();
    await expect(row.locator('.at')).toHaveText('');
    await expect(app.getByText('Nothing planned today')).toHaveCount(0);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/after-390-${scheme}-today-just-days.png`, fullPage: true });
    // Wednesday has its workout too; Tuesday has none.
    await page.clock.setFixedTime(new Date('2026-12-30T09:00:00'));
    await page.reload();
    await expect(anyTime(page).locator('li.row').first()).toBeVisible();
    await page.clock.setFixedTime(new Date('2026-12-29T09:00:00'));
    await page.reload();
    await expect(
      page.locator('#app section[aria-labelledby="yd-h"], #app section[aria-labelledby="at-h"]').first(),
    ).toBeVisible();
    await expect(anyTime(page)).toHaveCount(0);
    await page.context().close();
  }
});

test('Just the days straight away, then Plan by Days and times: Your day asked, and the workouts still at no time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'planbyswitch@example.com');
  await page.clock.setFixedTime(MONDAY);
  await page.reload();
  await justTheDays(page);
  await change(page, 'plan by').click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Days and times/ })
    .click();
  await yourDay(page);
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(change(page, 'plan by')).toContainText('Days and times');
  // No gym time was given, so none is made up.
  await expect(firstWeek(page)).not.toContainText(/18:00|10:00/);
  await expect(page.getByRole('button', { name: /^(Add|Change) times\./ })).not.toContainText('Gym');
  await startToToday(page);
  const app = page.locator('#app');
  await expect(anyTime(page).locator('li.row').first()).toBeVisible();
  await expect(anyTime(page).locator('li.row .at').first()).toHaveText('');
  await expect(app.getByText('Wake up', { exact: true })).toBeVisible();
  await expect(app.locator('section[aria-labelledby="yd-h"]')).not.toContainText(/Full body|Gym session|Workout/);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/after-390-light-today-days-to-times.png`, fullPage: true });
  await page.context().close();
});

test('A longer one on Sunday next to Monday’s legs: the long run kept on Sunday, said once, and Settings says Sunday', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const scheme of ['light', 'dark'] as const) {
    const page = await phone(browser, baseURL, `planbylong${scheme === 'dark' ? 'dark' : ''}@example.com`, 390, scheme);
    await page.clock.setFixedTime(MONDAY);
    await page.reload();
    // The fine-comb audit's H3 (30 Dec): weights Monday, Wednesday and Friday, Saturday and Sunday free; runs.
    await aboutYou(page, { areas: ['Exercise'], quick: true, planBy: 'Just the days' });
    await expect(q(page)).toHaveText('What do you want to plan?');
    const what = page.getByRole('group', { name: 'What do you want to plan?' });
    await what.getByRole('button', { name: 'Weight training' }).click();
    await what.getByRole('button', { name: 'Cardio' }).click();
    await next(page).click();
    await expect(q(page)).toHaveText('Your training');
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'General fitness');
    await next(page).click();
    await expect(q(page)).toHaveText('Your training week');
    for (const d of ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'])
      await page
        .getByRole('group', { name: 'Days you could train', exact: true })
        .getByRole('button', { name: d })
        .click();
    await stepTo(page, 'Weight training sessions a week', '3');
    await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
    await next(page).click();
    await expect(q(page)).toHaveText('Cardio');
    await page
      .getByRole('group', { name: 'Cardio you like', exact: true })
      .getByRole('button', { name: 'Run' })
      .click();
    await page
      .getByRole('group', { name: 'How long can you run without stopping, at a pace where you could chat?' })
      .getByRole('button', { name: '30 minutes or more' })
      .click();
    await page
      .getByRole('group', { name: 'Running regularly for', exact: true })
      .getByRole('button', { name: '3–12 months' })
      .click();
    await expect(page.getByRole('group', { name: 'Cardio sessions a week' }).locator('output')).toHaveText('Not set');
    await stepTo(page, 'Cardio sessions a week', '2');
    await page
      .getByRole('group', { name: 'Each one lasts about', exact: true })
      .getByRole('button', { name: '30 min' })
      .click();
    await page
      .getByRole('group', { name: 'A longer one on', exact: true })
      .getByRole('button', { name: 'Sun' })
      .click();
    await next(page).click();
    await expect(q(page)).toHaveText('Set sessions');
    await DEFAULTS['ex-sets']?.(page, {});
    await next(page).click();
    await expect(q(page)).toHaveText('Your week');
    const rows = page.locator('#app .ywrow');
    await expect(rows.filter({ hasText: /^Sun/ })).toContainText('Long run · 45 min');
    await expect(page.locator('#app')).not.toContainText('No long run');
    await expect(page.locator('#app')).toContainText(
      'Long run on Sunday: the day before legs (Full body A on Monday).',
    );
    // F3 review: no "No legs the day before your long session." above it.
    await expect(page.locator('#app')).not.toContainText('No legs the day before your long session.');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/after-390-${scheme}-your-week-long-sunday.png`, fullPage: true });
    await next(page).click();
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await startToToday(page);
    await openSettings(page);
    await page
      .locator('#app')
      .getByRole('button', { name: /^Exercise/ })
      .click();
    await expect(page.getByRole('button', { name: /^Cardio/ }).first()).toContainText('longer one Sun');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/after-390-${scheme}-settings-exercise-long.png`, fullPage: true });
    // The Cardio plan's legs switches say the day chosen is kept (F3 review).
    await closeSettings(page);
    await toTab(page, 'Exercise');
    await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
    const foot = page.locator('#app section[aria-labelledby="cp-setup"] .foot');
    await expect(foot).toContainText('The long session stays on Sunday, as you chose, even next to legs.');
    await foot.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/after-390-${scheme}-cardio-plan-long.png`, fullPage: true });
    await page.context().close();
  }
});

/** Words split over two lines (a hyphen, slash or dot may break a line; an email address isn't a word), overlapping
 *  rows' words and their Change, and the page's width, at the app's usual and largest type with `pct` text. */
async function looks(page: Page, w: number, pct: string, k: string): Promise<void> {
  for (const fs of ['0.9', '1.35']) {
    const m = await page.evaluate(
      (o) => {
        document.documentElement.style.setProperty('--fs', o.fs);
        document.documentElement.style.fontSize = o.pct;
        const out: string[] = [],
          walk = document.createTreeWalker(document.getElementById('app') as Node, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const el = t.parentElement;
          if (!el || el.closest('.sr,[hidden]')) continue;
          for (const x of (t.textContent ?? '').matchAll(/[^\s\-‐–—/·]+/g)) {
            if (x[0].includes('@')) continue;
            const rg = document.createRange();
            rg.setStart(t, x.index);
            rg.setEnd(t, x.index + x[0].length);
            if (new Set([...rg.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1)
              out.push(`"${x[0]}" split`);
          }
        }
        for (const row of document.querySelectorAll('#app .chgrow')) {
          const a = row.querySelector('.lbl')?.getBoundingClientRect(),
            b = row.querySelector('.accent')?.getBoundingClientRect();
          if (
            a &&
            b &&
            a.left < b.right - 0.5 &&
            b.left < a.right - 0.5 &&
            a.top < b.bottom - 0.5 &&
            b.top < a.bottom - 0.5
          )
            out.push(`${row.querySelector('.what')?.textContent}: words under ${b ? 'Change' : ''}`);
          if (row.getBoundingClientRect().height < 43.5)
            out.push(`${row.querySelector('.what')?.textContent}: under 44px`);
        }
        return { out, w: document.documentElement.scrollWidth };
      },
      { fs, pct },
    );
    expect.soft(m.out, `${k} ${w}px ${pct} type ${fs}`).toEqual([]);
    expect.soft(m.w, `${k} ${w}px ${pct} type ${fs}: width`).toBeLessThanOrEqual(w);
  }
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('--fs');
    document.documentElement.style.fontSize = '';
  });
}

for (const [w, u] of [
  [320, 'planbyc'],
  [390, 'planbyd'],
] as const)
  test(`Days and times at ${w}px with 150% and 200% text: whole words, nothing over Change, 44px rows, on the screen`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `${u}@example.com`, w, 'dark');
    const both = async (k: string) => {
      for (const pct of ['150%', '200%']) await looks(page, w, pct, k);
    };
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('First name').fill('Robin');
    await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
    const { pickBorn, pickPlanBy } = await import('./pick.ts');
    await pickBorn(page, 'March', 1996);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    for (const a of ['Exercise', 'Study']) await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
    await pickPlanBy(page, 'Days and times');
    await both('What should Slancio plan?');
    if (w === 320) {
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--fs', '1.35');
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/after-320-text200-dark-plan-by.png`, fullPage: true });
      await page.evaluate(() => {
        document.documentElement.style.removeProperty('--fs');
        document.documentElement.style.fontSize = '';
      });
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await weightTraining(page);
    await expect(q(page)).toHaveText('Your training');
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'General fitness');
    await next(page).click();
    for (const d of ['Monday', 'Wednesday', 'Friday'])
      await page
        .getByRole('group', { name: 'Days you could train', exact: true })
        .getByRole('button', { name: d })
        .click();
    await stepTo(page, 'Weight training sessions a week', '3');
    await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
    await pickTime(page, 'Start time', '18:00');
    await both('Your week');
    if (w === 320) {
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--fs', '1.35');
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/after-320-text200-dark-your-week.png`, fullPage: true });
      await page.evaluate(() => {
        document.documentElement.style.removeProperty('--fs');
        document.documentElement.style.fontSize = '';
      });
    }
    await next(page).click();
    await pastSets(page);
    await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
    await pickTime(page, 'Study time (optional)', '19:30');
    await both('Study');
    await next(page).click();
    await yourDay(page);
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await both('Your first week');
    if (w === 320) {
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--fs', '1.35');
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/after-320-text200-dark-first-week.png`, fullPage: true });
    }
    await page.context().close();
  });
