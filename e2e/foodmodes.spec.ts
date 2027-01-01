// How food is tracked (batch E, 29 Dec; review #22, #25, #28): set-up asks one of four with nothing picked; "Just show
// my targets" shows the day's aims with nothing to log (Tom's case); "Enter the day's totals" has one button for them
// (his partner's case); "Meal by meal" says Add food; the Food page has no "Anything else"; Settings' rows say how food
// is tracked and what is on. At 390 px, dark, with screenshots of each screen. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { logFood } from './pick.ts';
import { aboutYou, goTab, openSettings, setupFlow, toTab } from './shell.ts';

const SHOTS = 'test-results/foodmodes';
type Mode = 'aims' | 'day' | 'meal' | 'meals';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  return ctx.newPage();
}
/** A plan of 125 g protein and 3,250 kcal a day, food tracked as `mode`. */
async function open(browser: Browser, baseURL: string, user: string, mode: Mode): Promise<Page> {
  const page = await phone(browser, baseURL, user);
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.protein = 125;
      c.settings.kcal = 3250;
      c.settings.diet = 'any';
      c.settings.track.kcal = true;
      c.settings.track.food = mode === 'day' || mode === 'meal' ? 'mfp' : mode;
      if (mode === 'meal') c.settings.macroBy = 'meal';
      else delete c.settings.macroBy;
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const hero = (page: Page) => page.locator('#app .eathero');
async function plusSheet(page: Page): Promise<string[]> {
  await toTab(page, 'Today');
  await page.getByRole('button', { name: 'Add to today' }).click();
  const rows = page.locator('#sheet .list button');
  await expect(rows.first()).toBeVisible();
  return rows.allInnerTexts();
}

test('set-up asks how you track food, nothing picked; Just show my targets then shows the aims', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'foodsetupa@example.com');
  await page.goto('/');
  await aboutYou(page, { areas: ['Nutrition'], quick: true });
  await setupFlow(page, { until: 'food-what' });
  const log = page.getByRole('group', { name: 'How you’ll log food', exact: true });
  await expect(log.getByRole('button')).toHaveText([
    /^Just show my targets\s*Your daily aims, with nothing to log\.$/,
    /^Tick meals\s*Tick each meal when you’ve had it\.$/,
    /^Enter the day’s totals\s*Calories and protein once a day, from any tracker\.$/,
    /^Meal by meal\s*Add what you eat at each meal\.$/,
  ]);
  await expect(log.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(page.getByText('the daily goal for calories and protein is asked next')).toBeVisible();
  // Each choice is 44px or more to tap.
  for (const b of await log.getByRole('button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await log.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/1-setup-question.png`, fullPage: true });
  // Next without a choice says what is missing.
  await page.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'No limits', exact: true }).click();
  await page.getByRole('group', { name: 'Allergies' }).getByRole('button', { name: 'None', exact: true }).click();
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
  await expect(page.locator('section.flowstep')).toContainText('Choose how you’ll log food');
  await logFood(page, 'Just show my targets');
  await expect(log.getByRole('button', { pressed: true })).toHaveText(/^Just show my targets/);
  // Meals a day (set-up audit M15): asked, nothing picked.
  await page.getByRole('radiogroup', { name: 'Meals a day' }).getByRole('radio', { name: '4', exact: true }).click();
  // Next here, so the rest of set-up never answers this page again with its default (a second tap there could land
  // outside the choice's guard on a slow server, and pick Enter the day's totals).
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
  await expect(page.locator('section.flowstep[data-page="food-what"]')).toHaveCount(0);
  await setupFlow(page);
  await expect(page.locator('#tabs')).toBeVisible();
  // Today: the protein aim, with no "0 /" and no bar.
  const tile = page.locator('#app dl.figs .s-eat');
  await expect(tile).toHaveText(/^Protein aim\s*\d+\s*g$/);
  await expect(tile.locator('i')).toHaveCount(0);
  // The Nutrition card: the aims as text, no button.
  await goTab(page, 'Nutrition');
  await expect(hero(page)).toContainText(/^Your aims today\s*Aim for about \d+ g protein · [\d,]+ kcal$/);
  await expect(hero(page).getByRole('button')).toHaveCount(0);
  await page.context().close();
});

