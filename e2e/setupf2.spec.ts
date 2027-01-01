// Batch F2, set-up answers (fine-comb audit, 30 Dec), on a 390 px phone in light and dark: Home asks what you have at
// home (H5); the counts start Not set and Set sessions has neither answer (L3); "A longer one on" offers the days you
// could train (M3); a ride asks how long you can ride (M7); and nutrition and habits alone have no week
// of Rest days (M8). Made-up people only; the pictures go to shots/f2, which Playwright leaves alone.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { pickBorn, pickChip, pickOption } from './pick.ts';
import { aboutYou, answerExp, setupFlow, stepTo, toCardioWeek, toTab } from './shell.ts';

const SHOTS = 'shots/f2';
const q = (page: Page) => page.locator('#fl-q');
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
async function phone(browser: Browser, baseURL: string, user: string, scheme: 'light' | 'dark'): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: scheme,
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
/** Every button on the page at least 44 px each way. */
async function targets(page: Page): Promise<void> {
  for (const b of await page.locator('#app section.flowstep button:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
const plan = async (page: Page, what: string[]): Promise<void> => {
  await expect(q(page)).toHaveText('What do you want to plan?');
  const g = page.getByRole('group', { name: 'What do you want to plan?' });
  for (const w of what) await g.getByRole('button', { name: new RegExp(`^${w}`) }).click();
  await next(page).click();
};

for (const scheme of ['light', 'dark'] as const) {
  test(`Home asks what you have at home; the sessions a week start Not set (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `setupfhome${scheme === 'dark' ? 'dark' : ''}@example.com`, scheme);
    await aboutYou(page, { areas: ['Exercise'], quick: true });
    await plan(page, ['Weight training']);
    await expect(q(page)).toHaveText('Your training');
    await expect(page.getByRole('group', { name: 'What you have at home', exact: true })).toHaveCount(0);
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Home', exact: true }).click();
    const kit = page.getByRole('group', { name: 'What you have at home', exact: true });
    await expect(kit.getByRole('button')).toHaveText([
      'Nothing',
      'Resistance bands',
      'Pull-up bar',
      'Dumbbells',
      'Kettlebell',
      'Bench',
      'Sturdy chair or step',
      'Rucksack you can fill',
    ]);
    await expect(kit.getByRole('button', { pressed: true })).toHaveCount(0);
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'Get stronger');
    await next(page).click();
    await expect(page.getByRole('alert')).toHaveText('Choose what you have at home');
    await kit.getByRole('button', { name: 'Dumbbells', exact: true }).click();
    await kit.getByRole('button', { name: 'Pull-up bar', exact: true }).click();
    await expect(page.getByLabel('Heaviest dumbbell (each), kg')).toBeVisible();
    await targets(page);
    await shoot(page, `kit-390-${scheme}`);
    await next(page).click();
    // Your training week: Not set, the minus off, no split until a count is given; Next asks for it.
    await expect(q(page)).toHaveText('Your training week');
    const lifts = page.getByRole('group', { name: 'Weight training sessions a week', exact: true });
    await expect(lifts.locator('output')).toHaveText('Not set');
    await expect(lifts.getByRole('button', { name: /^Fewer/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /^Change workouts/ })).toHaveCount(0);
    for (const d of ['Monday', 'Wednesday', 'Friday'])
      await page
        .getByRole('group', { name: 'Days you could lift', exact: true })
        .getByRole('button', { name: new RegExp(`^${d}`) })
        .click();
    await page.getByRole('group', { name: 'How long', exact: true }).getByRole('button', { name: '45 min' }).click();
    await next(page).click();
    await expect(page.getByRole('alert')).toHaveText('Choose how many weight training sessions a week');
    await targets(page);
    await shoot(page, `lift-week-not-set-390-${scheme}`);
    await stepTo(page, 'Weight training sessions a week', '3');
    await expect(page.getByRole('button', { name: /^Change workouts/ })).toBeVisible();
    await next(page).click();
    // Set sessions: neither answer to start with; Next asks.
    await expect(q(page)).toHaveText('Set sessions');
    const sets = page.getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' });
    await expect(sets.getByRole('radio', { checked: true })).toHaveCount(0);
    await next(page).click();
    await expect(page.getByRole('alert')).toHaveText('Choose No or Yes');
    await shoot(page, `sets-390-${scheme}`);
    await sets.getByRole('radio', { name: 'No', exact: true }).click();
    await next(page).click();
    await expect(q(page)).toHaveText('Your week');
    await next(page).click();
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await page.context().close();
  });

  test(`Cardio on Tuesday to Thursday: cycling experience, the count Not set, and the longer one on those days (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `setupfride${scheme === 'dark' ? 'dark' : ''}@example.com`, scheme);
    await aboutYou(page, { areas: ['Exercise'], quick: true });
    await plan(page, ['Cardio']);
    await expect(q(page)).toHaveText('Cardio');
    await page
      .getByRole('group', { name: 'Cardio you like', exact: true })
      .getByRole('button', { name: 'Cycle' })
      .click();
    // Design B (1 Jan): cycling's experience, three steps, nothing picked.
    const ride = page.getByRole('radiogroup', { name: 'Cycling experience', exact: true });
    await expect(ride.getByRole('radio')).toHaveCount(3);
    await expect(ride.getByRole('radio', { name: /^Beginner:/ })).toBeVisible();
    await expect(ride.getByRole('radio', { name: /^New to it:/ })).toBeVisible();
    await expect(ride.getByRole('radio', { name: /^Regular:/ })).toBeVisible();
    await expect(ride.getByRole('radio', { checked: true })).toHaveCount(0);
    await next(page).click();
    await expect(page.getByRole('alert')).toHaveText('Choose your cycling experience');
    await answerExp(page, 'cycle', { hist: 'Beginner', today: 'Under 30 minutes' });
    await expect(page.locator('.xpmeans')).toContainText('No harder rides for your first six weeks.');
    await targets(page);
    await shoot(page, `cardio-ride-exp-390-${scheme}`);
    // Your cardio goal (General fitness), then Your cardio week (1 Jan).
    await toCardioWeek(page);
    for (const d of ['Tuesday', 'Wednesday', 'Thursday'])
      await page
        .getByRole('group', { name: 'Days you could do cardio', exact: true })
        .getByRole('button', { name: new RegExp(`^${d}`) })
        .click();
    const per = page.getByRole('group', { name: 'Cardio sessions a week', exact: true });
    await expect(per.locator('output')).toHaveText('Not set');
    await expect(page.getByRole('group', { name: 'A longer one on', exact: true })).toHaveCount(0);
    await stepTo(page, 'Cardio sessions a week', '2');
    const long = page.getByRole('group', { name: 'A longer one on', exact: true });
    await expect(long.getByRole('button')).toHaveText(['None', 'Tue', 'Wed', 'Thu']);
    await long.getByRole('button', { name: 'Wed', exact: true }).click();
    await page
      .getByRole('group', { name: 'Each one lasts about', exact: true })
      .getByRole('button', { name: '30 min' })
      .click();
    await targets(page);
    await shoot(page, `cardio-ride-390-${scheme}`);
    await next(page).click();
    await expect(q(page)).toHaveText('Set sessions');
    await page
      .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
      .getByRole('radio', { name: 'No', exact: true })
      .click();
    await next(page).click();
    // Your week: new to riding, so easy rides only, the long one on Wednesday as asked.
    await expect(q(page)).toHaveText('Your week');
    const rows = page.locator('#app .ywrow');
    await expect(rows.filter({ hasText: /^Wed/ })).toContainText(/Long ride/);
    await expect(page.locator('#app')).not.toContainText(/Interval|Tempo|Hard/);
    await shoot(page, `week-ride-390-${scheme}`);
    await page.context().close();
  });

  test(`Cardio plan › Activities: Swim added asks swimming experience before Save (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `setupfacts${scheme === 'dark' ? 'dark' : ''}@example.com`, scheme);
    await aboutYou(page, { areas: ['Exercise'], quick: true });
    await setupFlow(page, { answers: { 'ex-plan': ['Cardio'], 'ex-cardio': ['Cycle'] } });
    await toTab(page, 'Exercise');
    await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
    await page.getByRole('button', { name: /^Activities/ }).click();
    const sheet = page.locator('#sheet');
    // Design B (1 Jan): swimming's experience, then how far you can swim today, in metres.
    const swimQ = 'Swimming experience';
    await expect(sheet.getByRole('radiogroup', { name: swimQ })).toHaveCount(0);
    await sheet.getByRole('switch', { name: 'Swim' }).click();
    const q = sheet.getByRole('radiogroup', { name: swimQ }).first();
    await expect(q.getByRole('radio')).toHaveCount(3);
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Choose your swimming experience');
    await q.getByRole('radio', { name: /^Regular:/ }).check();
    await sheet
      .getByRole('radiogroup', { name: 'Swimming at the moment?' })
      .getByRole('radio', { name: 'Yes, most weeks' })
      .click();
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet.getByRole('alert')).toHaveText('Choose how far you can swim today');
    await pickChip(
      sheet.getByRole('group', { name: 'How far can you swim today without stopping, at an easy pace?' }),
      '400 m or more',
    );
    await shoot(page, `cardio-plan-swim-390-${scheme}`);
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Activities/ })).toContainText('Swim');
    await page.context().close();
  });

  test(`Nutrition and Habits alone: no week of Rest days on Your first week (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `setupffood${scheme === 'dark' ? 'dark' : ''}@example.com`, scheme);
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('First name').fill('Robin');
    await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
    await pickBorn(page, 'March', 1996);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('#fl-h')).toHaveText('What should Slancio plan?');
    for (const a of ['Nutrition', 'Habits']) await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
    await expect(page.getByText('How should it plan your days?')).toHaveCount(0);
    await shoot(page, `areas-no-plan-by-390-${scheme}`);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await setupFlow(page, { until: 'Your first week' });
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await expect(page.getByRole('list', { name: 'Your first week' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Change plan by/ })).toHaveCount(0);
    await expect(page.locator('#app')).not.toContainText('Rest');
    await expect(page.getByRole('button', { name: /^Change food\./ })).toBeVisible();
    await shoot(page, `first-week-food-habits-390-${scheme}`);
    await page.context().close();
  });

  // Tom, 31 Dec: "Lose fat, build muscle" as a training Main aim, trained as Build muscle; Your weight says when its own
  // "Lose fat, build muscle" matches it, and picks nothing.
  test(`Main aim Lose fat, build muscle: offered with its line, and Your weight says it matches (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `setupfrecomp${scheme === 'dark' ? 'dark' : ''}@example.com`, scheme);
    await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true });
    await setupFlow(page, { answers: { 'ex-plan': ['Weight training'] }, until: 'ex-training' });
    const aims = page.getByRole('group', { name: 'Main aim', exact: true });
    await expect(aims.getByRole('button')).toHaveText([
      /^Get stronger/,
      /^Build muscle/,
      /^Lose fat, build muscle\s*Trains as Build muscle$/,
      /^General fitness/,
      /^Help with a sport/,
    ]);
    await aims.scrollIntoViewIfNeeded();
    await shoot(page, `recomp-main-aim-390-${scheme}`);
    await setupFlow(page, {
      answers: { 'ex-plan': ['Weight training'], 'ex-aim': 'Lose fat, build muscle' },
      until: 'food-targets',
    });
    const weight = page.getByRole('radiogroup', { name: 'Your weight', exact: true });
    await expect(weight.getByRole('radio', { name: 'Lose fat, build muscle', exact: true })).toBeVisible();
    // Never picked for the person.
    await expect(weight.getByRole('radio', { checked: true })).toHaveCount(0);
    await expect(page.getByText('Lose fat, build muscle matches your training aim.')).toBeVisible();
    await weight.scrollIntoViewIfNeeded();
    await shoot(page, `recomp-your-weight-390-${scheme}`);
    await page.context().close();
  });
}
