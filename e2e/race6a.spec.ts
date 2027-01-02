// Race plans batch 6a in the browser, on a touch phone (owner, 21 Dec: the Recommended mockups). Gym days during this
// plan on Train for something (four rows, nothing picked) and lining up the gym's easier weeks; the goal's legs clash
// card (Move legs · Keep it, with Undo); the heavy-week ladder (Lighter this week · step N of 5, Cut more · Undo); the
// last leg session's day on the plan card and the line on Next up near the race; the old split offered back and the
// three equal choices when the plan ends; the key-run line on a session's sheet, never on Today; a leg exercise added
// near the race asks Add after the race · Add now. Then the busiest screens at 320px in dark with large text. Each test
// signs in as its own made-up person.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { type CardioPlan, defaultCardio } from '../src/shared/model/cardio.ts';
import { addD, iso, wkStart } from '../src/shared/model/dates.ts';
import { chooseSplit, saveCardio } from '../src/shared/model/exerciseplan.ts';
import { buildGoal, type Goal } from '../src/shared/model/goalplan.ts';
import { fromSplit } from '../src/shared/model/ownsplit.ts';
import type { SplitKey } from '../src/shared/model/splits.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed } from './fixture.ts';
import { pickDate } from './pick.ts';
import { firstRun, lastWeek, pickAim, runAnswer, stepTo, toCardioWeek, toPage, toTab } from './shell.ts';

// Screenshots go with the test results, as the other specs' do.
const SHOTS = 'test-results/race6a';
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
/** The test account's plan: a split on `weekdays` (the planner's gym blocks only there), and a goal plan if given. */
function plan(o: { split: SplitKey | 'own'; weekdays: number[]; from: string; goal?: Goal; night?: boolean }): string {
  return fixturePlan(undefined, (c) => {
    if (o.night) c.settings.look = 'night';
    for (const d of [0, 1, 2, 3, 4, 5, 6])
      if (!o.weekdays.includes(d)) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
    let x = ok(
      chooseSplit(
        c,
        {
          id: o.split,
          weekdays: o.weekdays,
          level: 'some',
          // Your own split starts from a ready-made one.
          ...(o.split === 'own' ? { own: fromSplit('fb3', { level: 'some' }) } : {}),
        },
        o.from,
      ),
    );
    if (o.goal) {
      const cardio: CardioPlan = { ...defaultCardio(o.from), own: true, goal: o.goal };
      x = ok(saveCardio(x, cardio, o.from));
    }
    Object.assign(c, x);
  });
}
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  text: string,
  at: Date,
  w = 390,
  h = 844,
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await seed(page, text);
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const toast = (p: Page): Locator => p.locator('#toast');
async function cardioPage(page: Page): Promise<void> {
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Cardio plan');
}
/** Every control on show is at least 44px tall and wide. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="radio"]:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    // The hit area the button's ::after adds above and below, as drawn (L1 review: read, not assumed from the class).
    const pad = await b.evaluate((e) => {
      const a = getComputedStyle(e, '::after');
      return a.content !== 'none' && a.display !== 'none' && a.position === 'absolute'
        ? Math.max(0, -(Number.parseFloat(a.top) || 0) - (Number.parseFloat(a.bottom) || 0))
        : 0;
    });
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height + pad), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
const settle = (p: Page) => p.waitForTimeout(400);
/** A goal starting this week's Monday less `back` weeks, with race day `weeks` on from its start (a Saturday). */
const goalFrom = (back: number, o: Partial<Goal> = {}, weeks = 15): Goal => {
  const start = addD(wkStart(iso(new Date())), -7 * back);
  return { dist: 'half', date: addD(start, 7 * weeks + 5), days: [2, 4, 6], longDay: 6, from: 60, start, ...o };
};

