// The slim first run (owner, 23 Dec: "plan first, fine-tune later"): About you, what to plan, Exercise in two pages,
// Nutrition in two, Your first week, then Today; the full pages as Fine-tune from Your first week and Settings; the
// username and photo on Friends. Each test has its own made-up user; the clock is pinned (a Wednesday, 12:30).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { aboutYou, openSettings, toTab } from './shell.ts';
import { pickOption, pickTicks } from './pick.ts';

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
const days = (page: Page) => page.getByRole('group', { name: 'Days you could train', exact: true });

/** The slim pages answered: gym, Some, Build muscle; Mon, Tue, Thu, Fri and Sat, 4 at most, Cycle; vegetarian, no
 *  allergies; 170 cm, 70 kg, sitting, keep steady. `shot` takes a picture of each page as it is answered. */
async function slimRun(page: Page, shot?: (name: string) => Promise<void>, cardio = 'Cycle'): Promise<void> {
  await aboutYou(page, { areas: ['Exercise', 'Nutrition'], quick: true });
  await expect(q(page)).toHaveText('Your training');
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  await pickOption(page, 'Main aim', 'Build muscle');
  await shot?.('3-ex-training');
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
  for (const d of ['Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday'])
    await days(page).getByRole('button', { name: d }).click();
  await page.getByRole('button', { name: 'More, gym workouts a week, at most' }).click();
  await page.getByRole('group', { name: 'Cardio you like (optional)' }).getByRole('button', { name: cardio }).click();
  await shot?.('4-ex-week');
  await next(page).click();
  await expect(q(page)).toHaveText('What you eat');
  await radio(page, 'Diet', 'Vegetarian');
  await pickTicks(page, 'Allergies', ['None']);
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
  // Exercise 1: the three questions, each answer with its line; nothing moves on by itself; Next says what is missing.
  await expect(q(page)).toHaveText('Your training');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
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

  // Exercise 2: days you could train, at most, cardio (no Walk), set sessions.
  await expect(q(page)).toHaveText('Your week');
  const likes = page.getByRole('group', { name: 'Cardio you like (optional)' });
  await expect(likes.getByRole('button')).toHaveText(['Run', 'Cycle', 'Swim', 'Row', 'Classes']);
  await expect(page.getByRole('radiogroup', { name: 'Matches, team training or classes on set days?' })).toBeVisible();
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose the days you could train');
  for (const d of ['Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday'])
    await days(page).getByRole('button', { name: d }).click();
  // At the gym: gym workouts (cardio is apart).
  await expect(page.getByText('Gym workouts a week, at most', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More, gym workouts a week, at most' }).click();
  // Run picked: the running question under the chips, one tap; Next says so until it is answered. Unpicked, it goes.
  const runQ = 'How long can you run without stopping, at a pace where you could chat?';
  await expect(page.getByRole('group', { name: runQ })).toHaveCount(0);
  await likes.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByRole('group', { name: runQ })).toBeVisible();
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose how long you can run without stopping');
  await page.getByRole('group', { name: runQ }).getByRole('button', { name: 'A minute or two' }).click();
  await expect(q(page)).toHaveText('Your week');
  await likes.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByRole('group', { name: runQ })).toHaveCount(0);
  await likes.getByRole('button', { name: 'Swim' }).click();
  // Slancio says which days lift and which are cardio: four lifting days, one swim, all from the days given.
  await expect(page.locator('[data-q="avail"] .fhint')).toHaveText(
    /^Lifting (Mon|Tue|Thu|Fri|Sat)(, (Mon|Tue|Thu|Fri|Sat)){3} · cardio (Mon|Tue|Thu|Fri|Sat)$/,
  );
  await next(page).click();

  // Nutrition: diet and allergies, then the targets worked out on the page.
  await expect(q(page)).toHaveText('What you eat');
  await expect(page.getByRole('radiogroup', { name: 'How you’ll log food' })).toHaveCount(0);
  await radio(page, 'Diet', 'Everything');
  await pickTicks(page, 'Allergies', ['None']);
  await next(page).click();
  await expect(q(page)).toHaveText('Your targets');
  // Exercise sessions come from the plan: not asked.
  await expect(page.getByRole('radiogroup', { name: 'Exercise sessions a week' })).toHaveCount(0);
  await page.getByLabel('Height (cm)').fill('180');
  await page.getByLabel('Weight (kg)').fill('80');
  await radio(page, 'Day to day', 'Sitting');
  // The nutrition aim is "Your weight" (owner, 25 Dec): Lose, Keep steady, Gain; the gym's "Build muscle" is never here.
  await expect(page.getByRole('radiogroup', { name: 'Your weight' }).getByRole('radio')).toHaveText([
    'Lose',
    'Keep steady',
    'Gain',
  ]);
  await expect(page.locator('#app')).not.toContainText('Build muscle');
  await radio(page, 'Your weight', 'Keep steady');
  await expect(page.locator('.calccard')).toContainText(/kcal/);
  await next(page).click();

  // Your first week: seven days, Change rows, no Habits step, Start.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  const week = page.getByRole('list', { name: 'Your first week' });
  await expect(week.locator('.fwd')).toHaveText(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  await expect(week.locator('.fwrest')).toHaveText(['Rest', 'Rest']);
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toBeVisible();
  // No gym times without Your week (as on main for the same picks): no Times row.
  await expect(page.getByRole('button', { name: /^Change times/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Change food\. Everything · [\d,]+ kcal/ })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  // Your week stays off (nothing new on Today): no wake-up or bedtime rows, and Settings has no Your week row.
  await expect(page.locator('#app').getByText('Wake up', { exact: true })).toHaveCount(0);
  await openSettings(page);
  await expect(page.locator('#app').getByRole('button', { name: /^Your week/ })).toHaveCount(0);
  await page.context().close();
});

test('a new runner: A minute or two under Run gives the run/walk start; at home the stepper says strength workouts', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'slimg@example.com');
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Home' }).click();
  await pickOption(page, 'Lifting so far', 'New');
  await pickOption(page, 'Main aim', 'General fitness');
  await next(page).click();
  await expect(page.getByText('Strength workouts a week, at most', { exact: true })).toBeVisible();
  for (const d of ['Monday', 'Wednesday', 'Friday', 'Saturday'])
    await days(page).getByRole('button', { name: d }).click();
  await page.getByRole('group', { name: 'Cardio you like (optional)' }).getByRole('button', { name: 'Run' }).click();
  await page
    .getByRole('group', { name: 'How long can you run without stopping, at a pace where you could chat?' })
    .getByRole('button', { name: 'A minute or two' })
    .click();
  await page.screenshot({ path: `${SHOTS}/4b-ex-week-run-home-390-dark.png`, fullPage: true });
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  // New to both, on the run/walk start: the existing question about starting runs two weeks later is there.
  await expect(page.getByRole('group', { name: 'New to running and lifting' })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await page.context().close();
});

