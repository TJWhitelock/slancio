// The set-up audit's fixes (1 Jan), walked as people do them at 390 px: Your day first, always; Back on every page,
// the first included (the areas page again); "Don't plan" with Undo; a thin progress bar; Next everywhere; common times
// as chips and "Every day"; "My days off" for a rota, with no workout inside a shift. Tom's set-up counts its taps.
// Light and dark shots to SHOTS. Made-up people only.
import { expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { pickChip, pickDate, pickDuration, pickTime } from './pick.ts';
import { aboutYou, setupFlow, stepTo } from './shell.ts';

const SHOTS = process.env.SB_SHOTS ?? 'shots/setupaudit';
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
}
async function phone(
  browser: import('@playwright/test').Browser,
  baseURL: string | undefined,
  email: string,
  at: Date,
): Promise<Page> {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(email), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  // Taps and typed boxes, as the audit counted them (every click; each box typed in once).
  await page.addInitScript(() => {
    const g = window as unknown as { __tapsOn?: boolean };
    if (g.__tapsOn) return;
    g.__tapsOn = true;
    const get = (k: string) => Number(sessionStorage.getItem(k) ?? '0');
    document.addEventListener('click', () => sessionStorage.setItem('__taps', String(get('__taps') + 1)), true);
    const typed = new WeakSet<EventTarget>();
    document.addEventListener(
      'input',
      (e) => {
        if (!e.target || typed.has(e.target)) return;
        typed.add(e.target);
        sessionStorage.setItem('__typed', String(get('__typed') + 1));
      },
      true,
    );
  });
  await page.goto('/');
  return page;
}
const taps = (page: Page) =>
  page.evaluate(() => ({
    taps: Number(sessionStorage.getItem('__taps') ?? '0'),
    typed: Number(sessionStorage.getItem('__typed') ?? '0'),
  }));

