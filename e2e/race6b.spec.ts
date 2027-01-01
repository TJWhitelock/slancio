// Race plans batch 6b in the browser, on a touch phone (owner, 21 Dec: the Recommended mockups 6–8 and 10). Train for
// something's grouped What for with a ride goal; a new marathon plan's 210-minute long run; walk breaks in long runs
// (the switch, Run and walk, and the long run's timer); Add a recent time on a 10k plan; the steps in a hard session and
// their two switches; Train for something from the set-up's answers (how long you've been running, running starting
// later); then the busiest screens at 320px in dark with large text. Each test signs in as its own made-up person,
// with the phone's clock pinned at a fixed time of day and every date worked out from it.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { type CardioPlan, defaultCardio } from '../src/shared/model/cardio.ts';
import { addD, fmtD, iso, wkStart } from '../src/shared/model/dates.ts';
import { saveCardio } from '../src/shared/model/exerciseplan.ts';
import type { Goal } from '../src/shared/model/goalplan.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed } from './fixture.ts';
import { pickDate } from './pick.ts';
import { answerGym, lastWeek, pickAim, said, toTab } from './shell.ts';

const SHOTS = 'test-results/race6b';
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
/** Last week's day `plus` (0 Monday) at a fixed time of day: the phone's clock for a test. */
const clock = (plus: number, h = 8): Date => lastWeek(plus, h);
/** The test account's plan, with a cardio plan if given (from its Monday). */
function plan(at: Date, cardio?: Partial<CardioPlan>, night = false): string {
  const mon = wkStart(iso(at));
  return fixturePlan(at, (c) => {
    if (night) c.settings.look = 'night';
    if (cardio) Object.assign(c, ok(saveCardio(c, { ...defaultCardio(mon), ...cardio }, mon)));
  });
}
/** A half marathon plan from the clock's Monday: runs Tuesday, Thursday and Saturday, the long run on Saturday. */
const half = (at: Date, o: Partial<Goal> = {}): Goal => {
  const start = wkStart(iso(at));
  // Get quicker (1 Jan): only it has the hard sessions these tests read.
  return {
    dist: 'half',
    date: addD(start, 7 * 13 + 6),
    days: [2, 4, 6],
    longDay: 6,
    from: 60,
    start,
    aim: 'quicker',
    ...o,
  };
};
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  text: string,
  at: Date,
  w = 390,
  h = 844,
  init?: () => void,
) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  await page.clock.install({ time: at });
  await seed(page, text);
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const toast = (p: Page): Locator => p.locator('#toast');
const settle = (p: Page) => p.waitForTimeout(400);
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
/** Today's session (its name, "Long run"), opened from the Exercise tab. */
async function openSession(page: Page, name: string): Promise<void> {
  await toTab(page, 'Exercise');
  await app(page)
    .getByRole('button', { name: new RegExp(`^Time and distance: ${name}`) })
    .first()
    .tap();
  await expect(sheet(page)).toBeVisible();
}

