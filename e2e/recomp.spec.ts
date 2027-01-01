// "Lose fat, build muscle" (recomposition, batch O3, 30 Dec; owner-approved): a fourth "Your weight" choice while
// weight training is planned, with its line under the choice in place of a pace; kept with the targets; once weight
// training has gone, or once Moderate protein is on (its 0.8 g per kg can't give the protein recomposition needs), the
// targets stay as they are and the calculator asks the aim again from the three. Each test has
// its own made-up user; the clock is pinned (a Wednesday, 12:30).
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { firstRun, openSettings, setupFlow } from './shell.ts';

const AT = new Date('2026-12-30T12:30:00');
const SHOTS = 'test-results/recomp';
const LINE = 'Your weight may hardly change. Watch your waist and your lifts over three months.';
const FOUR = ['Lose', 'Keep steady', 'Gain', 'Lose fat, build muscle'];
const HOW =
  'With Lose fat, build muscle, they are about 5% under your usual need and within 300 kcal of it, with the same lowest figures of 1,400 and 1,900.';
/** The calculator's "How this is worked out": whether it names Lose fat, build muscle. */
async function howSays(page: Page, named: boolean): Promise<void> {
  await page.locator('#sheet').getByRole('button', { name: 'How this is worked out' }).click();
  const about = page.locator('#sheet');
  await expect(about.getByText(/Mifflin–St Jeor/)).toBeVisible();
  await expect(about.getByText(HOW)).toHaveCount(named ? 1 : 0);
}

