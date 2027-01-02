// Redesign E, workout mode: a workout runs full screen with a set table (last time's sets, one tap to use them, a
// finished set carried into the next), a rest timer docked at the bottom that covers nothing, a minimise chevron that
// leaves a "Workout in progress" bar over the tabs (surviving a reload, as does workout mode itself), and a summary
// at the finish. A workout starts or changes only on today, here too.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { chooseAnother, finishWorkout, lastWeek, goTab, here } from './shell.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number, m = 0): Date {
  return lastWeek(plus, h, m);
}
async function open(browser: Browser, baseURL: string, user: string, at: Date): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  // The plan starts last week, or the week of `at` when that is earlier (a day before the start is read-only).
  await seed(page, fixturePlan(at < day(0, 12) ? at : day(0, 12)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (p: Page) => p.locator('#sheet');
const mode = (p: Page) => p.locator('#app.v-workout');
const set = (p: Page, i: number) => p.getByRole('button', { name: `Set ${i} done`, exact: true });
const kg = (p: Page, i: number) => p.getByLabel(new RegExp(` set ${i} weight in kg$`));
const reps = (p: Page, i: number) => p.getByLabel(new RegExp(` set ${i} reps$`));

/** Opens the day on Today in an area (L1 r1b #1): its row under the schedule ("Exercise" or "Diet"). */
async function dayPage(page: Page, area: 'Exercise' | 'Nutrition'): Promise<void> {
  await page
    .locator('#app .daypages')
    .getByRole('button', { name: new RegExp(`^${area}`) })
    .click();
  await expect(page.locator('#app .navbar h1')).toHaveText(new RegExp(`^${area} · `));
}

/** Starts today's suggested workout from Train (the first in the plan on a fresh account: Fixturelift Alpha). */
async function start(page: Page): Promise<void> {
  await goTab(page, 'Exercise');
  await page.locator('#app').getByRole('button', { name: 'Start workout' }).click();
  await expect(mode(page)).toBeVisible();
}
async function type(box: ReturnType<typeof kg>, v: string): Promise<void> {
  await box.fill(v);
  await box.press('Enter');
}

test('the set table: a weight typed once fills the sets to come, a finished set carries into the next, and last time is one tap away', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Monday last week, in the evening: Fixturelift Alpha, one set of hip thrusts at 40 kg × 9.
  const page = await open(browser, baseURL, 'carry@example.com', day(-7, 18, 10));
  await start(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hip thrust');
  await expect(kg(page, 1)).toHaveValue('');
  await type(kg(page, 1), '40');
  // Typed once for the exercise: the later sets take it.
  await expect(kg(page, 2)).toHaveValue('40');
  await expect(kg(page, 3)).toHaveValue('40');
  await type(reps(page, 1), '9');
  await set(page, 1).click();
  await expect(set(page, 1)).toHaveAttribute('aria-pressed', 'true');
  // Carried forward: set 2 starts from what set 1 was.
  await expect(reps(page, 2)).toHaveValue('9');
  await expect(kg(page, 2)).toHaveValue('40');
  // A new weight for set 2 goes into set 3 as well, but not back into set 1, which is done.
  await type(kg(page, 2), '42.5');
  await expect(kg(page, 3)).toHaveValue('42.5');
  await expect(kg(page, 1)).toHaveValue('40');
  await finishWorkout(page);
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();

  // This Monday: the same workout again (chosen, as the plan now suggests the next one).
  await page.clock.setFixedTime(day(0, 18, 10));
  await page.reload();
  await goTab(page, 'Exercise');
  await chooseAnother(page);
  await sheet(page).getByRole('radio', { name: 'Fixturelift Alpha' }).click();
  await expect(mode(page)).toBeVisible();
  // Last time's set in the "Last" column, and in the advice; set 2 had none.
  const last1 = page.getByRole('button', { name: 'Set 1: use last time, 40 kg × 9' });
  await expect(last1).toHaveText('40 × 9');
  await expect(page.getByRole('button', { name: /^Set 2: use last time/ })).toHaveCount(0);
  await expect(page.locator('.wex .callout')).toContainText('Last time 40 kg × 9');
  // One tap puts it back into set 1 after something else was typed.
  await type(kg(page, 1), '50');
  await type(reps(page, 1), '5');
  await last1.click();
  await expect(kg(page, 1)).toHaveValue('40');
  await expect(reps(page, 1)).toHaveValue('9');
  // Once the set is done, last time is only shown.
  await set(page, 1).click();
  await expect(last1).toHaveCount(0);
  await expect(page.locator('.setr.done .prev')).toContainText('40 × 9');
  await page.context().close();
});

test('the rest timer sits in a dock at the bottom that the page leaves room for, so it never covers a set', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'restdock@example.com', day(0, 18, 10));
  await start(page);
  // Full screen: no tab bar, no week strip, no page title over it.
  await expect(page.locator('#tabs')).toHaveCount(0);
  await expect(page.locator('.daynav')).toHaveCount(0);
  await type(kg(page, 1), '30');
  await set(page, 1).click();
  const timer = page.locator('.wdock').getByRole('timer', { name: 'Rest timer' });
  await expect(timer).toBeVisible();
  await expect(timer).toContainText('then set 2 of 3');
  await expect(timer).toContainText('2:30');
  // The next set is clear of the dock.
  const dock = await page.locator('.wdock').boundingBox();
  const row2 = await set(page, 2).boundingBox();
  if (!dock || !row2) throw new Error('not drawn');
  expect(row2.y + row2.height).toBeLessThanOrEqual(dock.y);
  // At the very bottom of the page, the last thing on it is still above the dock.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const lastRow = await page.locator('.upnext > :last-child').boundingBox();
  const dock2 = await page.locator('.wdock').boundingBox();
  if (!lastRow || !dock2) throw new Error('not drawn');
  expect(lastRow.y + lastRow.height).toBeLessThanOrEqual(dock2.y);
  await timer.getByRole('button', { name: 'Add 30 seconds' }).click();
  await expect(timer).toContainText('3:00');
  await timer.getByRole('button', { name: 'Skip' }).click();
  await expect(timer).toHaveCount(0);
  // The dock still has the way on.
  await expect(page.locator('.wdock').getByRole('button', { name: /^Next: / })).toBeVisible();
  await page.context().close();
});

