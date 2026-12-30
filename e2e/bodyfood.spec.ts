// Phase 15, body and food by choice: weigh-ins, body measurements and calories each have their own switch; Eat puts
// meals first with protein up front; and one weigh-in sheet used from Today and Progress.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { closeSettings, openSettings, toTab, toTrends, weighFromYou, weighToday, firstRun } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, macros = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // A Monday: the test plan weighs in on Mondays.
  const n = new Date();
  await page.clock.setFixedTime(new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0));
  await seed(
    page,
    fixturePlan(
      undefined,
      macros
        ? (c) => {
            // Track macros meal by meal (18 Dec): Tick it's done shows no macros.
            c.settings.track.food = 'mfp';
            c.settings.macroBy = 'meal';
          }
        : undefined,
    ),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
async function trackPage(page: Page): Promise<void> {
  // From a tab: Settings opens from the initial button at the top, which Settings itself covers.
  await closeSettings(page);
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
}

test('Weigh-ins (16 Dec): how often, the day for once a week, and measurements every 4 weeks on it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weighday@example.com');
  await trackPage(page);
  // The test plan weighs in Mon, Wed and Fri: kept as "Your days" until another choice.
  const row = page.getByRole('button', { name: /^Weigh-ins/ });
  await expect(row).toContainText('Mon, Wed, Fri');
  await row.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Weigh-ins' })).toBeVisible();
  const how = page.getByRole('radiogroup', { name: 'How often you weigh in' });
  await expect(how.getByRole('radio', { name: 'Mon, Wed, Fri' })).toHaveAttribute('aria-checked', 'true');
  await how.getByRole('radio', { name: 'Once a week' }).click();
  const day = page.getByRole('radiogroup', { name: 'Weigh-in day' });
  await expect(day.getByRole('radio', { name: 'Saturday' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('With weigh-ins about once a week, the trend uses your last 4.')).toBeVisible();
  // "Your days" goes once another choice is made.
  await expect(how.getByRole('radio')).toHaveCount(3);
  await day.getByRole('radio', { name: 'Sunday' }).click();
  await expect(day.getByRole('radio', { name: 'Sunday' })).toHaveAttribute('aria-checked', 'true');
  // Measurements: every 4 weeks, on the weigh-in day.
  const meas = page.getByRole('switch', { name: 'Body measurements' });
  await expect(meas).toHaveAttribute('aria-checked', 'true');
  await expect(meas).toHaveAccessibleDescription(/^On your weigh-in day · (next |due today)/);
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page.getByRole('button', { name: /^Weigh-ins/ })).toContainText('Once a week, Sunday');
  // Never: no weigh-in on Today.
  await page.getByRole('button', { name: /^Weigh-ins/ }).click();
  await how.getByRole('radio', { name: 'Never' }).click();
  await expect(day).toHaveCount(0);
  await toTab(page, 'Today');
  await expect(page.locator('ul.timeline li.row', { hasText: 'Morning weigh-in' })).toHaveCount(0);
  await page.context().close();
});

test('Activity minutes (16 Dec): brisk walking off Today, a weekly card on Exercise with cardio counted', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'activitymins@example.com');
  await toTab(page, 'Today');
  await expect(page.getByText('Brisk walking or cardio')).toHaveCount(0);
  await expect(page.getByLabel('Brisk walking minutes')).toHaveCount(0);
  await toTab(page, 'Exercise');
  const card = page.getByRole('region', { name: 'Activity minutes' });
  await expect(card).toContainText(/^Activity minutes\s*0 of \d+ this week/);
  await card.getByLabel('Brisk walking today in minutes').fill('30');
  await card.getByLabel('Brisk walking today in minutes').press('Enter');
  await expect(card).toContainText(/30 of \d+ this week/);
  await expect(card).toContainText('Brisk walking 30.');
  await page.context().close();
});

test('Settings → Units (16 Dec): stone and pounds in the weigh-in, Trends and the Body log; inches for measurements', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'unitsset@example.com');
  await openSettings(page);
  const row = page.getByRole('button', { name: /^Units/ });
  await expect(row).toContainText('Metric');
  await row.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Units' })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Weight' }).getByRole('radio', { name: 'st and lb' }).click();
  await page.getByRole('radiogroup', { name: 'Body measurements' }).getByRole('radio', { name: 'inches' }).click();
  await expect(page.getByText('12 st 8 lb')).toBeVisible();
  // The weigh-in asks in stone and pounds, and saves kg underneath.
  await weighToday(page);
  const sheet = page.locator('#sheet');
  await sheet.getByLabel('Weight, stone').fill('11');
  await sheet.getByLabel('Pounds').fill('0');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('ul.timeline li.row', { hasText: 'Morning weigh-in' })).toContainText('11 st 0 lb');
  // The Body log: measurements in inches, on their sheet.
  await page.goto('/#you/body');
  await page.getByRole('button', { name: /^Add measurements/ }).click();
  await expect(page.locator('#sheet').getByLabel('Waist in inches')).toBeVisible();
  await page.context().close();
});

