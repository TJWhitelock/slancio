// Set-up clarity (batch D; Tom's review, 28 Dec, items 2, 6, 9, 10/16, 11, 12, 15, 19 and 28; the approved mockups'
// Recommended frames): Welcome lists the four areas with no example card; Your training week's How long and Start time
// with a line under each answer; the Cardio page's lines, its Cardio start time (29 Dec), its shorter gap and "Training
// for an event?"; Your week's line on why the days fall there; Your first week's rows; and Settings' Your day, Units and
// Notifications. Each changed screen at 390 px in dark (screenshots to SD_SHOTS), and at 320 px with the phone's text
// at 200%: buttons at least 44 px, no sideways scroll, no word split. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSubject, pickChip, pickTime } from './pick.ts';
import { aboutYou, answerAbility, DEFAULTS, openSettings, perEach, setupFlow, stepTo, toPage } from './shell.ts';
import { who } from './fixture.ts';

const SHOTS = process.env.SD_SHOTS ?? 'test-results/setupd';
const RUN_Q = 'How long can you run without stopping, at a pace where you could chat?';
async function phone(browser: Browser, baseURL: string, user: string, width = 390): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const at = (page: Page, key: string) => expect(page.locator(`section.flowstep[data-page="${key}"]`)).toBeVisible();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });
/** The app's largest type with the phone's text at 200%. */
const big = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
/** What breaks the layout rules: sideways scroll, buttons under 44 px or off the screen, a word split over two lines. */
async function problems(page: Page): Promise<string[]> {
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const out: string[] = [],
      w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w + 0.5) out.push('scrolls sideways');
    for (const e of document.querySelectorAll<HTMLElement>(
      '#app button, #app small, #app h1, #app .what, #app p, #sheet button, #sheet small, #sheet .what',
    )) {
      const r = e.getBoundingClientRect();
      if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
      const name = (e.textContent ?? '').trim().slice(0, 40);
      if (r.left < -0.5 || r.right > w + 0.5) out.push(`${name}: off the screen`);
      if (e.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) out.push(`${name}: under 44px`);
      const cs = getComputedStyle(e),
        line = e.clientWidth - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight),
        walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode())
        for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
          const rg = document.createRange();
          rg.setStart(t, m.index);
          rg.setEnd(t, m.index + m[0].length);
          const rs = [...rg.getClientRects()];
          const wide = rs.reduce((a, x) => a + x.width, 0) > line + 0.5;
          if (!wide && new Set(rs.map((x) => Math.round(x.top))).size > 1) out.push(`${name}: "${m[0]}" split`);
        }
    }
    return [...new Set(out)];
  });
}
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  expect(await problems(page), name).toEqual([]);
}
/** About you with Exercise only, to "What do you want to plan?". */
async function start(page: Page, areas = ['Exercise']): Promise<void> {
  await aboutYou(page, { areas, quick: true });
  await at(page, 'ex-plan');
}
/** Weight training and Cardio, then Your training: the gym, Some, General fitness. */
async function toLiftWeek(page: Page): Promise<void> {
  await start(page);
  const plan = page.getByRole('group', { name: 'What do you want to plan?' });
  await pickChip(plan, 'Weight training');
  await pickChip(plan, 'Cardio');
  await next(page).click();
  await at(page, 'ex-training');
  await DEFAULTS['ex-training']?.(page, {});
  await next(page).click();
  await at(page, 'ex-lift-week');
}
const hint = (page: Page, text: string | RegExp) => page.locator('#app small.fhint', { hasText: text });

test('Welcome: the four areas, “planned round your week”, and no example card (item 2)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const [w, large] of [
    [390, false],
    [320, true],
  ] as const) {
    const page = await phone(browser, baseURL, large ? 'sdwelcomeb@example.com' : 'sdwelcome@example.com', w);
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
    if (large) await big(page);
    const app = page.locator('#app');
    await expect(app.getByRole('heading', { level: 1, name: 'Your whole day, on one plan' })).toBeVisible();
    await expect(app).toContainText('Training, meals, study and habits, planned round your week.');
    await expect(app).not.toContainText(/hour by hour|Example|Tuesday/);
    await expect(app.locator('.wareas li')).toHaveCount(4);
    await expect(app.locator('.wareas li').last()).toContainText('Habits you want to keep up');
    await shoot(page, large ? 'welcome-320-200pc' : 'welcome');
    await page.context().close();
  }
});

