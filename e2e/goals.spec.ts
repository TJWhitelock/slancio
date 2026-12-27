// Phase K, goals and the personal trainer: goals ongoing by default or dated (Settings → Goals, with Undo, and
// switching loses nothing); the one-off note for a plan from before goals ("Keep my end date" gives the old labels
// exactly); the trainer's split chooser for a few sets of answers; the coach's cards (Accept with Undo, Not now);
// target() no longer raising weights by itself; the end of a dated goal; and past days unchanged by goal changes.
import { test, expect, type Browser, type Locator, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { said, lastWeek, goTab, openNotices, firstRun, switchOn } from './shell.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number, m = 0): Date {
  return lastWeek(plus, h, m);
}
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// biome-ignore lint/suspicious/noExplicitAny: a test plan edited freely before it goes through the app's own checks
type Loose = Record<string, any>;
const ONGOING = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
/** The test plan as the account's documents (so its goals load as they are), started two weeks ago, with `tweak` and extra days. */
function profile(tweak: (c: Loose) => void = () => {}, days: Record<string, Loose> = {}): string {
  const p = JSON.parse(fixturePlan()) as { docs: { cfg: { data: Loose } } };
  const c = p.docs.cfg.data;
  c.settings.start = iso(day(-14, 12));
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Loose> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  return JSON.stringify({ app: 'plan-tracker', v: 1, exported: iso(day(0, 12)), docs: { cfg: p.docs.cfg, ...months } });
}
async function open(browser: Browser, baseURL: string, user: string, at: Date, text: string): Promise<Page> {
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
const app = (p: Page) => p.locator('#app');
/** Where the goals' figures are said. The owner's navigation (11 Dec), deliberately: the one line at the top of each
 *  tab went. The dated training goal's week (else study's countdown) is the value of You's Goals row, as of Settings'
 *  Goals row; Today's top bar is its name only; Study's week is its plan card's line. */
async function lineOn(p: Page, tab: 'exercise' | 'study' | 'today'): Promise<Locator> {
  if (tab === 'exercise') {
    // How long training runs, on Your programme since 14 Dec (You's Goals row went): its section, with "Today: Week n
    // of N." under the choices for a dated goal.
    await p.goto('/#exercise/programme');
    return p.locator('#app section[aria-labelledby="gl-train"]');
  }
  await p.goto(`/#${tab}`);
  return tab === 'study' ? p.locator('#app .plancard .pline > span').first() : p.locator('#app .topbar');
}

test('goals: ongoing by default; Settings → Goals makes training dated and back with Undo, and past days keep theirs', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
    browser,
    baseURL,
    'goalswitch@example.com',
    day(2, 10),
    profile((c) => {
      c.goals = ONGOING;
      c.settings.exam = iso(day(2 + 41, 12));
      c.settings.examName = 'Practice Exam';
    }),
  );
  // Ongoing: no "Week 1 of 26", on Exercise or anywhere at the top.
  await expect(await lineOn(page, 'exercise')).not.toContainText('Week');
  await expect(await lineOn(page, 'today')).not.toContainText('Week');
  // How long training runs is on Your programme since 14 Dec (the Goals page went).
  await page.goto('/#exercise/programme');
  await expect(page.getByRole('heading', { level: 1, name: 'Your programme' })).toBeVisible();
  const training = app(page).getByRole('radiogroup', { name: 'How long it runs' });
  await expect(training.getByRole('radio', { name: 'Ongoing' })).toHaveAttribute('aria-checked', 'true');
  // Dated: 12 weeks from this week. The choice shows on the page, so it is read out with no message (toast plan,
  // 22 Dec); a tap on Ongoing puts it back.
  await training.getByRole('radio', { name: '12 weeks' }).click();
  await expect(said(page)).toContainText('Training: 12 weeks');
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await expect(app(page)).toContainText('Today: Week 1 of 12.');
  await training.getByRole('radio', { name: 'Ongoing' }).click();
  await expect(training.getByRole('radio', { name: 'Ongoing' })).toHaveAttribute('aria-checked', 'true');
  await training.getByRole('radio', { name: '12 weeks' }).click();
  await expect(app(page)).toContainText('Today: Week 1 of 12.');
  // Back to ongoing loses nothing: the dated goal can be brought back.
  await training.getByRole('radio', { name: 'Ongoing' }).click();
  await expect(said(page)).toContainText('Training: ongoing');
  await app(page)
    .getByRole('button', { name: /^Back to your end date/ })
    .click();
  await expect(training.getByRole('radio', { name: '12 weeks' })).toHaveAttribute('aria-checked', 'true');
  // Study to the exam: a countdown (on Plans and exams since 14 Dec).
  await page.goto('/#more/studyset');
  const study = app(page).getByRole('radiogroup', { name: 'How long study runs' });
  await study.getByRole('radio', { name: /^Until the exam/ }).click();
  await expect(app(page)).toContainText('Today: 41 days to your exam.');
  // Phase L5 (design), deliberately: the countdown is on the study plan's card, by the exam's name; the top line is
  // the week's study.
  await expect(await lineOn(page, 'study')).toHaveText(/ this week$/);
  await expect(app(page).getByRole('list', { name: /^Exams for / })).toContainText(/Practice Exam\s*in 41 days/);
  // Exercise says training's week (Today no longer does: Phase L1, the owner's decision).
  await expect(await lineOn(page, 'exercise')).toContainText(/Today: Week 1 of 12\b/);
  await expect(await lineOn(page, 'today')).not.toContainText('Week');
  await page.context().close();
});

