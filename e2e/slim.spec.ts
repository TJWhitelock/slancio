// The slim first run (owner, 23 Dec: "plan first, fine-tune later"): About you, what to plan, Exercise in two pages,
// Nutrition in two, Your first week, then Today; the full pages as Fine-tune from Your first week and Settings; the
// username and photo on Friends. Each test has its own made-up user; the clock is pinned (a Wednesday, 12:30).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { aboutYou, answerAbility, DEFAULTS, openSettings, stepTo, toTab } from './shell.ts';
import { logFood, pickOption, pickTicks } from './pick.ts';

const AT = new Date('2026-12-23T12:30:00');
const SHOTS = 'test-results/slim';
/** A picture to choose: the app's own icon. */
const PNG = readFileSync(fileURLToPath(new URL('../public/icon-192.png', import.meta.url)));

async function open(
  browser: Browser,
  baseURL: string | undefined,
  user: string,
  o: { width?: number; scheme?: 'dark' | 'light' } = {},
): Promise<Page> {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: o.width ?? 390, height: 844 },
    colorScheme: o.scheme ?? 'dark',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  await page.goto('/');
  return page;
}
const q = (page: Page) => page.locator('#fl-q');
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
const radio = (page: Page, group: string, name: string) =>
  page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click();
const days = (page: Page) => page.getByRole('group', { name: 'Days you could lift', exact: true });
/** "Days you could do cardio" (G5): taps each day named. */
const cardioDays = async (page: Page, ds: readonly string[]): Promise<void> => {
  for (const d of ds)
    await page
      .getByRole('group', { name: 'Days you could do cardio', exact: true })
      .getByRole('button', { name: d })
      .click();
};
const chip = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();

/** The slim pages answered: Weight training and Cardio; gym, Some, Build muscle; Mon, Tue, Thu, Fri and Sat, 4
 *  sessions of about 45 minutes; Cycle, 30 minutes, no longer one; no set sessions; the week as suggested; vegetarian,
 *  no allergies; 170 cm, 70 kg, sitting, keep steady. `shot` takes a picture of each page as it is answered. */
async function slimRun(page: Page, shot?: (name: string) => Promise<void>, cardio = 'Cycle'): Promise<void> {
  await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true });
  await expect(q(page)).toHaveText('What do you want to plan?');
  const plan = page.getByRole('group', { name: 'What do you want to plan?' });
  await plan.getByRole('button', { name: 'Weight training' }).click();
  await plan.getByRole('button', { name: 'Cardio' }).click();
  await next(page).click();
  await expect(q(page)).toHaveText('Your training');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'Build muscle');
  await shot?.('3-ex-training');
  await next(page).click();
  await expect(q(page)).toHaveText('Your training week');
  for (const d of ['Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday'])
    await days(page).getByRole('button', { name: d }).click();
  // Not set to start with (L3, F2).
  await stepTo(page, 'Weight training sessions a week', '4');
  await chip(page, 'How long', '45 min');
  await shot?.('4-ex-lift-week');
  await next(page).click();
  await expect(q(page)).toHaveText('Cardio');
  await page.getByRole('group', { name: 'Cardio you like', exact: true }).getByRole('button', { name: cardio }).click();
  // How long you can ride (M7), the days you could do cardio (G5) and the sessions a week, not set to start with (L3,
  // F2).
  await answerAbility(page);
  await cardioDays(page, ['Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday']);
  await stepTo(page, 'Cardio sessions a week', '2');
  await chip(page, 'Each one lasts about', '30 min');
  if (await page.getByRole('group', { name: 'A longer one on', exact: true }).count())
    await chip(page, 'A longer one on', 'None');
  await next(page).click();
  await expect(q(page)).toHaveText('Set sessions');
  await DEFAULTS['ex-sets']?.(page, {});
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  await next(page).click();
  await expect(q(page)).toHaveText('What you eat');
  await radio(page, 'Diet', 'Vegetarian');
  await pickTicks(page, 'Allergies', ['None']);
  await logFood(page, 'Enter the day’s totals');
  await page.getByRole('radiogroup', { name: 'Meals a day' }).getByRole('radio', { name: '4', exact: true }).click();
  await shot?.('5-food-what');
  await next(page).click();
  await expect(q(page)).toHaveText('Your targets');
  await page.getByLabel('Height (cm)').fill('170');
  await page.getByLabel('Weight (kg)').fill('70');
  await radio(page, 'Day to day', 'Sitting');
  await radio(page, 'Your weight', 'Keep steady');
  await expect(page.locator('.calccard')).toContainText('Your targets');
  await shot?.('6-food-targets');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
}