test('Your training week: How long and Start time, a line under each answer, and no Cardio start time (item 6; 29 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdtrainweek@example.com');
  await toLiftWeek(page);
  await expect(page.getByRole('group', { name: 'Each workout lasts about' })).toHaveCount(0);
  for (const d of ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'])
    await page
      .getByRole('group', { name: 'Days you could lift', exact: true })
      .getByRole('button', { name: new RegExp(`^${d}`) })
      .click();
  await expect(hint(page, 'Workouts only go on these days.')).toBeVisible();
  await expect(hint(page, 'Exactly this many each week.')).toBeVisible();
  // Not set to start with (L3, F2).
  await stepTo(page, 'Weight training sessions a week', '3');
  // Before a length is picked: what it sets. Nothing picked for the person.
  const len = page.getByRole('group', { name: 'How long', exact: true });
  await expect(len.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(hint(page, 'Sets how many exercises and sets each workout has.')).toBeVisible();
  await pickChip(len, '75 min');
  // The real numbers from the workouts as built: 7 exercises, 4 sets at most, about 65 min (the weekly limits).
  await expect(
    hint(page, '75 min: 7 exercises, up to 4 sets each. About 65 min, as your weekly sets are spread over 3 days.'),
  ).toBeVisible();
  // A tap on another answer while the last one settles is ignored (lib/optiontap.ts): one at a time.
  await page.waitForTimeout(400);
  await pickChip(len, '60 min');
  await expect(hint(page, /^60 min: 7 exercises, up to 3 sets each\.$/)).toBeVisible();
  await page.waitForTimeout(400);
  await pickChip(len, '75 min');
  await expect(len.getByRole('button', { name: '75 min' })).toHaveAttribute('aria-pressed', 'true');
  // Start time, with its line read as its description. Cardio is planned too, but its start time is on the Cardio
  // page (Tom, 29 Dec): this page asks only about workouts.
  await expect(page.getByRole('button', { name: /^Start time/ })).toHaveAccessibleDescription(
    'Leave blank for any time that day. Study and cardio can’t be planned around a workout with no time.',
  );
  await pickTime(page, 'Start time (optional)', '21:00');
  // 21:00 set (Tom, 01:42): the line about no time goes.
  await expect(page.getByRole('button', { name: /^Start time/ })).toHaveAccessibleDescription('');
  await expect(page.getByRole('button', { name: /^Cardio start time/ })).toHaveCount(0);
  await shoot(page, 'training-week');
  // One screen at 390×844 now (29 Dec).
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
  await page.context().close();
});

