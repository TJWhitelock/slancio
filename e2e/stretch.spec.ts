// Yoga batch C in the browser, on a phone (owner, 19 Dec: recommended answers Q9 to Q12 and their mockups). "Stretch at
// the end of sessions?" in set-up (nothing selected; skippable) and in Settings › Exercise; the optional last step in
// workout mode, read first and then the player; "Tick Stretch for today too?" asked once and remembered; the stretch
// library with minutes a week per area and "What stretching does"; Meditate's "What the research says"; Before bed and
// the Wind-down technique read-then-do, ticked for last night until midday. Nothing on Today. Then the step, the
// stretch, the library and the settings at 320px in dark with large text. Every control at least 44px. And the step
// at the end of a gym session with that session's routine, and skipped. Made-up people.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { finishWorkout, firstRun, openSettings, setupFlow, toPage, toTab, toWorkout } from './shell.ts';

/** Every control on show is at least 44px tall and wide (the agreed rule), counting a hit area drawn wider. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="switch"]:visible, [role="radio"]:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    // A chip's and a segmented choice's hit area reach 4px above and below them, as everywhere in the app.
    const pad = (await b.evaluate((e) => e.classList.contains('chip') || !!e.closest('.seg.thumb:not(.tap)'))) ? 8 : 0;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height + pad), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  text: string,
  o: { w?: number; h?: number; at?: Date } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: o.w ?? 390, height: o.h ?? 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // The test account's plan straight to the test server, as the other specs do.
  await seed(page, text);
  await page.clock.install({ time: o.at ?? new Date() });
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const shot = (p: Page | Locator, name: string) => p.screenshot({ path: `test-results/yogac-${name}.png` });
const still = (sheet: Locator) =>
  sheet.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
const STRETCH = { k: 'hs', label: 'Stretch', sub: '', routine: 'stretch' as const };

test('the last step in workout mode, the player, the tick asked once, the library and the help', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
      browser,
      baseURL,
      'stretchstep@example.com',
      fixturePlan(undefined, (c) => {
        c.settings.stretchEnd = 5;
        c.habits.push(STRETCH);
      }),
    ),
    sheet = page.locator('#sheet');
  // Nothing new on Today.
  await toTab(page, 'Today');
  await expect(page.locator('#app')).not.toContainText('Last step');
  await expect(page.locator('#app')).not.toContainText('Stretch, 5 minutes');

  await toWorkout(page);
  const step = page.locator('section[aria-labelledby="stw-h"]');
  await expect(step.getByRole('heading', { name: 'Last step' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(step).toContainText('Stretch, 5 minutes');
  await expect(step).toContainText(/After (legs|upper body)\. Optional\./);
  await big(step);
  await shot(page, 'step');
  await step.getByRole('button', { name: /^Stretch, 5 minutes/ }).tap();

  // Read first: each stretch and its hold.
  await expect(sheet.locator('.shead h2')).toHaveText(/^After (legs|upper body)$/);
  // The row said the size and "Optional."; the sheet doesn't say it again.
  await expect(sheet).not.toContainText('Optional.');
  await expect(sheet).toContainText('30 s each side');
  await expect(sheet.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'list');

  // At my own pace, through to the end.
  await sheet.getByRole('button', { name: 'At my own pace' }).tap();
  await expect(sheet.locator('.rtname')).toBeVisible();
  for (let i = 0; i < 12 && (await sheet.getByRole('button', { name: 'Next', exact: true }).count()); i++)
    await sheet.getByRole('button', { name: 'Next', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Finish', exact: true }).tap();

  // Asked once, with three answers; Yes, always ticks Stretch and is remembered.
  await expect(sheet).toContainText('Tick Stretch for today too?');
  for (const l of ['Yes, always', 'Not this time', 'No, keep them separate'])
    await expect(sheet.getByRole('button', { name: l, exact: true })).toBeVisible();
  await big(sheet);
  await shot(sheet, 'ask');
  await sheet.getByRole('button', { name: 'Yes, always', exact: true }).tap();
  await expect(sheet).toContainText('Stretch is ticked for today.');
  await expect(sheet).not.toContainText('Tick Stretch for today too?');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(sheet).toHaveCount(0);

  // The same again: no question, ticked as remembered.
  await step.getByRole('button', { name: /^Stretch, 5 minutes/ }).tap();
  await sheet.getByRole('button', { name: 'At my own pace' }).tap();
  for (let i = 0; i < 12 && (await sheet.getByRole('button', { name: 'Next', exact: true }).count()); i++)
    await sheet.getByRole('button', { name: 'Next', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Finish', exact: true }).tap();
  await expect(sheet).toContainText('Stretch is ticked for today.');
  await expect(sheet).not.toContainText('Tick Stretch for today too?');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await page.getByRole('button', { name: 'Minimise workout' }).tap();

  // Settings › Exercise: the answers as given, the library and the help screen.
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).tap();
  const sizes = page.getByRole('radiogroup', { name: 'Stretch at the end of sessions?' });
  await expect(sizes.getByRole('radio', { name: '5 minutes' })).toHaveAttribute('aria-checked', 'true');
  const tick = page.getByRole('radiogroup', { name: 'Tick Stretch for today too?' });
  await expect(tick.getByRole('radio', { name: 'Yes, always' })).toHaveAttribute('aria-checked', 'true');
  const group = page.locator('section[aria-labelledby="ex-stretch"]');
  await group.scrollIntoViewIfNeeded();
  await big(group);
  await shot(page, 'settings');
  await page.getByRole('button', { name: 'Stretches', exact: true }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Stretches');
  for (const n of ['After a run', 'After a ride or row', 'After legs', 'After upper body'])
    await expect(sheet.getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Minutes a week by area' })).toBeVisible();
  await expect(sheet).toContainText('Hamstrings');
  await expect(sheet).not.toContainText(/target|goal|plenty|enough/i);
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'library');
  await sheet.getByRole('button', { name: 'What stretching does' }).tap();
  await expect(sheet).toContainText('Stretching builds range.');
  await expect(sheet).toContainText('It makes little difference to soreness.');
  await still(sheet);
  await shot(sheet, 'help');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();

  // Nothing new on Today, still.
  await toTab(page, 'Today');
  await expect(page.locator('#app')).not.toContainText('Last step');
  await page.context().close();
});

test('set-up asks “Stretch at the end of sessions?” last, nothing selected; the answer is kept', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: 'stretchsetup@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await firstRun(page, { first: 'Robin', areas: ['Exercise'], flow: 'stay' });
  await toPage(page, 'ex-stretch');
  await expect(page.locator('#fl-q')).toHaveText('Stretch at the end of sessions?');
  const sizes = page.getByRole('radiogroup', { name: 'Stretch at the end of sessions?' });
  for (const l of ['No', '5 minutes', '10 minutes'])
    await expect(sizes.getByRole('radio', { name: l, exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('section.flowstep')).toContainText('For flexibility. Optional.');
  await big(page.locator('section.flowstep'));
  await shot(page, 'setup');
  await sizes.getByRole('radio', { name: '10 minutes', exact: true }).click();
  await setupFlow(page);
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).tap();
  await expect(
    page
      .getByRole('radiogroup', { name: 'Stretch at the end of sessions?' })
      .getByRole('radio', { name: '10 minutes' }),
  ).toHaveAttribute('aria-checked', 'true');
  await ctx.close();
});

test('Before bed and Wind-down, read then done, ticked for last night until midday; the research screen', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // 09:00, with the plan started last week, so the habits were in yesterday's plan.
  const now = new Date(),
    morning = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0),
    lastWeek = new Date(morning.getTime() - 7 * 86400000);
  const page = await open(
      browser,
      baseURL,
      'stretchwind@example.com',
      fixturePlan(lastWeek, (c) => {
        c.habits.push({ k: 'hy', label: 'Yoga', sub: '', routine: 'yoga' });
        c.habits.push({ k: 'hm', label: 'Meditate', sub: '', routine: 'meditate' });
      }),
      { at: morning },
    ),
    sheet = page.locator('#sheet');
  await toTab(page, 'Today');
  await page.getByRole('button', { name: 'Routines for Yoga' }).tap();
  await sheet.getByRole('button', { name: /^Before bed/ }).tap();
  await sheet.getByRole('button', { name: 'Read it, then put the phone down' }).tap();
  // The button said it: the positions and the ticks, with no line repeating it.
  await expect(sheet).not.toContainText('Read it, then put the phone down');
  await expect(sheet.locator('.rtcount')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Tick Yoga for last night' })).toBeVisible();
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'bed-read');
  await sheet.getByRole('button', { name: 'Tick Yoga for last night' }).tap();
  await expect(sheet).toContainText('Yoga is ticked for last night.');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  // Today's Yoga row is still not ticked: the tick went to last night.
  const yoga = page.locator('li.row', { has: page.getByRole('button', { name: 'Routines for Yoga' }) });
  await expect(yoga).not.toHaveClass(/\bdone\b/);

  await page.getByRole('button', { name: 'Options for Meditate' }).tap();
  await sheet.getByRole('button', { name: 'Techniques' }).tap();
  await sheet.getByRole('button', { name: 'What the research says' }).tap();
  await expect(sheet).toContainText('Effects are small on average, and differ a lot between people.');
  await expect(sheet).toContainText('It isn’t for everyone. Stopping is fine.');
  await still(sheet);
  await shot(sheet, 'research');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await page.getByRole('button', { name: 'Options for Meditate' }).tap();
  await sheet.getByRole('button', { name: 'Techniques' }).tap();
  await sheet.getByRole('button', { name: /^Wind-down/ }).tap();
  await expect(sheet.getByRole('button', { name: 'Tick Meditate for last night' })).toBeVisible();
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'winddown');
  await page.context().close();
});

test('at 320px in dark with large text: the step, the stretch, the library and the settings fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
      browser,
      baseURL,
      'stretchnarrow@example.com',
      fixturePlan(undefined, (c) => {
        c.settings.look = 'night';
        c.settings.stretchEnd = 10;
        c.habits.push(STRETCH);
      }),
      { w: 320, h: 640 },
    ),
    sheet = page.locator('#sheet');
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
  await toWorkout(page);
  await large();
  const step = page.locator('section[aria-labelledby="stw-h"]');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(step).toContainText('Stretch, 10 minutes');
  await fits('step');
  await big(step);
  await shot(page, 'dark-step');
  await step.getByRole('button', { name: /^Stretch, 10 minutes/ }).tap();
  await large();
  await expect(sheet).toContainText('2 × 30 s each side');
  await still(sheet);
  await fits('stretch');
  await big(sheet);
  await shot(page, 'dark-list');
  await sheet.getByRole('button', { name: 'Start', exact: true }).tap();
  await large();
  await expect(sheet.locator('.rtcount')).toBeVisible();
  await still(sheet);
  await fits('player');
  await big(sheet);
  await shot(page, 'dark-player');
  await sheet.getByRole('button', { name: 'Stop', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Minimise workout' }).tap();
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).tap();
  await large();
  const group = page.locator('section[aria-labelledby="ex-stretch"]');
  await group.scrollIntoViewIfNeeded();
  await fits('settings');
  await big(group);
  await shot(page, 'dark-settings');
  await page.getByRole('button', { name: 'Stretches', exact: true }).tap();
  await large();
  await expect(sheet.getByRole('heading', { name: 'Minutes a week by area' })).toBeVisible();
  await still(sheet);
  await fits('library');
  await big(sheet);
  await shot(page, 'dark-library');
  await page.context().close();
});

/** Every workout of the plan as the starter plan's upper body one, so whichever is today's, its routine is After upper
 *  body. */