test('Just show my targets: the aims card, Today’s tile, and nothing that asks to log food', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodaimsa@example.com', 'aims');
  const tile = page.locator('#app dl.figs .s-eat');
  await expect(tile).toHaveText(/^Protein aim\s*125\s*g$/);
  await expect(tile.locator('i')).toHaveCount(0);
  // No meals on the day.
  await expect(page.locator('ul.timeline').getByText(/^(Breakfast|Lunch|Dinner|Snack)/)).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/2-today-tile-targets.png` });
  await goTab(page, 'Nutrition');
  await expect(hero(page)).toContainText('Aim for about 125 g protein · 3,250 kcal');
  await expect(hero(page)).not.toContainText(/\b0 of\b/);
  await expect(hero(page).locator('.herobar')).toHaveCount(0);
  await expect(hero(page).getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Aim per meal' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Meals/ })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/3-nutrition-targets.png` });
  // Calories hidden: no kcal.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await page.getByRole('switch', { name: 'Show calories' }).click();
  await toTab(page, 'Nutrition');
  await expect(hero(page)).toContainText(/Aim for about 125 g protein$/);
  // The + sheet has no Food row.
  const rows = await plusSheet(page);
  expect(rows.some((r) => r.startsWith('Food'))).toBe(false);
  await page.screenshot({ path: `${SHOTS}/4-plus-sheet-targets.png` });
  await page.context().close();
});

test('Enter the day’s totals: one button for them, and the + sheet opens them', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodtotalsa@example.com', 'day');
  await goTab(page, 'Nutrition');
  await expect(hero(page)).toContainText('0 of 125 g');
  await expect(hero(page).getByRole('button')).toHaveText(['Enter today’s totals']);
  await expect(page.getByRole('button', { name: 'Add food', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: 'How you log today' })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/5-nutrition-totals.png` });
  const rows = await plusSheet(page);
  expect(rows.find((r) => r.startsWith('Food'))).toMatch(/The day’s totals/);
  await page.locator('#sheet').getByRole('button', { name: /^Food/ }).click();
  await expect(page.locator('#sheet').getByLabel('Protein (g)')).toBeVisible();
  await page.context().close();
});

test('Meal by meal: Add food and the meals, with no “Anything else”', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodmeala@example.com', 'meal');
  await goTab(page, 'Nutrition');
  await expect(hero(page).getByRole('button')).toHaveText(['Add food']);
  await expect(page.getByRole('heading', { name: 'Meals today' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Anything else' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^\+\d+ g protein$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add a snack, drink or meal out' })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/6-nutrition-meal-by-meal.png` });
  // Added with no meal, it shows with the meals, with Remove.
  await hero(page).getByRole('button', { name: 'Add food' }).click();
  await page.locator('#sheet').getByLabel('What was it').fill('Latte');
  await page.locator('#sheet').getByLabel('Protein (g)').fill('8');
  await page.locator('#sheet').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Meals today' }).getByRole('button', { name: 'Remove Latte' }),
  ).toBeVisible();
  await expect(hero(page)).toContainText('8 of 125 g');
  // The + sheet adds food too.
  const rows = await plusSheet(page);
  expect(rows.find((r) => r.startsWith('Food'))).toMatch(/A snack, drink or meal out/);
  await page.context().close();
});