test('the Cardio page: what each answer changes, “1 left: How long you can run”, and the event link (items 9, 10)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdcardio@example.com');
  await toLiftWeek(page);
  await DEFAULTS['ex-lift-week']?.(page, { 'ex-days': ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'] });
  await next(page).click();
  await at(page, 'ex-cardio');
  const likes = page.getByRole('group', { name: 'Cardio you like', exact: true });
  await pickChip(likes, 'Run');
  await pickChip(likes, 'Cycle');
  // G5: its own days, the same five.
  for (const d of ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'])
    await page
      .getByRole('group', { name: 'Days you could do cardio', exact: true })
      .getByRole('button', { name: new RegExp(`^${d}`) })
      .click();
  const runq = page.getByRole('group', { name: RUN_Q, exact: true });
  // Each answer says where it starts you, from the run/walk ladder (stages 1, 5, 7 and 10).
  for (const [a, line] of [
    ['I’d rather start with walking', 'Brisk walks first, then run/walk'],
    ['A minute or two', 'Run/walk: run 1 min, walk 2 min, 8 times'],
    ['About 5 minutes', 'Run/walk: run 5 min, walk 2 min, 4 times'],
    ['About 10 minutes', 'Run/walk: run 10 min, walk 2 min, twice'],
    ['About 20 minutes', 'Run/walk: run 20 min, walk 2 min, run 5 min'],
    ['30 minutes or more', 'Ordinary runs from the start'],
  ])
    await expect(runq.getByRole('button', { name: a, exact: true })).toHaveAccessibleDescription(line as string);
  await expect(runq.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(hint(page, 'Set sessions (matches, classes) aren’t counted here.')).toBeVisible();
  // Batch G: each activity's usual length under its name, Choose until picked.
  await expect(page.getByRole('button', { name: 'Run, Usual length: Choose' })).toBeVisible();
  // Each count Not set to start with (L3, F2): 1 each, then the longer one is asked.
  await perEach(page);
  // The shorter gap: "1 left: How long you can run", not the whole question.
  // Batch G: runs and rides have a count and a usual length each, so no one length for all is asked.
  await expect(page.getByRole('group', { name: 'Each one lasts about', exact: true })).toHaveCount(0);
  await pickChip(page.getByRole('group', { name: 'A longer one on', exact: true }), 'Sun');
  // Cycle asks how long you can ride (M7, F2): answered, so only the run is left.
  await answerAbility(page);
  await next(page).click();
  await expect(page.locator('#fl-left')).toHaveText('1 left: How long you can run');
  await runq.getByRole('button', { name: '30 minutes or more', exact: true }).click();
  await page
    .getByRole('group', { name: 'Running regularly for', exact: true })
    .getByRole('button', { name: '3–12 months' })
    .click();
  await expect(hint(page, 'One long run a week, about 45 min: with Run picked, the long one is a run.')).toBeVisible();
  // Training for an event?: a row with its line; a tap ticks the wish, nothing more.
  const ev = page.getByRole('button', { name: 'Training for an event?' });
  await expect(ev).toHaveAccessibleDescription('Set it up after this.');
  await expect(ev).toHaveAttribute('aria-pressed', 'false');
  await ev.click();
  await expect(ev).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sheet')).toHaveCount(0);
  // Cardio start time, with weight training planned too (Tom, 29 Dec: here, not on Your training week): none set, the
  // automatic rule, said; set, what it does; optional, so Clear brings the rule back.
  const cardio = page.getByRole('button', { name: /^Cardio start time/ });
  await expect(cardio).toContainText('Not set');
  await expect(cardio).toHaveAccessibleDescription('Leave blank for any time that day.');
  await shoot(page, 'cardio');
  await pickTime(page, 'Cardio start time (optional)', '07:30');
  await expect(cardio).toContainText('07:30');
  await expect(cardio).toHaveAccessibleDescription(
    'Planned cardio goes in your week at this time. A session with its own time keeps it.',
  );
  await shoot(page, 'cardio-time');
  await cardio.click();
  await page.locator('#sheet').getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(cardio).toContainText('Not set');
  await big(page);
  await page.setViewportSize({ width: 320, height: 844 });
  await shoot(page, 'cardio-320-200pc');
  await page.context().close();
});

// Weights and cardio, with and without timed study (the usual "both" has none): the Times row opens a sheet, and its
// Cardio row opens the Cardio page, where the cardio's time is (29 Dec).
for (const study of [false, true])
  test(`Your first week’s Times, weights and cardio${study ? ' and study' : ''}: the Cardio row opens the Cardio page (29 Dec)`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, study ? 'sdtimescardio@example.com' : 'sdtimesboth@example.com');
    await aboutYou(page, {
      areas: study ? ['Exercise', 'Study'] : ['Exercise'],
      quick: true,
    });
    await setupFlow(page, {
      answers: {
        'ex-plan': ['Weight training', 'Cardio'],
        'ex-days': ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'],
        'gym-time': '18:00',
        'ex-cardio': ['Run'],
      },
      on: {
        'ex-cardio': async (p) => {
          await DEFAULTS['ex-cardio']?.(p, { 'ex-cardio': ['Run'] });
          await pickTime(p, 'Cardio start time (optional)', '07:30');
        },
        study: async (p) => {
          await addSubject(p, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
          await pickTime(p, 'Study time (optional)', '19:30');
        },
      },
      until: 'Your first week',
    });
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    const times = page.getByRole('button', { name: /^Change times\./ });
    await expect(times).toHaveAttribute('aria-haspopup', 'dialog');
    await times.click();
    const sheet = page.locator('#sheet');
    await expect(sheet.getByRole('heading', { name: 'Times' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /^Change gym and sessions\. Gym 18:00$/ })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /^Change study\. 19:30$/ })).toHaveCount(study ? 1 : 0);
    const cardio = sheet.getByRole('button', { name: /^Change cardio\. 07:30$/ });
    await expect(cardio).toBeVisible();
    await shoot(page, study ? 'times-sheet-study' : 'times-sheet');
    await cardio.click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('section.flowstep[data-page="ex-cardio"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Cardio start time/ })).toContainText('07:30');
    await page.context().close();
  });

