// The first week from a mid-week start (first-week fix, 31 Dec; the persona walk): set-up finished on Thursday 31 Dec
// at 21:15 with every day free, full body 3 at 21:00 and two runs at 07:00 on weekdays, the longer one on Sunday. Your
// first week shows the plan's first seven days, dated; Thursday has nothing left; Friday is Full body A; Saturday the
// easy run; Exercise counts 0 of 1 lifts. Settings › Exercise says the days you could lift and the times. 390 px, light
// and dark shots to SHOTS. Made-up person only.
import { expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { pickChip, pickTime } from './pick.ts';
import { aboutYou, goTab, openSettings, setupFlow, stepTo, tapDays } from './shell.ts';

const SHOTS = process.env.FW_SHOTS ?? 'shots/firstweekfix';
const ALL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Thursday 31 Dec 2026, 21:15. */
const THU = new Date(2026, 11, 31, 21, 15);

async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
}
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');

/** Tom's set-up from About you to Your first week: full body 3 on any day at 21:00, runs twice a week of 30 minutes at
 *  07:00 on weekdays (any time at weekends), the longer one on Sunday; with `event`, "Training for an event?" ticked. */
async function walk(page: Page, event = false): Promise<void> {
  const h = page.locator('#fl-h');
  await aboutYou(page, { areas: ['Exercise'], quick: true, first: 'Tom' });
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training', 'Cardio'] }, until: 'ex-lift-week' });
  await tapDays(page, 'Days you could lift', ALL);
  await stepTo(page, 'Weight training sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'How long', exact: true }), '45 min');
  await pickTime(page, 'Start time (optional)', '21:00');
  await next(page).click();
  await pickChip(page.getByRole('group', { name: 'Cardio you like', exact: true }), 'Run');
  const run = page.getByRole('group', {
    name: 'How long can you run without stopping, at a pace where you could chat?',
    exact: true,
  });
  await run.getByRole('button', { name: '30 minutes or more', exact: true }).click();
  await page
    .getByRole('group', { name: 'Running regularly for', exact: true })
    .getByRole('button', { name: '3–12 months', exact: true })
    .click();
  await tapDays(page, 'Days you could do cardio', ALL);
  await stepTo(page, 'Cardio sessions a week', '2');
  await pickChip(page.getByRole('group', { name: 'Each one lasts about', exact: true }), '30 min');
  await pickTime(page, 'Cardio start time (optional)', '07:00');
  await page
    .getByRole('group', { name: 'A longer one on', exact: true })
    .getByRole('button', { name: 'Sun', exact: true })
    .click();
  if (event) await page.getByRole('button', { name: 'Training for an event?' }).click();
  await page.getByRole('switch', { name: 'Different time at weekends' }).click();
  await next(page).click();
  // The pages left (Set sessions, Your training, Your week, Your day) up to Your first week.
  for (let i = 0; i < 10; i++) {
    if ((await h.textContent()) === 'Your first week') break;
    const key = await page.locator('section.flowstep[data-page]').getAttribute('data-page');
    if (key === 'week') {
      await pickTime(page, 'Wake up', '07:00');
      await pickTime(page, 'Go to bed', '23:00');
      await page.getByRole('radiogroup', { name: 'Do you work set hours?' }).getByRole('radio', { name: 'No' }).click();
    } else if (key === 'ex-sets') {
      await page
        .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
        .getByRole('radio', { name: 'No', exact: true })
        .click();
    } else if (key === 'ex-training') {
      await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym', exact: true }).click();
      await pickChip(page.getByRole('group', { name: 'Lifting so far', exact: true }), 'Some');
      await pickChip(page.getByRole('group', { name: 'Main aim', exact: true }), 'General fitness');
    }
    await next(page).click();
    await page.waitForTimeout(300);
  }
  await expect(h).toHaveText('Your first week');
}

test('set up on Thursday evening: the first week from Thursday, A first, nothing at a time gone; Settings says the days and times', async ({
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
  await ctx.addCookies([{ name: 'testuser', value: who('firstweekfix@example.com'), url: baseURL }]);
  const page = await ctx.newPage(),
    app = page.locator('#app');
  await page.clock.setFixedTime(THU);
  await page.goto('/');
  await walk(page);

  // Your first week: the plan's first seven days, dated, from Thursday; "Next week" before Monday.
  const days = app.locator('ul.fweek > li');
  await expect(days).toHaveCount(9);
  await expect(days.nth(0)).toHaveText(/^Thu\s*31 Dec\s*Rest$/);
  await expect(days.nth(1)).toHaveText(/^Fri\s*1 Jan\s*Full body A · about 45 min\s*21:00$/);
  await expect(days.nth(2)).toHaveText(/^Sat\s*2 Jan\s*Easy run · 30 min$/);
  await expect(days.nth(3)).toHaveText(/^Sun\s*3 Jan\s*Long run · 45 min$/);
  await expect(days.nth(4)).toHaveText('Next week');
  await expect(days.nth(5)).toHaveText(/^Mon\s*4 Jan/);
  // Next week in part: the rest of it is Your week (persona round 2, item 5).
  await expect(days.nth(8)).toHaveText(/The rest of next week\s*Your week/);
  // Why the first week has one workout, not three (persona round 2, item 2).
  await expect(app.locator('.fwwhy')).toContainText('1 workout this first week');
  await shoot(page, 'first-week');
  // The row opens Your week, which says it is the usual week from Monday (items 4 and 5).
  await days.nth(8).getByRole('button').click();
  await expect(app.locator('.qrow')).toContainText('Usual week, from Mon 4 Jan');
  await shoot(page, 'first-week-yourweek');
  await page.getByRole('button', { name: 'Back to Your first week' }).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');

  // Start: Today on Thursday has nothing still open (the 07:00 run had gone when the plan started).
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(app).not.toContainText('STILL OPEN');
  await expect(app).not.toContainText('Easy run');
  await shoot(page, 'today-thu');

  // Exercise (Health): Full body A up next, 0 of 1 lifts and 0 of 2 cardio this week.
  await goTab(page, 'Health');
  await expect(app).toContainText('Full body A');
  await expect(app.getByText(/0 of 1/).first()).toBeVisible();
  await expect(app).toContainText('0 of 2');
  await expect(app.locator('.fwwhy')).toContainText('1 workout this first week');
  await shoot(page, 'health-thu');
  // A coming day with no workout says so, rather than a workout (item 1).
  await page.goto('/#exercise/day/2027-01-02');
  await expect(app).toContainText('No workout planned');
  await shoot(page, 'health-sat-rest');
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();

  // Settings › Exercise: the days you could lift and the times.
  await openSettings(page);
  await app.getByRole('button', { name: /^Exercise\b/ }).click();
  await expect(app).toContainText('Every day · 3 a week · 45 min · 21:00');
  await expect(app).toContainText('on weekdays 07:00');
  // Training for an event has a row of its own (item 6).
  await expect(app.getByRole('button', { name: /^Train for something/ })).toBeVisible();
  await shoot(page, 'settings-exercise');
  // Your training week from Settings: one button, Save.
  await app.getByRole('button', { name: /^Your training week/ }).click();
  await expect(page.locator('section.flowstep > button.btn')).toHaveCount(1);
  await expect(page.locator('section.flowstep > button.btn')).toHaveText('Save');
  await shoot(page, 'settings-trainweek');
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  // Your week: each day's time and date.
  await app.getByRole('button', { name: /^Your week/ }).click();
  await expect(app.locator('ul.ywrows')).toContainText('4 Jan');
  await expect(app.locator('ul.ywrows')).toContainText('21:00');
  await shoot(page, 'settings-yourweek');
  await ctx.close();
});

test('Training for an event, ticked in set-up: the row stays after the sheet is closed; a goal shows in Workouts and the Cardio plan', async ({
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
  await ctx.addCookies([{ name: 'testuser', value: who('eventwish@example.com'), url: baseURL }]);
  const page = await ctx.newPage(),
    app = page.locator('#app'),
    sheet = page.locator('#sheet');
  await page.clock.setFixedTime(THU);
  await page.goto('/');
  await walk(page, true);
  // The goal sheet opens by itself once; Cancel keeps the row in the Workouts card.
  await expect(sheet.getByRole('heading', { name: 'Train for something' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  const row = page.getByRole('button', { name: 'Add your event' });
  await expect(row).toBeVisible();
  await expect(page.getByRole('button', { name: 'Training for an event?' })).toHaveCount(0);
  await shoot(page, 'event-row');
  // The row opens it again: a 10k, no date, from a 45-minute run.
  await row.click();
  await expect(sheet.getByRole('heading', { name: 'Train for something' })).toBeVisible();
  await sheet.getByRole('radiogroup', { name: 'What for' }).getByRole('radio', { name: '10k' }).click();
  await sheet.getByRole('radiogroup', { name: 'Race day' }).getByRole('radio', { name: 'No date' }).click();
  await sheet.getByLabel('Your longest run in the last 30 days, in minutes').fill('45');
  await sheet
    .getByRole('radiogroup', { name: 'How long you’ve been running' })
    .getByRole('radio', { name: '6 months or more' })
    .click();
  // The days come from the cardio days; the long run on Sunday.
  await sheet.getByRole('radiogroup', { name: 'Long run on' }).getByRole('radio', { name: 'Sun' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  // Saved: the row goes, and Workouts says what it is for.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Change workouts\./ })).toContainText('training for a 10k');
  await shoot(page, 'event-saved');
  // After set-up: Exercise (Health) › Cardio plan shows the goal.
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await goTab(page, 'Health');
  await app.locator('.topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app.locator('.navbar h1')).toHaveText('Cardio plan');
  await expect(app).toContainText('10k');
  await shoot(page, 'event-cardio-plan');
  // Settings › Exercise says what it is for, and opens it (item 6).
  await openSettings(page);
  await app.getByRole('button', { name: /^Exercise\b/ }).click();
  await expect(app.getByRole('button', { name: /^Training for/ })).toContainText('10k · no date');
  await shoot(page, 'settings-training-for');
  await ctx.close();
});
