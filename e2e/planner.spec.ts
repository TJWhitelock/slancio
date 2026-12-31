// Phase L3 in the browser, on a touch phone: work hours (a rota, a one-off day), Plan week fitting the gym around work
// (nothing moves until you move it, that day only), and Today's real times (a workout at the time it really started,
// "When did you go?" for a tick, meals by part of the day with the time they were had). Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, MARK, seed, who } from './fixture.ts';
import { said, finishWorkout, logMeal, openSettings, toTab, toWorkout } from './shell.ts';
import { pickChoice, pickDate, pickTime } from './pick.ts';

/** Monday of this week at a time: the test plan has work 09:00–17:30, the gym at 18:00 and study at 19:30. */
function monday(h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), h, m);
}
/** A date as "YYYY-MM-DD", by the phone's own calendar. */
const isoOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function open(browser: Browser, baseURL: string, user: string, at: [number, number]): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: monday(at[0], at[1]) });
  await seed(page, fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const row = (page: Page, text: string | RegExp) => page.locator('ul.timeline > li.row', { hasText: text });
const timeOf = (page: Page, text: string | RegExp) => row(page, text).locator('.at').first();
/** The day's work (or leave) marker: an info row. */
// Today is a day plan (option A, 16 Dec): work is "Start work" and "Finish work", and opens nothing there.
const workRow = (page: Page) => page.locator('ul.timeline > li.row.info', { hasText: /^\d\d:\d\dStart work/ });
const workEnd = (page: Page) => page.locator('ul.timeline > li.row.info', { hasText: /^\d\d:\d\dFinish work/ });

test('work hours: a rota from Settings, a day of leave and a late shift from Plan week; the gym is fitted around it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'workhours@example.com', [8, 0]);
  const app = page.locator('#app'),
    sheet = page.locator('#sheet');
  // Settings › Your day › Work: a rota of four days on and four off, from this Monday.
  await openSettings(page);
  await app.getByRole('button', { name: /^Your day/ }).tap();
  await app.getByRole('button', { name: 'Work, 5 days a week' }).tap();
  await pickChoice(page, 'Pattern', 'Repeating rota');
  // H6: how it repeats is asked, with nothing chosen and nothing under it yet.
  const how = app.getByRole('radiogroup', { name: 'How it repeats' });
  await expect(how.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(app.getByRole('button', { name: /^(First day on|Week 1 starts) / })).toHaveCount(0);
  // Weeks: no number of weeks chosen, and no weeks to edit until there is one.
  await how.getByRole('radio', { name: 'Weeks' }).tap();
  await expect(
    app.getByRole('radiogroup', { name: 'Weeks in the rota' }).getByRole('radio', { checked: true }),
  ).toHaveCount(0);
  await expect(app.getByRole('radiogroup', { name: 'Week of the rota' })).toHaveCount(0);
  await how.getByRole('radio', { name: 'Days on and off' }).tap();
  // H6: nothing filled in. Two labelled steppers with 44px buttons, no shift, no first day, no next two weeks.
  const next = app.locator('.worknext li');
  await expect(next).toHaveCount(0);
  for (const label of ['Days on', 'Days off']) {
    const group = app.getByRole('group', { name: label, exact: true });
    await expect(group.locator('output')).toHaveText('Not set');
    for (const b of await group.getByRole('button').all()) {
      const box = await b.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  }
  // G2: no shifts yet, only the names to add one by.
  const add = app.getByRole('group', { name: 'Add a shift' });
  await expect(add.getByRole('button')).toHaveText(['Day', 'Night', 'Early', 'Late', 'Other']);
  await expect(app.getByRole('group', { name: 'Shifts', exact: true })).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'First day on Not set' })).toBeVisible();
  // Save says what's missing, and saves nothing.
  await app.getByRole('button', { name: 'Save work hours' }).tap();
  await expect(app.getByRole('alert')).toHaveText('Choose your first day on, days on, days off and shifts.');
  for (const label of ['Days on', 'Days off'])
    for (let i = 0; i < 4; i++)
      await app.getByRole('button', { name: `More, ${label.toLowerCase()}`, exact: true }).tap();
  await expect(app.getByRole('group', { name: 'Days on', exact: true }).locator('output')).toHaveText('4');
  await pickDate(page, 'First day on', isoOf(monday(12, 0)));
  await expect(next).toHaveCount(0);
  // One shift, opened as it is added with no times: every day on is that shift, with no step to answer.
  await add.getByRole('button', { name: 'Day', exact: true }).tap();
  await expect(app.getByRole('button', { name: 'Starts Not set' })).toBeVisible();
  await pickTime(page, 'Starts', '09:00');
  await pickTime(page, 'Ends', '17:30');
  await expect(app.getByText('Every day on: Day')).toBeVisible();
  await expect(app.getByRole('group', { name: 'Each day on, in order' })).toHaveCount(0);
  await expect(next).toHaveCount(14);
  // Four days on (Monday to Thursday), four off.
  await expect(next.nth(0)).toContainText('09:00–17:30');
  await expect(next.nth(3)).toContainText('09:00–17:30');
  await expect(next.nth(4)).toContainText('Off');
  await expect(next.nth(8)).toContainText('09:00–17:30');
  await app.getByRole('button', { name: 'Save work hours' }).tap();
  await expect(said(page)).toContainText('Work hours saved');
  await app.getByRole('button', { name: 'Back to Your day' }).tap();
  await expect(app.getByRole('button', { name: 'Work, Rota, 4 on 4 off' })).toBeFocused();
  // Plan week from Today: this week's work, a row a day.
  await toTab(page, 'Today');
  await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).tap();
  const work = app.locator('section[aria-labelledby="pw-work"]');
  await expect(work.getByRole('button')).toHaveCount(8); // "Work pattern" and seven days
  // Today: a late shift, just this day.
  // The rota's shift by its name (G2).
  await work
    .getByRole('button', { name: /work Day 09:00–17:30/ })
    .first()
    .tap();
  await sheet.getByRole('radio', { name: /^Different hours/ }).tap();
  await pickTime(page, 'Starts', '14:00');
  await pickTime(page, 'Ends', '22:00');
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('changed');
  await expect(work.getByRole('button', { name: /work 14:00–22:00, just this day/ })).toBeVisible();
  // The gym at 18:00 now clashes with work: it says so and offers a free time; it hasn't moved.
  const fit = app.locator('section[aria-labelledby="pw-fit"]'),
    gym = fit
      .locator('.fitday')
      .first()
      .getByRole('button', { name: /Gym session/ });
  await expect(gym).toContainText('Clashes with work');
  await expect(gym).toContainText('18:00–19:00');
  await gym.tap();
  const move = sheet.getByRole('button', { name: /^Move to \d\d:\d\d/ });
  const to = ((await move.innerText()).match(/\d\d:\d\d/) ?? [''])[0];
  await move.tap();
  await expect(said(page)).toContainText(`Moved to ${to}`);
  await expect(
    fit
      .locator('.fitday')
      .first()
      .getByRole('button', { name: /Gym session/ }),
  ).toContainText('This day only');
  // Today: work from 14:00 and the gym at its new time.
  await app.getByRole('button', { name: /^Back/ }).tap();
  await expect(workRow(page).locator('.at')).toHaveText('14:00');
  await expect(workEnd(page).locator('.at')).toHaveText('22:00');
  await expect(workRow(page).locator('button')).toHaveCount(0);
  // Tomorrow: leave, from Plan week.
  await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).tap();
  await work
    .getByRole('button', { name: /work Day 09:00–17:30/ })
    .first()
    .tap();
  await sheet.getByRole('radio', { name: /^Leave/ }).tap();
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('changed');
  await app.getByRole('button', { name: /^Back/ }).tap();
  await page.locator('.daynav .dayb').nth(1).tap();
  await expect(row(page, 'On leave')).toBeVisible();
  await expect(workRow(page)).toHaveCount(0);
  // Saved: after a reload the leave is still there.
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await page.locator('.daynav .dayb').nth(1).tap();
  await expect(row(page, 'On leave')).toBeVisible();
  await page.context().close();
});

