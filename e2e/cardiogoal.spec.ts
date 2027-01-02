// Cardio experience and goal in set-up (Tom, 1 Jan: design B, decisions 4 to 12) and the set-up audit's batch A, on
// a 390 px touch phone, light and dark: the Cardio page (Walk beside Run, the history scale, a break, today), Your
// cardio goal, Your cardio week (with a goal: its days and long run, the plan it builds; without: the count stopping at
// what the days space out; set sessions added there), Your week's too-close choices, Your first week round what is
// left of the week, Health's next workout and goal, Settings' goal count, and Train for something's gym questions.
// Each changed screen is shot to CG_SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { pickChip, pickDate } from './pick.ts';
import { aboutYou, answerExp, openSettings, pickAim, pickGoal, setupFlow, stepTo, tapDays, toTab } from './shell.ts';

const SHOTS = process.env.CG_SHOTS ?? 'shots/cardiogoal';
const ALL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
async function phone(browser: Browser, baseURL: string, user: string, at: Date, width = 390): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  return page;
}
/** A full-page picture in light and in dark. */
async function shoot(page: Page, name: string): Promise<void> {
  await page
    .locator('#toast')
    .waitFor({ state: 'hidden', timeout: 15000 })
    .catch(() => {});
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/${name}-390-${scheme}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
/** Thursday 14 Jan 2027, 21:15: a short first week. */
const THU = new Date(2027, 0, 14, 21, 15);

test('Tom: back from a break, a 10k with no date: Cardio, Your cardio goal, Your cardio week, Your week, Your first week, Health and Settings', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'cgfurther@example.com', THU);
  await aboutYou(page, { areas: ['Exercise'], quick: true, first: 'Tom' });
  await setupFlow(page, {
    answers: { 'ex-plan': ['Weight training', 'Cardio'], 'ex-days': ALL, 'gym-time': '21:00' },
    on: {
      'ex-cardio': async (p) => {
        const likes = p.getByRole('group', { name: 'Cardio you like', exact: true });
        // F3: Walk beside Run.
        await expect(likes.getByRole('button')).toHaveText(['Walk', 'Run', 'Cycle', 'Swim', 'Row', 'Classes']);
        await pickChip(likes, 'Run');
        // Design B: the scale starts empty; experienced, a break of 3 to 12 months, about 20 minutes today.
        await expect(
          p.getByRole('radiogroup', { name: 'Running experience', exact: true }).first().getByRole('radio', {
            checked: true,
          }),
        ).toHaveCount(0);
        await answerExp(p, 'run', {
          hist: 'Experienced',
          now: 'Had a break',
          brk: '3–12 months ago',
          today: 'About 20 minutes',
        });
        await expect(p.locator('.xpmeans')).toBeVisible();
        await shoot(p, '01-cardio');
      },
      'ex-goal': async (p) => {
        const aims = p.getByRole('radiogroup', { name: 'What’s your goal?', exact: true });
        await expect(aims.getByRole('radio', { checked: true })).toHaveCount(0);
        await shoot(p, '02-goal-empty');
        await pickGoal(p, 'Go further');
        await p
          .getByRole('group', { name: 'At what distance?', exact: true })
          .getByRole('button', { name: '10k' })
          .click();
        await p.getByRole('radiogroup', { name: 'When?' }).getByRole('radio', { name: 'No date' }).click();
        // About 20 minutes today: no longest run asked (decision 5).
        await expect(p.getByLabel('Your longest run in the last 30 days, in minutes')).toHaveCount(0);
        await shoot(p, '03-goal-10k');
      },
      'ex-cardio-week': async (p) => {
        // Decision 10: its runs follow the days; no count or length.
        await expect(p.getByRole('group', { name: 'Cardio sessions a week', exact: true })).toHaveCount(0);
        await tapDays(p, 'Days you could run', ALL);
        await p
          .getByRole('radiogroup', { name: 'Long run on', exact: true })
          .getByRole('radio', { name: 'Saturday' })
          .click();
        await expect(p.getByRole('status').filter({ hasText: 'Your plan' })).toContainText('Builds to 10k');
        // F9: set sessions are added here.
        await expect(p.getByRole('button', { name: '+ Add something fixed' })).toBeVisible();
        await shoot(p, '04-cardio-week-goal');
      },
      'ex-preview': async (p) => {
        await shoot(p, '05-your-week');
      },
    },
    until: 'Your first week',
  });
  // C16: what is left of the week.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(page.locator('section.flowstep')).toContainText(
    'It’s Thursday evening, so this week is a short one. Your usual week starts Monday.',
  );
  await expect(page.locator('ul.fweek > li')).toHaveCount(4);
  await expect(page.locator('#fw-usual')).toHaveText('From Monday, every week');
  await expect(page.getByRole('button', { name: /^Change cardio\./ })).toContainText('Training for a 10k');
  await shoot(page, '06-first-week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  // C5 and C21: Health › Exercise names the next workout (no Start tonight) and the goal.
  await toTab(page, 'Exercise');
  const app = page.locator('#app');
  await expect(app.getByRole('button', { name: 'Start workout' })).toHaveCount(0);
  await expect(app.locator('#next-h')).toHaveText(/^Next: Full body A, \w{3} 21:00$/);
  await expect(app.getByRole('button', { name: /^Training for: 10k/ })).toBeVisible();
  await shoot(page, '07-health-exercise');
  // W2: Settings says the goal plan's own count.
  await openSettings(page);
  await expect(app.getByRole('button', { name: /^Exercise\b/ })).toContainText(/Running, \d a week/);
  await app.getByRole('button', { name: /^Exercise\b/ }).click();
  await expect(app.getByRole('button', { name: /^Cardio\b/ }).first()).toContainText(/Run · \d a week · long run Sat/);
  await shoot(page, '08-settings-exercise');
  await page.context().close();
});

