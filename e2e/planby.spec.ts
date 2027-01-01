// No "How should it plan your days?" (Tom, 31 Dec: "Why is this option on this screen if it's not used later on?").
// Each step asks its own time, optional, and blank is any time that day; Your day (wake-up and bedtime) comes only once
// a time is set. The partner's journey: the gym at a set time, study at none. The slim Your week names its split, and
// Change picks another. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSubject, pickOption, pickTime } from './pick.ts';
import { aboutYou, answerDay, closeSettings, DEFAULTS, openSettings, stepTo, toTab } from './shell.ts';
import { who } from './fixture.ts';
import { fakePush } from './fakepush.ts';

// Outside test-results, which Playwright empties on every run (shots/ is ignored by git).
const SHOTS = 'shots/g4';
const q = (page: Page) => page.locator('#fl-q');
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
async function phone(browser: Browser, baseURL: string, user: string, width = 390, scheme: 'light' | 'dark' = 'light') {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: scheme,
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const shot = async (page: Page, name: string): Promise<void> => {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
/** Weight training and Your training answered, then Your training week with Monday, Wednesday and Friday, 45 min. */
async function toYourWeek(page: Page, areas = ['Exercise', 'Study']): Promise<void> {
  await aboutYou(page, { areas, quick: true });
  await weightTraining(page);
  await expect(q(page)).toHaveText('Your training');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'General fitness');
  await next(page).click();
  await expect(q(page)).toHaveText('Your training week');
  for (const d of ['Monday', 'Wednesday', 'Friday'])
    await page
      .getByRole('group', { name: 'Days you could lift', exact: true })
      .getByRole('button', { name: d })
      .click();
  // Not set to start with (L3, F2).
  await stepTo(page, 'Weight training sessions a week', '3');
  await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
}
/** "What do you want to plan?": Weight training, then Next. */
async function weightTraining(page: Page): Promise<void> {
  await expect(q(page)).toHaveText('What do you want to plan?');
  await page
    .getByRole('group', { name: 'What do you want to plan?' })
    .getByRole('button', { name: 'Weight training' })
    .click();
  await next(page).click();
}
/** Your day: asked first now, as set-up starts (set-up audit C2; aboutYou answers it), so there is nothing to do here
 *  unless it still shows. */
async function yourDay(page: Page): Promise<void> {
  if (!(await page.locator('section.flowstep[data-page="week"]').count())) return;
  // The gym time reaches the week only through Your day: no "Don't plan" while one is set.
  await expect(page.getByRole('button', { name: /^Don’t plan/ })).toHaveCount(0);
  await DEFAULTS.week?.(page, {});
  await next(page).click();
}
/** Set sessions with none (or as answered on the page), then the week as suggested. */
async function pastSets(page: Page): Promise<void> {
  await expect(q(page)).toHaveText('Set sessions');
  // Neither No nor Yes to start with (L3, F2).
  await DEFAULTS['ex-sets']?.(page, {});
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  await next(page).click();
}
const splitLine = (page: Page) => page.locator('#app [data-q="split-line"] .chgrow');
const firstWeek = (page: Page) => page.getByRole('list', { name: 'Your first week' });
const change = (page: Page, what: string) => page.getByRole('button', { name: new RegExp(`^(Change|Add) ${what}\\.`) });
const startTime = (page: Page) => page.locator('#app [data-q="gym-time"]');
const studyTime = (page: Page) => page.locator('#app [data-q="study-time"]');
const BLANK = 'Leave blank for any time that day.';
/** A Monday morning, so Today is a gym day (Monday, Wednesday and Friday are tapped) with study (weekdays). */
const MONDAY = new Date('2026-12-28T09:00:00');
/** Today's Any time today section, and its schedule. */
const anyTime = (page: Page) => page.locator('#app section[aria-labelledby="at-h"]');
const schedule = (page: Page) => page.locator('#app section[aria-labelledby="yd-h"]');
const startToToday = async (page: Page) => {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await toTab(page, 'Today');
};

test('The partner’s week: the gym at 18:00, study at no time, and no Plan by question anywhere', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const scheme of ['light', 'dark'] as const) {
    const page = await phone(browser, baseURL, `planbyjust${scheme === 'dark' ? 'dark' : ''}@example.com`, 390, scheme);
    await page.clock.setFixedTime(MONDAY);
    await page.reload();
    // "What should Slancio plan?": the areas and Next, nothing about times.
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('First name').fill('Robin');
    await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
    const { pickBorn } = await import('./pick.ts');
    await pickBorn(page, 'March', 1996);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('#fl-h')).toHaveText('What should Slancio plan?');
    for (const a of ['Exercise', 'Study']) await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
    await expect(page.getByText(/How should it plan|Just the days|Days and times/)).toHaveCount(0);
    await shot(page, `390-${scheme}-what-to-plan`);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    // Your day first (set-up audit C2): up at 07:00, to bed at 22:30, no set hours.
    await answerDay(page);
    await weightTraining(page);
    await expect(q(page)).toHaveText('Your training');
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'General fitness');
    await next(page).click();
    await expect(q(page)).toHaveText('Your training week');
    for (const d of ['Monday', 'Wednesday', 'Friday'])
      await page
        .getByRole('group', { name: 'Days you could lift', exact: true })
        .getByRole('button', { name: d })
        .click();
    await stepTo(page, 'Weight training sessions a week', '3');
    await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
    // The Start time, always asked: blank to start with, and its hint says what blank means.
    await expect(startTime(page).getByRole('button', { name: /^Start time/ })).toContainText('Not set');
    await expect(startTime(page)).toContainText(BLANK);
    await startTime(page).scrollIntoViewIfNeeded();
    await shot(page, `390-${scheme}-gym-step-blank`);
    // A time set: the line about no time goes (Tom, 01:42).
    await pickTime(page, 'Start time (optional)', '18:00');
    await expect(startTime(page)).not.toContainText(BLANK);
    await expect(startTime(page)).not.toContainText('with no time');
    await next(page).click();
    await pastSets(page);
    // Study: its time, always asked, left blank.
    await expect(page.locator('#fl-h')).toHaveText('Study');
    await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
    await expect(studyTime(page).getByRole('button', { name: /^Study time \(optional\)/ })).toContainText('Not set');
    await expect(studyTime(page)).toContainText(BLANK);
    await studyTime(page).scrollIntoViewIfNeeded();
    await shot(page, `390-${scheme}-study-step-blank`);
    await next(page).click();
    // The gym time brought Your day: wake-up and bedtime.
    await yourDay(page);
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await expect(firstWeek(page)).toContainText('18:00');
    await expect(change(page, 'times')).toContainText('Gym 18:00');
    await expect(change(page, 'plan by')).toHaveCount(0);
    await expect(page.getByText(/Just the days|Days and times/)).toHaveCount(0);
    await startToToday(page);
    // The gym at 18:00 on the schedule; study under Any time today.
    await expect(
      schedule(page)
        .locator('li.row')
        .filter({ hasText: /Full body/ }),
    ).toContainText('18:00');
    await expect(anyTime(page).getByRole('heading', { name: 'Any time today' })).toBeVisible();
    await expect(anyTime(page).locator('li.row').filter({ hasText: 'Spanish' })).toBeVisible();
    await expect(anyTime(page)).not.toContainText(/Full body/);
    await expect(schedule(page)).not.toContainText('Spanish');
    await expect(page.locator('#app').getByText('Wake up', { exact: true })).toBeVisible();
    await shot(page, `390-${scheme}-today-gym-1800-study-any`);
    await page.context().close();
  }
});

