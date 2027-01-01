// Phase I, "Plan your week": the Your week planner (edit a day, copy it, add a workout day with Keep or Raise),
// Move… (just this week or every week, swap, the reasons a day can't be picked, Undo), a moved workout counting as the
// day's workout on Today and Train, the past staying as it was after a plan change, and a day saved as it was.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, MARK, seed } from './fixture.ts';
import { pickChoice } from './pick.ts';
import { said, finishWorkout, lastWeek, openSettings, goTab, dayOff, stripWeek } from './shell.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number, m = 0): Date {
  return lastWeek(plus, h, m);
}
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The test plan, started two weeks ago, with `tweak` applied; `extra` adds documents to it. */
// biome-ignore lint/suspicious/noExplicitAny: a test plan edited freely before it goes through the app's own checks
type Loose = Record<string, any>;
function profile(tweak: (c: Loose) => void = () => {}, extra: Record<string, unknown> = {}): string {
  const p = JSON.parse(fixturePlan()) as { docs: { cfg: { data: Loose } } };
  const c = p.docs.cfg.data;
  c.settings.start = iso(day(-14, 12));
  tweak(c);
  return JSON.stringify({ app: 'plan-tracker', v: 1, exported: iso(day(0, 12)), docs: { cfg: p.docs.cfg, ...extra } });
}
async function open(browser: Browser, baseURL: string, user: string, at: Date, text = profile()): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await seed(page, text);
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (p: Page) => p.locator('#sheet');
const toast = (p: Page) => p.locator('#toast');
const undo = (p: Page) => toast(p).getByRole('button', { name: 'Undo' }).click();
/** Settings, then each row in turn (one row per area since 14 Dec: Your week; Nutrition). */
const settings = async (p: Page, ...rows: RegExp[]): Promise<void> => {
  await p.goto('/#today');
  await openSettings(p);
  for (const row of rows) await p.locator('#app').getByRole('button', { name: row }).click();
};
/** The labels of the rows on the day picked in the week strip (`back` weeks back, `n`th day, Monday first). */
async function rowsOn(p: Page, weeks: number, n: number): Promise<string[]> {
  await p.goto('/#today');
  for (let i = 0; i < Math.abs(weeks); i++) await stripWeek(p, weeks < 0 ? -1 : 1);
  await p.locator('.daynav .dayb').nth(n).click();
  const labels = await p.locator('ul.timeline li.row .what').allInnerTexts();
  await p.getByRole('button', { name: 'Back to today' }).click();
  return labels;
}
const gymRow = (p: Page) => p.locator('ul.timeline > li.row.gym');
/** Opens the workout row's menu (the context-menu key, as a hold does), then Move…. */
async function moveMenu(p: Page): Promise<void> {
  // On a day to come the row itself opens the menu; on today it opens Train, and the menu is a hold away.
  const btn = gymRow(p).locator('button.rowbtn');
  if ((await btn.getAttribute('aria-haspopup')) === 'dialog') await btn.click();
  else {
    await btn.focus();
    await p.keyboard.press('ContextMenu');
  }
  await sheet(p)
    .getByRole('button', { name: /^Move…/ })
    .click();
  // Named by the workout planned for the day, not by its block (I-int r1a #3).
  await expect(sheet(p).getByRole('heading', { name: /^Move (?!Gym session)\S/ })).toBeVisible();
}