test('weigh-ins, body measurements and calories each have a switch', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'switches@example.com', true);
  await toTab(page, 'Today');
  const weighRow = page.locator('ul.timeline li.row', { hasText: 'Morning weigh-in' });
  await expect(weighRow).toHaveCount(1);
  await trackPage(page);
  for (const n of ['Body measurements', 'Show calories'])
    await expect(page.getByRole('switch', { name: n })).toBeVisible();
  // Weigh-ins: one row that opens their page (readiness R12); Never leaves no weigh-in days.
  await expect(page.getByRole('switch', { name: 'Weigh-ins' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Weigh-ins/ }).click();
  await page.getByRole('radiogroup', { name: 'How often you weigh in' }).getByRole('radio', { name: 'Never' }).click();
  await page.getByRole('button', { name: 'Back to What you track' }).click();
  await expect(page.getByRole('button', { name: 'Weigh-ins, Never' })).toBeVisible();
  await toTab(page, 'Today');
  await expect(weighRow).toHaveCount(0);
  // Protein only: no calorie numbers on Eat.
  await trackPage(page);
  await page.getByRole('switch', { name: 'Show calories' }).click();
  await toTab(page, 'Nutrition');
  await expect(page.getByRole('region', { name: 'Protein today' })).not.toContainText('kcal');
  await expect(page.locator('ul.meals')).not.toContainText('kcal');
  await page.getByRole('button', { name: 'Add food', exact: true }).click();
  await expect(page.locator('#sheet').getByLabel('Protein (g)')).toBeVisible();
  await expect(page.locator('#sheet').getByLabel('Calories', { exact: true })).toHaveCount(0);
  await page.locator('#sheet').getByLabel('What was it').fill('Shake');
  await page.locator('#sheet').getByLabel('Protein (g)').fill('20');
  await page.locator('#sheet').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('ul.foods')).toContainText('Shake');
  await expect(page.locator('#app')).not.toContainText('kcal');
  // …nor in Settings.
  await openSettings(page);
  // The food targets are on Settings → Nutrition (14 Dec).
  await expect(page.getByRole('button', { name: /^Nutrition/ })).not.toContainText('kcal');
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  await expect(page.getByRole('button', { name: /^Calories a day/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Protein a day/ })).toBeVisible();
  // Weigh-ins Never stops the weigh-in days only (review of R12): the weight is still tracked, so Progress keeps its +
  // to log the body, with measurements off too.
  await trackPage(page);
  const bodySw = page.getByRole('switch', { name: 'Body measurements' });
  await expect(bodySw).toHaveAttribute('aria-checked', 'true'); // the test plan predates the switch
  await bodySw.click();
  await expect(bodySw).toHaveAttribute('aria-checked', 'false');
  await toTrends(page);
  await expect(page.getByRole('button', { name: 'Log body' })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Measurements' })).toHaveCount(0);
  // Measurements back on: the Body log page shows them, with the weight.
  await trackPage(page);
  await page.getByRole('switch', { name: 'Body measurements' }).click();
  await page.goto('/#you/body');
  await expect(page.getByRole('button', { name: /^Add measurements/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weight', exact: true })).toHaveCount(1);
  await page.context().close();
});

test('Eat puts the meals first, protein up front, and the rest of the macros on request', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'eatorder@example.com', true);
  await toTab(page, 'Nutrition');
  // Phase G: protein leads, as the tab's hero, then the meals; carbs, fat and fibre wait to be asked for.
  const plan = page.getByRole('region', { name: 'Meals today' });
  const hero = page.getByRole('region', { name: 'Protein today' });
  const py = (await plan.boundingBox())?.y ?? 0,
    hy = (await hero.boundingBox())?.y ?? 0;
  expect(hy).toBeLessThan(py);
  // Carbs, fat and fibre are on the hero's line with calories (combined review, 14 Dec): no tiles, no toggle.
  await expect(page.getByRole('button', { name: /carbs, fat and fibre/ })).toHaveCount(0);
  await expect(hero.locator('.hsub')).toContainText(/kcal/);
  // Food added from the hero's Add food counts straight away, and shows with the meals with Remove (the "Anything
  // else" section and its quick protein chips went, review #22).
  const p = hero.getByRole('heading', { level: 2 });
  const before = await p.innerText();
  await expect(page.getByRole('button', { name: /^\+\d+ g protein$/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Anything else' })).toHaveCount(0);
  await hero.getByRole('button', { name: 'Add food', exact: true }).click();
  await page.locator('#sheet').getByLabel('What was it').fill('Shake');
  await page.locator('#sheet').getByLabel('Protein (g)').fill('20');
  await page.locator('#sheet').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(p).not.toHaveText(before);
  await expect(p).toHaveText(/^20 of /);
  await expect(plan.getByRole('button', { name: 'Remove Shake' })).toBeVisible();
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await page.context().close();
});

test('one weigh-in sheet, from Today and from You', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weighin@example.com');
  await toTab(page, 'Today');
  const row = page.locator('ul.timeline li.row', { hasText: 'Morning weigh-in' });
  await row.getByRole('button').first().click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Morning weigh-in' })).toBeVisible();
  const box = sheet.getByLabel('Weight in kg');
  await box.fill('67.5');
  await sheet.getByRole('button', { name: '+0.1 kg' }).click();
  await expect(box).toHaveValue('67.6');
  await sheet.getByRole('button', { name: '−0.1 kg' }).click();
  await sheet.getByRole('button', { name: '−0.1 kg' }).click();
  await expect(box).toHaveValue('67.4');
  await sheet.getByRole('button', { name: '+0.1 kg' }).click();
  await sheet.getByRole('button', { name: '+0.1 kg' }).click();
  // A blank or impossible weight is refused, not saved as "no weigh-in"; the steps wait for a number.
  await box.fill('');
  await expect(sheet.getByRole('button', { name: '+0.1 kg' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toContainText('more than 20 kg and less than 300 kg');
  await box.fill('725');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toHaveCount(1); // said once
  await expect(sheet.getByRole('alert')).toContainText('less than 300');
  await box.fill('67.6');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  // The row stays where it was, done, and the focus goes back to it (not up to the top of the page).
  await expect(row).toHaveClass(/\bdone\b/);
  await expect(row.getByRole('button').first()).toBeFocused();
  await expect(row).toContainText('67.6 kg');
  // The next weigh day (Wednesday) starts from the last weight.
  await page.locator('.daynav .dayb').nth(2).click();
  await row.getByRole('button').first().click();
  await expect(sheet.getByLabel('Weight in kg')).toHaveValue('67.6');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  // You (Phase L1: it was Progress) uses the same sheet, for today, without changing the day picked on Today. (Its
  // "Add a weigh-in" button went with the owner's navigation, 11 Dec: Trends' Log body has it.)
  await weighFromYou(page);
  await expect(page.locator('#sheet').getByLabel('Weight in kg')).toHaveValue('67.6');
  await expect(page.locator('#sheet')).toContainText('Clear this weigh-in'); // today's own weigh-in
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await toTab(page, 'Today');
  await expect(page.locator('.daynav .dayb').nth(2)).toHaveAttribute('aria-current', 'true'); // still Wednesday
  await page.context().close();
});

test('clearing a weigh-in can be undone, and saving from the first-week card keeps focus on the page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'firstweigh@example.com');
  // Trends shows the faint first-week example until there is data. The weigh-in was a button on You (Phase L1); a new
  // person's is Today's add button since the owner's navigation (11 Dec), then Trends' Log body once it has charts.
  await toTrends(page);
  await expect(page.locator('#app .sample')).toHaveCount(1);
  await weighToday(page);
  const sheet = page.locator('#sheet');
  const weigh = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Log body' }).first().click();
    await sheet.getByRole('button', { name: /^Weigh-in/ }).click();
  };
  await sheet.getByLabel('Weight in kg').fill('70.2');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  // The focus is back on the page, not lost to its body; the example has gone.
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('#app') !== null)).toBe(true);
  await toTrends(page);
  await expect(page.locator('#app .sample')).toHaveCount(0);
  await weigh();
  await expect(sheet.getByLabel('Weight in kg')).toHaveValue('70.2');
  await sheet.getByRole('button', { name: 'Clear this weigh-in' }).click();
  await expect(page.locator('#toast')).toContainText('Weigh-in cleared');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await weigh();
  await expect(sheet.getByLabel('Weight in kg')).toHaveValue('70.2');
  await expect(sheet.getByRole('button', { name: 'Clear this weigh-in' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  // The Body log page refuses a typo rather than deleting the weigh-in.
  await page.getByRole('button', { name: 'Log body' }).first().click();
  await sheet.getByRole('button', { name: /^Measurements|^Body log/ }).click();
  const lb = page.getByLabel(/^Weight on .* in kg$/);
  await lb.fill('725');
  await lb.blur();
  await expect(page.getByRole('alert')).toContainText('less than 300');
  await page.getByRole('button', { name: 'Back to Trends' }).click();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.locator('#app.v-you')).toBeVisible();
  await weighFromYou(page);
  await expect(sheet.getByLabel('Weight in kg')).toHaveValue('70.2');
  await page.context().close();
});

test('set-up: weigh-ins without daily habits get their own part, and protein only shows no calories', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'setupweigh@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  // Only Your week at the start (its flow, 15 Dec); daily habits off and Nutrition switched on later in Settings, which
  // brings Nutrition's set-up card; calories off in it.
  await firstRun(page, { areas: ['Your week'] });
  await trackPage(page);
  await page.getByRole('switch', { name: 'Habits' }).click();
  await page.getByRole('switch', { name: /^Nutrition/ }).click();
  await toTab(page, 'Nutrition');
  const diet = page.getByRole('region', { name: 'Set up Nutrition' });
  // The diet is asked with nothing picked (29 Dec).
  await diet.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'No limits', exact: true }).click();
  // The targets and Show calories come with an answer that shows them (batch E).
  await diet
    .getByRole('radiogroup', { name: 'How you log food' })
    .getByRole('radio', { name: /^Enter the day’s totals/ })
    .click();
  const kcal = diet.getByRole('switch', { name: /^Show calories/ });
  if ((await kcal.getAttribute('aria-checked')) === 'true') await kcal.click();
  await expect(kcal).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('heading', { name: 'Food targets' })).toBeVisible();
  await expect(page.locator('#app')).not.toContainText('kcal');
  await page.getByRole('button', { name: 'Set my own numbers' }).click();
  await expect(page.getByLabel('Calories a day')).toHaveCount(0);
  await expect(page.getByLabel('Protein a day (g)')).toBeVisible();
  // The calculator, filled in, suggests protein and says nothing about calories.
  // Sex comes from About you (15 Dec), so the calculator doesn't ask it.
  // Born comes from About you (17 Dec): the calculator asks neither it nor an age.
  await expect(page.getByLabel('Age')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Born / })).toHaveCount(0);
  await page.getByLabel('Height (cm)').fill('165');
  await page.getByLabel('Weight (kg)').fill('62');
  await expect(page.getByRole('region', { name: 'Your targets' })).toContainText(/\d+ g protein/);
  await expect(page.locator('#app')).not.toContainText('kcal');
  await expect(page.locator('#app')).not.toContainText('resting estimate');
  // Weigh-ins get their own part, and steps (Exercise's) aren't asked.
  await expect(page.getByRole('heading', { name: 'Weigh-ins' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'How often you weigh in' })).toBeVisible();
  await expect(page.getByLabel(/^Steps a day/)).toHaveCount(0);
  await diet.getByRole('button', { name: 'Done' }).click();
  await expect(diet).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('kcal');
  await ctx.close();
});

test('with the day’s totals, Eat starts with the totals and its one button, and the aims per meal under it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'mfporder@example.com');
  await trackPage(page);
  await page.getByLabel('Enter the day’s totals').check();
  await toTab(page, 'Nutrition');
  // The totals lead (the hero, with their one button), the aims per meal after; no meals to log, nothing else to add.
  const aims = page.getByRole('region', { name: 'Aim per meal' });
  const totals = page.getByRole('region', { name: 'Protein today' });
  expect((await totals.boundingBox())?.y ?? 0).toBeLessThan((await aims.boundingBox())?.y ?? 0);
  await expect(page.getByRole('region', { name: 'Meals today' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^\+\d+ g protein$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add a snack, drink or meal out' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add food', exact: true })).toHaveCount(0);
  await totals.getByRole('button', { name: 'Enter today’s totals' }).click();
  await page.locator('#sheet').getByLabel('Protein (g)').fill('110');
  await page.locator('#sheet').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(totals.getByRole('button', { name: 'Change today’s totals' })).toBeVisible();
  await page.context().close();
});