test('the slim first run: two pages each for Exercise and Nutrition, Next on every page, no progress bar, then Your first week and Today', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'slima@example.com');
  await page.getByRole('button', { name: 'Get started' }).click();
  // About you: no username or photo row, no progress bar.
  await expect(page.locator('#fl-h')).toHaveText('About you');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText('And a photo, for Friends')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Welcome' }).click();

  await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true });
  // What do you want to plan?: nothing picked; Next says what is missing.
  await expect(q(page)).toHaveText('What do you want to plan?');
  await expect(page.getByRole('progressbar', { name: 'Set-up' })).toHaveCount(1);
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose Weight training, Cardio or both');
  const plan = page.getByRole('group', { name: 'What do you want to plan?' });
  await plan.getByRole('button', { name: 'Weight training' }).click();
  await plan.getByRole('button', { name: 'Cardio' }).click();
  await next(page).click();
  // Your training: the three questions, each answer with its line; nothing moves on by itself.
  await expect(q(page)).toHaveText('Your training');
  await expect(page.getByText('Never lifted, or only a little')).toBeVisible();
  await expect(page.getByText('Training around your matches or races')).toBeVisible();
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose where you train');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'Help with a sport');
  // Help with a sport keeps Which sport? on the page.
  await page.getByRole('group', { name: 'Which sport?', exact: true }).getByRole('button', { name: 'Cycling' }).click();
  await page.waitForTimeout(400);
  await expect(q(page)).toHaveText('Your training');
  await next(page).click();

  // Your training week: the days, weight training sessions a week (exact), each workout's length.
  await expect(q(page)).toHaveText('Your training week');
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose the days you could lift');
  for (const d of ['Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday'])
    await days(page).getByRole('button', { name: d }).click();
  await expect(page.getByText('Weight training sessions a week', { exact: true })).toBeVisible();
  await expect(page.locator('#app')).not.toContainText('at most');
  // Not set to start with (L3, F2): Next asks for it.
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose how many weight training sessions a week');
  await stepTo(page, 'Weight training sessions a week', '4');
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose how long each workout lasts');
  await chip(page, 'How long', '60 min');
  await next(page).click();

  // Cardio: what you like (no Walk); Run asks the running question, one tap; unpicked, it goes.
  await expect(q(page)).toHaveText('Cardio');
  const likes = page.getByRole('group', { name: 'Cardio you like', exact: true });
  await expect(likes.getByRole('button')).toHaveText(['Run', 'Cycle', 'Swim', 'Row', 'Classes']);
  const runQ = 'How long can you run without stopping, at a pace where you could chat?';
  await expect(page.getByRole('group', { name: runQ })).toHaveCount(0);
  await likes.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByRole('group', { name: runQ })).toBeVisible();
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose how long you can run without stopping');
  await page.getByRole('group', { name: runQ }).getByRole('button', { name: 'A minute or two' }).click();
  await expect(q(page)).toHaveText('Cardio');
  await likes.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByRole('group', { name: runQ })).toHaveCount(0);
  await likes.getByRole('button', { name: 'Swim' }).click();
  // How long you can swim (M7, F2), the days you could do cardio (G5), and the sessions a week, not set to start with
  // (L3).
  await answerAbility(page);
  await cardioDays(page, ['Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday']);
  await stepTo(page, 'Cardio sessions a week', '1');
  await chip(page, 'Each one lasts about', '30 min');
  await next(page).click();
  // Set sessions: none, answered No (L3: neither to start with).
  await expect(q(page)).toHaveText('Set sessions');
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose No or Yes');
  await DEFAULTS['ex-sets']?.(page, {});
  await next(page).click();
  // Your week: four lifting days and one swim, from the days given.
  await expect(q(page)).toHaveText('Your week');
  await expect(page.locator('#app .ywsum')).toHaveText('4 weights · 1 cardio · 2 rest days');
  await next(page).click();

  // Nutrition: diet, allergies and how food is tracked (batch E: four rows, nothing picked), then the targets worked
  // out on the page.
  await expect(q(page)).toHaveText('What you eat');
  const log = page.getByRole('group', { name: 'How you’ll log food', exact: true });
  await expect(log.getByRole('button')).toHaveText([
    /^Just show my targets/,
    /^Tick meals/,
    /^Enter the day’s totals/,
    /^Meal by meal/,
  ]);
  await expect(log.getByRole('button', { pressed: true })).toHaveCount(0);
  await radio(page, 'Diet', 'No limits');
  await pickTicks(page, 'Allergies', ['None']);
  await logFood(page, 'Enter the day’s totals');
  await page.getByRole('radiogroup', { name: 'Meals a day' }).getByRole('radio', { name: '4', exact: true }).click();
  await next(page).click();
  await expect(q(page)).toHaveText('Your targets');
  // Exercise sessions come from the plan: not asked.
  await expect(page.getByRole('radiogroup', { name: 'Exercise sessions a week' })).toHaveCount(0);
  await page.getByLabel('Height (cm)').fill('180');
  await page.getByLabel('Weight (kg)').fill('80');
  await radio(page, 'Day to day', 'Sitting');
  // The nutrition aim is "Your weight" (owner, 25 Dec): Lose, Keep steady, Gain; the gym's "Build muscle" is never here.
  // Weight training is planned, so Lose fat, build muscle is the fourth (batch O3).
  await expect(page.getByRole('radiogroup', { name: 'Your weight' }).getByRole('radio')).toHaveText([
    'Lose',
    'Keep steady',
    'Gain',
    'Lose fat, build muscle',
  ]);
  await expect(page.locator('#app')).not.toContainText('Build muscle');
  await radio(page, 'Your weight', 'Keep steady');
  await expect(page.locator('.calccard')).toContainText(/kcal/);
  await next(page).click();

  // Your first week: the plan's first seven days, dated, from today (first-week fix, 31 Dec), Change rows, no Habits
  // step, Start.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const week = page.getByRole('list', { name: 'Your first week' });
  await expect(week.locator('.fwdname')).toHaveText([
    'Wed23 Dec',
    'Thu24 Dec',
    'Fri25 Dec',
    'Sat26 Dec',
    'Sun27 Dec',
    'Mon28 Dec',
    'Tue29 Dec',
  ]);
  await expect(week.locator('.fwsep')).toHaveText('Next week');
  await expect(week.locator('.fwrest')).toHaveText(['Rest', 'Rest']);
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toBeVisible();
  // No gym times without Your week (as on main for the same picks): no Times row.
  await expect(page.getByRole('button', { name: /^Change times/ })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /^Change food\. No limits · No allergies · day’s totals · [\d,]+ kcal/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  // Your week stays off (nothing new on Today): no wake-up or bedtime rows, and Settings has no Your day row.
  await expect(page.locator('#app').getByText('Wake up', { exact: true })).toHaveCount(0);
  await openSettings(page);
  await expect(page.locator('#app').getByRole('button', { name: /^Your day/ })).toHaveCount(0);
  await page.context().close();
});

