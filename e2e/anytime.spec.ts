// Onboarding feedback, 30 Dec (points 6, 7, 8), in the browser on a touch phone at 390 px, light and dark: Tom's week
// (Mon and Thu to Sun, upper/lower 4 days, Run twice as a new runner) puts its two runs on Sunday and Friday, none on
// Monday beside Upper A and none left out; cardio with no time is any time that day, with no time made up on Your first
// week; and Today shows it under "Any time today", above the schedule, where Plan week's "Add a time" moves it out for
// that day. Screenshots go to SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { defaultCardio } from '../src/shared/model/cardio.ts';
import { iso, wkStart } from '../src/shared/model/dates.ts';
import { saveCardio } from '../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed, who } from './fixture.ts';
import { pickChip } from './pick.ts';
import { DEFAULTS, firstRun, said, setupFlow, stepTo, tapDays, toTab } from './shell.ts';

const SHOTS = process.env.O1_SHOTS ?? 'test-results/anytime';
const RUN_Q = 'How long can you run without stopping, at a pace where you could chat?';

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

test('Tom’s week: two runs, on Sunday and Friday, none beside Upper A on Monday; Your first week makes up no cardio time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'anytimea@example.com');
  await page.goto('/');
  await firstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await setupFlow(page, {
    answers: { 'ex-plan': ['Weight training', 'Cardio'] },
    on: {
      'ex-lift-week': async (p) => {
        await DEFAULTS['ex-lift-week']?.(p, {
          'ex-days': ['Monday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
          'gym-time': '18:00',
        });
        const n = p.getByRole('group', { name: 'Weight training sessions a week' });
        while ((await n.locator('output').textContent()) !== '4')
          await p.getByRole('button', { name: 'More, weight training sessions a week' }).click();
        await expect(p.getByRole('button', { name: /^Change workouts: upper\/lower, 4 days/i })).toBeVisible();
      },
      'ex-cardio': async (p) => {
        await pickChip(p.getByRole('group', { name: 'Cardio you like', exact: true }), 'Run');
        await p
          .getByRole('group', { name: RUN_Q, exact: true })
          .getByRole('button', { name: '30 minutes or more' })
          .click();
        await p
          .getByRole('group', { name: 'Running regularly for', exact: true })
          .getByRole('button', { name: 'Under 3 months' })
          .click();
        // G5: the same days for cardio.
        await tapDays(p, 'Days you could do cardio', ['Monday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
        await stepTo(p, 'Cardio sessions a week', '2');
        await pickChip(p.getByRole('group', { name: 'Each one lasts about', exact: true }), '30 min');
        await pickChip(p.getByRole('group', { name: 'A longer one on', exact: true }), 'None');
        // No Cardio start time: any time that day, said so.
        await expect(p.getByRole('button', { name: /^Cardio start time/ })).toHaveAccessibleDescription(
          'Leave blank for any time that day.',
        );
      },
    },
    until: 'ex-preview',
  });
  const rows = page.locator('#app .ywrow');
  await expect(rows).toHaveCount(7);
  await shoot(page, 'toms-week-after');
  const day = (d: string) => rows.filter({ hasText: new RegExp(`^${d}`) });
  await expect(day('Mon').locator('.p-c')).toHaveCount(0);
  await expect(day('Sun').locator('.p-c')).toHaveCount(1);
  await expect(day('Fri').locator('.p-c')).toHaveCount(1);
  await expect(page.locator('#app .ywsum')).toHaveText(/^4 weights · 2 cardio · /);
  await expect(page.locator('#app')).not.toContainText('left out');
  // Your first week: the Times row has the gym's time and no made-up cardio time; the Workouts row counts two runs.
  await setupFlow(page, { until: 'Your first week' });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const times = page.getByRole('button', { name: /^Change times/ });
  await expect(times).toHaveAccessibleName('Change times. Gym 18:00');
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toContainText('Cardio: 2 sessions a week');
  await times.scrollIntoViewIfNeeded();
  await shoot(page, 'first-week-times');
  // Its sheet: the gym's time, and Cardio with none set, to add one.
  await times.click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('button', { name: /^Change cardio|^Add cardio|Cardio/ })).toContainText('Not set');
  await shoot(page, 'first-week-times-sheet');
});

/** This week's Monday at a time (the fixture plan: work 09:00–17:30, the gym at 18:00 and study at 19:30). */
function monday(h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), h, m);
}
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};