test('No time anywhere: no Your day page, everything under Any time today, and every reminder offered', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'planbyswitch@example.com');
  await page.clock.setFixedTime(MONDAY);
  await page.addInitScript(fakePush, 'granted');
  await page.reload();
  await toYourWeek(page);
  await next(page).click();
  await pastSets(page);
  await expect(page.locator('#fl-h')).toHaveText('Study');
  await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
  await next(page).click();
  // Nothing timed: straight to Your first week, no Your day page.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(firstWeek(page).locator('.fwrow small')).toHaveCount(0);
  await expect(change(page, 'times')).toContainText('Not set');
  await expect(change(page, 'plan by')).toHaveCount(0);
  await startToToday(page);
  await expect(
    anyTime(page)
      .locator('li.row')
      .filter({ hasText: /Full body/ }),
  ).toBeVisible();
  await expect(anyTime(page).locator('li.row').filter({ hasText: 'Spanish' })).toBeVisible();
  // Your day is asked first for everyone now (set-up audit C2), so waking shows on Today.
  // Notification settings: every choice, none held back to the end of the day.
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Notifications$/ })
    .click();
  await expect(page.getByText('Checking this phone…')).toHaveCount(0, { timeout: 15000 });
  const main = page.getByRole('switch', { name: 'Notifications on this phone' });
  if ((await main.getAttribute('aria-checked')) !== 'true') await main.click();
  for (const name of ['Today’s plan', 'Before each workout', 'Each study block', 'Anything left to tick'])
    await expect(page.getByRole('switch', { name })).toBeVisible();
  await expect(page.getByText(/With Just the days/)).toHaveCount(0);
  await closeSettings(page);
  await page.context().close();
});