test('Train for something: one grouped What for list, then a 100 km ride with a 14-day taper', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = clock(2),
    page = await open(browser, baseURL, 'racesixbride@example.com', plan(at), at);
  await cardioPage(page);
  await app(page).getByRole('button', { name: 'Train for something' }).click();
  const s = sheet(page),
    what = s.getByRole('radiogroup', { name: 'What for' });
  await expect(what).toContainText(
    'Run5k10kHalf marathonMarathonRide50 km ride100 km ride160 km ridePool swim1500 m swim3.8 km swimRow2 km row',
  );
  for (const r of await what.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  // Cardio extras (23 Dec): a 2 km row too.
  await expect(what.getByRole('radio')).toHaveCount(10);
  await big(what);
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/01-what-for.png` });
  await what.getByRole('radio', { name: '100 km ride', exact: true }).tap();
  await expect(what.getByRole('radio', { name: '100 km ride' })).toHaveAttribute('aria-checked', 'true');
  await expect(s).not.toContainText('How long you’ve been running');
  await pickAim(s, 'Go further');
  await s.getByRole('radiogroup', { name: 'Event day' }).getByRole('radio', { name: 'On a date' }).tap();
  const mon = wkStart(iso(at));
  await pickDate(page, 'The date', addD(mon, 7 * 11 + 6));
  await s.getByLabel('Your longest ride in the last 30 days, in minutes').fill('75');
  const days = s.getByRole('group', { name: 'Days you could ride' });
  for (const d of ['Tue', 'Thu', 'Sun']) await days.getByRole('button', { name: d }).tap();
  await s.getByRole('radiogroup', { name: 'Long ride on' }).getByRole('radio', { name: 'Sun' }).tap();
  const yours = s.getByRole('region', { name: 'Your plan' });
  await expect(yours).toContainText('Long ride 4 hours');
  await expect(yours).toContainText('Easing off · long ride 2 h 25 min');
  await expect(yours).toContainText('Event week');
  await expect(yours).toContainText('Long rides step up by about a fifth, with');
  await yours.scrollIntoViewIfNeeded();
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/02-ride-preview.png` });
  await answerGym(s);
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(toast(page)).toContainText('Plan saved');
  await expect(app(page).locator('#cp-h')).toContainText('100 km ride');
  await expect(app(page)).toContainText('Add a run, swim, row or class');
  await expect(app(page)).not.toContainText('Walk breaks');
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/03-ride-plan.png`, fullPage: true });
  await page.context().close();
});

test('a new marathon plan aims for a 210-minute long run; a marathon plan has no recent time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = clock(2),
    page = await open(browser, baseURL, 'racesixbmarathon@example.com', plan(at), at);
  await cardioPage(page);
  await app(page).getByRole('button', { name: 'Train for something' }).click();
  const s = sheet(page);
  await s.getByRole('radiogroup', { name: 'What for' }).getByRole('radio', { name: 'Marathon', exact: true }).tap();
  await pickAim(s, 'Go further');
  await s.getByRole('radiogroup', { name: 'Race day' }).getByRole('radio', { name: 'No date' }).tap();
  await s.getByLabel('Your longest run in the last 30 days, in minutes').fill('150');
  await s
    .getByRole('radiogroup', { name: 'How long you’ve been running' })
    .getByRole('radio', { name: '6 months or more' })
    .tap();
  const days = s.getByRole('group', { name: 'Days you could run' });
  for (const d of ['Tue', 'Thu', 'Sat']) await days.getByRole('button', { name: d }).tap();
  await s.getByRole('radiogroup', { name: 'Long run on' }).getByRole('radio', { name: 'Sat' }).tap();
  const yours = s.getByRole('region', { name: 'Your plan' });
  await expect(yours).toContainText('Long run 3 h 30 min');
  await answerGym(s);
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(toast(page)).toContainText('Plan saved');
  await expect(app(page).locator('#cp-h')).toContainText('Marathon');
  await expect(app(page)).toContainText('Long run 3 h 30 min');
  await expect(app(page)).not.toContainText('recent time');
  await page.context().close();
});

test('walk breaks in long runs: the switch, Run and walk, and the long run’s timer', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Saturday, the long run's day.
  const at = clock(5),
    page = await open(browser, baseURL, 'racesixbwalk@example.com', plan(at, { own: true, goal: half(at) }), at);
  await cardioPage(page);
  const sw = app(page).getByRole('switch', { name: 'Walk breaks in long runs' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(app(page)).not.toContainText('Run and walk');
  await sw.tap();
  await expect(said(page)).toContainText('Walk breaks on');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  const ratio = app(page).getByRole('button', { name: /^Run and walk/ });
  await expect(ratio).toContainText('9 min, 1 min');
  await expect(app(page).getByRole('region', { name: 'This week' })).toContainText('run 9 min, walk 1 min');
  await big(sw.locator('..'));
  await sw.scrollIntoViewIfNeeded();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/04-walk-breaks.png` });
  await ratio.click();
  await sheet(page).getByRole('radio', { name: '4 min, 1 min' }).tap();
  await expect(said(page)).toContainText('Long runs: run 4 min, walk 1 min');
  await expect(ratio).toContainText('4 min, 1 min');
  // The long run today: Start the timer, never a gate.
  await openSession(page, 'Long run');
  const s = sheet(page);
  await expect(s).toContainText('run 4 min, walk 1 min');
  await expect(s.getByRole('button', { name: 'Done as planned' })).toBeVisible();
  await s.getByRole('button', { name: 'Start the timer' }).tap();
  await expect(s.locator('.rwnow')).toHaveText('Run');
  await expect(s).toContainText('Then walk 1 min');
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/05-long-run-timer.png` });
  await page.clock.runFor(4 * 60_000 + 2_000);
  await expect(s.locator('.rwnow')).toHaveText('Walk');
  await expect(s).toContainText('Then run 4 min');
  await s.getByRole('button', { name: 'Pause' }).tap();
  await expect(s.getByRole('button', { name: 'Carry on' })).toBeVisible();
  await s.getByRole('button', { name: 'Stop the timer' }).tap();
  await expect(s.getByRole('button', { name: 'Start the timer' })).toBeVisible();
  await page.context().close();
});

/** The phone's sound, counted: each tone the timer plays adds one to `window.tones` (made in the page, before it
 *  loads). */
function countTones(): void {
  const w = window as unknown as { tones: number; AudioContext: unknown };
  w.tones = 0;
  const node = <T extends object>(o: T) => ({ ...o, connect: (x: unknown) => x });
  w.AudioContext = class {
    currentTime = 0;
    destination = {};
    resume = () => Promise.resolve();
    close = () => Promise.resolve();
    createOscillator() {
      w.tones += 1;
      return node({ frequency: { value: 0 }, start: () => undefined, stop: () => undefined });
    }
    createGain() {
      return node({ gain: { value: 0 } });
    }
  };
}
const tones = (p: Page): Promise<number> => p.evaluate(() => (window as unknown as { tones: number }).tones);

for (const beeps of [false, true])
  test(`the long run’s timer: ${beeps ? 'a tone at each change with Beeps at each change on' : 'no tones with Beeps at each change off'}`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    // A Saturday, the long run's day, with walk breaks at 4 and 1 and the run/walk start's beeps on or off.
    const at = clock(5),
      mon = wkStart(iso(at)),
      cardio: Partial<CardioPlan> = {
        own: true,
        goal: half(at, { wr: [4, 1] }),
        rw: { stage: 3, since: mon, ...(beeps ? { beeps: true as const } : {}) },
      },
      page = await open(
        browser,
        baseURL,
        `racesixbbeep${beeps ? 'on' : 'off'}@example.com`,
        plan(at, cardio),
        at,
        390,
        844,
        countTones,
      );
    await openSession(page, 'Long run');
    const s = sheet(page);
    await s.getByRole('button', { name: 'Start the timer' }).tap();
    await expect(s.locator('.rwnow')).toHaveText('Run');
    expect(await tones(page)).toBe(0);
    await page.clock.runFor(4 * 60_000 + 2_000);
    await expect(s.locator('.rwnow')).toHaveText('Walk');
    expect(await tones(page)).toBe(beeps ? 1 : 0);
    await page.clock.runFor(60_000);
    await expect(s.locator('.rwnow')).toHaveText('Run');
    expect(await tones(page)).toBe(beeps ? 2 : 0);
    await page.context().close();
  });

test('a walk-break finish plan with its breaks off: saved again they stay off; picked again they come back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Tuesday; race day the Saturday of the tenth week, so from a 1-hour run the plan is short.
  const at = clock(1),
    start = wkStart(iso(at)),
    goal = half(at, { date: addD(start, 9 * 7 + 5), walk: true, wrOff: true }),
    page = await open(browser, baseURL, 'racesixbrepick@example.com', plan(at, { own: true, goal }), at);
  await cardioPage(page);
  const sw = app(page).getByRole('switch', { name: 'Walk breaks in long runs' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  // Changed with nothing touched: the walk-break finish stays picked and its breaks stay off.
  await app(page).getByRole('button', { name: 'Change the plan' }).click();
  const s = sheet(page),
    walk = s
      .getByRole('radiogroup', { name: 'Choose one' })
      .getByRole('radio', { name: /^Finish with planned walk breaks/ });
  await expect(walk).toHaveAttribute('aria-checked', 'true');
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(toast(page)).toContainText('Plan changed');
  await expect(sheet(page)).toHaveCount(0);
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  // An answer changed clears the choice; picking the walk-break finish again turns its breaks on.
  await app(page).getByRole('button', { name: 'Change the plan' }).click();
  const days = s.getByRole('group', { name: 'Days you could run' });
  await days.getByRole('button', { name: 'Thu' }).tap();
  await days.getByRole('button', { name: 'Thu' }).tap();
  await expect(walk).toHaveAttribute('aria-checked', 'false');
  await walk.tap();
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(toast(page)).toContainText('Plan changed');
  await expect(sheet(page)).toHaveCount(0);
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(app(page).getByRole('button', { name: /^Run and walk/ })).toContainText('9 min, 1 min');
  await page.context().close();
});

test('Add a recent time on a 10k plan: an about line, saved on its row', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = clock(2),
    page = await open(
      browser,
      baseURL,
      'racesixbrecent@example.com',
      plan(at, { own: true, goal: half(at, { dist: '10k', from: 40 }) }),
      at,
    );
  await cardioPage(page);
  await app(page).getByRole('button', { name: 'Add a recent time' }).click();
  const s = sheet(page);
  await expect(s.locator('h1, h2').first()).toContainText('Add a recent time');
  await s.getByRole('radiogroup', { name: 'Distance' }).getByRole('radio', { name: '5k' }).tap();
  await s.getByLabel('Time in minutes').fill('30');
  await expect(s.getByRole('radiogroup', { name: 'Course' })).toHaveCount(0);
  await expect(s).toContainText('About 63 minutes for 10k.');
  await big(s);
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/06-recent-time.png` });
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('Recent time saved');
  const row = app(page).getByRole('button', { name: /^Recent time/ });
  await expect(row).toContainText('About 63 minutes for 10k.');
  await row.scrollIntoViewIfNeeded();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/07-recent-row.png` });
  await page.context().close();
});

test('steps in a hard session, the last one if you like, and the two switches on the plan page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Tuesday, the hard session's day.
  const at = clock(1),
    page = await open(browser, baseURL, 'racesixbsteps@example.com', plan(at, { own: true, goal: half(at) }), at);
  await openSession(page, 'Tempo run');
  const s = sheet(page);
  await expect(s.locator('.hardsteps')).toHaveText(
    'Steps10 min easy · 3 pick-ups · 20 min steady but hard, short phrases only · 5 min easy, if you like',
  );
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/08-hard-steps.png` });
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await cardioPage(page);
  const steps = app(page).getByRole('region', { name: 'Steps in hard sessions' });
  const start = steps.getByRole('switch', { name: /^Easy start and pick-ups/ }),
    after = steps.getByRole('switch', { name: /^Easy minutes after/ });
  await expect(start).toHaveAttribute('aria-checked', 'true');
  await expect(after).toHaveAttribute('aria-checked', 'true');
  await expect(steps).toContainText('10 min easy, then 3 pick-ups');
  await expect(steps).toContainText('5 min, if you like');
  await big(steps);
  await start.tap();
  await expect(said(page)).toContainText('Easy start and pick-ups off');
  await expect(start).toHaveAttribute('aria-checked', 'false');
  await steps.scrollIntoViewIfNeeded();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/09-steps-switches.png` });
  await openSession(page, 'Tempo run');
  await expect(sheet(page).locator('.hardsteps')).toHaveText(
    'Steps20 min steady but hard, short phrases only · 5 min easy, if you like',
  );
  // Never a gate: Done as planned ticks it off.
  await sheet(page).getByRole('button', { name: 'Done as planned' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await page.context().close();
});

test('Train for something from the set-up’s answers: how long you’ve been running, and running starting later', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = clock(2),
    runStart = addD(iso(at), 12),
    page = await open(
      browser,
      baseURL,
      'racesixbstart@example.com',
      plan(at, { runLevel: 'new', runFrom: iso(at), runStart }),
      at,
    );
  await cardioPage(page);
  await expect(app(page)).toContainText(/^.*Runs start \w+day/);
  await app(page).getByRole('button', { name: 'Train for something' }).click();
  const s = sheet(page);
  // Nothing picked for the person (L3, F2): it was filled in from set-up's running level.
  const newer = s
    .getByRole('radiogroup', { name: 'How long you’ve been running' })
    .getByRole('radio', { name: 'Under 6 months' });
  await expect(newer).toHaveAttribute('aria-checked', 'false');
  await newer.tap();
  await s.getByRole('radiogroup', { name: 'What for' }).getByRole('radio', { name: '5k', exact: true }).tap();
  await pickAim(s, 'Go further');
  await s.getByRole('radiogroup', { name: 'Race day' }).getByRole('radio', { name: 'No date' }).tap();
  await s.getByLabel('Your longest run in the last 30 days, in minutes').fill('25');
  const days = s.getByRole('group', { name: 'Days you could run' });
  for (const d of ['Tue', 'Sat']) await days.getByRole('button', { name: d }).tap();
  await s.getByRole('radiogroup', { name: 'Long run on' }).getByRole('radio', { name: 'Sat' }).tap();
  // The plan starts the week running starts.
  const word = `Week 1 · ${fmtD(wkStart(runStart))}`;
  await expect(s.getByRole('region', { name: 'Your plan' })).toContainText(word);
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/10-from-setup.png` });
  await page.context().close();
});