test('real times: a workout at the time it started, "When did you go?" for a tick, meals by part of the day', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'realtimes@example.com', [18, 20]);
  const sheet = page.locator('#sheet');
  // Meals have no clock time: they sit by part of the day.
  await expect(row(page, 'Breakfast')).toBeVisible();
  await expect(timeOf(page, 'Breakfast')).toHaveText('');
  await expect(timeOf(page, 'Dinner')).toHaveText('');
  // A workout started now (18:20) and finished 50 minutes later sits at its real times.
  await toWorkout(page);
  await page.clock.fastForward('50:00');
  await finishWorkout(page);
  await toTab(page, 'Today');
  const gym = row(page, /18:20–19:10/);
  await expect(gym).toContainText('50 min');
  await expect(gym.locator('.at')).toHaveText('18:20');
  await expect(gym).not.toContainText(/[Mm]oved/);
  // A tick keeps its planned time until "When did you go?" moves it.
  await row(page, MARK.block).locator('button.rowbtn').tap();
  await expect(timeOf(page, MARK.block)).toHaveText('12:00');
  await row(page, MARK.block)
    .getByRole('button', { name: `Options for ${MARK.block}` })
    .tap();
  await sheet.getByRole('button', { name: /^When did you go\?/ }).tap();
  // The step is the picker: its two wheels.
  await sheet.getByRole('spinbutton', { name: 'Hours', exact: true }).locator('[data-v="06"]').click();
  await sheet.getByRole('spinbutton', { name: 'Minutes', exact: true }).locator('[data-v="30"]').click();
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(timeOf(page, MARK.block)).toHaveText('06:30');
  // It now comes before waking up (07:00).
  const order = await page.locator('ul.timeline > li.row .what').allInnerTexts();
  expect(order.indexOf(MARK.block)).toBeLessThan(order.indexOf('Wake up'));
  // A meal logged: Today shows it at the time it was had, which can be changed in its sheet (with Tick meals, opened
  // from Today itself since fine comb 30 Dec, M2).
  await logMeal(page);
  await expect(timeOf(page, 'Breakfast')).toHaveText('19:10');
  await expect(row(page, 'Breakfast')).toContainText('Logged');
  await row(page, 'Breakfast').locator('button.rowbtn').tap();
  await pickTime(page, 'When did you have it?', '08:05');
  await expect(said(page)).toContainText('Breakfast at 08:05');
  // Saved, the sheet closes.
  await expect(sheet).toBeHidden();
  await expect(timeOf(page, 'Breakfast')).toHaveText('08:05');
  await page.context().close();
});