test('Your week: edit a day, copy it, add a workout day with Keep or Raise, Undo on a delete and a raise; past days keep theirs', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Wednesday morning. Five workout days for four workouts and a class: no day spare, so adding one asks.
  const page = await open(
    browser,
    baseURL,
    'planweek@example.com',
    day(2, 10),
    profile((c) => (c.settings.lifts = 4)),
  );
  const lastTue = await rowsOn(page, -1, 1);
  await settings(page, /^Your day/); // Settings' Your day row (Your week until batch D) opens the week (14 Dec)
  await expect(page.getByRole('heading', { level: 1, name: 'Your day' })).toBeVisible();
  await expect(page.locator('#app')).toContainText(
    'Five workout days for four workouts and one Fixtureclass Barre class a week.',
  );
  await expect(page.getByRole('button', { name: /^Tuesday/ })).toContainText('Study');
  // Edit a day: add a block to every Tuesday. The new row is the confirmation (toast plan, 22 Dec): read out only.
  await page.getByRole('button', { name: /^Tuesday/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit a day' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a block to every Tuesday' }).click();
  await sheet(page).getByLabel('What is it').fill('Fixtureplan Piano');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(said(page)).toContainText('Added');
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await expect(page.locator('#app')).toContainText('Fixtureplan Piano');
  // Deleted from every Tuesday, with Undo, which puts it back.
  await page.locator('#app li.row', { hasText: 'Fixtureplan Piano' }).getByRole('button').first().click();
  await sheet(page).getByRole('button', { name: 'Delete from every Tuesday' }).click();
  await expect(page.locator('#app')).not.toContainText('Fixtureplan Piano');
  await expect(toast(page)).toContainText('Deleted');
  await undo(page);
  await expect(page.locator('#app')).toContainText('Fixtureplan Piano');
  // Copy to other days…: Tuesday onto Thursday.
  await page.getByRole('button', { name: 'Copy to other days…' }).click();
  await sheet(page).getByLabel('Thursday').check();
  await sheet(page).getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(toast(page)).toContainText('Copied');
  await page.getByRole('radio', { name: 'Thu' }).click();
  await expect(page.locator('#app')).toContainText('Fixtureplan Piano');
  // Add a workout day: no day picked for the person (set-up audit M15); Tuesday, and the week had no spare day, so it
  // asks.
  await page.getByRole('button', { name: /^Back to/ }).click();
  await page.getByRole('button', { name: 'Add a workout day' }).click();
  await expect(sheet(page).getByRole('button', { name: /^Day/ })).not.toContainText('Tuesday');
  await pickChoice(page, 'Day', 'Tuesday');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Weight training sessions a week' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Keep 4' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Raise to 5' }).click();
  // Raised mid-week, the new target counts from next week: a planned change, so it stays a message with Undo; the new
  // day is there to see, so "Workout day added" is read out.
  await expect(toast(page)).toContainText('From next week: five workouts a week.');
  await expect(said(page)).toContainText('Workout day added');
  await expect(page.getByRole('button', { name: /^Tuesday/ })).toContainText('Workout');
  await undo(page);
  await expect(page.getByRole('button', { name: /^Tuesday/ })).not.toContainText('Workout');
  await expect(page.locator('#app')).toContainText('for four workouts');
  await page.getByRole('button', { name: 'Add a workout day' }).click();
  await pickChoice(page, 'Day', 'Tuesday');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Keep 4' }).click();
  await expect(said(page)).toContainText('Workout day added');
  await expect(page.locator('#app')).toContainText(
    'Six workout days for four workouts and one Fixtureclass Barre class a week, with room to spare.',
  );
  // Last Tuesday is as it was; next Tuesday has the new block and the workout.
  expect(await rowsOn(page, -1, 1)).toEqual(lastTue);
  const nextTue = await rowsOn(page, 1, 1);
  expect(nextTue).toContain('Fixtureplan Piano');
  expect(nextTue).toContain('Gym session');
  expect(lastTue).not.toContain('Gym session');
  await page.context().close();
});