test('Tom: Your day first, common times one tap, Every day; fewer taps than the audit’s 113', async ({
  browser,
  baseURL,
}) => {
  // Thursday 19 Nov 2026, 21:15, as the audit.
  const page = await phone(browser, baseURL, 'auditom@example.com', new Date(2026, 10, 19, 21, 15));
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('First name').fill('Tom');
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Male', exact: true }).click();
  const { pickBorn } = await import('./pick.ts');
  await pickBorn(page, 'June', 1997);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  for (const a of ['Exercise', 'Nutrition', 'Study', 'Habits'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your day first, with Back to the areas page and a progress bar with no words.
  const sec = page.locator('section.flowstep');
  await expect(sec).toHaveAttribute('data-page', 'week');
  await expect(page.getByRole('progressbar', { name: 'Set-up' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to What should Slancio plan?' })).toBeVisible();
  await shoot(page, 'your-day');
  await setupFlow(page, {
    on: {
      week: async (p) => {
        await p.getByRole('group', { name: 'Wake up: common times' }).getByRole('button', { name: '06:30' }).click();
        await p.getByRole('group', { name: 'Go to bed: common times' }).getByRole('button', { name: '23:00' }).click();
        await p
          .getByRole('radiogroup', { name: /^Do you work set hours/ })
          .getByRole('radio', { name: 'Yes' })
          .click();
        await p.getByRole('button', { name: /^Pattern/ }).click();
        await p.locator('#sheet').getByRole('radio', { name: 'Same every week' }).click();
        for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])
          await p.getByRole('group', { name: 'Which days?' }).getByRole('button', { name: d, exact: true }).click();
        await pickTime(p, 'Starts', '09:00');
        await pickTime(p, 'Ends', '17:30');
        await shoot(p, 'your-day-filled');
      },
      'ex-plan': async (p) => {
        await p.getByRole('button', { name: /^Weight training/ }).click();
        await p.getByRole('button', { name: /^Cardio/ }).click();
      },
      'ex-training': async (p) => {
        await p.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym', exact: true }).click();
        await p.getByRole('group', { name: 'Lifting so far' }).getByRole('button', { name: /^Lots/ }).click();
        await p
          .getByRole('group', { name: 'Main aim' })
          .getByRole('button', { name: /^Build muscle/ })
          .click();
        await shoot(p, 'your-training');
      },
      'ex-lift-week': async (p) => {
        await p
          .getByRole('group', { name: 'Days you could lift', exact: true })
          .getByRole('button', { name: 'Every day' })
          .click();
        await expect(p.getByRole('button', { name: 'My days off' })).toBeVisible();
        const more = p.getByRole('button', { name: 'More, weight training sessions a week' });
        await more.click();
        await more.click();
        await more.click();
        await p.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '60 min' }).click();
        await pickTime(p, 'Start time (optional)', '21:00');
        await p.getByRole('switch', { name: 'Different time at weekends' }).click();
        await pickTime(p, 'Weekend start time (optional)', '10:00');
        await shoot(p, 'lift-week');
      },
      'ex-cardio': async (p) => {
        await pickChip(p.getByRole('group', { name: 'Cardio you like', exact: true }), 'Run');
        await p.getByRole('button', { name: /^30 minutes or more/ }).click();
        await p
          .getByRole('group', { name: 'Running regularly for', exact: true })
          .getByRole('button', { name: 'A year or more' })
          .click();
        await p
          .getByRole('group', { name: 'Days you could do cardio', exact: true })
          .getByRole('button', { name: 'Every day' })
          .click();
        await stepTo(p, 'Cardio sessions a week', '2');
        await pickChip(p.getByRole('group', { name: 'Each one lasts about', exact: true }), '30 min');
        await p
          .getByRole('group', { name: 'A longer one on', exact: true })
          .getByRole('button', { name: 'Sat', exact: true })
          .click();
        await pickTime(p, 'Cardio start time (optional)', '07:00');
        await p.getByRole('switch', { name: 'Different time at weekends' }).click();
      },
      'ex-sets': async (p) => {
        await p
          .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
          .getByRole('radio', { name: 'No', exact: true })
          .click();
      },
      'ex-preview': async (p) => {
        // One end-button name (F7).
        await expect(next(p)).toHaveText('Next');
        await shoot(p, 'your-week');
      },
      'food-what': async (p) => {
        await p.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'No limits' }).click();
        await p.getByRole('group', { name: 'Allergies' }).getByRole('button', { name: 'None' }).click();
        await p.getByRole('button', { name: /^Meal by meal/ }).click();
        await p.getByRole('radiogroup', { name: 'Meals a day' }).getByRole('radio', { name: '4', exact: true }).click();
      },
      'food-targets': async (p) => {
        await p.getByLabel('Height (cm)').fill('178');
        await p.getByLabel('Weight (kg)').fill('80');
        await p.getByRole('radiogroup', { name: 'Day to day' }).getByRole('radio', { name: 'Sitting' }).click();
        await p
          .getByRole('radiogroup', { name: 'Your weight' })
          .getByRole('radio', { name: 'Lose', exact: true })
          .click();
        // How fast? and weigh-ins, nothing picked (C8, C7); "Keep my height and weight" off unless ticked.
        await expect(p.getByRole('checkbox', { name: 'Keep my height and weight' })).toHaveAttribute(
          'aria-checked',
          'false',
        );
        await p
          .getByRole('radiogroup', { name: 'How fast?' })
          .getByRole('radio', { name: /^Gentle/ })
          .click();
        await p
          .getByRole('radiogroup', { name: 'How often you weigh in' })
          .getByRole('radio', { name: 'Once a week' })
          .click();
        await p.getByRole('radiogroup', { name: 'Weigh-in day' }).getByRole('radio', { name: 'Monday' }).click();
        await shoot(p, 'food-targets');
      },
      study: async (p) => {
        await p.getByRole('button', { name: '+ Add a subject' }).click();
        const sh = p.locator('#sheet');
        await sh.getByLabel(/^(What are you studying\?|Subject)/).fill('AWS Solutions Architect');
        await sh.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Day' }).click();
        await pickDuration(p, 'Time a day', 1, 0);
        await sh.getByRole('radiogroup', { name: 'Days you study' }).getByRole('radio', { name: 'Every day' }).click();
        await sh.getByRole('button', { name: 'Add', exact: true }).click();
        await pickTime(p, 'Study time (optional)', '19:30');
        await shoot(p, 'study');
      },
      'habits-pick': async (p) => {
        await p
          .getByRole('group', { name: 'Which habits?' })
          .getByRole('button', { name: /^Steps/ })
          .click();
      },
      'habits-list': async (p) => {
        // Not set up yet: Next says so and stays (C17).
        await next(p).click();
        await expect(p.getByRole('alert')).toHaveText('Set up Steps, or go back and take it off');
        await shoot(p, 'habits-held');
        await p.getByRole('button', { name: /Steps/ }).click();
        await p.locator('#sheet').getByLabel('Goal a day').fill('8000');
        await p.locator('#sheet').getByRole('button', { name: 'Done', exact: true }).click();
      },
    },
    until: 'Your first week',
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const t = await taps(page);
  console.log('TAPS to Your first week', JSON.stringify(t));
  // The audit counted 113 taps and 5 typed boxes for the same answers (its alert check above adds one here).
  expect(t.taps).toBeLessThan(113);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
});

test('Back on the first page opens the areas page; "Don’t plan" has Undo', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL, 'auditback@example.com', new Date(2026, 11, 30, 10, 0));
  await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true, first: 'Jo', day: false });
  const h = page.locator('#fl-h');
  await expect(page.locator('section.flowstep')).toHaveAttribute('data-page', 'week');
  await page.getByRole('button', { name: 'Back to What should Slancio plan?' }).click();
  await expect(h).toHaveText('What should Slancio plan?');
  await expect(page.getByRole('checkbox', { name: /^Exercise/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('checkbox', { name: /^Study/ })).toHaveAttribute('aria-checked', 'false');
  await shoot(page, 'areas-again');
  await page.getByRole('checkbox', { name: /^Study/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('section.flowstep')).toHaveAttribute('data-page', 'week');
  await pickTime(page, 'Wake up', '07:00');
  await page.getByRole('group', { name: 'Go to bed: common times' }).getByRole('button', { name: '22:30' }).click();
  await next(page).click();
  // Exercise's first page: Back goes to Your day; "Don't plan Exercise" says so, with Undo.
  await expect(page.locator('section.flowstep')).toHaveAttribute('data-page', 'ex-plan');
  await expect(page.getByRole('button', { name: 'Back to Your day' })).toBeVisible();
  await page.getByRole('button', { name: /^Don’t plan Exercise/ }).click();
  await expect(page.locator('#toast')).toContainText('Exercise won’t be planned');
  await shoot(page, 'dont-plan-undo');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('section.flowstep')).toHaveAttribute('data-page', 'ex-plan');
});

