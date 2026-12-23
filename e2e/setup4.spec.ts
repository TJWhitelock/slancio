// Exercise set-up rework, chunk 4 (19 Dec; the approved mockups, screens 6, 8, 9, 11 and 13). On a touch phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { DEFAULTS, firstRun, lastWeek, pastStretch, setupFlow, toTab } from './shell.ts';
import { addSetSession, pickChip, pickOption, pickSplit, pickTime } from './pick.ts';
import { addD, wkStart } from '../src/shared/model/dates.ts';
import { defaultCfg } from '../src/shared/model/defaults.ts';
import { chooseSplit } from '../src/shared/model/exerciseplan.ts';
import { seed } from './fixture.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
/** About you with Exercise only, staying in the flow. */
async function start(page: Page): Promise<void> {
  await firstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
}
const sheet = (page: Page) => page.locator('#sheet');
const q = (page: Page) => page.locator('#fl-q');
const RUN_Q = 'How long can you run without stopping, at a pace where you could chat?';
/** What do you want to plan? (the first page), then Next. */
async function what(page: Page, ...names: string[]): Promise<void> {
  const g = page.getByRole('group', { name: 'What do you want to plan?' });
  for (const n of names) await g.getByRole('button', { name: n }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
}
/** The gym's pages (onboarding redesign, 20 Dec): at the gym, a mix, a level, general fitness, workouts a week and a
 *  split, then the days as they come (Next). */
async function gym(page: Page, level = 'Some', n = '3', split: string | RegExp = /^Push, pull, legs/): Promise<void> {
  await pickOption(page, 'Where do you train?', 'Gym');
  await pickOption(page, 'What does your gym have?', 'Mix');
  await pickOption(page, 'How much lifting have you done?', level);
  await pickOption(page, 'What’s your aim?', 'General fitness');
  await pickOption(page, 'How many workouts a week?', n);
  await pickSplit(page, split);
  // Your week is in every plan (23 Dec): the gym time is asked with the days.
  await expect(q(page)).toHaveText('Which days, and what time?');
  await pickTime(page, 'What time do you usually go?', '18:00');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
}
/** What cardio (Next), then the running question when Run is picked. */
async function acts(page: Page, names: string[], run?: [string, string?]): Promise<void> {
  const g = page.getByRole('group', { name: 'What cardio do you do, or want to do?' });
  for (const n of names) await pickChip(g, n);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  if (run) {
    await pickOption(page, RUN_Q, run[0]);
    if (run[1]) await pickOption(page, 'Running regularly for', run[1]);
  }
}
/** Runs, 30 minutes or more for 3–12 months, a set 10 km long run on Saturday, then Suggest sessions: 3 a week,
 *  usually 5 km, and on to the week. */
async function suggestRuns(page: Page): Promise<void> {
  await acts(page, ['Run'], ['30 minutes or more', '3–12 months']);
  await pickOption(page, 'Matches, team training or classes on set days?', 'Yes, add them');
  await addSetSession(page, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Shall Slancio suggest the rest of your week?', 'Suggest sessions');
  await pickChip(page.getByRole('group', { name: 'Sessions a week', exact: true }), '3');
  await pickChip(page.getByRole('group', { name: 'A run, usually' }), '5 km');
  await page.getByRole('button', { name: 'See my week', exact: true }).click();
  await expect(q(page)).toHaveText('Your week');
}

test('C12: the suggested week on its own page, then a day changed: it becomes your own week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'preview@example.com');
  await start(page);
  await what(page, 'Gym', 'Cardio');
  await gym(page);
  await suggestRuns(page);
  const week = page.getByRole('list').filter({ hasText: 'Mon' }).last();
  // Legs moved to Monday round the Saturday long run; the long run and the easy runs on their days.
  await expect(page.getByText('Legs moved to Monday: long run on Saturday')).toBeVisible();
  await expect(week.getByRole('listitem').first()).toHaveText(/^Mon\s*Legs/);
  await expect(week.getByRole('listitem').filter({ hasText: 'Sat' })).toContainText('Long run 10 km');
  await expect(week).toContainText('Run 5 km · easy');
  // Changed by changing the answers: Back to the days and sessions, 2, and the week follows.
  const three = await week.innerText();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await pickChip(page.getByRole('group', { name: 'Sessions a week', exact: true }), '2');
  await page.getByRole('button', { name: 'See my week', exact: true }).click();
  await expect(week).not.toHaveText(three);
  await page.waitForTimeout(500);
  await week.screenshot({ path: 'test-results/c12-preview.png' });
  // A day tapped asks first; Edit as my own week makes it your own and opens that day.
  await week.getByRole('button', { name: /^Sat/ }).click();
  const ask = page.getByRole('group', { name: 'Change a day' });
  await expect(ask.getByRole('status')).toHaveText(
    'To change Saturday, Slancio stops suggesting and the week becomes your own.',
  );
  for (const b of await ask.getByRole('button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await ask.getByRole('button', { name: 'Edit as my own week' }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Run 10 km');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(week.getByRole('listitem').filter({ hasText: 'Sat' })).toContainText('Long run 10 km');
  // The answers show it: your own week's sessions listed.
  await page.getByRole('button', { name: 'Change my answers' }).click();
  await expect(q(page)).toHaveText('What cardio do you do, or want to do?');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Run 10 km/ })).toContainText('Saturday');
  // Two a week, both in the list.
  await expect(page.locator('[data-q="cardio-list"] .subjrow')).toHaveCount(2);
  await page.context().close();
});