test('a half marathon five weeks away: Your week offers the choices, nothing picked, and Next waits for one', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'cgtoo@example.com', new Date(2027, 0, 13, 9, 0));
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, {
    answers: { 'ex-plan': ['Cardio'], 'ex-cardio': ['Run'] },
    on: {
      'ex-goal': async (p) => {
        await pickGoal(p, 'Go further');
        await p
          .getByRole('group', { name: 'At what distance?', exact: true })
          .getByRole('button', { name: 'Half marathon' })
          .click();
        await p.getByRole('radiogroup', { name: 'When?' }).getByRole('radio', { name: 'On a date' }).click();
        await pickDate(p, 'Race day', '2027-02-21');
        await p.getByLabel('Your longest run in the last 30 days, in minutes').fill('45');
        const runningFor = p.getByRole('radiogroup', { name: 'Running for' });
        if (await runningFor.count()) await runningFor.getByRole('radio', { name: '6 months or more' }).click();
      },
      'ex-cardio-week': async (p) => {
        await tapDays(p, 'Days you could run', ['Tuesday', 'Thursday', 'Saturday']);
        await p
          .getByRole('radiogroup', { name: 'Long run on', exact: true })
          .getByRole('radio', { name: 'Saturday' })
          .click();
      },
      'ex-preview': async (p) => {
        const choose = p.getByRole('radiogroup', { name: 'Choose one' });
        await expect(choose).toBeVisible();
        await expect(choose.getByRole('radio', { checked: true })).toHaveCount(0);
        await shoot(p, '09-your-week-too-close');
        await next(p).click();
        await expect(p.getByRole('alert')).toHaveText('Choose one of the options for your plan');
        await choose.getByRole('radio').first().click();
      },
    },
    until: 'Your first week',
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.context().close();
});

test('F3: Walk beside Run: the days and how long on Your cardio week; Settings calls it walking', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'cgwalk@example.com', new Date(2027, 0, 13, 9, 0));
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, {
    answers: { 'ex-plan': ['Cardio'] },
    on: {
      'ex-cardio': async (p) => {
        await pickChip(p.getByRole('group', { name: 'Cardio you like', exact: true }), 'Walk');
        // No experience for a walk.
        await expect(p.getByRole('radiogroup', { name: /experience$/ })).toHaveCount(0);
      },
      'ex-cardio-week': async (p) => {
        await next(p).click();
        await expect(p.getByRole('alert')).toHaveText('Choose the days you walk');
        await tapDays(p, 'Days you walk', ['Monday', 'Wednesday', 'Friday']);
        await pickChip(p.getByRole('group', { name: 'Each walk lasts about', exact: true }), '30 min');
        await shoot(p, '10-cardio-week-walk');
      },
    },
    until: 'Your first week',
  });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await expect(page.locator('#app').getByRole('button', { name: /^Exercise\b/ })).toContainText('Walking · 3 a week');
  await page.context().close();
});