async function open(browser: Browser, baseURL: string | undefined, user: string, docs: string | null): Promise<Page> {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  if (docs) await seed(page, docs);
  await page.goto('/');
  return page;
}
/** Light then dark, once nothing is moving; a sheet at its whole height. */
async function shots(page: Page, name: string): Promise<void> {
  const tall = (await page.locator('#sheet').count()) > 0;
  if (tall) await page.setViewportSize({ width: 390, height: 1500 });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/${name}-${scheme}.png`, fullPage: !tall });
  }
  await page.emulateMedia({ colorScheme: 'light' });
  if (tall) await page.setViewportSize({ width: 390, height: 844 });
}
/** A plan with the calculator's answers kept, food logged as the day's totals. */
const plan = (aim: 'keep' | 'recomp', lifts: number, moderate = false): string =>
  fixturePlan(AT, (c) => {
    if (moderate) c.settings.foodPrefs = { moderateProtein: true };
    c.settings.sex = 'female';
    c.settings.born = '1996-03';
    c.settings.track.food = 'mfp';
    c.settings.lifts = lifts;
    c.settings.kcal = 1950;
    c.settings.protein = 110;
    c.settings.calc = { born: 1996, height: 165, weight: 62, day: 'sit', sessions: 2, aim };
  });
async function toCalc(page: Page): Promise<void> {
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  await page.getByRole('button', { name: 'Work my targets out again' }).click();
}

test('Settings: lifting, Your weight offers Lose fat, build muscle; its line, no pace, the targets kept with it', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'recompa@example.com', plan('keep', 3));
  await toCalc(page);
  const sheet = page.locator('#sheet'),
    field = sheet.getByRole('button', { name: /^Your weight/ });
  await expect(field).toContainText('Keep steady');
  await field.click();
  await expect(sheet.getByRole('radiogroup', { name: 'Your weight' }).getByRole('radio')).toHaveText(FOUR);
  await sheet.getByRole('radio', { name: 'Lose fat, build muscle', exact: true }).click();
  await expect(field).toContainText('Lose fat, build muscle');
  expect((await field.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(sheet.getByText(LINE)).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^How fast/ })).toHaveCount(0);
  const card = sheet.getByRole('region', { name: 'Your targets' });
  await expect(card).toContainText(/About [\d,]+ kcal a day/);
  await expect(card).toContainText('1.8 g per kg, because you lift while losing fat');
  await expect(card).not.toContainText('kg a week');
  await shots(page, 'settings-calc');
  await sheet.getByRole('button', { name: 'Use these targets' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Targets updated' })).toBeVisible();
  // Kept: opened again, it is the aim chosen.
  await page.getByRole('button', { name: 'Work my targets out again' }).click();
  await expect(page.locator('#sheet').getByRole('button', { name: /^Your weight/ })).toContainText(
    'Lose fat, build muscle',
  );
  // Offered, so the info names it, with the same lowest figures as Lose.
  await howSays(page, true);
  await page.context().close();
});

test('Settings: weight training gone, the targets stay as they are and Your weight is asked again from the three', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'recompb@example.com', plan('recomp', 0));
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  // The targets as they were set.
  await expect(page.getByRole('button', { name: /^Calories/ })).toContainText('1,950');
  await expect(page.getByRole('button', { name: /^Protein/ })).toContainText('110');
  await page.getByRole('button', { name: 'Work my targets out again' }).click();
  const sheet = page.locator('#sheet'),
    field = sheet.getByRole('button', { name: /^Your weight/ });
  await expect(field).toContainText('Choose');
  await expect(sheet.getByText(LINE)).toHaveCount(0);
  await expect(sheet.getByRole('region', { name: 'Your targets' })).toHaveCount(0);
  await shots(page, 'settings-asked-again');
  await field.click();
  await expect(sheet.getByRole('radiogroup', { name: 'Your weight' }).getByRole('radio')).toHaveText(FOUR.slice(0, 3));
  await sheet.getByRole('radio', { name: 'Keep steady', exact: true }).click();
  await expect(sheet.getByRole('region', { name: 'Your targets' })).toContainText(/About [\d,]+ kcal a day/);
  // Not offered, so the info doesn't name it.
  await howSays(page, false);
  await page.context().close();
});

test('Settings: Moderate protein on, the targets stay as they are and Your weight is asked again from the three', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'recompd@example.com', plan('recomp', 3, true));
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  await expect(page.getByRole('button', { name: /^Calories/ })).toContainText('1,950');
  await expect(page.getByRole('button', { name: /^Protein/ })).toContainText('110');
  await page.getByRole('button', { name: 'Work my targets out again' }).click();
  const sheet = page.locator('#sheet'),
    field = sheet.getByRole('button', { name: /^Your weight/ });
  await expect(field).toContainText('Choose');
  await expect(sheet.getByText(LINE)).toHaveCount(0);
  await expect(sheet.getByRole('region', { name: 'Your targets' })).toHaveCount(0);
  await field.click();
  await expect(sheet.getByRole('radiogroup', { name: 'Your weight' }).getByRole('radio')).toHaveText(FOUR.slice(0, 3));
  await sheet.getByRole('radio', { name: 'Keep steady', exact: true }).click();
  const card = sheet.getByRole('region', { name: 'Your targets' });
  await expect(card).toContainText(/About [\d,]+ kcal a day/);
  await expect(card).toContainText('0.8 g per kg, as Moderate protein is on');
  await howSays(page, false);
  await page.context().close();
});

test('set-up: Your targets offers it after Weight training, with its line; Your first week follows', async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL, 'recompc@example.com', null);
  await firstRun(page, { areas: ['Exercise', 'Nutrition'], quick: true, flow: 'stay' });
  await setupFlow(page, {
    on: {
      'food-targets': async (p) => {
        await p.getByLabel('Height (cm)').fill('170');
        await p.getByLabel('Weight (kg)').fill('70');
        await p.getByRole('radiogroup', { name: 'Day to day' }).getByRole('radio', { name: 'Sitting' }).click();
        const aim = p.getByRole('radiogroup', { name: 'Your weight' });
        await expect(aim.getByRole('radio')).toHaveText(FOUR);
        await expect(p.getByText(LINE)).toHaveCount(0);
        await aim.getByRole('radio', { name: 'Lose fat, build muscle', exact: true }).click();
        await expect(p.getByText(LINE)).toBeVisible();
        // 36 to look at, 44 to tap: a chip's ::after reaches past it, top and bottom.
        for (const r of await aim.getByRole('radio').all()) {
          const reach = await r.evaluate((el) => -2 * Number.parseFloat(getComputedStyle(el, '::after').top));
          expect(((await r.boundingBox())?.height ?? 0) + reach).toBeGreaterThanOrEqual(44);
        }
        const card = p.locator('.calccard');
        await expect(card).toContainText('because you lift while losing fat');
        await expect(card).not.toContainText('kg a week');
        // A weight aim asks weigh-ins, nothing picked (set-up audit C7).
        await p
          .getByRole('radiogroup', { name: 'How often you weigh in' })
          .getByRole('radio', { name: 'Never' })
          .click();
        await shots(p, 'setup-targets');
      },
    },
  });
  // Settings › Nutrition shows the aim (set-up audit C6); the calculator's answers weren't kept ("Keep these answers"
  // is off unless turned on, C7), so its row works them out afresh.
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  await expect(page.getByRole('button', { name: /^Weight aim/ })).toContainText('Lose fat, build muscle');
  await expect(page.getByRole('button', { name: 'Work out my targets', exact: true })).toBeVisible();
  await page.context().close();
});