test('a new runner: A minute or two under Run gives the run/walk start; at home nothing says gym', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'slimg@example.com');
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  const plan = page.getByRole('group', { name: 'What do you want to plan?' });
  await plan.getByRole('button', { name: 'Weight training' }).click();
  await plan.getByRole('button', { name: 'Cardio' }).click();
  await next(page).click();
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Home' }).click();
  await page
    .getByRole('group', { name: 'What you have at home', exact: true })
    .getByRole('button', { name: 'Nothing', exact: true })
    .click();
  await pickOption(page, 'Lifting so far', 'New');
  await pickOption(page, 'Main aim', 'General fitness');
  await next(page).click();
  await expect(q(page)).toHaveText('Your training week');
  await expect(page.getByText('Exactly this many each week. New lifters start with up to 3.')).toBeVisible();
  for (const d of ['Monday', 'Wednesday', 'Friday', 'Saturday'])
    await days(page).getByRole('button', { name: d }).click();
  await stepTo(page, 'Weight training sessions a week', '3');
  await chip(page, 'How long', '30 min');
  await expect(page.locator('#app')).not.toContainText(/\bgym\b/i);
  await next(page).click();
  await page.getByRole('group', { name: 'Cardio you like', exact: true }).getByRole('button', { name: 'Run' }).click();
  await page
    .getByRole('group', { name: 'How long can you run without stopping, at a pace where you could chat?' })
    .getByRole('button', { name: 'A minute or two' })
    .click();
  await cardioDays(page, ['Monday', 'Wednesday', 'Friday', 'Saturday']);
  await expect(page.getByText('New runners start with up to 3 a week.')).toBeVisible();
  await stepTo(page, 'Cardio sessions a week', '2');
  await page.screenshot({ path: `${SHOTS}/4b-ex-cardio-run-home-390-dark.png`, fullPage: true });
  await next(page).click();
  await expect(q(page)).toHaveText('Set sessions');
  await DEFAULTS['ex-sets']?.(page, {});
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  // New to both, on the run/walk start: the existing question about starting runs two weeks later is there.
  await expect(page.getByRole('group', { name: 'New to running and lifting' })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await page.context().close();
});