test('night shifts: no bedtime mid-shift, and no waking while still at work the morning after', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'nightshift@example.com', [8, 0]);
  const app = page.locator('#app');
  // Two nights on, two off, 19:00–07:00, from this Monday.
  await openSettings(page);
  await app.getByRole('button', { name: /^Your day/ }).tap();
  await app.getByRole('button', { name: 'Work, 5 days a week' }).tap();
  await pickChoice(page, 'Pattern', 'Repeating rota');
  await app.getByRole('radiogroup', { name: 'How it repeats' }).getByRole('radio', { name: 'Days on and off' }).tap();
  await pickDate(page, 'First day on', isoOf(monday(12, 0)));
  for (const label of ['days on', 'days off'])
    for (let i = 0; i < 2; i++) await app.getByRole('button', { name: `More, ${label}`, exact: true }).tap();
  await app.getByRole('group', { name: 'Add a shift' }).getByRole('button', { name: 'Night', exact: true }).tap();
  await pickTime(page, 'Starts', '19:00');
  await pickTime(page, 'Ends', '07:00');
  await app.getByRole('button', { name: 'Save work hours' }).tap();
  await expect(said(page)).toContainText('Work hours saved');
  await toTab(page, 'Today');
  // Monday, the first night: up as usual, work from 19:00, no bedtime.
  await expect(workRow(page).locator('.at')).toHaveText('19:00');
  await expect(row(page, 'Wake up')).toHaveCount(1);
  await expect(row(page, 'Go to bed')).toHaveCount(0);
  // Tuesday, the second night: still at work at 07:00, and at work again at bedtime.
  await page.locator('.daynav .dayb').nth(1).tap();
  await expect(workRow(page).locator('.at')).toHaveText('19:00');
  await expect(row(page, 'Wake up')).toHaveCount(0);
  await expect(row(page, 'Go to bed')).toHaveCount(0);
  // Wednesday, the first day off: no waking at 07:00 (the shift ends then), bedtime as usual.
  await page.locator('.daynav .dayb').nth(2).tap();
  await expect(workRow(page)).toHaveCount(0);
  await expect(row(page, 'Wake up')).toHaveCount(0);
  await expect(row(page, 'Go to bed')).toHaveCount(1);
  // Thursday: both.
  await page.locator('.daynav .dayb').nth(3).tap();
  await expect(row(page, 'Wake up')).toHaveCount(1);
  await expect(row(page, 'Go to bed')).toHaveCount(1);
  // H6 in Plan week: an extra shift on a day off has no hours until they are given, and Save says so.
  await page.locator('.daynav .dayb').nth(0).tap();
  await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).tap();
  await app
    .locator('section[aria-labelledby="pw-work"]')
    .getByRole('button', { name: /^Wednesday / })
    .tap();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('radio', { name: /^Extra shift/ }).tap();
  await expect(sheet.getByRole('button', { name: 'Starts Not set' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Ends Not set' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Save' }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('Give the shift a start and an end.');
  await page.context().close();
});