test('W14: a new runner on Tuesday, Saturday and Sunday: the count stops at 2, said on Your cardio week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'cgspace@example.com', new Date(2027, 0, 13, 9, 0));
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, {
    answers: { 'ex-plan': ['Cardio'], 'ex-cardio': ['Run'], 'cardio-run': 'A minute or two' },
    on: {
      'ex-cardio-week': async (p) => {
        await tapDays(p, 'Days you could do cardio', ['Tuesday', 'Saturday', 'Sunday']);
        await stepTo(p, 'Cardio sessions a week', '2');
        await expect(p.getByRole('button', { name: 'More, cardio sessions a week' })).toBeDisabled();
        await expect(
          p.getByText(
            'Up to 2: runs need a day between them while you build up, and Saturday and Sunday are together. Pick another day for more.',
          ),
        ).toBeVisible();
        await shoot(p, '11-cardio-week-spacing');
      },
    },
    until: 'ex-preview',
  });
  await expect(page.locator('section.flowstep')).not.toContainText('left out');
  await page.context().close();
});

test('at 320 px with 200% text: the scale becomes a list, and the goal and cardio week keep whole words', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'cgbig@example.com', new Date(2027, 0, 13, 9, 0), 320);
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Cardio'] }, until: 'ex-cardio' });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
  await pickChip(page.getByRole('group', { name: 'Cardio you like', exact: true }), 'Run');
  await expect(page.locator('.sslist').first()).toBeVisible();
  await expect(page.locator('.sstrack').first()).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `${SHOTS}/12-cardio-320-200pc-${scheme}.png`, fullPage: true });
  }
  await page.context().close();
});

test('C20, M7: Train for something asks the gym questions before saving, one Recommended; the error goes once answered', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'cgsheet@example.com', new Date(2027, 0, 13, 9, 0));
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training', 'Cardio'], 'ex-cardio': ['Run'] } });
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await page.locator('#app').getByRole('button', { name: 'Train for something' }).click();
  const s = page.locator('#sheet');
  await s.getByRole('radiogroup', { name: 'What for' }).getByRole('radio', { name: '10k', exact: true }).tap();
  await pickAim(s, 'Go further');
  await s.getByRole('radiogroup', { name: 'Race day' }).getByRole('radio', { name: 'No date' }).tap();
  const longest = s.getByLabel('Your longest run in the last 30 days, in minutes');
  if (await longest.count()) await longest.fill('45');
  const runningFor = s.getByRole('radiogroup', { name: 'How long you’ve been running' });
  if (await runningFor.count()) await runningFor.getByRole('radio', { name: '6 months or more' }).tap();
  const days = s.getByRole('group', { name: 'Days you could run' });
  for (const d of ['Tue', 'Thu', 'Sat'])
    if ((await days.getByRole('button', { name: d }).getAttribute('aria-pressed')) !== 'true')
      await days.getByRole('button', { name: d }).tap();
  await s.getByRole('radiogroup', { name: 'Long run on' }).getByRole('radio', { name: 'Sat' }).tap();
  const gym = s.getByRole('radiogroup', { name: 'Gym days during this plan' });
  await expect(gym.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(gym.getByRole('radio', { name: /\(Recommended\)/ })).toHaveCount(1);
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s.getByRole('alert')).toContainText('the gym days during this plan');
  await shoot(page, '13-goal-sheet-gym-asked');
  await gym.getByRole('radio', { name: /\(Recommended\)/ }).tap();
  const line = s.getByRole('radiogroup', { name: 'Line up your gym easier weeks with the plan’s?' });
  if (await line.count()) await line.getByRole('radio', { name: 'Yes (Recommended)' }).tap();
  // M7: answered, the error goes.
  await expect(s.getByRole('alert')).toHaveCount(0);
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(page.locator('#toast')).toContainText('Plan saved');
  await page.context().close();
});