test('Today: Any time today above the schedule; Plan week’s Add a time moves a run into the schedule for the day', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = monday(17, 0),
    mon = wkStart(iso(at));
  const page = await phone(browser, baseURL, 'anytimeb@example.com', at);
  await seed(
    page,
    fixturePlan(at, (c) => {
      // A Spanish block with no time on Monday, and a run every day with none (no Cardio start time).
      c.schedule[1]?.push({ id: 'rd', s: '', e: '', m: 30, label: 'Spanish', kind: 'study' });
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(mon), acts: ['run'], perWeek: 7 }, mon)));
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const app = page.locator('#app'),
    any = app.locator('section[aria-labelledby="at-h"]'),
    sched = app.locator('section[aria-labelledby="yd-h"]');
  await expect(any.getByRole('heading', { name: 'Any time today' })).toBeVisible();
  await expect(any.locator('li.row')).toHaveCount(2);
  await expect(any).toContainText('Spanish');
  await expect(any).toContainText('Easy run');
  await expect(sched).not.toContainText('Easy run');
  await expect(sched).not.toContainText('Spanish');
  // Above the schedule; each row 44 px or more; no time made up beside them.
  const [a, s] = [await any.boundingBox(), await sched.boundingBox()];
  expect((a?.y ?? 0) + (a?.height ?? 0)).toBeLessThanOrEqual(s?.y ?? 0);
  for (const r of await any.locator('li.row').all()) {
    expect(((await r.boundingBox())?.height ?? 0) >= 44).toBe(true);
    await expect(r.locator('.at')).toHaveText('');
  }
  // The hero is about the gym at 18:00, not "Nothing else is timed today".
  await expect(app).not.toContainText('Nothing else is timed today');
  await shoot(page, 'today-anytime');
  // Plan week: the run says Add a time; its sheet offers a free time and starts empty.
  await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).tap();
  const run = app.getByRole('button', { name: /^Easy run.*Add a time/ }).first();
  await expect(run).toBeVisible();
  await expect(app).not.toContainText('Suggested time');
  await run.scrollIntoViewIfNeeded();
  await shoot(page, 'plan-week-add-a-time');
  await run.tap();
  const sheet = page.locator('#sheet'),
    free = sheet.getByRole('button', { name: /^Free at \d\d:\d\d/ });
  await expect(free).toBeVisible();
  await shoot(page, 'plan-week-add-a-time-sheet');
  const when = ((await free.textContent()) ?? '').match(/\d\d:\d\d/)?.[0] ?? '';
  await free.tap();
  await expect(said(page)).toContainText(`Planned for ${when}`);
  // Back on Today: the run is in the schedule at that time; Spanish is still any time.
  await toTab(page, 'Today');
  await expect(sched.locator('li.row', { hasText: 'Easy run' }).locator('.at')).toHaveText(when);
  await expect(any.locator('li.row')).toHaveCount(1);
  await expect(any).toContainText('Spanish');
});

test('Today: none any time, no group', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = monday(17, 0),
    mon = wkStart(iso(at));
  const page = await phone(browser, baseURL, 'anytimec@example.com', at);
  await seed(
    page,
    fixturePlan(at, (c) => {
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(mon), acts: ['run'], perWeek: 7, at: '06:30' }, mon)));
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#app section[aria-labelledby="yd-h"]')).toContainText('06:30');
  await expect(page.locator('#app')).not.toContainText('Any time');
});