test('The gym, session and study times: asked on their steps, shown on Your first week, and the Times row opens them', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'planbya@example.com');
  await toYourWeek(page);
  // The split only: its days come with the cardio, on Your week (re-review, 27 Dec).
  await expect(splitLine(page)).toHaveText(/^Workouts: Full body, 3 days\s*Change$/);
  const first = (await splitLine(page).locator('.what').textContent()) ?? '';
  // Change: "Your workouts" over the page; a pick from the others sticks.
  await splitLine(page).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: 'See others' }).click();
  await expect(
    sheet.getByRole('group', { name: 'Others' }).getByRole('button', { name: /I’ll build my own/ }),
  ).toHaveCount(0);
  const other = sheet.getByRole('group', { name: 'Others' }).getByRole('button').first(),
    name = ((await other.locator('.what').textContent()) ?? '').trim();
  await other.click();
  await expect(sheet).toHaveCount(0);
  await expect(splitLine(page).locator('.what')).toHaveText(`Workouts: ${name}`);
  expect(`Workouts: ${name}`).not.toBe(first);
  await pickTime(page, 'Start time (optional)', '18:00');
  await next(page).click();
  // Set sessions: one with its time (optional), always asked.
  await expect(q(page)).toHaveText('Set sessions');
  await page
    .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
    .getByRole('radio', { name: 'Yes, add them' })
    .click();
  await page.getByRole('button', { name: '+ Add a session' }).click();
  await sheet.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Cycle', exact: true }).click();
  await sheet.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Saturday' }).click();
  await sheet.getByRole('radiogroup', { name: 'How hard' }).getByRole('radio', { name: 'Hard' }).click();
  await pickTime(page, 'Time (optional)', '10:00');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#app [data-q="cardio-list"] .row.subjrow small')).toContainText('10:00');
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Study');
  await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
  await pickTime(page, 'Study time (optional)', '19:30');
  await expect(studyTime(page)).not.toContainText(BLANK);
  await next(page).click();
  await yourDay(page);
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(firstWeek(page)).toContainText('18:00');
  await expect(firstWeek(page)).toContainText('19:30');
  await expect(firstWeek(page)).toContainText('10:00');
  await expect(change(page, 'times')).toContainText(/Gym 18:00 · study 19:30 · .+ Sat 10:00/);
  // Times, with workouts and study to time: which, then that area's page.
  await change(page, 'times').click();
  await expect(sheet.getByRole('heading', { name: 'Times' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Change gym and sessions\. Gym 18:00/ })).toBeVisible();
  await sheet.getByRole('button', { name: /^Change study\. 19:30/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#fl-h')).toHaveText('Study');
  await expect(page.getByRole('button', { name: /^Study time/ })).toContainText('19:30');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.context().close();
});