test('Train for something: Gym days during this plan, nothing picked, then 2 days and the easier weeks lined up', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const t = lastWeek(8, 8),
    page = await open(
      browser,
      baseURL,
      'racegymdays@example.com',
      plan({ split: 'ppl3', weekdays: [1, 3, 5], from: addD(iso(t), -14) }),
      t,
    );
  await cardioPage(page);
  await app(page).getByRole('button', { name: 'Train for something' }).click();
  const s = sheet(page);
  await s.getByRole('radiogroup', { name: 'What for' }).getByRole('radio', { name: 'Marathon', exact: true }).tap();
  await pickAim(s, 'Go further');
  await s.getByRole('radiogroup', { name: 'Race day' }).getByRole('radio', { name: 'On a date' }).tap();
  await pickDate(page, 'The date', addD(wkStart(iso(t)), 7 * 17 + 6));
  await s.getByLabel('Your longest run in the last 30 days, in minutes').fill('120');
  await s
    .getByRole('radiogroup', { name: 'How long you’ve been running' })
    .getByRole('radio', { name: '6 months or more' })
    .tap();
  const days = s.getByRole('group', { name: 'Days you could run' });
  for (const d of ['Tue', 'Thu', 'Sat']) await days.getByRole('button', { name: d }).tap();
  await s.getByRole('radiogroup', { name: 'Long run on' }).getByRole('radio', { name: 'Sat' }).tap();
  // Gym days during this plan: the runs, four rows, nothing picked, each with its days and a line.
  const gym = s.getByRole('region', { name: 'Gym days during this plan' });
  // Go further (1 Jan): a finish plan, no hard run.
  await expect(gym).toContainText('Runs: Tue easy, Thu easy, Sat long.');
  const rows = gym.getByRole('radiogroup', { name: 'Gym days during this plan' }).getByRole('radio');
  await expect(rows).toHaveCount(4);
  for (const r of await rows.all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await expect(rows.nth(3)).toContainText('Keep my split (3 days)');
  await expect(gym).toContainText(
    'With 1 or 2 days the plan uses full-body workouts. Push, pull, legs is offered back when the plan ends.',
  );
  await big(gym);
  await gym.scrollIntoViewIfNeeded();
  await settle(page);
  await gym.screenshot({ path: `${SHOTS}/01-gym-days.png` });
  await rows.nth(1).tap();
  await expect(rows.nth(1)).toHaveAttribute('aria-checked', 'true');
  // The preview asks to line up the easier weeks, nothing picked.
  const q = s.getByRole('radiogroup', { name: 'Line up your gym easier weeks with the plan’s?' });
  await expect(s).toContainText(/Gym easier weeks would fall in weeks? [\d, and]+, the same as the runs\./);
  for (const r of await q.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await q.scrollIntoViewIfNeeded();
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/02-line-up.png` });
  await q.getByRole('radio', { name: 'Yes' }).tap();
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(toast(page)).toContainText('Plan saved');
  await expect(app(page).locator('#cp-h')).toContainText('Marathon');
  // The split is full body for the plan.
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  await expect(app(page).getByRole('button', { name: /^Your programme, / })).toContainText(/Full body/);
  await page.context().close();
});

test('the goal’s legs clash card: Move legs · Keep it, equal, and Undo puts the days back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const g = goalFrom(0),
    page = await open(
      browser,
      baseURL,
      'raceclash@example.com',
      plan({ split: 'ppl3', weekdays: [1, 3, 5], from: g.start, goal: g }),
      lastWeek(8, 8),
    );
  await cardioPage(page);
  const card = app(page).locator('article.coachcard', { hasText: 'Legs the day before your long run' });
  await expect(card).toContainText('Friday is legs and Saturday is your long run.');
  await expect(card.getByRole('button', { name: /^Move legs to Thursday/ })).toBeVisible();
  await expect(card.getByRole('button', { name: /^Keep it/ })).toBeVisible();
  await expect(card.getByRole('button', { name: /^Not now/ })).toHaveCount(0);
  await expect(card).not.toContainText(/slow|heavy/i);
  await big(card);
  await card.scrollIntoViewIfNeeded();
  await settle(page);
  await card.screenshot({ path: `${SHOTS}/03-clash-card.png` });
  await card.getByRole('button', { name: /^Move legs to Thursday/ }).tap();
  await expect(toast(page)).toContainText('Gym days changed');
  await expect(card).toHaveCount(0);
  await toast(page).getByRole('button', { name: 'Undo' }).tap();
  await expect(app(page).locator('article.coachcard', { hasText: 'Legs the day before your long run' })).toBeVisible();
  await page.context().close();
});

test('Make this week lighter: one step at a time, Cut more and Undo', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // This week a build week with a hard session.
  const probe = goalFrom(0),
    i = buildGoal(probe).weeks.findIndex((w) => w.kind === 'build' && w.hard),
    g = goalFrom(Math.max(0, i)),
    page = await open(
      browser,
      baseURL,
      'racelighter@example.com',
      plan({ split: 'ppl3', weekdays: [1, 3, 5], from: g.start, goal: g }),
      lastWeek(8, 8),
    );
  await cardioPage(page);
  const wk = app(page).getByRole('region', { name: 'This week' }),
    before = await wk.locator('li').count();
  await app(page).getByRole('button', { name: 'Make this week lighter' }).tap();
  const card = app(page).locator('section.lighter');
  await expect(card.getByRole('heading')).toHaveText('Lighter this week · step 1 of 5');
  await expect(card).toContainText('Gym accessories are out and main lifts are at 2 sets. Runs stay the same.');
  await card.screenshot({ path: `${SHOTS}/04-lighter-1.png` });
  await card.getByRole('button', { name: 'Cut more' }).tap();
  await expect(card.getByRole('heading')).toHaveText('Lighter this week · step 2 of 5');
  await card.getByRole('button', { name: 'Cut more' }).tap();
  await expect(card.getByRole('heading')).toHaveText('Lighter this week · step 3 of 5');
  await expect(card).toContainText(/One gym session instead of three, .* \w+day’s easy run comes out\./);
  await expect(wk.locator('li')).toHaveCount(before - 1);
  await big(card);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/05-lighter-3.png`, fullPage: true });
  await card.getByRole('button', { name: 'Undo' }).tap();
  await expect(card.getByRole('heading')).toHaveText('Lighter this week · step 2 of 5');
  await card.getByRole('button', { name: 'Undo' }).tap();
  await card.getByRole('button', { name: 'Undo' }).tap();
  await expect(card).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: 'Make this week lighter' })).toBeVisible();
  await page.context().close();
});

