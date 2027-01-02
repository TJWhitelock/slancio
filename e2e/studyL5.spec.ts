// Phase L5 (screens), on a touch phone: a second study plan with Part A and Part B exams, a daily plan shown against
// today and a weekly one against the week, Log time attaching to a block (adding) or making a row of its own, the 25/5
// timer, days gone by unchanged, and the names a screen reader hears. Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureLogs, seed } from './fixture.ts';
import { said, lastWeek, openSettings, toTab, here } from './shell.ts';
import { pickDate, pickTime, timeField } from './pick.ts';

/** This week's Monday plus `dayOffset` days at a time: the fixture has study from 19:30 to 20:30 on weekdays. */
function weekday(dayOffset: number, h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + dayOffset, h, m);
}
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function open(browser: Browser, baseURL: string, user: string, at: Date): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: at });
  await seed(page, fixtureLogs(iso(at)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (page: Page) => page.locator('#sheet');

test('a second plan with Part A and Part B: each in its own unit, and days gone by unchanged', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Last week's Wednesday: it has a Monday before it on any day the test runs, and its saves are never refused as ahead
  // of the server's clock (which would show "Not saving" on Today, in the text compared at the end).
  const wed = lastWeek(2, 12, 0),
    page = await open(browser, baseURL, 'studyplans@example.com', wed);
  // Monday, a day gone by, as Today shows it before any plan changes.
  await page.locator('.daynav .dayb').first().tap();
  const monBefore = await page.locator('#app').innerText();
  await toTab(page, 'Study');
  const plans = page.getByRole('region', { name: 'Subjects', exact: true });
  // The one plan from before (worked out from the single target) is weekly: shown against the week.
  await expect(plans.locator('.plancard')).toHaveCount(1);
  await expect(plans.locator('.plancard').first()).toContainText(/ of 5 h this week/);
  await expect(plans.getByRole('list', { name: 'Exams for Practice Exam' })).toContainText(/in 60 days/);

  // A second plan, daily: 30 minutes every day.
  await plans.getByRole('button', { name: 'Add a subject' }).tap();
  await expect(sheet(page).getByRole('heading', { name: 'Add a subject' })).toBeVisible();
  await sheet(page).getByLabel('Subject name').fill('Spanish');
  await sheet(page).getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Daily' }).tap();
  await sheet(page).getByLabel('Minutes a study day').fill('30');
  // No days chosen to start with (fine comb 31 Dec): every day, tapped.
  for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    await sheet(page).getByRole('group', { name: 'Days you study' }).getByRole('button', { name: d }).tap();
  await expect(sheet(page)).toContainText('About 3 h 30 a week');
  await expect(sheet(page)).not.toContainText('Changes apply from today.');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(said(page)).toContainText('Subject added');
  const spanish = plans.locator('.plancard', { hasText: 'Spanish' });
  await expect(spanish).toContainText('30 min every day · no exam');
  await expect(spanish).toContainText('0 of 30 min today');
  // The tab's "2 plans · … this week" line went with the owner's navigation (11 Dec): the week's study is You's tile.
  await expect(page.locator('#app .topbar h1')).toHaveText('Study');
  await expect(here(page)).toHaveText('Study');
  // Nothing of Spanish is planned today: "Plan it" goes to Plan week.
  await spanish.getByRole('button', { name: 'Plan it for Spanish, 30 min not planned' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Plan week' })).toBeVisible();

  // Its exams, Part A and Part B, on Settings › Plans and exams.
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).tap();
  await expect(page.locator('#app')).not.toContainText('Changes apply from today.');
  for (const [name, days] of [
    ['Part A', 40],
    ['Part B', 120],
  ] as const) {
    await page.getByRole('button', { name: 'Add an exam to Spanish' }).tap();
    await sheet(page).getByLabel('Exam name').fill(name);
    const d = new Date(wed);
    d.setDate(d.getDate() + days);
    await pickDate(page, 'Exam date', iso(d));
    await sheet(page).getByRole('button', { name: 'Save' }).tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: new RegExp(`^Exam ${name}, in ${days} days`) })).toBeVisible();
  }
  // Focus comes back to the row that opened the sheet.
  await expect(page.getByRole('button', { name: 'Add an exam to Spanish' })).toBeFocused();
  // Practice Exam, weekly, edited: 6 hours a week from today.
  await page.getByRole('button', { name: /^Practice Exam, 5 h a week, edit subject$/ }).tap();
  // Ranked list 5 (17 Dec): a heavy week says so, with ways to bring it down; it never stops the save.
  await sheet(page).getByLabel('Hours a week').fill('21');
  await expect(
    sheet(page).getByText(/ of study a week\. More weeks, fewer topics or a later sitting would bring it down\.$/),
  ).toBeVisible();
  await sheet(page).getByLabel('Hours a week').fill('6');
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByRole('button', { name: /^Practice Exam, 6 h a week, edit subject$/ })).toBeVisible();

  await toTab(page, 'Study');
  await expect(spanish.getByRole('list', { name: 'Exams for Spanish' }).getByRole('listitem')).toHaveText([
    /Part A\s*in 40 days/,
    /Part B\s*in 120 days/,
  ]);
  await expect(spanish).not.toContainText('no exam');
  // Monday, gone by, reads exactly as before.
  await toTab(page, 'Today');
  await page.locator('.daynav .dayb').first().tap();
  await expect.poll(async () => page.locator('#app').innerText()).toBe(monBefore);
  await page.context().close();
});