test('a plan from before goals: the one-off note, and "Keep my end date" gives the old labels exactly', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A 26-week plan that started two weeks ago, saved before goals existed.
  const page = await open(browser, baseURL, 'goalnote@example.com', day(2, 10), profile());
  await openNotices(page);
  const note = app(page).locator('.goalnote');
  await expect(note).toHaveText(
    /^Your plan now carries on with no end date\. Keep your old end date, Sunday \d{1,2} [A-Z][a-z]+( \d{4})?\?/,
  );
  // Ongoing since the move to goals: no week count. (Exercise shows today only since Phase L1, so last week's card,
  // "Settle in", is no longer on screen; goals.test checks those days keep their phase.)
  await expect(await lineOn(page, 'exercise')).not.toContainText('Week');
  await page.goto('/#today');
  await note.getByRole('button', { name: 'Keep my end date' }).click();
  await expect(toast(page)).toContainText('Your end date is kept');
  await expect(note).toHaveCount(0);
  // Exactly the old plan's labels: week 3 of 26, and its block.
  await expect(await lineOn(page, 'exercise')).toContainText(/Today: Week 3 of 26\b/);
  await page.goto('/#exercise');
  await expect(page.locator('.traincard')).toContainText('Block 1');
  // Ongoing, then "Back to your end date" brings the dated goal back as it was.
  await page.goto('/#today');
  await page.goto('/#exercise/programme');
  await page.getByRole('radiogroup', { name: 'How long it runs' }).getByRole('radio', { name: 'Ongoing' }).click();
  await app(page)
    .getByRole('button', { name: /^Back to your end date/ })
    .click();
  await expect(await lineOn(page, 'exercise')).toContainText(/Today: Week 3 of 26\b/);
  await page.context().close();
});