test('near the race: the last leg session’s day on the plan card', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Wednesday; a marathon on the Sunday after next; legs on Thursdays.
  const t = lastWeek(9, 8),
    race = addD(iso(t), 11),
    start = addD(wkStart(iso(t)), -7 * 16),
    g: Goal = { dist: 'marathon', date: race, days: [2, 4, 6], longDay: 6, from: 120, start },
    page = await open(
      browser,
      baseURL,
      'racelegsday@example.com',
      plan({ split: 'ppl3', weekdays: [1, 2, 4], from: start, goal: g }),
      t,
    );
  await cardioPage(page);
  const legs = new Date(`${addD(race, -10)}T12:00:00`),
    words = `${legs.toLocaleDateString('en-GB', { weekday: 'long' })} ${legs.getDate()} ${legs.toLocaleDateString('en-GB', { month: 'short' })}`;
  await expect(app(page).locator('.cphero .lastlegs')).toHaveText(`Last leg session before your race: ${words}.`);
  await settle(page);
  await app(page)
    .locator('.cphero')
    .screenshot({ path: `${SHOTS}/06-last-legs.png` });
  await page.context().close();
});

test('near the race: Next up says leg lifts are left out', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Wednesday, a full-body day; a marathon on Monday.
  const t = lastWeek(9, 8),
    start = addD(wkStart(iso(t)), -7 * 16),
    g: Goal = { dist: 'marathon', date: addD(iso(t), 5), days: [2, 4, 6], longDay: 6, from: 120, start },
    page = await open(
      browser,
      baseURL,
      'racenextup@example.com',
      plan({ split: 'fb3', weekdays: [1, 3, 5], from: start, goal: g }),
      t,
    );
  await toTab(page, 'Exercise');
  const next = app(page).locator('section.traincard');
  await expect(next).toContainText('Leg lifts are left out until after your race.');
  await settle(page);
  await next.screenshot({ path: `${SHOTS}/07-next-up.png` });
  // Nothing new on Today.
  await toTab(page, 'Today');
  await expect(app(page)).not.toContainText('Leg lifts are left out');
  await page.context().close();
});

