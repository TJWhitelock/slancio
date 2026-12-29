// Exercise set-up rework, chunk 4 (19 Dec; the approved mockups, screens 6, 8, 9, 11 and 13), on Your week's pages (27
// Dec): the easier week with a set long run, the last look for someone new to both, and Still back after a break. (The
// suggested week's page is Your week now: yourweek.spec.ts.) On a touch phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { DEFAULTS, firstRun, lastWeek, setupFlow, toTab } from './shell.ts';
import { addSetSession } from './pick.ts';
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
const SETQ = 'Matches, team training or classes on set days?';
/** Runs, 30 minutes or more for 3–12 months, 2 cardio sessions a week, no longer one of their own; a set 10 km long
 *  run on Saturday; then Looks good and the rest of set-up. */
async function suggestRuns(page: Page): Promise<void> {
  await setupFlow(page, {
    answers: { 'ex-plan': ['Cardio'], 'ex-cardio': ['Run'], 'cardio-long': 'None' },
    on: {
      'ex-sets': async (p) => {
        await p.getByRole('radiogroup', { name: SETQ }).getByRole('radio', { name: 'Yes, add them' }).click();
        await addSetSession(p, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
      },
    },
  });
}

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
  await suggestRuns(page);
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
  await setupFlow(page, {
    answers: {
      'ex-plan': ['Weight training', 'Cardio'],
      'ex-level': 'New',
      'ex-days': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      'ex-cardio': ['Run'],
      'cardio-run': 'A minute or two',
    },
    on: {
      // New: 2 workouts a week.
      'ex-lift-week': async (p) => {
        await DEFAULTS['ex-lift-week']?.(p, {
          'ex-days': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        });
        const n = p.getByRole('group', { name: 'Weight training sessions a week' });
        while ((await n.locator('output').textContent()) !== '2')
          await p.getByRole('button', { name: 'Fewer, weight training sessions a week' }).click();
      },
      // On the run/walk start the stage says how long a run is: only how many.
      'ex-cardio': async (p) => {
        await DEFAULTS['ex-cardio']?.(p, { 'ex-cardio': ['Run'], 'cardio-run': 'A minute or two' });
        await expect(p.getByRole('group', { name: 'Each one lasts about', exact: true })).toHaveCount(0);
        await expect(p.getByRole('group', { name: 'Cardio sessions a week' }).locator('output')).toHaveText('2');
      },
    },
    until: 'Your first week',
  });
  // Your first week (23 Dec; it was the last look). No habits pages: Habits was not ticked (28 Dec).
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  // With the programme's settings (batch D): the real length, the easier week and how long it runs.
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toContainText(
    /Full body, 2 days · about \d+( to \d+)? min · easier week every 5th · ongoing · Cardio: 2 sessions a week/,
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
  // One link: Train for something, over Your first week (Tom's review, 28 Dec): set-up isn't finished by it, and
  // Cancel comes back to the last look. Set-up finishes only with Start.
  await page.getByRole('button', { name: 'Training for an event?' }).click();
  await expect(page.locator('#sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveCount(0);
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