test('Tick meals: the Food page without “Anything else”', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodticka@example.com', 'meals');
  await goTab(page, 'Nutrition');
  await expect(hero(page)).toContainText(/\d of \d meals/);
  await expect(page.getByRole('heading', { name: 'Anything else' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add a snack, drink or meal out' })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/7-nutrition-tick-meals.png` });
  await page.context().close();
});

// Fine comb 30 Dec, M2: today's meal on Today opens its sheet there (no jump to Nutrition), and Had it ticks it in one
// tap, with no name to type. It counts on Nutrition's meals at once.
test('Tick meals: today’s meal opens on Today, and Had it ticks it in one tap', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodtickb@example.com', 'meals');
  await toTab(page, 'Today');
  // Once ticked, the time it was had comes first ("10:56 Breakfast, Logged").
  const row = page.locator('#app ul.timeline').getByRole('button', { name: /\bBreakfast\b/ });
  await row.click();
  const s = page.locator('#sheet');
  const had = s.getByRole('button', { name: 'Had it', exact: true });
  await expect(had).toBeVisible();
  expect((await had.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(page.locator('#tabs button', { hasText: 'Home' })).toHaveAttribute('aria-current', 'page');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/12-tick-meals-sheet-dark.png` });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/12-tick-meals-sheet-light.png` });
  await had.click();
  await expect(s).toBeHidden();
  await expect(row).toContainText('Logged');
  // Once the sheet has finished closing.
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/13-tick-meals-ticked-light.png` });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/13-tick-meals-ticked-dark.png` });
  // Open again: Had it, a way to say what it was, and Not had after all.
  await row.click();
  await expect(s).toContainText('Had it');
  await expect(s.getByRole('button', { name: 'Say what you had' })).toBeVisible();
  await expect(s.getByRole('button', { name: 'Not had after all' })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/14-tick-meals-had-sheet-dark.png` });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/14-tick-meals-had-sheet-light.png` });
  await page.keyboard.press('Escape');
  await expect(s).toBeHidden();
  await goTab(page, 'Nutrition');
  await expect(hero(page)).toContainText(/1 of \d meals/);
  await page.screenshot({ path: `${SHOTS}/15-tick-meals-nutrition-light.png` });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/15-tick-meals-nutrition-dark.png` });
  await page.context().close();
});

test('Settings: the four choices, and the rows say how food is tracked and what is on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'foodrowsa@example.com', 'meals');
  await openSettings(page);
  const app = page.locator('#app');
  await expect(app.getByRole('button', { name: /^Nutrition, No limits · tick meals$/ })).toBeVisible();
  await expect(app.getByRole('button', { name: /^What you track, Workouts, food, study, habits/ })).toBeVisible();
  await app.getByRole('button', { name: /^What you track/ }).click();
  const food = app.getByRole('group', { name: 'Food' });
  await expect(food.getByRole('radio')).toHaveCount(4);
  await expect(app.getByLabel('Tick meals')).toBeChecked();
  await app.getByLabel('Just show my targets').check();
  await expect(app.getByRole('switch', { name: 'Show calories' })).toBeVisible();
  await food.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/8-settings-track-food.png` });
  await app.getByRole('button', { name: 'Back to Settings' }).click();
  await expect(
    app.getByRole('button', { name: /^Nutrition, No limits · targets only · 125 g protein$/ }),
  ).toBeVisible();
  // Once the page has finished sliding back.
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}/9-settings-rows.png` });
  // Meal by meal from here: macros, meal by meal, said on the row.
  await app.getByRole('button', { name: /^What you track/ }).click();
  await app.getByLabel('Meal by meal').check();
  await app.getByRole('button', { name: 'Back to Settings' }).click();
  await expect(
    app.getByRole('button', { name: /^Nutrition, No limits · meal by meal · 125 g protein$/ }),
  ).toBeVisible();
  await page.context().close();
});

test('320 px with text at 200%: the set-up question and the aims card fit, nothing sideways, 44 px taps', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const big = async (page: Page): Promise<void> => {
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--fs', '1.35');
      document.documentElement.style.fontSize = '200%';
    });
  };
  const sideways = (page: Page): Promise<number> =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' });
  await ctx.addCookies([{ name: 'testuser', value: 'foodnarrowa@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await aboutYou(page, { areas: ['Nutrition'], quick: true });
  await setupFlow(page, { until: 'food-what' });
  await big(page);
  const log = page.getByRole('group', { name: 'How you’ll log food', exact: true });
  await log.scrollIntoViewIfNeeded();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  for (const b of await log.getByRole('button').all()) {
    const r = await b.boundingBox();
    expect(r?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((r?.x ?? 0) + (r?.width ?? 0)).toBeLessThanOrEqual(320.5);
  }
  await page.screenshot({ path: `${SHOTS}/10-setup-question-320-200.png` });
  await ctx.close();
  // The aims card and Today's tile, seeded.
  const p2 = await phone(browser, baseURL, 'foodnarrowb@example.com');
  await p2.setViewportSize({ width: 320, height: 640 });
  await seed(
    p2,
    fixturePlan(undefined, (c) => {
      c.settings.protein = 125;
      c.settings.kcal = 3250;
      c.settings.track.kcal = true;
      c.settings.track.food = 'aims';
    }),
  );
  await p2.goto('/');
  await expect(p2.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await big(p2);
  await expect(p2.locator('#app dl.figs .s-eat')).toHaveText(/^Protein aim\s*125\s*g$/);
  expect(await sideways(p2)).toBeLessThanOrEqual(0);
  await goTab(p2, 'Nutrition');
  await expect(hero(p2)).toContainText('Aim for about 125 g protein · 3,250 kcal');
  expect(await sideways(p2)).toBeLessThanOrEqual(0);
  await p2.screenshot({ path: `${SHOTS}/11-nutrition-targets-320-200.png` });
  await p2.context().close();
});