test('Your first week’s Change opens Your week; Settings › Exercise opens each page and Back returns', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'slimb@example.com');
  await slimRun(page);
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  await expect(q(page)).toHaveText('Your week');
  // Your week is the last page: opened from Your first week, its button saves and goes back, and says so (item 5, 31 Dec).
  await page.getByRole('button', { name: 'Save and see your plan' }).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();

  // Settings › Exercise (D8): no Fine-tune; a row for each page, opening it from what is saved.
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Exercise/ })
    .click();
  await expect(page.locator('#app').getByRole('button', { name: 'Fine-tune set-up' })).toHaveCount(0);
  await page
    .locator('#app')
    .getByRole('button', { name: /^What you plan/ })
    .click();
  await expect(q(page)).toHaveText('What do you want to plan?');
  await expect(
    page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Weight training' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  await expect(page.locator('#app .navbar h1', { hasText: 'Exercise' })).toBeVisible();
  // Settings › Nutrition has it too.
  await page.locator('#app').getByRole('button', { name: /^Back/ }).first().click();
  await page
    .locator('#app')
    .getByRole('button', { name: /^Nutrition/ })
    .click();
  await page.locator('#app').getByRole('button', { name: 'Fine-tune set-up' }).click();
  await expect(page.locator('section.flowstep[data-page="diet-main"]')).toBeVisible();
  // Named for the page it goes back to (persona round 2, item 11).
  await page.getByRole('button', { name: 'Back to Nutrition' }).click();
  await expect(page.locator('#app .navbar h1', { hasText: 'Nutrition' })).toBeVisible();
  await page.context().close();
});

test('Friends: Your profile on first opening, the username suggested from the names, a photo with its camera badge', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'slimf@example.com');
  await slimRun(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await page.goto('/#feed');
  await page
    .locator('#app .topbar')
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .first()
    .click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await expect(sheet.locator('.profav .cam')).toBeVisible();
  await expect(sheet.locator('.profpic .textbtn')).toHaveText('Add a photo');
  const user = sheet.getByRole('textbox', { name: 'Username' });
  await expect(user).toHaveValue(/^robin_kerr\d?$/);
  await expect(sheet).toContainText('Name shown to friendsRobin Kerr');
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
  await page.screenshot({ path: `${SHOTS}/8-friends-profile-390-dark.png` });
  // "Add a photo" opens the picker (the words as well as the picture).
  const chooser = page.waitForEvent('filechooser');
  await sheet.locator('.profpic .textbtn').click();
  await (await chooser).setFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await expect(sheet.locator('.profpic .textbtn')).toHaveText('Change photo');
  // The photo can't be saved (the server refuses it): the profile is saved, and the toast says the photo wasn't.
  await page.route('**/api/social/pic', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
  await user.fill(`slimf${Date.now().toString(36).slice(-4)}`);
  await expect(sheet.locator('#sh-herr')).toHaveText('Available');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('The photo wasn’t saved');
  await page.context().close();
});

for (const [user, width, scheme] of [
  ['slimc@example.com', 390, 'dark'],
  ['slimd@example.com', 390, 'light'],
  ['slime@example.com', 320, 'dark'],
] as const) {
  test(`screenshots of the slim first run at ${width}px, ${scheme}`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, user, { width, scheme });
    const tag = `${width}-${scheme}`,
      shot = async (name: string): Promise<void> => {
        // Once any slide has settled.
        await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
        await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png`, fullPage: true });
      };
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('First name').fill('Robin');
    await page.getByLabel('Last name (optional)').fill('Kerr');
    await shot('1-about');
    await page.getByRole('button', { name: 'Back to Welcome' }).click();
    // About you's second page.
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
    const { pickBorn } = await import('./pick.ts');
    await pickBorn(page, 'March', 1996);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('checkbox', { name: /^Exercise/ }).click();
    await page.getByRole('checkbox', { name: /^Nutrition/ }).click();
    await shot('2-areas');
    // Unticked again: slimRun ticks them.
    await page.getByRole('checkbox', { name: /^Exercise/ }).click();
    await page.getByRole('checkbox', { name: /^Nutrition/ }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Back to Welcome' }).click();
    // The rest from the top, as slimRun answers it (About you as typed above is kept).
    await slimRun(page, shot);
    await shot('7-first-week');
    await page.getByRole('button', { name: /^Change workouts/ }).click();
    await expect(q(page)).toHaveText('Your week');
    await shot('9-change-week');
    await page.getByRole('button', { name: 'Save and see your plan' }).click();
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.locator('#tabs')).toBeVisible();
    await toTab(page, 'Today');
    await page.goto('/#feed');
    await page
      .locator('#app .topbar')
      .getByRole('button', { name: /^(Friends|Search people)/ })
      .first()
      .click();
    await expect(page.locator('#sheet').getByRole('heading', { name: 'Your profile' })).toBeVisible();
    await shot('8-friends-profile');
    await page.context().close();
  });
}