test('Move…: just this week or every week, a swap, the reasons a day can’t be picked, and Undo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'planmove@example.com', day(2, 10));
  // Thursday is a day off.
  await page.locator('.daynav .dayb').nth(3).click();
  await dayOff(page);
  await sheet(page).getByRole('radio', { name: 'Holiday' }).click();
  await page.getByRole('button', { name: 'Back to today' }).click();
  // Just this once (a day in the next seven, I-int r1a #2): today's own day can't be picked, a day off says so, a day with a workout offers a swap.
  await moveMenu(page);
  await sheet(page)
    .getByRole('button', { name: /^Just this once/ })
    .click();
  const dayRow = (n: RegExp) => sheet(page).getByRole('button', { name: n });
  await expect(dayRow(/^Today/)).toBeDisabled();
  await expect(dayRow(/^Today/)).toContainText("It's on this day now");
  await expect(dayRow(/^Thu/)).toBeDisabled();
  await expect(dayRow(/^Thu/)).toContainText('A day off');
  // A day to come is in the rotation's hands, so it says "a workout", not a guess at its name (I-int r2 #2).
  await expect(dayRow(/^Fri/)).toContainText('Has a workout: swap them');
  await expect(sheet(page)).toContainText('Now on Wednesday, today.');
  await dayRow(/^Tue/).click();
  // The row says where it went (with its own Undo): read out, no message (toast plan, 22 Dec).
  await expect(said(page)).toContainText('Moved to Tuesday');
  await expect(page.locator('#toast.on')).toHaveCount(0);
  // The day says where it went, and its Undo puts it back (both halves, the logic's unmove).
  const moved = page.locator('ul.timeline li.row.moved', { hasText: 'Gym session' });
  await expect(moved).toContainText('Moved to Tue');
  await moved.getByRole('button', { name: /^Undo/ }).click();
  await expect(said(page)).toContainText('Put back');
  await expect(gymRow(page)).toHaveCount(1);
  // A swap with Friday, then the row's own Undo.
  await moveMenu(page);
  await sheet(page)
    .getByRole('button', { name: /^Just this once/ })
    .click();
  await dayRow(/^Fri/).click();
  await expect(said(page)).toContainText('Swapped with Friday');
  await expect(gymRow(page)).toHaveCount(1); // Friday's workout is today's now
  await page.locator('ul.timeline li.row.moved').first().getByRole('button', { name: /^Undo/ }).click();
  await expect(page.locator('ul.timeline li.row.moved')).toHaveCount(0);
  // Every week: to Tuesdays, from today (the weekly plan changes, so the message keeps Undo); Your week shows it, and
  // Undo puts it back.
  await moveMenu(page);
  await sheet(page)
    .getByRole('button', { name: /^Every week/ })
    .click();
  await expect(dayRow(/^Every Wednesday/)).toBeDisabled();
  await dayRow(/^Every Tuesday/).click();
  // This week's Tuesday has gone, so there'd be no session this week: it asks, and this week's stays on Wednesday.
  await expect(sheet(page).getByRole('heading', { name: 'This week' })).toBeVisible();
  await sheet(page).getByRole('button', { name: "Keep this week's on Wednesday" }).click();
  await expect(toast(page)).toContainText('Moved to every Tuesday');
  await expect(gymRow(page)).toHaveCount(1);
  await settings(page, /^Your day/); // Settings' Your day row (Your week until batch D) opens the week (14 Dec)
  await expect(page.getByRole('button', { name: /^Tuesday/ })).toContainText('Workout');
  await expect(page.getByRole('button', { name: /^Wednesday/ })).not.toContainText('Workout');
  await undo(page);
  await expect(page.getByRole('button', { name: /^Wednesday/ })).toContainText('Workout');
  // Exercise's card offers Move… and the week's plan too (I-int r1a #1), behind its "···" since Phase L1.
  await page.goto('/#exercise');
  const more = page.locator('#app .traincard').getByRole('button', { name: 'More for this workout' });
  await more.click();
  await sheet(page).getByRole('button', { name: 'Move…' }).click();
  await expect(sheet(page).getByRole('heading', { name: /^Move (?!Gym session)\S/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await more.click();
  await sheet(page).getByRole('button', { name: 'Change your week' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your day' })).toBeVisible();
  await page.context().close();
});

test('a workout moved to today is today’s workout: on Today’s schedule and ring, started on Train, ticked when finished', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Thursday morning: no workout of its own. Friday's is moved to today.
  const page = await open(browser, baseURL, 'planblocker@example.com', day(3, 10));
  await expect(gymRow(page)).toHaveCount(0);
  // The day's count, as the week strip says it for the chosen day.
  const ring = async (): Promise<string> =>
    (await page.locator('.daynav .dayb[aria-current="true"] .sr').textContent()) ?? '';
  const before = await ring();
  await page.locator('.daynav .dayb').nth(4).click();
  await moveMenu(page);
  await sheet(page)
    .getByRole('button', { name: /^Just this once/ })
    .click();
  await sheet(page)
    .getByRole('button', { name: /^Today/ })
    .click();
  await expect(said(page)).toContainText('Moved to today');
  await page.getByRole('button', { name: 'Back to today' }).click();
  // On Today: the workout row (named for its workout, opening Train), counted in the day.
  await expect(gymRow(page)).toHaveCount(1);
  await expect(gymRow(page)).toContainText(/Fixturelift|Lower|Upper/);
  expect(Number((await ring()).match(/of (\d+)/)?.[1])).toBe(Number(before.match(/of (\d+)/)?.[1]) + 1);
  // On Train: it is the day's workout, started there and finished.
  await goTab(page, 'Exercise');
  await page.locator('#app').getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('#app.v-workout')).toBeVisible();
  await page.getByRole('button', { name: 'Set 1 done', exact: true }).click();
  await finishWorkout(page);
  await goTab(page, 'Today');
  await expect(gymRow(page)).toHaveClass(/\bdone\b/);
  await page.context().close();
});

test('a day saved as it was (its plan compacted away) reads "Saved as it was", shows what it holds, and changes nothing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const mon = iso(day(-14, 12)),
    next = iso(day(-7, 12));
  const text = profile(
    (c) => {
      c.history = {
        v: 1,
        changes: [],
        ledger: {
          from: mon,
          until: next,
          days: { [mon]: [1, 3, 0, 1, 0, 4, 0, 2, 0, 0, 0, 0] },
          targets: { [mon]: [100, 1800, 0, 0, 0, 255, 150, 1] },
          weeks: { [mon]: [3, 1, 5, 150, 100, 255, 0, 5] },
          // The habit's name that day, since renamed (I-int r3; each habit's own list since review item 8).
          habitNames: { steps: [[mon, 'Steps then']] },
        },
      };
    },
    {
      [`m-${mon.slice(0, 7)}`]: {
        t: 1,
        data: {
          [mon]: {
            t: { fx1: { m: 0, k: 'routine', l: MARK.block } },
            hab: { steps: true },
            // Food added with no meal, which the day keeps as it was.
            food: [{ n: 'Fixturesnack', kcal: 100, p: 10 }],
          },
        },
      },
    },
  );
  const page = await open(browser, baseURL, 'planfrozen@example.com', day(2, 10), text);
  await stripWeek(page, -1);
  await stripWeek(page, -1);
  await page.locator('.daynav .dayb').first().click();
  await expect(page.locator('#app .saved')).toHaveText('Saved as it was');
  // Its rows come from its record: what was ticked, by the name it had, with nothing to tap.
  const rows = page.locator('ul.timeline li.row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(MARK.block);
  // A habit done, by the name it had that day (I-int r3).
  await expect(rows.nth(1)).toContainText('Steps then');
  await expect(page.locator('ul.timeline button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add to this day' })).toHaveCount(0);
  // Its counts are the frozen ones.
  await expect(page.locator('.todayhero .ringbtn')).toHaveAttribute('aria-label', /^1 of 9 done/);
  // Its Diet and Exercise pages (L1 r1b #1: the tabs show today only) say so too.
  const dayRows = page.locator('#app .daypages');
  await dayRows.getByRole('button', { name: /^Nutrition/ }).click();
  await expect(page.locator('#app .saved')).toHaveText('Saved as it was');
  // The food it had added with no meal shows, with no Remove: the day can't change (I-int r3 leftover).
  await expect(page.locator('ul.foods li.row')).toContainText('Fixturesnack');
  await expect(page.getByRole('button', { name: 'Remove Fixturesnack' })).toHaveCount(0);
  // Nothing on it changes the day: only the macros toggle and the way back are left.
  await expect(page.locator('#app .eathero button')).toHaveCount(0);
  await expect(page.locator('#app ul.meals button, #app ul.foods button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(page.locator('#app .saved')).toHaveText('Saved as it was');
  await dayRows.getByRole('button', { name: /^Exercise/ }).click();
  await expect(page.locator('#app .saved')).toHaveText('Saved as it was');
  // Exercise is read-only too (I-int r1b #5): what was logged, with no way to start or finish (the "days gone by"
  // line went, 13 Dec).
  await expect(page.locator('#app')).not.toContainText("Plan changes don't touch days gone by.");
  await expect(
    page.locator('#app').getByRole('button', {
      name: /^(Start workout|Resume workout|Open workout|Choose another|Not training today|Carry on)/,
    }),
  ).toHaveCount(0);
  // The tabs themselves show today, with their buttons.
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await goTab(page, 'Nutrition');
  await expect(page.locator('#app .saved')).toHaveCount(0);
  // Tick meals (18 Dec): the hero counts meals; food is added from the + sheet or a meal ("Anything else" went,
  // review #22).
  await expect(page.locator('#app').getByRole('button', { name: 'Add a snack, drink or meal out' })).toHaveCount(0);
  await expect(page.locator('#app .meals li.row').first()).toBeVisible();
  await page.context().close();
});

test('a day and a week gone by show the targets they had: Today’s protein figure and the week view’s study (I-int r2 #5)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const mon = iso(day(0, 12)),
    lastMon = iso(day(-7, 12));
  // Protein went from 80 to 100 g and study from 7 to 14 hours a week this Monday; an hour was studied last Monday.
  const text = profile(
    (c) => {
      // Track macros (18 Dec): Tick it's done shows no protein.
      c.settings.track.food = 'mfp';
      c.settings.protein = 100;
      c.settings.studyMin = 14;
      c.history = { v: 1, changes: [{ on: mon, before: { settings: { protein: 80, studyMin: 7 } } }] };
    },
    { [`m-${lastMon.slice(0, 7)}`]: { t: 1, data: { [lastMon]: { t: { s: { m: 60, k: 'study', l: 'Study' } } } } } },
  );
  const page = await open(browser, baseURL, 'planpastfig@example.com', day(2, 10), text);
  await expect(page.locator('#app')).toContainText('/ 100 g');
  await stripWeek(page, -1);
  await page.locator('.daynav .dayb').first().click();
  await expect(page.locator('#app')).toContainText('/ 80 g');
  await expect(page.locator('#app')).not.toContainText('/ 100 g');
  await page.getByRole('button', { name: 'Back to today' }).click();
  // The week view: last Monday's hour is the whole of its day's share (seven hours a week then), not half.
  await page.goto('/#you/week');
  await page.getByRole('button', { name: 'Previous week' }).click();
  // (Monday is the first row since the small fixes, 11 Dec: a day to a row, study a column.)
  await expect(page.locator('table.weekgrid tbody tr').first().locator('td.s-study .fill')).toHaveAttribute(
    'style',
    /--p: ?100%/,
  );
  await page.context().close();
});