test('Fine-tune: Your first week’s Change opens the full pages with Why this?; Settings › Exercise opens them too and Back returns', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'slimb@example.com');
  await slimRun(page);
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  await expect(q(page)).toHaveText('Your workouts');
  await expect(page.getByText(/^Why this\? At 4 workouts a week it trains each muscle twice a week/)).toBeVisible();
  // The full pages before it are there: Back goes to them.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(q(page)).toHaveText('How many workouts a week?');
  await page.getByRole('button', { name: 'Save and see your plan' }).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();

  // Settings › Exercise › Fine-tune set-up: the full pages from the start, from what is saved.
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Exercise/ })
    .click();
  await page.locator('#app').getByRole('button', { name: 'Fine-tune set-up' }).click();
  await expect(q(page)).toHaveText('What do you want to plan?');
  await expect(
    page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: /Gym/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await expect(page.locator('#app .navbar h1', { hasText: 'Exercise' })).toBeVisible();
  // Settings › Nutrition has it too.
  await page.locator('#app').getByRole('button', { name: /^Back/ }).first().click();
  await page
    .locator('#app')
    .getByRole('button', { name: /^Nutrition/ })
    .click();
  await page.locator('#app').getByRole('button', { name: 'Fine-tune set-up' }).click();
  await expect(page.locator('section.flowstep[data-page="diet-main"]')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Settings' }).click();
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
    await expect(q(page)).toHaveText('Your workouts');
    await shot('9-finetune-split');
    for (const t of ['How many workouts a week?', 'What’s your aim?', 'How much lifting have you done?']) {
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(q(page)).toHaveText(t);
    }
    await shot('10-finetune-level');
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