test('Your first week’s Times, cardio only: no sheet, the row opens the Cardio page (29 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdtimesrun@example.com');
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, {
    answers: { 'ex-plan': ['Cardio'], 'ex-cardio': ['Run'] },
    on: {
      'ex-cardio': async (p) => {
        await DEFAULTS['ex-cardio']?.(p, { 'ex-cardio': ['Run'] });
        await pickTime(p, 'Cardio start time (optional)', '07:30');
      },
    },
    until: 'Your first week',
  });
  const times = page.getByRole('button', { name: /^Change times\./ });
  await expect(times).toContainText('Cardio 07:30');
  await expect(times).not.toHaveAttribute('aria-haspopup');
  await times.click();
  await expect(page.locator('#sheet')).toHaveCount(0);
  await expect(page.locator('section.flowstep[data-page="ex-cardio"]')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Cardio start time/ })).toContainText('07:30');
  await page.context().close();
});

test('the event wish: the goal sheet opens over Your first week once set-up is saved; Cancel stays there (item 16)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdevent@example.com');
  await start(page);
  await toPage(page, 'ex-cardio', { 'ex-plan': ['Cardio'], 'ex-cardio': [] });
  await pickChip(page.getByRole('group', { name: 'Cardio you like', exact: true }), 'Run');
  // H2: offered once the run question says a 20-minute run is in reach (not before it's answered).
  await expect(page.getByRole('button', { name: 'Training for an event?' })).toHaveCount(0);
  await page
    .getByRole('group', { name: RUN_Q, exact: true })
    .getByRole('button', { name: '30 minutes or more', exact: true })
    .click();
  await page
    .getByRole('group', { name: 'Running regularly for', exact: true })
    .getByRole('button', { name: '3–12 months' })
    .click();
  await page.getByRole('button', { name: 'Training for an event?' }).click();
  await setupFlow(page, { until: 'Your first week' });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const sheet = page.locator('#sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Train for something' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  // Still on Your first week: set-up isn't finished by it, and the sheet doesn't come back by itself.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  // Once only: back from Workouts' Change, Your first week opens without it.
  await page.getByRole('button', { name: /^Change workouts\./ }).click();
  await at(page, 'ex-preview');
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.waitForTimeout(500);
  await expect(sheet).toHaveCount(0);
  // The wish stays as a row in the Workouts card (item 6, 1 Jan: it was dropped once the sheet had opened), in place of
  // the end link: Train for something over Your first week, set-up not finished by it, and Escape comes back to it.
  await expect(page.getByRole('button', { name: 'Training for an event?' })).toHaveCount(0);
  const link = page.getByRole('button', { name: 'Add your event' });
  await expect(link).toBeVisible();
  await link.click();
  await expect(sheet.getByRole('heading', { name: 'Train for something' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await page.context().close();
});

test('Add a session: the cardio picked first, no Walk, and Easy · Long · Hard each say what they do (item 11)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdaddsession@example.com');
  await start(page);
  await toPage(page, 'ex-sets', { 'ex-plan': ['Cardio'], 'ex-cardio': ['Swim', 'Row'] });
  await page
    .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
    .getByRole('radio', { name: 'Yes, add them' })
    .click();
  const ss = page.locator('#sheet'),
    acts = ss.getByRole('radiogroup', { name: 'Activity' });
  // "Yes, add them" may open it a moment after the tap (as addSetSession waits for).
  if (
    !(await acts
      .waitFor({ timeout: 1500 })
      .then(() => true)
      .catch(() => false))
  )
    await page.getByRole('button', { name: /^\+ Add (a session|another)$/ }).click();
  await expect(acts).toBeVisible();
  await expect(acts.getByRole('radio')).toHaveText(['Swim', 'Row', 'Run', 'Cycle', 'A class', 'Something else']);
  await expect(acts.locator('.rghead')).toHaveText(['Your cardio', 'Others']);
  await expect(acts.getByRole('radio', { checked: true })).toHaveCount(0);
  await acts.getByRole('radio', { name: 'Row', exact: true }).click();
  const how = ss.getByRole('radiogroup', { name: 'How hard' });
  await expect(how.getByRole('radio', { name: /^Long/ })).toContainText(
    'The week’s long session. No legs the day before or after, where there’s room.',
  );
  await expect(ss).not.toContainText('Left closed');
  await shoot(page, 'add-session');
  // The sheet scrolls on its own: How hard in view too.
  await how.getByRole('radio', { name: /^Hard/ }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/add-session-how-hard.png` });
  // A swim doesn't load the legs: no legs rule is said for it.
  await acts.getByRole('radio', { name: 'Swim', exact: true }).click();
  await expect(how.getByRole('radio', { name: /^Long/ })).toHaveText(/^Long\s*The week’s long session\.$/);
  await big(page);
  await page.setViewportSize({ width: 320, height: 844 });
  await shoot(page, 'add-session-320-200pc');
  await page.context().close();
});

test('Your week says why the days fall there; Your first week shows the programme, the times and the food (12, 15, 19)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdlastlook@example.com');
  await start(page, ['Exercise', 'Nutrition']);
  await setupFlow(page, {
    answers: {
      'ex-plan': ['Weight training', 'Cardio'],
      'ex-days': ['Monday', 'Tuesday', 'Wednesday', 'Friday', 'Sunday'],
      'ex-mins': '60 min',
      'gym-time': '18:00',
      'ex-cardio': ['Cycle'],
      'cardio-long': 'Sun',
    },
    until: 'ex-preview',
  });
  await at(page, 'ex-preview');
  const why = page.locator('#app .ywwhy');
  await expect(why).toHaveText('Weights and cardio on different days. No legs the day before your long session.');
  await shoot(page, 'your-week');
  await setupFlow(page, { until: 'Your first week' });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const app = page.locator('#app');
  await expect(app.getByRole('button', { name: /^Change workouts\./ })).toHaveAccessibleName(
    /^Change workouts\. Full body, 3 days · about \d+( to \d+)? min · easier week every 5th · ongoing · Cardio: 2 sessions a week$/,
  );
  // No Cardio start time: the cardio is any time that day, so no time is said for it (point 7, 30 Dec).
  await expect(app.getByRole('button', { name: /^Change times\./ })).toHaveAccessibleName('Change times. Gym 18:00');
  await expect(app.getByRole('button', { name: /^Change food\./ })).toHaveAccessibleName(
    /^Change food\. No limits · No allergies · /,
  );
  await shoot(page, 'first-week');
  await page.context().close();
});

test('Settings: Your day, the whole set of units, and Notifications (item 28)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdsettings@example.com');
  await start(page);
  // To the end of set-up, and Start.
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training'], 'gym-time': '18:00' } });
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  const app = page.locator('#app');
  // A Start time brought Your day, as answered in set-up (point 4, 30 Dec), and no work.
  await expect(app.getByRole('button', { name: /^Your day/ })).toContainText(/Up \d\d:\d\d · bed \d\d:\d\d/);
  await expect(app.getByRole('button', { name: /^Your week/ })).toHaveCount(0);
  await expect(app.getByRole('button', { name: /^Units/ })).toContainText('Metric');
  await expect(app.getByRole('button', { name: /^Notifications$/ })).toBeVisible();
  await expect(app.getByText('Notification settings')).toHaveCount(0);
  await shoot(page, 'settings');
  await app.getByRole('button', { name: /^Units/ }).click();
  await page.getByRole('radiogroup', { name: 'Height' }).getByRole('radio', { name: 'ft and in' }).click();
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await expect(app.getByRole('button', { name: /^Units/ })).toContainText('kg, ft and in, km, cm');
  await app.getByRole('button', { name: /^Your day/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your day' })).toBeVisible();
  await shoot(page, 'settings-your-day');
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await app.getByRole('button', { name: /^Notifications$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await shoot(page, 'settings-notifications');
  await page.context().close();
});

// Fine comb 31 Dec, M2: with two or more kinds of cardio, each "Usual length" opened its sheet one tap behind (the
// first tap an empty sheet, Cycle's after Swim's still Swim's, setting Swim's). Each row's tap opens and sets its own.
test('Usual length: each row opens its own sheet first time, and sets its own activity (M2, 31 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdusual@example.com');
  await start(page);
  await pickChip(page.getByRole('group', { name: 'What do you want to plan?' }), 'Cardio');
  await next(page).click();
  await at(page, 'ex-cardio');
  const likes = page.getByRole('group', { name: 'Cardio you like', exact: true });
  await pickChip(likes, 'Swim');
  await pickChip(likes, 'Cycle');
  const counts = page.getByRole('group', { name: 'Sessions a week', exact: true }),
    sheet = page.locator('#sheet'),
    title = sheet.locator('#sheet-title');
  // First tap on Swim's: Swim's sheet with its lengths.
  await counts.getByRole('button', { name: 'Swim, Usual length: Choose' }).click();
  await expect(title).toHaveText('Swim: usual length');
  await expect(sheet.getByRole('button', { name: '45 min', exact: true })).toBeVisible();
  await shoot(page, 'usual-length-swim');
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  // Then Cycle's: Cycle's sheet, and 45 min is Cycle's, not Swim's.
  await counts.getByRole('button', { name: 'Cycle, Usual length: Choose' }).click();
  await expect(title).toHaveText('Cycle: usual length');
  await sheet.getByRole('button', { name: '45 min', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(counts.getByRole('button', { name: 'Cycle, Usual length: 45 min' })).toBeVisible();
  await expect(counts.getByRole('button', { name: 'Swim, Usual length: Choose' })).toBeVisible();
  // And Swim's again, straight after: Swim's.
  await counts.getByRole('button', { name: 'Swim, Usual length: Choose' }).click();
  await expect(title).toHaveText('Swim: usual length');
  await sheet.getByRole('button', { name: '30 min', exact: true }).click();
  await expect(counts.getByRole('button', { name: 'Swim, Usual length: 30 min' })).toBeVisible();
  await expect(counts.getByRole('button', { name: 'Cycle, Usual length: 45 min' })).toBeVisible();
  await page.context().close();
});

// Fine comb 31 Dec, L4: set-up's Add a session had Spin chosen for a class, and asked no length, so Your first week
// said "Yoga class · 30 min". The class and its minutes start unset; Add asks for them.
test('Add a session, a class: none chosen, its minutes asked, and Your first week has them (L4, 31 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'sdclass@example.com');
  await start(page);
  await toPage(page, 'ex-sets', { 'ex-plan': ['Cardio'], 'ex-cardio': ['Swim'] });
  await page
    .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
    .getByRole('radio', { name: 'Yes, add them' })
    .click();
  const ss = page.locator('#sheet'),
    acts = ss.getByRole('radiogroup', { name: 'Activity' });
  if (
    !(await acts
      .waitFor({ timeout: 1500 })
      .then(() => true)
      .catch(() => false))
  )
    await page.getByRole('button', { name: /^\+ Add (a session|another)$/ }).click();
  await acts.getByRole('radio', { name: 'A class', exact: true }).click();
  const cls = ss.getByRole('radiogroup', { name: 'Class' });
  await expect(cls.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(ss.getByLabel('Minutes', { exact: true })).toHaveValue('');
  await ss.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Wednesday' }).click();
  await shoot(page, 'add-class');
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss.getByRole('alert')).toHaveText('Choose the class, the minutes.');
  await cls.getByRole('radio', { name: 'Yoga', exact: true }).click();
  await ss.getByLabel('Minutes', { exact: true }).fill('45');
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  await setupFlow(page, { on: { 'ex-sets': async () => {} }, until: 'Your first week' });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(page.locator('section.flowstep')).toContainText('Yoga class · 45 min');
  await expect(page.locator('section.flowstep')).not.toContainText('30 min');
  await page.context().close();
});