test('the plan ends: the old split offered back first, then three equal choices', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const t = lastWeek(8, 8),
    start = addD(wkStart(iso(t)), -7 * 20),
    g: Goal = {
      dist: '10k',
      date: addD(wkStart(iso(t)), -7 * 3 + 5),
      days: [2, 4, 6],
      longDay: 6,
      from: 50,
      start,
      gym: { n: 2, was: { id: 'ppl3', weekdays: [1, 3, 5] } },
    },
    page = await open(
      browser,
      baseURL,
      'raceplanend@example.com',
      plan({ split: 'fb2', weekdays: [1, 4], from: start, goal: g }),
      t,
    );
  await cardioPage(page);
  const back = app(page).locator('article.coachcard', { hasText: 'Back to Push, pull, legs?' });
  await expect(back).toContainText('Monday, Wednesday and Friday, as before the plan.');
  await expect(back.getByRole('button', { name: /^Switch back/ })).toBeVisible();
  await big(back);
  await back.screenshot({ path: `${SHOTS}/08-split-back.png` });
  await back.getByRole('button', { name: /^Keep full body/ }).tap();
  const done = app(page).locator('article.coachcard', { hasText: 'Plan finished. What next?' });
  await expect(done.getByRole('button')).toHaveText([
    'Keep these runs as my week',
    'Train for something else',
    'Stop the running plan',
  ]);
  await big(done);
  await settle(page);
  await done.screenshot({ path: `${SHOTS}/09-plan-finished.png` });
  await done.getByRole('button', { name: /^Train for something else/ }).tap();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Train for something');
  await page.context().close();
});

test('Stop training for this asks Back to Push, pull, legs? first; Switch back puts the split back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const g = goalFrom(2, { gym: { n: 2, was: { id: 'ppl3', weekdays: [1, 3, 5] } } }),
    page = await open(
      browser,
      baseURL,
      'racestopback@example.com',
      plan({ split: 'fb2', weekdays: [1, 4], from: g.start, goal: g }),
      lastWeek(10, 8),
    );
  await cardioPage(page);
  await app(page).getByRole('button', { name: 'Stop training for this' }).tap();
  const ask = app(page).locator('section.coachcard', { hasText: 'Back to Push, pull, legs?' });
  await expect(ask).toContainText('Monday, Wednesday and Friday, as before the plan.');
  await expect(ask.getByRole('button')).toHaveText(['Switch back', 'Keep full body']);
  await expect(ask.getByRole('heading', { name: 'Back to Push, pull, legs?' })).toBeFocused();
  await big(ask);
  await settle(page);
  await ask.screenshot({ path: `${SHOTS}/16-stop-split-back.png` });
  await ask.getByRole('button', { name: 'Switch back' }).tap();
  await expect(toast(page)).toContainText('Plan stopped: your own week');
  await expect(app(page).locator('.cphero .over')).toContainText('Your own week');
  await page.context().close();
});