test('the partner: lifts Mon, Wed, Fri at 07:00; vegetarian, tick meals; Course B 10 h a week; Water', async ({
  browser,
  baseURL,
}) => {
  // Sunday 15 Nov 2026, 15:00.
  const page = await phone(browser, baseURL, 'auditpartner@example.com', new Date(2026, 10, 15, 15, 0));
  await aboutYou(page, { areas: ['Exercise', 'Nutrition', 'Study', 'Habits'], quick: true, first: 'Meg' });
  await setupFlow(page, {
    answers: { 'ex-days': ['Monday', 'Wednesday', 'Friday'], 'gym-time': '07:00', 'food-log': 'Tick meals' },
    on: {
      'habits-pick': async (p) => {
        await p
          .getByRole('group', { name: 'Which habits?' })
          .getByRole('button', { name: /^Water/ })
          .click();
      },
      study: async (p) => {
        await p.getByRole('button', { name: '+ Add a subject' }).click();
        const sh = p.locator('#sheet');
        await sh.getByLabel(/^(What are you studying\?|Subject)/).fill('Course B');
        await sh.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Week' }).click();
        await pickDuration(p, 'Time a week', 10, 0);
        const days = sh.getByRole('radiogroup', { name: 'Days you study' });
        if (await days.count()) await days.getByRole('radio', { name: 'Any day' }).click();
        await sh.getByRole('button', { name: 'Add', exact: true }).click();
      },
    },
    until: 'Your first week',
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await shoot(page, 'partner-first-week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
});

test('the shift worker: a rota, "My days off", and no workout inside a shift', async ({ browser, baseURL }) => {
  // Tuesday 17 Nov 2026, 14:00.
  const page = await phone(browser, baseURL, 'auditshift@example.com', new Date(2026, 10, 17, 14, 0));
  await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true, first: 'Kim', day: false });
  await setupFlow(page, {
    on: {
      week: async (p) => {
        await p.getByRole('group', { name: 'Wake up: common times' }).getByRole('button', { name: '06:00' }).click();
        await p.getByRole('group', { name: 'Go to bed: common times' }).getByRole('button', { name: '22:00' }).click();
        await p
          .getByRole('radiogroup', { name: /^Do you work set hours/ })
          .getByRole('radio', { name: 'Yes' })
          .click();
        await p.getByRole('button', { name: /^Pattern/ }).click();
        await p.locator('#sheet').getByRole('radio', { name: 'Repeating rota' }).click();
        await p.getByRole('radio', { name: 'Days on and off', exact: true }).click();
        await pickDate(p, 'First day on', '2026-11-16');
        await stepTo(p, 'Days on', '4');
        await stepTo(p, 'Days off', '4');
        await p.getByRole('group', { name: 'Add a shift' }).getByRole('button', { name: 'Day', exact: true }).click();
        await pickTime(p, 'Starts', '07:00');
        await pickTime(p, 'Ends', '19:00');
        await p.getByRole('group', { name: 'Add a shift' }).getByRole('button', { name: 'Night', exact: true }).click();
        await pickTime(p, 'Starts', '19:00');
        await pickTime(p, 'Ends', '07:00');
        for (const [d, s] of [
          ['1st', 'Day'],
          ['2nd', 'Day'],
          ['3rd', 'Night'],
          ['4th', 'Night'],
        ] as const)
          await p
            .getByRole('radiogroup', { name: `${d} day on` })
            .getByRole('radio', { name: s, exact: true })
            .click();
      },
      'ex-lift-week': async (p) => {
        const days = p.getByRole('group', { name: 'Days you could lift', exact: true });
        await days.getByRole('button', { name: 'My days off' }).click();
        await expect(days.getByRole('button', { name: 'My days off' })).toHaveAttribute('aria-pressed', 'true');
        await expect(p.getByText('Each week, workouts go on your days off.')).toBeVisible();
        await stepTo(p, 'Weight training sessions a week', '2');
        await pickChip(p.getByRole('group', { name: 'How long', exact: true }), '45 min');
        await pickTime(p, 'Start time (optional)', '10:00');
        await shoot(p, 'shift-lift-week');
      },
      'ex-preview': async (p) => {
        await expect(p.getByText('Each week, workouts go on your days off.')).toBeVisible();
        await shoot(p, 'shift-your-week');
      },
    },
    until: 'Your first week',
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await shoot(page, 'shift-first-week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  // Thursday 3 Dec is a Day shift (07:00–19:00): no workout that day.
  await page.clock.setFixedTime(new Date(2026, 11, 3, 8, 0));
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const today = page.locator('#app');
  await expect(today).toContainText('Start work');
  await expect(today).not.toContainText('Full body');
  await shoot(page, 'shift-today-dayshift');
});

test('after set-up: Settings shows the aim, subjects, the usual week and one row per thing; an exam on Today', async ({
  browser,
  baseURL,
}) => {
  // Monday 4 Jan 2027, 09:00.
  const page = await phone(browser, baseURL, 'auditafter@example.com', new Date(2027, 0, 4, 9, 0));
  await aboutYou(page, { areas: ['Exercise', 'Nutrition', 'Study'], quick: true, first: 'Ann' });
  await setupFlow(page, {
    answers: { 'ex-plan': ['Weight training', 'Cardio'], 'ex-cardio': ['Run'], 'gym-time': '18:00' },
    on: {
      'food-targets': async (p) => {
        await p.getByLabel('Height (cm)').fill('168');
        await p.getByLabel('Weight (kg)').fill('72');
        await p.getByRole('radiogroup', { name: 'Day to day' }).getByRole('radio', { name: 'Sitting' }).click();
        await p
          .getByRole('radiogroup', { name: 'Your weight' })
          .getByRole('radio', { name: 'Lose', exact: true })
          .click();
        await p
          .getByRole('radiogroup', { name: 'How fast?' })
          .getByRole('radio', { name: /^Gentle/ })
          .click();
        await p
          .getByRole('radiogroup', { name: 'How often you weigh in' })
          .getByRole('radio', { name: 'Never' })
          .click();
      },
      study: async (p) => {
        await p.getByRole('button', { name: '+ Add a subject' }).click();
        const sh = p.locator('#sheet');
        await sh.getByLabel(/^(What are you studying\?|Subject)/).fill('Course C');
        await sh.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Month' }).click();
        await pickDuration(p, 'Time a month', 20, 0);
        await sh.getByRole('radiogroup', { name: 'Days you study' }).getByRole('radio', { name: 'Weekdays' }).click();
        await pickDate(p, 'Exam date (optional)', '2027-01-06');
        await sh
          .getByRole('radiogroup', { name: 'After the exam' })
          .getByRole('radio', { name: 'Stop at the exam' })
          .click();
        await shoot(p, 'subject-sheet');
        await sh.getByRole('button', { name: 'Add', exact: true }).click();
        await shoot(p, 'study-page');
      },
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  const app = page.locator('#app');
  for (const [k, name] of [
    ['nutrition', 'settings-nutrition'],
    ['studyset', 'settings-study'],
    ['schedule', 'settings-your-day'],
    ['exercise', 'settings-exercise'],
  ] as const) {
    await page.goto(`/#more/${k}`);
    await expect(app.locator('.navbar')).toBeVisible();
    await shoot(page, name);
  }
  await page.goto('/#more/nutrition');
  await expect(app.getByRole('button', { name: /^Weight aim/ })).toContainText('Lose · Gentle');
  await page.goto('/#more/studyset');
  await expect(app.getByRole('heading', { name: 'Subjects and exams' })).toBeVisible();
  await expect(app).toContainText('20 h a month, on Mon to Fri');
  await page.goto('/#more/schedule');
  await expect(app.getByRole('button', { name: /^Wake up 07:00/ })).toBeVisible();
  await page.goto('/#more/exercise');
  await expect(app).not.toContainText('Cardio and classes');
  // The exam day: one line on Today.
  await page.clock.setFixedTime(new Date(2027, 0, 6, 9, 0));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(app.locator('.examline')).toHaveText('Exam today: Course C');
  await shoot(page, 'today-exam');
});