test('Just my own with nothing added asks for a session on the same page; Next says so first', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'switchnote@example.com');
  await start(page);
  await what(page, 'Cardio');
  await acts(page, ['Run'], ['30 minutes or more', 'A year or more']);
  await pickOption(page, 'Matches, team training or classes on set days?', 'No');
  await expect(q(page)).toHaveText('Shall Slancio suggest your week?');
  await pickOption(page, 'Shall Slancio suggest your week?', 'Just my own');
  await expect(q(page)).toHaveText('Shall Slancio suggest your week?');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Add a session, or let Slancio suggest');
  await addSetSession(page, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(q(page)).toHaveText('Your week');
  await expect(page.getByRole('list').filter({ hasText: 'Mon' }).last()).toContainText('Long run 10 km');
  await page.context().close();
});

test('C13: a note on the day it concerns, with one fix; Looks right still works', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'rownote@example.com');
  await start(page);
  await what(page, 'Cardio');
  await acts(page, ['Run'], ['30 minutes or more', '3–12 months']);
  await pickOption(page, 'Matches, team training or classes on set days?', 'Yes, add them');
  await addSetSession(page, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
  // Hard on Sunday, the day after the long run.
  await addSetSession(page, { act: 'Run', day: 'Sunday', how: 'Hard', mins: 40, build: true });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Shall Slancio suggest the rest of your week?', 'Just my own');
  // Notes wait for the week (Fable's C2), beside the day they concern.
  await expect(q(page)).toHaveText('Your week');
  const week = page.getByRole('list').filter({ hasText: 'Mon' }).last();
  const sun = week.getByRole('listitem').filter({ hasText: /^Sun/ });
  const note = sun.getByText('Tempo run the day after your long run.');
  await expect(note).toBeVisible();
  const fix = sun.getByRole('button', { name: 'Move to Wednesday' });
  expect((await fix.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/c13-note.png', fullPage: true });
  await fix.click();
  await expect(note).toHaveCount(0);
  await expect(week.getByRole('listitem').filter({ hasText: /^Wed/ })).toContainText('Tempo run 40 min');
  // Notes never block saving.
  await page.getByRole('button', { name: 'Looks right' }).click();
  await pastStretch(page);
  await expect(page.locator('#fl-h')).not.toHaveText('Exercise');
  await page.context().close();
});

test('C14: an easier week asks before shortening the fixed long run; Make it 7.5 km and Keep 10 km equal', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: 'easierweek@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  // Set up four weeks before last week, so last week is the fifth: the easier one (4 + 1).
  await page.clock.setFixedTime(lastWeek(-27, 9));
  await page.goto('/');
  await start(page);
  await what(page, 'Cardio');
  await suggestRuns(page);
  await page.getByRole('button', { name: 'Looks right' }).click();
  await setupFlow(page);
  await page.clock.setFixedTime(lastWeek(1, 9));
  await page.reload();
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  const card = page.getByRole('article', { name: 'Easier week: make Saturday’s long run 7.5 km?' });
  await expect(card).toContainText('Every fifth week is lighter.');
  const make = card.getByRole('button', { name: /^Make it 7\.5 km/ }),
    keep = card.getByRole('button', { name: /^Keep 10 km/ });
  const [a, b] = [await make.boundingBox(), await keep.boundingBox()];
  expect(a?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(Math.round(a?.width ?? 0)).toBe(Math.round(b?.width ?? 1));
  await expect(make).toHaveClass(/tonal/);
  await expect(keep).toHaveClass(/tonal/);
  await card.screenshot({ path: 'test-results/c14-card.png' });
  const week = page.getByRole('region', { name: 'This week' });
  await expect(week).toContainText('Saturday: 10 km long run');
  await make.click();
  await expect(card).toHaveCount(0);
  await expect(week).toContainText('Saturday: 7.5 km long run');
  await ctx.close();
});

test('C15: the last look: the cardio in the summary, new to both with two equal choices, then Training for an event?', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'lastlook@example.com');
  await start(page);
  await what(page, 'Gym', 'Cardio');
  await gym(page, 'New', '2', 'suggested');
  await acts(page, ['Run'], ['A minute or two']);
  await pickOption(page, 'Matches, team training or classes on set days?', 'No');
  await pickOption(page, 'Shall Slancio suggest your week?', 'Suggest sessions');
  // On the run/walk start the stage says how long a run is: only how many.
  await expect(page.getByRole('group', { name: 'A run, usually' })).toHaveCount(0);
  await pickChip(page.getByRole('group', { name: 'Sessions a week', exact: true }), '2');
  await page.getByRole('button', { name: 'See my week', exact: true }).click();
  await page.getByRole('button', { name: 'Looks right' }).click();
  await pastStretch(page);
  // Your week (in every plan now, 23 Dec), Habits, then Your first week.
  await DEFAULTS.week?.(page, {});
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('Habits');
  await page.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toContainText(
    'Full body, 2 days · Cardio: 2 sessions a week',
  );
  const both = page.getByRole('group', { name: 'New to running and lifting' });
  await expect(both).toContainText('New to running and lifting: start lifting first and running two weeks later?');
  const later = both.getByRole('button', { name: 'Start running in two weeks' }),
    now = both.getByRole('button', { name: 'Start both now' });
  const [a, b] = [await later.boundingBox(), await now.boundingBox()];
  expect(a?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(Math.abs((a?.height ?? 0) - (b?.height ?? 0))).toBeLessThan(1);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/c15-last.png', fullPage: true });
  await later.click();
  await expect(both).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toContainText(', runs from ');
  // One link: Train for something, opened once on Today.
  await page.getByRole('button', { name: 'Training for an event?' }).click();
  await expect(page.locator('#sheet')).toBeVisible();
  await expect(page.locator('#fl-h')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  // Review of C12–C16: the cardio plan says when runs start (in 14 days), and Start now undoes it.
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  const when = page.getByText(/^Runs start \w+day \d+ \w{3}$/);
  await expect(when).toBeVisible();
  const want = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return `${d.toLocaleDateString('en-GB', { weekday: 'long' })} ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`;
  });
  await expect(when).toHaveText(`Runs start ${want}`);
  await page.getByRole('button', { name: 'Start now' }).click();
  await expect(when).toHaveCount(0);
  await page.context().close();
});