test('Log time: inside a block it adds to it, outside it is a session of its own; never past now', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studylog@example.com', weekday(0, 21, 0));
  await toTab(page, 'Study');
  const today = page.getByRole('region', { name: 'Today', exact: true });
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).tap();
  await expect(sheet(page).getByRole('heading', { name: 'Log study time' })).toBeVisible();
  // Starts now less the minutes: 45 minutes from 20:15, ending now. It overlaps the 19:30–20:30 block.
  await sheet(page).getByRole('radiogroup', { name: 'Minutes studied' }).getByRole('radio', { name: '45 min' }).tap();
  await expect(timeField(sheet(page), 'Started at', '20:15')).toBeVisible();
  await expect(sheet(page)).toContainText('Ends 21:00');
  // More than the day has had so far is refused in the sheet.
  await sheet(page).getByLabel('Minutes', { exact: true }).fill('2000');
  await expect(sheet(page).getByRole('alert')).toContainText('Up to 21 h today');
  await expect(sheet(page).getByRole('button', { name: 'Log', exact: true })).toBeDisabled();
  await sheet(page).getByLabel('Minutes', { exact: true }).fill('45');
  await sheet(page).getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(said(page)).toContainText('Logged 45 min of study');
  const block = today.locator('li.row', { hasText: '19:30' });
  await expect(block.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'true');
  await expect(block).toContainText('Studied 45 min · 20:15–21:00');
  // Again, inside the block: added, never replaced (the span from the first start to the last finish).
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).tap();
  await sheet(page).getByLabel('Minutes', { exact: true }).fill('20');
  await pickTime(page, 'Started at', '19:40');
  await sheet(page).getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(block).toContainText('Studied 1 h 05 · 19:40–21:00');
  // Outside any block: a row of its own at its real times.
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).tap();
  await sheet(page).getByLabel('Minutes', { exact: true }).fill('25');
  await pickTime(page, 'Started at', '17:00');
  await sheet(page).getByRole('button', { name: 'Log', exact: true }).tap();
  const own = today.locator('li.row', { hasText: '17:00' });
  await expect(own).toContainText('17:00–17:25 · 25 min');
  await expect(own.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'true');
  // Ending after now is refused, with the reason beside the form.
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).tap();
  await sheet(page).getByLabel('Minutes', { exact: true }).fill('30');
  await pickTime(page, 'Started at', '20:50');
  await sheet(page).getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(sheet(page).getByText('That would end after now.', { exact: false })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Cancel' }).tap();
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Log time' })).toBeFocused();
  await page.context().close();
});

test('the 25/5 timer: a switch on the hero, study parts and breaks, and only study counts', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studypom@example.com', weekday(0, 12, 0));
  await toTab(page, 'Study');
  const timer = page.getByRole('region', { name: 'Study timer' });
  // What a screen reader hears: the hero, its plan chip, its one button and its "···".
  await expect(timer.getByRole('button', { name: 'Plan: Practice Exam' })).toBeVisible();
  await expect(timer.getByRole('button', { name: 'More for the study timer' })).toBeVisible();
  // Its name spelled out (combined review, 14 Dec).
  const pom = timer.getByRole('switch', { name: 'Breaks: 25 min study, 5 min rest' });
  await expect(pom).toHaveAttribute('aria-checked', 'false');
  await pom.tap();
  await expect(pom).toHaveAttribute('aria-checked', 'true');
  await expect(timer.locator('.bigtime')).toContainText('25:00');
  // The "···": the subject, and Log time.
  await timer.getByRole('button', { name: 'More for the study timer' }).tap();
  await sheet(page)
    .getByRole('button', { name: /^Subject/ })
    .tap();
  await sheet(page).getByRole('radio', { name: 'Subject B' }).tap();
  await sheet(page).getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(timer).toContainText('Subject B');
  await timer.getByRole('button', { name: 'Start timer' }).tap();
  const run = page.getByRole('region', { name: /^Studying · Practice Exam/ });
  await expect(run.getByRole('timer')).toContainText(/Time left in this part: 2\d:\d\d/);
  await expect(run).toContainText('Study part 1');
  await page.clock.fastForward('26:00');
  await expect(page.getByRole('region', { name: /^Break · Practice Exam/ })).toContainText(
    'Short break · 25 min studied',
  );
  await page.clock.fastForward('10:00');
  await expect(run).toContainText('Study part 2 · 31 min studied');
  await run.getByRole('button', { name: 'Stop and log' }).tap();
  // 36 minutes in all, less the 5-minute break.
  await expect(page.locator('#toast')).toContainText('Logged 31 min of study');
  await expect(timer.getByRole('button', { name: 'Start timer' })).toBeFocused();
  // Started at noon, hours before the 19:30 block: a row of its own at its real times, and the block is left as it
  // was (screens fix B2: the timer goes on a block only when started from it or overlapping it).
  const studyToday = page.getByRole('region', { name: 'Today', exact: true });
  await expect(studyToday.locator('li.row', { hasText: '12:00' })).toContainText('12:00–12:36 · 31 min');
  await expect(studyToday.locator('li.row', { hasText: '19:30' })).not.toContainText('Studied');
  await page.context().close();
});