test('Settings › Workouts: a leg exercise added near the race asks Add after the race · Add now too', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const t = lastWeek(9, 8),
    start = addD(wkStart(iso(t)), -7 * 16),
    g: Goal = { dist: 'marathon', date: addD(iso(t), 15), days: [2, 4, 6], longDay: 6, from: 120, start },
    page = await open(
      browser,
      baseURL,
      'raceworkoutsleg@example.com',
      plan({ split: 'ppl3', weekdays: [1, 3, 5], from: start, goal: g }),
      t,
    );
  await page.goto('/#exercise/workouts');
  await expect(app(page).locator('.navbar h1')).toHaveText('Workouts');
  await app(page).getByRole('button', { name: 'Add an exercise' }).tap();
  await sheet(page).getByLabel('Name').fill('Back squat');
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  const s = sheet(page);
  await expect(s.locator('.shead h2')).toHaveText('Back squat');
  await expect(s).toContainText(/Your race is on \w+day \d+ \w+\. “Add after the race” puts it in your workouts from/);
  await expect(s.getByRole('button', { name: /^Add / })).toHaveText(['Add after the race', 'Add now']);
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/17-settings-add-leg.png` });
  await s.getByRole('button', { name: 'Add now' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app(page)).toContainText('Back squat');
  await page.context().close();
});

test('a key run on a gym day: the line on its sheet, never on Today', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Saturday: the long run, and a gym session.
  const t = lastWeek(12, 8),
    g = goalFrom(0),
    page = await open(
      browser,
      baseURL,
      'racekeyrun@example.com',
      plan({ split: 'ppl3', weekdays: [1, 3, 6], from: g.start, goal: g }),
      t,
    );
  await toTab(page, 'Today');
  await expect(app(page)).not.toContainText('Lift later');
  await toTab(page, 'Exercise');
  await app(page)
    .getByRole('button', { name: /^Time and distance: Long run/ })
    .tap();
  await expect(sheet(page)).toContainText('Run first today. Lift later, 6 hours or more apart.');
  await settle(page);
  await sheet(page).screenshot({ path: `${SHOTS}/10-key-run.png` });
  await page.context().close();
});

test('a leg exercise added near the race asks Add after the race · Add now', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const t = lastWeek(9, 8),
    start = addD(wkStart(iso(t)), -7 * 16),
    g: Goal = { dist: 'marathon', date: addD(iso(t), 15), days: [2, 4, 6], longDay: 6, from: 120, start },
    page = await open(
      browser,
      baseURL,
      'raceaddleg@example.com',
      plan({ split: 'own', weekdays: [1, 4], from: start, goal: g }),
      t,
    );
  await page.goto('/#exercise/own');
  await expect(app(page).locator('.navbar h1')).toHaveText('Your own split');
  await app(page)
    .getByRole('button', { name: /^Add exercise to / })
    .first()
    .tap();
  await sheet(page).getByLabel('Search').fill('Bulgarian');
  await sheet(page)
    .getByRole('button', { name: /Bulgarian split squat/ })
    .first()
    .tap();
  const s = sheet(page);
  await expect(s.locator('.shead h2')).toHaveText(/Bulgarian split squat/);
  await expect(s).toContainText(
    /^.*Your race is on \w+day \d+ \w+\. “Add after the race” puts it in your workouts from \w+day \d+ \w+\./,
  );
  await expect(s).not.toContainText(/sore/i);
  await big(s);
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/11-add-leg.png` });
  await s.getByRole('button', { name: 'Add after the race' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app(page).locator('.ownday').first()).toContainText('Bulgarian split squat');
  await page.context().close();
});