test('Review of C8–C11: the last day on stays on; a day a set session holds says why', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'daychips@example.com');
  await start(page);
  await what(page, 'Cardio');
  await acts(page, ['Cycle']);
  await pickOption(page, 'Matches, team training or classes on set days?', 'No');
  await pickOption(page, 'Shall Slancio suggest your week?', 'Suggest sessions');
  const days = page.getByRole('group', { name: 'Days you can train' });
  for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])
    await days.getByRole('button', { name: d }).click();
  await days.getByRole('button', { name: 'Sunday' }).click();
  await expect(page.getByText('At least one day stays on.')).toBeVisible();
  await expect(days.getByRole('button', { name: 'Sunday' })).toHaveAttribute('aria-pressed', 'true');
  // Back to the set sessions: a long ride on Saturday, a day turned off.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(q(page)).toHaveText('Matches, team training or classes on set days?');
  await pickOption(page, 'Matches, team training or classes on set days?', 'Yes, add them');
  await addSetSession(page, { act: 'Cycle', day: 'Saturday', how: 'Long', km: 40 });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(q(page)).toHaveText('Your days and sessions');
  await expect(days.getByRole('button', { name: 'Saturday' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Saturday is on for your fixed long ride.')).toBeVisible();
  await days.getByRole('button', { name: 'Saturday' }).click();
  await expect(page.getByText('Saturday stays on: your long ride.')).toBeVisible();
  await expect(days.getByRole('button', { name: 'Saturday' })).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});

test('C16: Still back after a break? after 8 weeks of workouts at Back; Some rebuilds, Keep equal', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: 'stillback@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const t = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  // A made-up plan: Push, pull, legs at Back after 3 months or more from nine weeks ago, a workout logged each week.
  const from = addD(wkStart(t), -63);
  let c = defaultCfg();
  c.settings.start = from;
  const r = chooseSplit(c, { id: 'ppl3', level: 'back', weekdays: [1, 3, 5] }, from);
  if (!r.ok) throw new Error(r.problem);
  c = r.cfg;
  c.trainer = { days: 3, length: 60, level: 'back', aim: 'general', place: 'gym', avoid: [] };
  const months: Record<string, { t: number; data: Record<string, unknown> }> = {};
  for (let w = 0; w < 9; w++) {
    const d = addD(from, w * 7);
    (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = {
      gym: { choice: c.order[0], done: true, sets: {} },
    };
  }
  await seed(
    page,
    JSON.stringify({ app: 'plan-tracker', v: 1, exported: t, docs: { cfg: { t: 1, data: c }, ...months } }),
  );
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Exercise');
  const card = page.getByRole('article', { name: 'Still back after a break?' });
  await expect(card).toContainText('weeks of workouts logged at Back after 3 months or more.');
  await expect(card).toContainText('swaps you made go.');
  const some = card.getByRole('button', { name: /^Some/ }),
    keep = card.getByRole('button', { name: /^Keep/ });
  await expect(some).toHaveClass(/tonal/);
  await expect(keep).toHaveClass(/tonal/);
  expect((await some.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.waitForTimeout(300);
  await card.screenshot({ path: 'test-results/c16-card.png' });
  await some.click();
  await expect(card).toHaveCount(0);
  await ctx.close();
});