test('pausing a plan: no target or study proposed, Paused on Study, and picked up again (ranked list 7)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'pauseplan@example.com', weekday(1, 12, 0));
  await toTab(page, 'Study');
  const card = page.getByRole('button', { name: /^Practice Exam, 5 h a week, edit subject$/ });
  await card.tap();
  const pause = sheet(page).getByRole('button', { name: 'Pause this subject' });
  await expect(sheet(page)).toContainText('No target, pace or reminders while it’s paused.');
  expect((await pause.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await pause.tap();
  await expect(said(page)).toContainText('Plan paused');
  await page.keyboard.press('Escape');
  const paused = page.getByRole('button', { name: /^Practice Exam, paused, edit subject$/ });
  await expect(paused).toContainText('Paused');
  // Picked up again from the same sheet.
  await paused.tap();
  await sheet(page).getByRole('button', { name: 'Pick this subject up again' }).tap();
  await expect(said(page)).toContainText('Plan picked up again');
  await page.keyboard.press('Escape');
  await expect(card).toBeVisible();
  await page.context().close();
});

// Fine comb 31 Dec, L4: Log time opened with 30 min chosen, and Log took it untouched. The minutes start unset; Log
// says they are missing.
test('Log time: no minutes chosen to start with, and Log asks for them (L4, 31 Dec)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studyunset@example.com', weekday(0, 21, 0));
  await toTab(page, 'Study');
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).tap();
  const s = sheet(page);
  await expect(s.getByRole('heading', { name: 'Log study time' })).toBeVisible();
  await expect(
    s.getByRole('radiogroup', { name: 'Minutes studied' }).getByRole('radio', { checked: true }),
  ).toHaveCount(0);
  await expect(s.getByLabel('Minutes', { exact: true })).toHaveValue('');
  await expect(s).not.toContainText('Ends ');
  await s.getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose how long you studied.');
  await s
    .getByRole('radiogroup', { name: 'Minutes studied' })
    .getByRole('radio', { name: '30 min', exact: true })
    .tap();
  await s.getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(said(page)).toContainText('Logged 30 min of study');
  await page.context().close();
});

// Fine comb 31 Dec, the pre-fills found in G3b: a new study plan started weekly at 5 hours, or 30 minutes every day.
// The target, its hours or minutes and the days start unset, and Add says what is missing.
test('a new study plan: no target, hours, minutes or days to start with, and Add asks for them', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studyplanunset@example.com', lastWeek(2, 12, 0));
  await toTab(page, 'Study');
  await page
    .getByRole('region', { name: 'Subjects', exact: true })
    .getByRole('button', { name: 'Add a subject' })
    .tap();
  const s = sheet(page);
  await s.getByLabel('Subject name').fill('Spanish');
  await expect(s.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { checked: true })).toHaveCount(0);
  await s.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose Daily, Weekly or Monthly');
  await s.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Daily' }).tap();
  await expect(s.getByLabel('Minutes a study day')).toHaveValue('');
  await expect(s.getByRole('group', { name: 'Days you study' }).getByRole('button', { pressed: true })).toHaveCount(0);
  await s.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(s.getByRole('alert')).toHaveText('Enter the minutes a study day');
  await s.getByLabel('Minutes a study day').fill('20');
  await s.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose the days you study');
  await s.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Weekly' }).tap();
  await expect(s.getByLabel('Hours a week')).toHaveValue('');
  await s.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(s.getByRole('alert')).toHaveText('Enter the hours a week');
  await s.getByLabel('Hours a week').fill('4');
  await s.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(said(page)).toContainText('Subject added');
  await page.context().close();
});