test('at 320px in dark with large text: walk breaks, steps and a recent time fit', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = clock(1),
    page = await open(
      browser,
      baseURL,
      'racesixbnarrow@example.com',
      plan(at, { own: true, goal: half(at, { wr: [9, 1], recent: { d: '10k', mins: 63, on: iso(at) } }) }, true),
      at,
      320,
      640,
    );
  const large = () => page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
  const fits = async (k: string) => {
    const r = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      sheet: (() => {
        const e = document.querySelector('#sheet .spage');
        return e ? e.scrollWidth - e.clientWidth : 0;
      })(),
    }));
    expect.soft(r.w, `${k} sideways`).toBeLessThanOrEqual(r.vw);
    expect.soft(r.sheet, `${k} sheet sideways`).toBeLessThanOrEqual(0);
  };
  await cardioPage(page);
  await large();
  await fits('plan page');
  await big(app(page).getByRole('region', { name: 'Steps in hard sessions' }));
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/11-dark-320-plan.png`, fullPage: true });
  await openSession(page, 'Tempo run');
  await large();
  await fits('hard session');
  await settle(page);
  await sheet(page).screenshot({ path: `${SHOTS}/12-dark-320-steps.png` });
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await cardioPage(page);
  await app(page)
    .getByRole('button', { name: /^Recent time/ })
    .click();
  await fits('recent time');
  await big(sheet(page));
  await settle(page);
  await sheet(page).screenshot({ path: `${SHOTS}/13-dark-320-recent.png` });
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await app(page).getByRole('button', { name: 'Change the plan' }).click();
  await fits('what for');
  await big(sheet(page).getByRole('radiogroup', { name: 'What for' }));
  await settle(page);
  await sheet(page).screenshot({ path: `${SHOTS}/14-dark-320-what-for.png` });
  await page.context().close();
});