test('A longer one on Sunday next to Monday’s legs: the long run kept on Sunday, said once, and Settings says Sunday', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const scheme of ['light', 'dark'] as const) {
    const page = await phone(browser, baseURL, `planbylong${scheme === 'dark' ? 'dark' : ''}@example.com`, 390, scheme);
    await page.clock.setFixedTime(MONDAY);
    await page.reload();
    // The fine-comb audit's H3 (30 Dec): weights Monday, Wednesday and Friday, Saturday and Sunday free; runs.
    await aboutYou(page, { areas: ['Exercise'], quick: true });
    await expect(q(page)).toHaveText('What do you want to plan?');
    const what = page.getByRole('group', { name: 'What do you want to plan?' });
    await what.getByRole('button', { name: 'Weight training' }).click();
    await what.getByRole('button', { name: 'Cardio' }).click();
    await next(page).click();
    await expect(q(page)).toHaveText('Your training');
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'General fitness');
    await next(page).click();
    await expect(q(page)).toHaveText('Your training week');
    for (const d of ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'])
      await page
        .getByRole('group', { name: 'Days you could lift', exact: true })
        .getByRole('button', { name: d })
        .click();
    await stepTo(page, 'Weight training sessions a week', '3');
    await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
    await next(page).click();
    await expect(q(page)).toHaveText('Cardio');
    await page
      .getByRole('group', { name: 'Cardio you like', exact: true })
      .getByRole('button', { name: 'Run' })
      .click();
    await page
      .getByRole('group', { name: 'How long can you run without stopping, at a pace where you could chat?' })
      .getByRole('button', { name: '30 minutes or more' })
      .click();
    await page
      .getByRole('group', { name: 'Running regularly for', exact: true })
      .getByRole('button', { name: '3–12 months' })
      .click();
    // G5: the same days for cardio.
    for (const d of ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'])
      await page
        .getByRole('group', { name: 'Days you could do cardio', exact: true })
        .getByRole('button', { name: d })
        .click();
    await expect(page.getByRole('group', { name: 'Cardio sessions a week' }).locator('output')).toHaveText('Not set');
    await stepTo(page, 'Cardio sessions a week', '2');
    await page
      .getByRole('group', { name: 'Each one lasts about', exact: true })
      .getByRole('button', { name: '30 min' })
      .click();
    await page
      .getByRole('group', { name: 'A longer one on', exact: true })
      .getByRole('button', { name: 'Sun' })
      .click();
    await next(page).click();
    await expect(q(page)).toHaveText('Set sessions');
    await DEFAULTS['ex-sets']?.(page, {});
    await next(page).click();
    await expect(q(page)).toHaveText('Your week');
    const rows = page.locator('#app .ywrow');
    await expect(rows.filter({ hasText: /^Sun/ })).toContainText('Long run · 45 min');
    await expect(page.locator('#app')).not.toContainText('No long run');
    await expect(page.locator('#app')).toContainText(
      'Long run on Sunday: the day before legs (Full body A on Monday).',
    );
    // F3 review: no "No legs the day before your long session." above it.
    await expect(page.locator('#app')).not.toContainText('No legs the day before your long session.');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/390-${scheme}-your-week-long-sunday.png`, fullPage: true });
    await next(page).click();
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await startToToday(page);
    await openSettings(page);
    await page
      .locator('#app')
      .getByRole('button', { name: /^Exercise/ })
      .click();
    await expect(page.getByRole('button', { name: /^Cardio/ }).first()).toContainText('longer one Sun');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/390-${scheme}-settings-exercise-long.png`, fullPage: true });
    // The Cardio plan's legs switches say the day chosen is kept (F3 review).
    await closeSettings(page);
    await toTab(page, 'Exercise');
    await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
    const foot = page.locator('#app section[aria-labelledby="cp-setup"] .foot');
    await expect(foot).toContainText('The long session stays on Sunday, as you chose, even next to legs.');
    await foot.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/390-${scheme}-cardio-plan-long.png`, fullPage: true });
    await page.context().close();
  }
});

/** Words split over two lines (a hyphen, slash or dot may break a line; an email address isn't a word), overlapping
 *  rows' words and their Change, and the page's width, at the app's usual and largest type with `pct` text. */
async function looks(page: Page, w: number, pct: string, k: string): Promise<void> {
  for (const fs of ['0.9', '1.35']) {
    const m = await page.evaluate(
      (o) => {
        document.documentElement.style.setProperty('--fs', o.fs);
        document.documentElement.style.fontSize = o.pct;
        const out: string[] = [],
          walk = document.createTreeWalker(document.getElementById('app') as Node, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const el = t.parentElement;
          if (!el || el.closest('.sr,[hidden]')) continue;
          for (const x of (t.textContent ?? '').matchAll(/[^\s\-‐–—/·]+/g)) {
            if (x[0].includes('@')) continue;
            const rg = document.createRange();
            rg.setStart(t, x.index);
            rg.setEnd(t, x.index + x[0].length);
            if (new Set([...rg.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size > 1)
              out.push(`"${x[0]}" split`);
          }
        }
        for (const row of document.querySelectorAll('#app .chgrow')) {
          const a = row.querySelector('.lbl')?.getBoundingClientRect(),
            b = row.querySelector('.accent')?.getBoundingClientRect();
          if (
            a &&
            b &&
            a.left < b.right - 0.5 &&
            b.left < a.right - 0.5 &&
            a.top < b.bottom - 0.5 &&
            b.top < a.bottom - 0.5
          )
            out.push(`${row.querySelector('.what')?.textContent}: words under ${b ? 'Change' : ''}`);
          if (row.getBoundingClientRect().height < 43.5)
            out.push(`${row.querySelector('.what')?.textContent}: under 44px`);
        }
        return { out, w: document.documentElement.scrollWidth };
      },
      { fs, pct },
    );
    expect.soft(m.out, `${k} ${w}px ${pct} type ${fs}`).toEqual([]);
    expect.soft(m.w, `${k} ${w}px ${pct} type ${fs}: width`).toBeLessThanOrEqual(w);
  }
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('--fs');
    document.documentElement.style.fontSize = '';
  });
}

for (const [w, u] of [
  [320, 'planbyc'],
  [390, 'planbyd'],
] as const)
  test(`Times set at ${w}px with 150% and 200% text: whole words, nothing over Change, 44px rows, on the screen`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `${u}@example.com`, w, 'dark');
    const both = async (k: string) => {
      for (const pct of ['150%', '200%']) await looks(page, w, pct, k);
    };
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('First name').fill('Robin');
    await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
    const { pickBorn } = await import('./pick.ts');
    await pickBorn(page, 'March', 1996);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    for (const a of ['Exercise', 'Study']) await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
    await both('What should Slancio plan?');
    if (w === 320) {
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--fs', '1.35');
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/320-text200-dark-what-to-plan.png`, fullPage: true });
      await page.evaluate(() => {
        document.documentElement.style.removeProperty('--fs');
        document.documentElement.style.fontSize = '';
      });
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    // Your day first (set-up audit C2): up at 07:00, to bed at 22:30, no set hours.
    await answerDay(page);
    await weightTraining(page);
    await expect(q(page)).toHaveText('Your training');
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'General fitness');
    await next(page).click();
    for (const d of ['Monday', 'Wednesday', 'Friday'])
      await page
        .getByRole('group', { name: 'Days you could lift', exact: true })
        .getByRole('button', { name: d })
        .click();
    await stepTo(page, 'Weight training sessions a week', '3');
    await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
    await pickTime(page, 'Start time (optional)', '18:00');
    await both('Your week');
    if (w === 320) {
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--fs', '1.35');
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/320-text200-dark-your-week.png`, fullPage: true });
      await page.evaluate(() => {
        document.documentElement.style.removeProperty('--fs');
        document.documentElement.style.fontSize = '';
      });
    }
    await next(page).click();
    await pastSets(page);
    await addSubject(page, 'Spanish', 'Day', 1, 30, { days: 'Weekdays' });
    await pickTime(page, 'Study time (optional)', '19:30');
    await both('Study');
    await next(page).click();
    await yourDay(page);
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await both('Your first week');
    if (w === 320) {
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--fs', '1.35');
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/320-text200-dark-first-week.png`, fullPage: true });
    }
    await page.context().close();
  });