test('a plan from before goals in its lighter week, with a coach store: the note shown first still moves it over with the lighter week (K-int r1b #1)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // An 8-week plan in its fourth week (its lighter week), saved before goals, with a coach's "Not now" stored.
  const text = profile((c) => {
    c.settings.start = iso(day(-21, 12));
    c.settings.weeks = 8;
    c.coach = { v: 1, dismissed: { 'lighter:x': 'kept' }, next: {}, lighter: [] };
  });
  const page = await open(browser, baseURL, 'goalseed@example.com', day(2, 10), text);
  // Today shows the old plan's note (and records it shown), and the plan moves over to goals.
  await openNotices(page);
  await expect(app(page).locator('.goalnote')).toBeVisible();
  const stored = async (): Promise<Loose> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('plantracker:cfg') ?? '{}').data);
  await expect.poll(async () => (await stored()).goals?.oldPlan?.shown).toBe(iso(day(2, 12)));
  const c = await stored();
  // In the same step the coach was given this lighter week, and kept what it had.
  expect(c.goals.migrated).toBe(iso(day(2, 12)));
  expect(c.coach.lighter).toContain(iso(day(0, 12)));
  expect(c.coach.dismissed).toEqual({ 'lighter:x': 'kept' });
  // (So this week's sets are one fewer; the lift days that showed it left the tab on 14 Dec, and the stored lighter
  // week above is what makes the difference.)
  await page.context().close();
});

test('the note shows on Today once, then on Train only; "No thanks" keeps training ongoing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'goalnothanks@example.com', day(2, 10), profile());
  await openNotices(page);
  await expect(app(page).locator('.goalnote')).toBeVisible();
  // The next day: not on Today, but on Train.
  await page.clock.setFixedTime(day(3, 10));
  await page.goto('/#today');
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(app(page).locator('.goalnote')).toHaveCount(0);
  await goTab(page, 'Exercise');
  const note = app(page).locator('.goalnote');
  await expect(note).toBeVisible();
  // "No thanks" stands out from the note it sits on (K-int r1a #8), in light and dark.
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const [bg, btn] = await Promise.all([
      note.evaluate((el) => getComputedStyle(el).backgroundColor),
      note.getByRole('button', { name: 'No thanks' }).evaluate((el) => getComputedStyle(el).backgroundColor),
    ]);
    expect(btn).not.toBe(bg);
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await note.getByRole('button', { name: 'No thanks' }).click();
  await expect(toast(page)).toContainText('No end date');
  await expect(note).toHaveCount(0);
  await expect(await lineOn(page, 'exercise')).not.toContainText('Week');
  await page.context().close();
});