test('at 320px in dark with large text: the gym days, the clash card and the lighter week fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const probe = goalFrom(0),
    i = buildGoal(probe).weeks.findIndex((w) => w.kind === 'build' && w.hard),
    g = goalFrom(Math.max(0, i)),
    page = await open(
      browser,
      baseURL,
      'racenarrow@example.com',
      plan({ split: 'ppl3', weekdays: [1, 3, 5], from: g.start, goal: g, night: true }),
      lastWeek(8, 8),
      320,
      640,
    );
  const large = () => page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
  const fits = async (k: string) => {
    const s = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      sheet: (() => {
        const e = document.querySelector('#sheet .spage');
        return e ? e.scrollWidth - e.clientWidth : 0;
      })(),
    }));
    expect.soft(s.w, `${k} sideways`).toBeLessThanOrEqual(s.vw);
    expect.soft(s.sheet, `${k} sheet sideways`).toBeLessThanOrEqual(0);
  };
  await cardioPage(page);
  await large();
  await app(page).getByRole('button', { name: 'Make this week lighter' }).tap();
  await app(page).locator('section.lighter').getByRole('button', { name: 'Cut more' }).tap();
  await fits('plan page');
  await big(app(page).locator('section.lighter'));
  await big(app(page).locator('article.coachcard').first());
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/12-dark-320-plan.png`, fullPage: true });
  await app(page).getByRole('button', { name: 'Change the plan' }).tap();
  const gym = sheet(page).getByRole('region', { name: 'Gym days during this plan' });
  await expect(gym.getByRole('radio')).toHaveCount(4);
  await large();
  await fits('goal sheet');
  // No word of the sheet's title split over two lines (main's sheet-title rule), with the type larger and with the
  // phone's text size at 200%.
  const titleWhole = async (k: string): Promise<void> => {
    const split = await page.evaluate(() => {
      const t = document.querySelector('#sheet-title')?.firstChild;
      if (t?.nodeType !== 3) return ['no title'];
      const out: string[] = [];
      let at = 0;
      for (const w of (t.textContent ?? '').split(' ')) {
        const r = document.createRange();
        r.setStart(t, at);
        r.setEnd(t, at + w.length);
        if (r.getClientRects().length > 1) out.push(w);
        at += w.length + 1;
      }
      return out;
    });
    expect.soft(split, `${k}: words split over two lines`).toEqual([]);
  };
  await expect(sheet(page).locator('#sheet-title')).toHaveText('Train for something');
  await titleWhole('larger type');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await titleWhole('text size 200%');
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/18-dark-320-goal-title.png` });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await big(gym);
  await gym.scrollIntoViewIfNeeded();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/13-dark-320-gym-days.png` });
  await page.context().close();
});

test('set-up’s cardio week: a new runner’s runs stop at what the days space out, said there (set-up audit W14)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Running only, about 10 minutes, three a week on Monday to Wednesday: the runs can't all have a day between.
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx2.addCookies([{ name: 'testuser', value: 'racesetupnew@example.com', url: baseURL }]);
  const p2 = await ctx2.newPage();
  await p2.goto('/');
  await firstRun(p2, { first: 'Sam', areas: ['Exercise', 'Your week'], flow: 'stay' });
  await toPage(p2, 'ex-cardio', { 'ex-plan': ['Cardio'] });
  await p2.getByRole('group', { name: 'Cardio you like', exact: true }).getByRole('button', { name: 'Run' }).click();
  await runAnswer(p2, 'About 10 minutes');
  await toCardioWeek(p2);
  const days = p2.getByRole('group', { name: 'Days you could do cardio', exact: true });
  for (const d of ['Monday', 'Tuesday', 'Wednesday'])
    await days.getByRole('button', { name: new RegExp(`^${d}`) }).click();
  // Not set to start with (L3, F2); two runs fit Monday to Wednesday with a day between (set-up audit W14), said here.
  await stepTo(p2, 'Cardio sessions a week', '2');
  await expect(p2.getByRole('button', { name: 'More, cardio sessions a week' })).toBeDisabled();
  await expect(
    p2.getByText(
      'Up to 2: runs need a day between them while you build up, and Monday to Wednesday are in a row. Pick another day for more.',
    ),
  ).toBeVisible();
  // The cardio count is drawn as the weight training one is (Tom's review, 28 Dec: it was small and grey): the
  // set-up stepper's large ink figure.
  const fig = await p2
    .getByRole('group', { name: 'Cardio sessions a week' })
    .locator('output')
    .evaluate((e) => {
      const s = getComputedStyle(e),
        h1 = getComputedStyle(document.querySelector('section.flowstep .qh, section.flowstep h2') as Element);
      return {
        size: Number.parseFloat(s.fontSize),
        body: Number.parseFloat(getComputedStyle(document.body).fontSize),
        ink: s.color === h1.color,
      };
    });
  expect(fig.size).toBeGreaterThan(fig.body);
  expect(fig.ink).toBe(true);
  for (const k of ['ex-cardio-week']) {
    await p2.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
    await expect(p2.locator(`section.flowstep[data-page="${k}"]`)).toHaveCount(0);
  }
  const w2 = p2.locator('section.flowstep[data-page="ex-preview"]');
  await expect(w2).not.toContainText('left out');
  await settle(p2);
  await p2.screenshot({ path: `${SHOTS}/15-setup-day-between.png`, fullPage: true });
  await ctx2.close();
});