test('minimise leaves a "Workout in progress" bar over the tabs; the workout survives a reload there and in workout mode', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'minimise@example.com', day(0, 18, 10));
  // Started from Today's main card.
  await page.locator(':is(ul.timeline, ul.habits) li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  await page.locator('.todayhero').getByRole('button', { name: 'Start workout' }).click();
  await expect(mode(page)).toBeVisible();
  await expect(page).toHaveURL(/#workout$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await type(kg(page, 1), '35');
  await set(page, 1).click();
  // Minimise: back to Today, where it was started from, with the bar.
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await expect(mode(page)).toHaveCount(0);
  await expect(here(page)).toHaveText('Today');
  const bar = page.getByRole('button', { name: 'Workout in progress: Fixturelift Alpha. Open it' });
  await expect(bar).toBeVisible();
  await expect(bar).toBeFocused();
  // Resting: the bar counts the rest down.
  await expect(page.locator('#wip')).toContainText('Rest 2:30');
  // On every tab, and after a reload.
  await goTab(page, 'Nutrition');
  await expect(bar).toBeVisible();
  await page.reload();
  await expect(bar).toBeVisible();
  // Train says so too, with a way back in.
  await goTab(page, 'Exercise');
  await expect(page.locator('.traincard')).toContainText('In progress');
  await expect(page.locator('.traincard')).toContainText('1 of 17 sets');
  await bar.click();
  await expect(mode(page)).toBeVisible();
  await expect(set(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(kg(page, 1)).toHaveValue('35');
  // A reload in workout mode comes back to it.
  await page.reload();
  await expect(mode(page)).toBeVisible();
  await expect(set(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.wbar .wclock')).toContainText(/Workout time: \d+:\d\d/);
  // The phone's Back minimises it.
  await page.goBack();
  await expect(mode(page)).toHaveCount(0);
  await expect(bar).toBeVisible();
  await page.context().close();
});

test('Finish shows the summary: sets done, new bests and the volume lifted, back on Train with its tabs', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'finish@example.com', day(-7, 18, 0));
  // Last week: 40 kg × 8 on hip thrusts.
  await start(page);
  await type(kg(page, 1), '40');
  await type(reps(page, 1), '8');
  await set(page, 1).click();
  await finishWorkout(page);
  // This week: 45 kg × 8 and 45 kg × 8, a new best.
  await page.clock.setFixedTime(day(0, 18, 0));
  await page.reload();
  await goTab(page, 'Exercise');
  await chooseAnother(page);
  await sheet(page).getByRole('radio', { name: 'Fixturelift Alpha' }).click();
  await type(kg(page, 1), '45');
  await set(page, 1).click();
  await expect(page.locator('.wex .best[role="status"]')).toContainText('New best');
  await set(page, 2).click();
  await page.clock.setFixedTime(day(0, 18, 40));
  await finishWorkout(page);
  await expect(here(page)).toHaveText('Exercise');
  await expect(page.locator('#toast')).toContainText('Workout saved');
  const card = page.locator('.donecard');
  await expect(card.getByRole('heading', { name: 'Workout done' })).toBeFocused();
  await expect(card).toContainText('40 min');
  const stats = card.locator('.donestats');
  // Sets done, said as a number (review E r1a #10), not "2 of 17".
  await expect(stats.locator('div', { hasText: 'Sets' }).locator('dd')).toHaveText('2');
  await expect(page.locator('.bests')).toContainText('+5 kg on your best from');
  await expect(stats.locator('div', { hasText: 'New bests' }).locator('dd')).toHaveText('1');
  await expect(stats.locator('div', { hasText: 'Volume' }).locator('dd')).toHaveText('720 kg');
  await expect(page.locator('.bests')).toContainText('Hip thrust');
  await expect(page.locator('.bests')).toContainText('45 kg × 8');
  // No bar: it is finished.
  await expect(page.locator('#wip')).toHaveCount(0);
  await page.context().close();
});

test('a workout starts or changes only on today, in workout mode and on Exercise', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'trainday@example.com', day(0, 18, 0));
  await start(page);
  await set(page, 1).click();
  // Today, the "···" offers a swap.
  await page.getByRole('button', { name: 'More for this workout' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Swap workout' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  // Wednesday: Monday's unfinished workout is no "in progress" bar, and opens only to see or fix its sets. Exercise
  // is about today (Phase L1), so Monday is opened from Monday on Today: its row, or its Exercise page (L1 r1b #1).
  await page.clock.setFixedTime(day(2, 9));
  await page.reload();
  await expect(page.locator('#wip')).toHaveCount(0);
  await goTab(page, 'Exercise');
  await expect(page.locator('.daynav')).toHaveCount(0);
  await goTab(page, 'Today');
  await page.locator('.daynav .dayb').nth(0).click();
  const gymRow = page.locator('ul.timeline li.row.gym');
  await expect(gymRow).toContainText('Not finished');
  await dayPage(page, 'Exercise');
  const card = page.locator('.traincard');
  await expect(card).toContainText('Not finished');
  await card.getByRole('button', { name: 'Open workout' }).click();
  await expect(mode(page)).toBeVisible();
  await expect(set(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.wbar .wclock')).toHaveCount(0);
  await page.getByRole('button', { name: 'More for this workout' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Swap workout' })).toHaveCount(0);
  // It can still be taken off that day, asking first as a set is logged.
  await sheet(page).getByRole('button', { name: 'Cancel workout' }).click();
  // Wait for the step itself (its back chevron), so the menu's own "Cancel workout" row is not the one found.
  await expect(sheet(page).getByRole('button', { name: /^Back to / })).toBeVisible();
  await expect(sheet(page)).toContainText('This clears the sets you logged.');
  await sheet(page).locator('.sbody:not([hidden])').getByRole('button', { name: 'Cancel workout' }).click();
  await expect(mode(page)).toHaveCount(0);
  // Back on Monday's page (not today's Exercise): no sets logged, and nothing to start.
  await expect(page.locator('#app .navbar h1')).toHaveText(/^Exercise · Mon \d+ [A-Z][a-z]+$/);
  // Nothing is chosen that day now, so nothing is suggested for it (L1 r2 #3).
  await expect(card).toContainText('Nothing logged');
  await expect(
    page.locator('#app').getByRole('button', { name: /^(Start|Log|Choose another|Not training)/ }),
  ).toHaveCount(0);
  // Back goes to Today, still on Monday, where the row says the same, with the focus on Monday's Exercise row: the
  // way in, not the workout's button that has gone (L1 r2 #4).
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(gymRow).toContainText('no sets logged');
  await expect(page.locator('.daypages').getByRole('button', { name: /^Exercise/ })).toBeFocused();
  // Friday, to come: planned only.
  await page.locator('.daynav .dayb').nth(4).click();
  await expect(gymRow).toContainText('Planned:');
  await dayPage(page, 'Exercise');
  await expect(card).toContainText('Planned');
  await expect(card).toContainText('You can start it on the day.');
  await expect(
    page.locator('#app').getByRole('button', { name: /^(Start|Log|Choose another|Not training)/ }),
  ).toHaveCount(0);
  // Exercise shows today (Wednesday) whatever day Today was on: not training. Then on Thursday, looking back on
  // Wednesday, it says so.
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await goTab(page, 'Exercise');
  await expect(card.locator('.over')).toHaveText('Next up');
  await card.getByRole('button', { name: 'More for this workout' }).click();
  await sheet(page).getByRole('button', { name: 'Not training today' }).click();
  await page.clock.setFixedTime(day(3, 9));
  await page.reload();
  await goTab(page, 'Today');
  await page.locator('.daynav .dayb').nth(2).click();
  await expect(gymRow).toContainText(/No workout this day|Not training/);
  await dayPage(page, 'Exercise');
  await expect(card.locator('.over')).toHaveText('Rest day');
  await expect(card).toContainText('No workout this day');
  await expect(card).not.toContainText('No sets logged');
  await page.context().close();
});

test('the class on another day says which day, and "Didn\'t go" on a day gone by (its Exercise page)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'classday@example.com', day(0, 9));
  await goTab(page, 'Exercise');
  await chooseAnother(page);
  await sheet(page).getByRole('radio', { name: 'Fixtureclass Barre class' }).click();
  const card = page.locator('.traincard');
  await expect(card.locator('.over')).toHaveText('Today');
  await expect(card.getByRole('button', { name: 'Not doing this today' })).toBeVisible();
  // Tuesday: the Exercise tab is about Tuesday (Phase L1); Monday's class opens from Monday's row on Today, on
  // Monday's page (L1 r1b #1), where it can be ticked or not.
  await page.clock.setFixedTime(day(1, 9));
  await page.reload();
  await goTab(page, 'Exercise');
  await expect(card.locator('.over')).not.toHaveText(/^Monday/);
  await goTab(page, 'Today');
  await page.locator('.daynav .dayb').nth(0).click();
  await page.locator('ul.timeline li.row.gym button.rowbtn').click();
  await expect(card.locator('.over')).toHaveText(/^Monday \d{1,2} [A-Z][a-z]+$/);
  await expect(card.getByRole('button', { name: "Didn't go", exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Class done' })).toBeVisible();
  await card.getByRole('button', { name: 'Class done' }).click();
  await expect(card.getByRole('button', { name: 'Class done' })).toHaveAttribute('aria-pressed', 'true');
  // The page's address names the day, and a reload comes back to it.
  await expect(page).toHaveURL(/#exercise\/day\/\d{4}-\d{2}-\d{2}$/);
  await page.reload();
  await expect(card.getByRole('button', { name: 'Class done' })).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});

test('Finish with sets still to do asks first, and "Workout saved" can be undone', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'finishask@example.com', day(0, 18, 0));
  await start(page);
  await type(kg(page, 1), '30');
  await set(page, 1).click();
  const finish = page.locator('.wbar').getByRole('button', { name: 'Finish', exact: true });
  await finish.click();
  const ask = sheet(page).getByRole('heading', { name: 'Finish with 1 of 17 sets?' });
  await expect(ask).toBeVisible();
  // Keep going: nothing changes.
  await sheet(page).getByRole('button', { name: 'Keep going' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(mode(page)).toBeVisible();
  await expect(finish).toBeFocused();
  // On the last exercise, the dock goes to the one still open (the first), not to Finish.
  await page.locator('.upnext .rowb').nth(4).click();
  await expect(page.locator('.pips')).toHaveAttribute('aria-label', /^Exercise 6 of 6/);
  await expect(page.locator('.wdock').getByRole('button', { name: 'Next: Hip thrust' })).toBeVisible();
  await finish.click();
  await sheet(page).getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(mode(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
  // Undo, for seven seconds: back into the workout, with its set.
  const toast = page.locator('#toast');
  await expect(toast).toContainText('Workout saved');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(mode(page)).toBeVisible();
  // Where it was left (the last exercise), with hip thrust's set still logged.
  await expect(page.locator('.pips')).toHaveAttribute('aria-label', /^Exercise 6 of 6/);
  await expect(page.locator('.upnext')).toContainText('1 of 3 sets');
  await expect(page.locator('.wbar .wclock')).toBeVisible();
  await page.context().close();
});

test('with every set done, Finish finishes at once', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'finishall@example.com', day(0, 18, 0));
  await start(page);
  // Tick every set of every exercise.
  const todo = page.locator('.setr:not(.done) .tick');
  for (let k = 0; k < 8; k++) {
    while (await todo.count()) await todo.first().click();
    const nx = page.locator('.wdock').getByRole('button', { name: /^Next: / });
    if (!(await nx.count())) break;
    await nx.click();
  }
  await expect(page.locator('.wdock').getByRole('button', { name: 'Finish workout' })).toBeVisible();
  await page.locator('.wdock').getByRole('button', { name: 'Finish workout' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
  await page.context().close();
});

test('on a 320px phone, and with large text, every kg and reps box is at least 44px wide and shows its number', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } });
  await ctx.addCookies([{ name: 'testuser', value: 'narrowsets@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(day(0, 18, 0));
  await seed(page, fixturePlan(day(0, 12)));
  await page.goto('/');
  await start(page);
  await type(kg(page, 1), '102.5');
  const check = async (where: string, width = 320): Promise<void> => {
    const boxes = await page.locator('.setr input.in').evaluateAll((els) =>
      els.map((e) => ({
        w: Math.round(e.getBoundingClientRect().width),
        cut: (e as HTMLInputElement).scrollWidth > (e as HTMLInputElement).clientWidth,
      })),
    );
    expect(boxes.length, where).toBeGreaterThan(0);
    for (const b of boxes) {
      expect(b.w, where).toBeGreaterThanOrEqual(44);
      expect(b.cut, where).toBe(false);
    }
    // Nothing runs off the side.
    expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(width);
  };
  await check('320px');
  // Large text, as the phone's text size setting gives (the --fs multiplier).
  await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
  await check('320px, large text');
  await page.setViewportSize({ width: 390, height: 844 });
  await check('390px, large text', 390);
  await ctx.close();
});

test('the rest countdown and the exercise on screen survive a reload; the rest ends anywhere, with what comes next', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'restreload@example.com', day(0, 18, 0));
  await start(page);
  await type(kg(page, 1), '30');
  await set(page, 1).click();
  const timer = page.locator('.wdock').getByRole('timer', { name: 'Rest timer' });
  await expect(timer).toContainText('2:30');
  await page.clock.setFixedTime(day(0, 18, 1));
  await page.reload();
  await expect(mode(page)).toBeVisible();
  await expect(timer).toContainText('1:30');
  // Another exercise on screen, then a reload: still that one.
  await page.locator('.upnext .rowb').nth(2).click();
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(timer).toBeVisible();
  // Minimised, the bar counts the rest down; when it is over (anywhere in the app) a message says what is next, and
  // the bar goes back to the workout's clock.
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await expect(page.locator('#wip')).toContainText(/Rest 1:\d\d/);
  // The rest (from 18:00, 2:30 long) is over at 18:02:30.
  await page.clock.setFixedTime(new Date(day(0, 18, 2).getTime() + 31_000));
  // The rest followed set 1 of the first exercise; on screen now is another, so next is its first set.
  await expect(page.locator('#toast')).toContainText('Rest over. Next: set 1 of');
  await expect(page.locator('#wip')).not.toContainText('Rest');
  await expect(page.locator('#wip .wipc')).toHaveText(/^\d+:\d\d$/);
  await page.context().close();
});

test('Skip puts the focus on the set to do next; a number typed and left by Back is kept', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'skipfocus@example.com', day(0, 18, 0));
  await start(page);
  await type(kg(page, 1), '30');
  await set(page, 1).click();
  const timer = page.locator('.wdock').getByRole('timer', { name: 'Rest timer' });
  await expect(timer.getByRole('button', { name: 'Add 30 seconds' })).toBeVisible();
  await timer.getByRole('button', { name: 'Skip' }).focus();
  await page.keyboard.press('Enter');
  await expect(timer).toHaveCount(0);
  await expect(set(page, 2)).toBeFocused();
  // Typed, then straight out with the phone's Back (no blur first): the number is saved.
  await kg(page, 3).fill('37.5');
  await page.evaluate(() => history.back());
  await expect(mode(page)).toHaveCount(0);
  await page.getByRole('button', { name: /^Workout in progress/ }).click();
  await expect(kg(page, 3)).toHaveValue('37.5');
  await page.context().close();
});

test('the set table: last time is a tappable chip, and numbers not saved yet are greyed', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'setlook@example.com', day(-7, 18, 0));
  await start(page);
  await type(kg(page, 1), '40');
  await type(reps(page, 1), '9');
  await set(page, 1).click();
  await finishWorkout(page);
  await page.clock.setFixedTime(day(0, 18, 0));
  await page.reload();
  await goTab(page, 'Exercise');
  await chooseAnother(page);
  await sheet(page).getByRole('radio', { name: 'Fixturelift Alpha' }).click();
  const last1 = page.getByRole('button', { name: /^Set 1: use last time/ });
  expect(await last1.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toMatch(
    /rgba\(0, 0, 0, 0\)|transparent/,
  );
  // Set 1's reps come from last time, not typed: greyed until saved.
  await expect(reps(page, 1)).toHaveClass(/\bauto\b/);
  await type(reps(page, 1), '10');
  await expect(reps(page, 1)).not.toHaveClass(/\bauto\b/);
  // Once done, the "Last" cell is text with its meaning for screen readers.
  await set(page, 1).click();
  await expect(page.locator('.setr.done .prev .sr')).toHaveText('Set 1, last time ');
  await page.context().close();
});

test('a workout chosen for a day still to come (by an older version) is only planned: no workout mode, no sets', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Started on Tuesday; then the phone's clock says Monday, so Tuesday is a day to come.
  const page = await open(browser, baseURL, 'futureset@example.com', day(1, 18, 0));
  // The plan started at 18:00, when its 18:00 workout had gone: Train anyway, then a workout from the menu (set-up
  // audit C5: no Start on a day with none planned).
  await goTab(page, 'Exercise');
  await page.locator('#app').getByRole('button', { name: 'Train anyway' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Choose another' }).click();
  await page.locator('#sheet').getByRole('radio').first().click();
  await expect(mode(page)).toBeVisible();
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await page.clock.setFixedTime(day(0, 18, 0));
  await page.goto('/#workout');
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(mode(page)).toHaveCount(0);
  await expect(page.locator('#wip')).toHaveCount(0);
  // Exercise is about today (Monday), with nothing under way (Phase L1: it no longer shows other days).
  await goTab(page, 'Exercise');
  const card = page.locator('.traincard');
  await expect(card.getByRole('button', { name: /^(Resume|Open) workout/ })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Start workout' })).toBeVisible();
  // Tuesday, on Today: no workout under way and no way into one, as nothing can be logged before its day.
  await goTab(page, 'Today');
  await page.locator('.daynav .dayb').nth(1).click();
  await expect(
    page.locator('#app').getByRole('button', { name: /^(Resume|Open|Carry on with) (the )?workout/ }),
  ).toHaveCount(0);
  await expect(mode(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveCount(0);
  // Tuesday's Exercise page (L1 r1b #1), from its row under the schedule: planned, with Cancel. (A workout day's row
  // menu offers "Clear the chosen workout" too: test/screens/layout-fixes.test.ts.)
  const row = page.locator('#app .daypages').getByRole('button', { name: /^Exercise/ });
  await expect(row).toContainText('planned');
  await row.click();
  await expect(card.locator('.over')).toHaveText('Planned');
  await expect(card).toContainText('You can start it on the day.');
  await expect(card.getByRole('button', { name: /^(Resume|Open) workout/ })).toHaveCount(0);
  await card.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#toast')).toContainText('Workout cleared');
  await expect(card.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  // Cleared, Tuesday has no workout of its own: the plan started there at 18:00, when its 18:00 workout had gone
  // (first-week fix), so the card says so rather than the rotation's next one (persona round 2, item 1).
  await expect(card).toContainText('No workout planned');
  await page.context().close();
});