const allUpper = (c: Parameters<NonNullable<Parameters<typeof fixturePlan>[1]>>[0]): void => {
  const upper = c.workouts.upper;
  if (!upper) throw new Error('starter plan has no upper');
  for (const w of Object.values(c.workouts)) w.items = structuredClone(upper.items);
};

test('the optional Stretch step at the end of a gym session, with that session’s routine', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
      browser,
      baseURL,
      'stretchright@example.com',
      fixturePlan(undefined, (c) => {
        c.settings.stretchEnd = 5;
        allUpper(c);
      }),
    ),
    sheet = page.locator('#sheet');
  await toWorkout(page);
  const step = page.locator('section[aria-labelledby="stw-h"]');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // Last, after the workout's own sections.
  const last = await page.evaluate(() => {
    const all = [...document.querySelectorAll('#app section.tsec')];
    return all.at(-1)?.getAttribute('aria-labelledby');
  });
  expect(last).toBe('stw-h');
  const row = step.getByRole('button', { name: /^Stretch, 5 minutes/ });
  await expect(row).toContainText('After upper body. Optional.');
  await row.tap();
  await expect(sheet.locator('.shead h2')).toHaveText('After upper body');
  for (const n of ['Shoulder stretch, arm across', 'Arm stretch, elbow up'])
    await expect(sheet.getByRole('button', { name: new RegExp(`^\\d\\. ${n}`) })).toBeVisible();
  await expect(sheet).not.toContainText('Hamstring');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await page.context().close();
});

test('the Stretch step skipped: the workout finishes as before, nothing ticked and nothing marked', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
      browser,
      baseURL,
      'stretchskip@example.com',
      fixturePlan(undefined, (c) => {
        c.settings.stretchEnd = 10;
        c.settings.stretchTick = 'always';
        c.habits.push(STRETCH);
        allUpper(c);
      }),
    ),
    sheet = page.locator('#sheet');
  await toWorkout(page);
  const step = page.locator('section[aria-labelledby="stw-h"]');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  // Opened and read, then closed without starting: nothing is done.
  await step.getByRole('button', { name: /^Stretch, 10 minutes/ }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('After upper body');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  // Finished without it.
  await finishWorkout(page);
  await expect(page.locator('#app')).not.toContainText('Last step');
  // Stretch isn't ticked for today (even with "Yes, always"), and nothing says it was skipped.
  await toTab(page, 'Today');
  const row = page.locator('li.row', { has: page.getByRole('button', { name: 'Routines for Stretch' }) });
  await expect(row).toBeVisible();
  await expect(row).not.toHaveClass(/\bdone\b/);
  await expect(page.locator('#app')).not.toContainText(/skipped|missed|Last step/i);
  await page.context().close();
});