test('the personal trainer: the split for a few sets of answers, honest notes, and a dated block with Undo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
    browser,
    baseURL,
    'trainerpick@example.com',
    day(2, 10),
    profile((c) => (c.goals = ONGOING)),
  );
  await goTab(page, 'Exercise');
  // Your programme, then Change programme: the trainer's questions and the splits, on one page (14 Dec).
  await app(page).getByRole('button', { name: 'Your programme, Your own · 3 days' }).click();
  await app(page).getByRole('button', { name: 'Change programme' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Change programme' })).toBeVisible();
  const q = (name: string) => app(page).getByRole('radiogroup', { name });
  const pick = app(page).locator('#tr-pick');
  // Two days: Full body, 2 days.
  await q('Days a week you can train').getByRole('radio', { name: '2', exact: true }).click();
  await expect(pick).toHaveText('Full body, 2 days');
  // Three days and new to lifting: Full body, 3 days (Phase L4: the splits set their own length; no length question).
  await q('Days a week you can train').getByRole('radio', { name: '3', exact: true }).click();
  await q('Your experience').getByRole('radio', { name: 'New to lifting' }).click();
  await expect(pick).toHaveText('Full body, 3 days');
  await expect(q('How long a session')).toHaveCount(0);
  // Six days and experienced: Push, pull, legs, 6 days, ready to use now (Phase L4's prebuilt splits).
  await q('Days a week you can train').getByRole('radio', { name: '6', exact: true }).click();
  await q('Your experience').getByRole('radio', { name: 'Experienced' }).click();
  await expect(pick).toHaveText('Push, pull, legs, 6 days');
  // Every prebuilt split (Full body, 1 day and Upper, lower, full body added 16 Dec) and "Your own", none marked as missing
  // a programme.
  const cards = app(page).locator('.card.split');
  await expect(cards).toHaveCount(9);
  await expect(app(page).getByText('No programme yet')).toHaveCount(0);
  // Choosing one that isn't suggested gives an honest note; nothing changes until Use.
  await app(page).getByRole('button', { name: 'Choose Push, pull, legs, 3 days' }).click();
  await expect(sheet(page)).toContainText('works each muscle once a week');
  await expect(sheet(page)).toContainText('Your workouts become Push, Pull, Legs');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  // Three days, some experience: Full body, 3 days for a 12-week block.
  await q('Days a week you can train').getByRole('radio', { name: '3', exact: true }).click();
  await q('Your experience').getByRole('radio', { name: 'Some experience' }).click();
  const use = async (): Promise<void> => {
    await app(page).getByRole('button', { name: 'Choose Full body, 3 days' }).click();
    const how = sheet(page).getByRole('radiogroup', { name: 'How long' });
    await expect(how.getByRole('radio', { name: 'Ongoing' })).toHaveAttribute('aria-checked', 'true');
    await how.getByRole('radio', { name: '12 weeks' }).click();
    await sheet(page).getByRole('button', { name: 'Use Full body, 3 days' }).click();
    await expect(toast(page)).toContainText('Done. Your past workouts are kept.');
    await expect(app(page).getByRole('button', { name: /^Your programme, Full body, 3 days/ })).toBeVisible();
  };
  await use();
  // One Undo puts back the workouts and the goal.
  await undo(page);
  await expect(app(page).getByRole('button', { name: 'Your programme, Your own · 3 days' })).toBeVisible();
  await expect(await lineOn(page, 'exercise')).not.toContainText('Week');
  await page.goto('/#exercise/split');
  await use();
  await expect(await lineOn(page, 'exercise')).toContainText(/Today: Week 1 of 12\b/);
  // Another split with that block running keeps it unless another length is picked (K-int r1a #7).
  await page.goto('/#exercise/split');
  await app(page).getByRole('button', { name: 'Choose Full body, 3 days' }).click();
  const how = sheet(page).getByRole('radiogroup', { name: 'How long' });
  await expect(how.getByRole('radio', { name: /^Keep: ends / })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('button', { name: 'Use Full body, 3 days' }).click();
  await expect(toast(page)).toContainText('Done. Your past workouts are kept.');
  await expect(await lineOn(page, 'exercise')).toContainText(/Today: Week 1 of 12\b/);
  await page.context().close();
});

test('Exercise’s set-up reaches the trainer, and the split chosen there makes the workouts', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'trainersetup@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  // The trainer is in Exercise's set-up card: Exercise switched on after the first run (whose flow sets up the areas
  // chosen at the start, 15 Dec).
  await firstRun(page, { areas: ['Your week'] });
  await switchOn(page, ['Exercise']);
  await goTab(page, 'Exercise');
  const ex = page.getByRole('region', { name: 'Set up Exercise' });
  await ex.getByRole('button', { name: 'Help me choose' }).click();
  await page
    .getByRole('radiogroup', { name: 'Days a week you can train' })
    .getByRole('radio', { name: '2', exact: true })
    .click();
  await expect(page.locator('#tr-pick')).toHaveText('Full body, 2 days');
  await page.getByRole('button', { name: 'Choose Full body, 2 days' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Chosen: Full body, 2 days.' })).toBeVisible();
  // Phase L4: the set-up card's own split picker shows the same choice.
  await expect(
    ex.getByRole('radiogroup', { name: 'Split' }).getByRole('radio', { name: /^Full body, 2 days/ }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(ex.getByLabel('Workouts a week')).toHaveValue('2');
  // How long training runs defaults to ongoing, said apart from any exam (K-int r1a #11).
  await expect(ex.getByRole('button', { name: /^How long training runs/ })).toContainText('Ongoing');
  await expect(ex.getByText(/^No end date/)).toBeVisible();
  await ex.getByRole('button', { name: 'Done' }).click();
  await expect(ex).toHaveCount(0);
  await expect(await lineOn(page, 'exercise')).not.toContainText('Week');
  await page.goto('/#exercise');
  await expect(page.getByRole('button', { name: /^Your programme, Full body, 2 days/ })).toBeVisible();
  await ctx.close();
});

/** Two sessions of hip thrust at the top of the range, five of leg press and Romanian deadlift stuck, seven weeks of
 *  training: progression, stalls and a lighter week. Face pulls avoided (a swap), and five days on a three-day split. */
function coachProfile(): string {
  const S = (w: number, ...r: number[]) => r.map((x) => ({ w, r: x }));
  const days: Record<string, Loose> = {};
  const add = (n: number, ex: string, s: Loose[]): void => {
    const d = iso(day(2 + n, 12));
    days[d] ??= { gym: { choice: 'lowerA', done: true, sets: {} } };
    days[d].gym.sets[ex] = s;
  };
  // Leftovers batch 1: a stall is 4 sessions after the first with no gain, with two-thirds of the planned ones done.
  for (const k of [-12, -9, -8, -5, -2]) add(k, 'legpress', S(100, 9, 9, 9));
  for (const k of [-10, -5, -2]) add(k, 'hipthrust', S(40, 12, 12, 12));
  for (let w = 1; w <= 7; w++) add(-7 * w - 1, 'rdl', S(50, 8, 8, 8));
  return profile((c) => {
    c.settings.start = iso(day(-56, 12));
    c.goals = ONGOING;
    c.trainer = { days: 5, length: 45, level: 'some', aim: 'general', place: 'gym', avoid: ['face pull'] };
    c.settings.prog = 'fb3';
    c.settings.lifts = 5;
  }, days);
}

test('the coach’s cards on Train: each Accepts with Undo and can be put off; the weight never goes up by itself', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'coachcards@example.com', day(2, 10), coachProfile());
  await goTab(page, 'Exercise');
  const coach = app(page).locator('section.coach');
  const card = (title: RegExp) =>
    coach.locator('article.coachcard', { has: page.getByRole('heading', { name: title }) });
  await expect(coach.getByRole('heading', { name: 'From your trainer' })).toBeVisible();
  // Two at first; the rest a tap away (K-int r1a #10).
  await expect(coach.locator('article.coachcard')).toHaveCount(2);
  await coach.getByRole('button', { name: /^\d+ more from your trainer$/ }).click();
  await expect(coach.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true');
  const kinds = [
    /^Swap Face pulls\?$/,
    /^Time to go up on Hip thrust$/,
    /^Leg press at 100 kg$/,
    /^Make next week a lighter week$/,
  ];
  for (const k of kinds) await expect(card(k)).toHaveCount(1);
  // (The lift days, with each weight, left the tab on 14 Dec; that a weight never goes up by itself is checked in
  // test/goals and in workout mode's targets.)
  // Each card: Accept, then Undo puts it back; Not now hides it, and its Undo puts it back too.
  // The stall card (leftovers batch 1): the least disruptive choice first, all three equal.
  const stall = card(kinds[2] as RegExp);
  await expect(stall.getByRole('button')).toHaveText(['Keep 100 kg', 'Start the reps again', 'Drop to 90 kg']);
  for (const k of kinds) {
    const yes = k === kinds[2] ? 'Start the reps again' : 'Accept',
      no = k === kinds[2] ? 'Keep 100 kg' : 'Not now';
    await card(k)
      .getByRole('button', { name: new RegExp(`^${yes}`) })
      .click();
    await expect(toast(page)).toContainText(
      /Swapped|Next time: the new weight|Next time: reps start again|Lighter week planned|Programme changed/,
    );
    await expect(card(k)).toHaveCount(0);
    await undo(page);
    await expect(card(k)).toHaveCount(1);
    await card(k)
      .getByRole('button', { name: new RegExp(`^${no}`) })
      .click();
    await expect(toast(page)).toContainText(k === kinds[2] ? 'Kept as it is' : 'Hidden for now');
    await expect(card(k)).toHaveCount(0);
    await undo(page);
    await expect(card(k)).toHaveCount(1);
  }
  // Each button says which card it is for (K-int r1a #2), and the focus moves on to the next card after one goes
  // (r1a #1), or for the last card the one before it.
  await expect(card(kinds[0] as RegExp).getByRole('button', { name: 'Accept: Swap Face pulls?' })).toHaveCount(1);
  await expect(card(kinds[0] as RegExp).getByRole('button', { name: 'Not now: Swap Face pulls?' })).toHaveCount(1);
  await card(kinds[0] as RegExp)
    .getByRole('button', { name: /^Not now/ })
    .click();
  await expect(card(kinds[1] as RegExp).getByRole('heading')).toBeFocused();
  await undo(page);
  await expect(card(kinds[0] as RegExp)).toHaveCount(1);
  await card(kinds[3] as RegExp)
    .getByRole('button', { name: /^Not now/ })
    .click();
  await expect(card(kinds[2] as RegExp).getByRole('heading')).toBeFocused();
  await undo(page);
  await expect(card(kinds[3] as RegExp)).toHaveCount(1);
  // Accepting the progression is what raises the weight, for the next session.
  await card(kinds[1] as RegExp)
    .getByRole('button', { name: 'Accept' })
    .click();
  await expect(card(kinds[1] as RegExp)).toHaveCount(0);
  await expect(toast(page)).toContainText('Next time: the new weight');
  await page.context().close();
});

test('back after a break (leftovers batch 1): one card, Start lighter and Keep my weights equal, never applied without a tap', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const S = (w: number, ...r: number[]) => r.map((x) => ({ w, r: x }));
  const d = iso(day(2 - 21, 12));
  const page = await open(
    browser,
    baseURL,
    'backbreak@example.com',
    day(2, 10),
    profile(
      (c) => {
        c.goals = ONGOING;
      },
      { [d]: { gym: { choice: 'lowerA', done: true, sets: { legpress: S(100, 9, 9, 9) } } } },
    ),
  );
  await page.setViewportSize({ width: 320, height: 844 });
  await goTab(page, 'Exercise');
  const coach = app(page).locator('section.coach');
  const back = coach.locator('article.coachcard', {
    has: page.getByRole('heading', { name: 'Back after three weeks' }),
  });
  await expect(back).toHaveCount(1);
  await expect(back.locator('p')).toHaveText('Start about 10% lighter, with one set fewer, for a week?');
  await expect(back.getByRole('button')).toHaveText(['Start lighter', 'Keep my weights']);
  for (const b of await back.getByRole('button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await back.screenshot({ path: 'test-results/back-after-break-320.png' });
  await back.getByRole('button', { name: /^Start lighter/ }).click();
  await expect(toast(page)).toContainText('Lighter start planned');
  await expect(back).toHaveCount(0);
  await undo(page);
  await expect(back).toHaveCount(1);
  await back.getByRole('button', { name: /^Keep my weights/ }).click();
  await expect(toast(page)).toContainText('Kept as it is');
  await expect(back).toHaveCount(0);
  await page.context().close();
});

/** Problems with a coach card at large text: a button under 44 px or outside its card, a word broken over two lines,
 *  or the card wider than the screen. */
async function cardProblems(card: Locator): Promise<string[]> {
  return card.evaluate((el) => {
    const out: string[] = [],
      c = el.getBoundingClientRect();
    if (c.right > document.documentElement.clientWidth + 0.5) out.push('card off the screen');
    for (const b of el.querySelectorAll('button')) {
      const r = b.getBoundingClientRect();
      if (r.height < 43.5) out.push(`${b.textContent}: under 44px`);
      if (r.left < c.left - 0.5 || r.right > c.right + 0.5) out.push(`${b.textContent}: outside the card`);
    }
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode())
      for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
        const rg = document.createRange();
        rg.setStart(t, m.index);
        rg.setEnd(t, m.index + m[0].length);
        if (new Set([...rg.getClientRects()].map((q) => Math.round(q.top))).size > 1) out.push(`"${m[0]}" split`);
      }
    return out;
  });
}
/** Night look, 320 px, the app's largest type and the phone's text at 200%. */
async function bigDark(page: Page): Promise<void> {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
}
/** A card's background is dark and its words light (relative luminance). */
async function darkCard(card: Locator): Promise<[boolean, boolean]> {
  return card.evaluate((el) => {
    const lum = (c: string): number => {
      const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => Number(x) / 255);
      const f = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r ?? 0) + 0.7152 * f(g ?? 0) + 0.0722 * f(b ?? 0);
    };
    const s = getComputedStyle(el);
    return [lum(s.backgroundColor) < 0.2, lum(s.color) > 0.5];
  });
}

test('the new coach cards at 320 px, 200% text, in dark: 44 px buttons, whole words, nothing off the screen', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const S = (w: number, ...r: number[]) => r.map((x) => ({ w, r: x }));
  const days: Record<string, Loose> = {};
  const add = (n: number, ex: string, s: Loose[]): void => {
    const d = iso(day(2 + n, 12));
    days[d] ??= { gym: { choice: 'lowerA', done: true, sets: {} } };
    days[d].gym.sets[ex] = s;
  };
  // Leg press flat for five sessions (the stall card); hip thrust two reps down twice (the hold card).
  for (const k of [-12, -9, -8, -5, -2]) add(k, 'legpress', S(100, 9, 9, 9));
  add(-9, 'hipthrust', S(40, 10, 10, 10));
  for (const k of [-5, -2]) add(k, 'hipthrust', S(40, 8, 8, 8));
  const night = (c: Loose): void => {
    c.goals = ONGOING;
    c.settings.look = 'night';
    c.settings.lifts = 3;
  };
  const page = await open(browser, baseURL, 'coachbiga@example.com', day(2, 10), profile(night, days));
  await goTab(page, 'Exercise');
  await bigDark(page);
  const coach = app(page).locator('section.coach');
  const more = coach.getByRole('button', { name: /more from your trainer$/ });
  if (await more.count()) await more.click();
  const stall = coach.locator('article.coachcard', { has: page.getByRole('heading', { name: 'Leg press at 100 kg' }) }),
    hold = coach.locator('article.coachcard', { has: page.getByRole('heading', { name: 'Keep or ease Hip thrust?' }) });
  for (const c of [stall, hold]) {
    await expect(c).toHaveCount(1);
    expect(await cardProblems(c)).toEqual([]);
    expect(await darkCard(c)).toEqual([true, true]);
  }
  await expect(hold.getByRole('button')).toHaveText(['Keep 40 kg', 'Ease to 35 kg']);
  await stall.scrollIntoViewIfNeeded();
  await stall.screenshot({ path: 'test-results/coach-big-dark-stall.png' });
  await hold.scrollIntoViewIfNeeded();
  await hold.screenshot({ path: 'test-results/coach-big-dark-hold.png' });
  await page.context().close();
  // The return card, in its own account: 3 weeks away.
  const away = {
    [iso(day(2 - 21, 12))]: { gym: { choice: 'lowerA', done: true, sets: { legpress: S(100, 9, 9, 9) } } },
  };
  const p2 = await open(browser, baseURL, 'coachbigb@example.com', day(2, 10), profile(night, away));
  await goTab(p2, 'Exercise');
  await bigDark(p2);
  const back = app(p2)
    .locator('section.coach')
    .locator('article.coachcard', { has: p2.getByRole('heading', { name: 'Back after three weeks' }) });
  await expect(back).toHaveCount(1);
  expect(await cardProblems(back)).toEqual([]);
  expect(await darkCard(back)).toEqual([true, true]);
  await back.scrollIntoViewIfNeeded();
  await back.screenshot({ path: 'test-results/coach-big-dark-back.png' });
  await p2.context().close();
});

