// Fine-comb audit 30 Dec (batch F1), in the browser on a touch phone at 390 px, light and dark. H4: a runner's ticked
// run counts where the week is added up (You's Cardio figure and workout count, Week review's Cardio target, the run
// under Exercise, Settings › Your day names the run). M1: a timed run still to come is the hero's Next. M4: a Busy
// week whose workouts are done shows the session left over as Nice to do, and the hero doesn't push it. L1: What you
// track's Habits line. Screenshots go to SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { defaultCardio } from '../src/shared/model/cardio.ts';
import { addD, iso, wkStart } from '../src/shared/model/dates.ts';
import { saveCardio } from '../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed, who } from './fixture.ts';
import { openSettings, toTab, toTrends, toWeekReview } from './shell.ts';

const SHOTS = process.env.F1_SHOTS ?? 'test-results/weektotals';

async function phone(browser: Browser, baseURL: string, user: string, at: Date): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: at });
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
/** This week's day `i` (0 Monday) at a time. */
function weekday(i: number, h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + i, h, m);
}
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const noGym = (c: Cfg): void => {
  for (let d = 0; d < 7; d++) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
};

test('a runner: the run at 07:00 is Next; ticked, it counts on You, in Week review and under Exercise; Your day names it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = weekday(0, 6, 30),
    mon = wkStart(iso(at));
  const page = await phone(browser, baseURL, 'weektotalsa@example.com', at);
  await seed(
    page,
    fixturePlan(at, (c) => {
      // No lifts, no classes, no activity minutes target: running is all she does, at 07:00 every day.
      c.settings.lifts = 0;
      c.settings.pilates = 0;
      c.settings.brisk = 0;
      noGym(c);
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(mon), acts: ['run'], perWeek: 7, at: '07:00' }, mon)));
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const app = page.locator('#app'),
    hero = app.locator('.todayhero');
  // M1: the run is the hero's Next, never "Nothing else is timed today".
  await expect(hero.locator('.over')).toHaveText('Next · 07:00');
  await expect(hero.locator('#day-h')).toContainText(/run/i);
  await expect(app).not.toContainText('Nothing else is timed today');
  await shoot(page, 'today-next-run');
  // Its row opens Exercise, where cardio is ticked (Today as a day plan, 16 Dec); back on Today, the day ring's
  // Exercise part has it.
  const row = app.locator('section[aria-labelledby="yd-h"] li.row', { hasText: /run/i }).first();
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await row.locator('button').first().click();
  const tick = app.getByRole('region', { name: 'Cardio' }).getByRole('button', { name: /^Easy run/ });
  await tick.click();
  await expect(tick).toHaveAttribute('aria-pressed', 'true');
  await expect(app.getByRole('region', { name: 'This week' })).toContainText(/Cardio\s*1 of 7/);
  await toTab(page, 'Today');
  await expect(hero.locator('.ringbtn .dayring')).toHaveAttribute('aria-label', /Exercise 1 of 1 workout/);
  // You: the run counts as a workout, and the week has a Cardio figure, not "Workouts 0 of 0".
  await toTab(page, 'You');
  await expect(app.locator('.yhandle')).toContainText('1 workout');
  const figs = app.locator('dl.figs');
  await expect(figs).toContainText(/Cardio\s*1 of 7/);
  await expect(figs).not.toContainText('0 of 0');
  await expect(app.getByRole('button', { name: /^Week review/ })).not.toContainText('Nothing to count yet');
  await shoot(page, 'you-week');
  // Week review: Cardio among the targets; the run under Exercise; the habits column is Habits.
  await toWeekReview(page);
  const grid = app.locator('table.weekgrid');
  await expect(grid.getByRole('columnheader')).toContainText(['Plan', 'Exercise', 'Nutrition', 'Habits', 'Study']);
  await expect(grid.locator('tbody tr').first().locator('td.s-train .sr')).toHaveText('1 of 1');
  await expect(app.locator('ul.targets')).toContainText(/Cardio\s*1\s*of 7/);
  await shoot(page, 'week-review');
  // Trends: a Cardio tile, as You counts it.
  await toTrends(page);
  await expect(app.locator('dl.figs')).toContainText(/Cardio\s*1\s*\/ \d+/);
  await shoot(page, 'trends');
  // Settings › Your day: every day names its usual run and its time (set-up audit W12: the usual week, cardio too),
  // none "Nothing planned".
  await openSettings(page);
  await app.getByRole('button', { name: /^Your day/ }).click();
  const days = app.locator('[data-opener^="wd-"]');
  await expect(days).toHaveCount(7);
  for (const d of await days.all()) await expect(d).toContainText(/(run|Intervals|Hill repeats) 07:00/);
  await expect(app).not.toContainText('Nothing planned');
  // No line about fitting zero workouts into zero workout days (review of F1).
  await expect(app).not.toContainText(/zero workout/i);
  await shoot(page, 'settings-your-day');
});

test('a run at 07:00 not ticked by 08:00 is Still open on the hero, with Mark as done', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = weekday(0, 8, 0),
    mon = wkStart(iso(at));
  const page = await phone(browser, baseURL, 'weektotalsd@example.com', at);
  await seed(
    page,
    fixturePlan(at, (c) => {
      c.settings.lifts = 0;
      c.settings.pilates = 0;
      noGym(c);
      Object.assign(c, ok(saveCardio(c, { ...defaultCardio(mon), acts: ['run'], perWeek: 7, at: '07:00' }, mon)));
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const hero = page.locator('#app .todayhero');
  await expect(hero.locator('.over')).toHaveText('Still open · 07:00');
  await expect(hero.locator('#day-h')).toContainText(/run/i);
  await expect(hero.getByRole('button', { name: 'Mark as done' })).toBeVisible();
  await shoot(page, 'today-run-still-open');
});

test('a Busy week with both workouts done: Friday’s session is Nice to do, and the hero doesn’t push it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = weekday(4, 17, 50),
    mon = wkStart(iso(at));
  const page = await phone(browser, baseURL, 'weektotalsb@example.com', at);
  const plan = JSON.parse(
    fixturePlan(at, (c) => {
      // Three workouts a week on Monday, Wednesday and Friday at 18:00, no classes; this week planned Busy.
      c.settings.lifts = 3;
      c.settings.pilates = 0;
      noGym(c);
      for (const d of [1, 3, 5])
        c.schedule[d] = [
          ...(c.schedule[d] ?? []),
          { id: `g${d}`, s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
        ];
      c.busy = [mon];
    }),
  ) as { docs: Record<string, { t: number; data: unknown }> };
  // Monday's and Wednesday's workouts done.
  for (const d of [mon, addD(mon, 2)]) {
    const m = (plan.docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data as Record<string, unknown>;
    m[d] = { gym: { choice: 'upper', done: true } };
  }
  await seed(page, JSON.stringify(plan));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const app = page.locator('#app'),
    hero = app.locator('.todayhero');
  await expect(app.locator('li.row.gym')).toContainText('Nice to do');
  await expect(hero).not.toContainText('Start workout');
  await expect(hero.locator('.over')).not.toHaveText('Next · 18:00');
  await shoot(page, 'busy-friday');
});

test('What you track: Habits is steps and your own habits', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = weekday(2, 12, 0);
  const page = await phone(browser, baseURL, 'weektotalsc@example.com', at);
  await seed(page, fixturePlan(at));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  const habits = page.getByRole('switch', { name: /^Habits/ });
  await expect(habits).toHaveAccessibleDescription('Steps and your own habits');
  await shoot(page, 'what-you-track');
});