test('workout mode has no "This hurts": "Swap this exercise" swaps it today only, or from now on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
    browser,
    baseURL,
    'coachswap@example.com',
    day(2, 10),
    profile((c) => (c.goals = ONGOING)),
  );
  await goTab(page, 'Exercise');
  await app(page).getByRole('button', { name: 'Start workout' }).click();
  const name = (await page.locator('#wex-h').innerText()).trim();
  const more = () => page.getByRole('button', { name: 'More for this workout' }).click();
  await more();
  // Owner, 21 Dec: the row went; swapping is up to the person.
  await expect(sheet(page).getByRole('button', { name: /This hurts/ })).toHaveCount(0);
  await expect(sheet(page)).not.toContainText(/hurt/i);
  // Today only: the exercise on screen changes, so it is read out with no message (toast plan, 22 Dec).
  await sheet(page)
    .getByRole('button', { name: /^Swap this exercise/ })
    .click();
  const first = sheet(page).getByRole('radio').first();
  const today = (await first.innerText()).trim();
  await first.click();
  await sheet(page).getByRole('button', { name: 'Today only' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(said(page)).toContainText(`Swapped for ${today} today`);
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await expect(page.locator('#wex-h')).toHaveText(today);
  // From now on (from the swap of today, which it replaces): the plan's workout changes, with Undo.
  await more();
  await sheet(page)
    .getByRole('button', { name: /^Swap this exercise/ })
    .click();
  const pick = sheet(page).getByRole('radio').first();
  const kept = (await pick.innerText()).trim();
  await pick.click();
  await sheet(page).getByRole('button', { name: 'From now on' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toContainText('Swapped');
  await expect(page.locator('#wex-h')).toHaveText(kept);
  await page.goto('/#more/workouts');
  await expect(app(page)).toContainText(kept);
  // Not as a name of its own (the one kept can begin with the same words).
  await expect(app(page).getByText(name, { exact: true })).toHaveCount(0);
  await page.context().close();
});

test('the end of a dated goal: once on Today, then on Train; Carry on with Undo, or Run again', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A 12-week block that ended on Sunday.
  const text = profile((c) => {
    c.goals = {
      ...ONGOING,
      training: { kind: 'dated', start: iso(day(-84, 12)), end: iso(day(-1, 12)), set: iso(day(-84, 12)) },
    };
  });
  const page = await open(browser, baseURL, 'goalend@example.com', day(2, 10), text);
  await openNotices(page);
  const fin = app(page).locator('.card.finish');
  await expect(fin.getByRole('heading', { name: 'Block finished, nice work' })).toBeVisible();
  // Each button says which goal (K-int r1a #12: two can finish on the same day).
  for (const b of ['Run again', 'Pick something new', 'Carry on'])
    await expect(fin.getByRole('button', { name: `${b}: training` })).toBeVisible();
  // The next day it is on Train only.
  await page.clock.setFixedTime(day(3, 10));
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(fin).toHaveCount(0);
  await goTab(page, 'Exercise');
  await expect(fin).toBeVisible();
  await fin.getByRole('button', { name: 'Carry on' }).click();
  await expect(toast(page)).toContainText('Carrying on, no end date');
  await expect(fin).toHaveCount(0);
  await undo(page);
  await expect(fin).toBeVisible();
  await fin.getByRole('button', { name: 'Run again' }).click();
  await expect(toast(page)).toContainText('Running it again');
  await expect(await lineOn(page, 'exercise')).toContainText(/Today: Week 1 of 12\b/);
  await page.context().close();
});

test('the end of an exam goal waits out the quiet days, then asks "How did it go?" on Study', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const text = profile((c) => {
    c.goals = {
      ...ONGOING,
      study: {
        kind: 'dated',
        start: iso(day(-28, 12)),
        // Five days ago: past its three quiet days (ranked list 11).
        end: iso(day(-5, 12)),
        set: iso(day(-28, 12)),
        shown: iso(day(-1, 12)),
      },
    };
  });
  const page = await open(browser, baseURL, 'goalexam@example.com', day(2, 10), text);
  await expect(app(page).locator('.card.finish')).toHaveCount(0);
  await goTab(page, 'Study');
  const fin = app(page).locator('.card.finish');
  await expect(fin.getByRole('heading', { name: 'How did it go?' })).toBeVisible();
  await expect(fin.getByRole('button')).toHaveText(['Plan a resit', 'Carry on']);
  await page.context().close();
});
