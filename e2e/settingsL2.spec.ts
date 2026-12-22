// Phase L2 in the browser, on a touch phone: Settings grouped by area (each row with its value, each group page with
// Back to the row that opened it), the old Settings addresses, and the L1 round 2 routing fixes (a day page address
// for today opens the tab; Diet for a day to come, or a day before the plan, lands on Today; Plan week keeps its week
// in its address). Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { openSettings, toTab, here } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const title = (page: Page, t: string) => page.locator('#app h1', { hasText: t });
/** A day, `n` days from today, as the app writes days. */
const dayIn = (page: Page, n: number): Promise<string> =>
  page.evaluate((k) => {
    const d = new Date();
    d.setDate(d.getDate() + k);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, n);

test('Settings: one row per area with its value; each opens its one page, and Back returns to the row (14 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'hubrows@example.com');
  await openSettings(page);
  const app = page.locator('#app');
  const heads = await app.locator('h2.over').allInnerTexts();
  expect(heads.map((h) => h.toLowerCase())).toEqual(['Your plan', 'App', 'Your data'].map((h) => h.toLowerCase()));
  for (const name of [
    /^Exercise, Your own · 3 days · Fixtureclass Barre, 1 a week$/,
    // Tick it's done (18 Dec): the diet only, no protein.
    /^Nutrition, Vegetarian$/,
    /^Study, 1 plan$/,
    /^Your week, 5 days a week$/,
    /^Habits, /,
    /^What you track, /,
  ])
    await expect(app.getByRole('button', { name }), String(name)).toBeVisible();
  // Exercise: Your programme and Cardio and classes; Back to the hub with the focus on the row that opened it.
  await app.getByRole('button', { name: /^Exercise/ }).tap();
  await expect(title(page, 'Exercise')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#more/exercise');
  await expect(app.getByRole('button', { name: 'Your programme, Your own · 3 days' })).toBeVisible();
  // Cardio and classes: a cardio plan from there, shown on the row.
  await app.getByRole('button', { name: /^Cardio and classes/ }).tap();
  await app.getByRole('radiogroup', { name: 'Cardio sessions a week' }).getByRole('radio', { name: '3' }).tap();
  await app.getByRole('button', { name: 'Back to Exercise' }).tap();
  await expect(app.getByRole('button', { name: 'Cardio and classes, Running · Fixtureclass Barre' })).toBeVisible();
  // A second Back straight after the first is taken as a double tap (one page up only): a moment between them.
  await page.waitForTimeout(700);
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  await expect(app.getByRole('button', { name: /^Exercise/ })).toBeFocused();
  // Nutrition: every diet setting on one page (food rework, 22 Dec): the diet type, from today; the row shows it after.
  await app.getByRole('button', { name: /^Nutrition/ }).tap();
  await app.getByRole('radio', { name: 'Pescatarian' }).tap();
  // The radio shows it, and a tap on the old one puts it back: no message (toast plan Q3).
  await expect(app.getByRole('radio', { name: 'Pescatarian' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#toast.on')).toHaveCount(0);
  // No Meal suggestions switch any more, and no Diet or Meals rows: they are this page.
  await expect(app.getByRole('switch', { name: /^Meal suggestions/ })).toHaveCount(0);
  await expect(app.getByRole('button', { name: /^Diet, / })).toHaveCount(0);
  // Tick it's done (18 Dec): no protein target on Nutrition.
  await expect(app.getByRole('button', { name: /^Protein a day/ })).toHaveCount(0);
  await page.waitForTimeout(700);
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  await expect(app.getByRole('button', { name: /^Nutrition, Pescatarian/ })).toBeFocused();
  // Habits: steps opens its one-value sheet (reachable with Exercise off too).
  await app.getByRole('button', { name: /^Habits,/ }).tap();
  await app.getByRole('button', { name: /^Steps/ }).tap();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Steps a day' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(app.getByRole('button', { name: /^Steps/ })).toBeFocused();
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  // Your week: the work hours' own page from its first row.
  await app.getByRole('button', { name: /^Your week/ }).tap();
  await app.getByRole('button', { name: /^Work,/ }).tap();
  await expect(title(page, 'Work')).toBeVisible();
  await expect(app.getByRole('button', { name: /^Pattern / })).toBeVisible();
  await app.getByRole('button', { name: 'Back to Your week' }).tap();
  await expect(app.getByRole('button', { name: /^Work,/ })).toBeFocused();
  // Plan week opens from Today's top bar only (13 Dec), and Delete all my data from Export and delete only (14 Dec).
  await page.waitForTimeout(700);
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  await expect(app.getByRole('button', { name: 'Plan week' })).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'Delete all my data' })).toHaveCount(0);
  await page.context().close();
});

test('old Settings addresses still open their pages, and the new pages have addresses of their own', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'oldaddr@example.com');
  for (const [h, t] of [
    ['#more/track', 'What you track'],
    ['#more/schedule', 'Your week'],
    ['#more/workouts', 'Workouts'],
    ['#more/look', 'Habits'],
    ['#more/notify', 'Notification settings'],
    ['#more/appearance', 'Appearance'],
    ['#more/weights', 'Your programme'],
    ['#more/cardio', 'Cardio and classes'],
    ['#more/studyset', 'Plans and exams'],
    // Food rework (22 Dec): the Diet page is part of Settings › Nutrition, and so are the Meals editor and Meal
    // preferences since their pages went (PR 4).
    ['#more/diettype', 'Nutrition'],
    ['#more/meals', 'Nutrition'],
    ['#more/mealprefs', 'Nutrition'],
  ] as const) {
    // A fresh load each time, so nothing is behind the page.
    await page.goto('about:blank');
    await page.goto(`/${h}`);
    await expect(title(page, t), h).toBeVisible();
    // Opened from an address, Back goes up to the hub; Workouts and Your programme live on Exercise (14 Dec).
    const onExercise = h === '#more/workouts' || h === '#more/weights';
    await page
      .locator('#app')
      .getByRole('button', { name: onExercise ? 'Back to Exercise' : 'Back to Settings' })
      .tap();
    await expect(title(page, onExercise ? 'Health' : 'Settings'), h).toBeVisible();
  }
  await page.context().close();
});

test('day page addresses: today opens the tab; Diet to come and days before the plan land on Today; Plan week keeps its week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'daytoday@example.com');
  const t = await dayIn(page, 0);
  await page.goto(`/#exercise/day/${t}`);
  await expect(page).toHaveURL(/#exercise$/);
  await expect(here(page)).toHaveText('Exercise');
  await page.goto(`/#diet/day/${t}`);
  await expect(page).toHaveURL(/#diet$/);
  await expect(here(page)).toHaveText('Nutrition');
  // Diet for a day to come: nothing to log yet. Today opens on that day.
  const later = await dayIn(page, 2);
  await page.goto(`/#diet/day/${later}`);
  await expect(page).toHaveURL(/#today$/);
  await expect(page.getByRole('button', { name: 'Add food' })).toHaveCount(0);
  // Exercise for a day to come still opens (planned only).
  await page.goto(`/#exercise/day/${later}`);
  await expect(page.locator('#app .navbar h1')).toContainText('Exercise ·');
  // Before the plan began: Today, on today.
  for (const h of ['#diet/day/1999-01-01', '#exercise/day/1999-01-01']) {
    await page.goto(`/${h}`);
    await expect(page, h).toHaveURL(/#today$/);
    await expect(page.locator('.daynav .dayb[aria-current="true"] .sr'), h).toContainText('today');
  }
  // Plan week on next week: its address names the week, so a reload keeps it.
  await toTab(page, 'Today');
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).tap();
  const head = page.locator('.weeknav h2');
  const thisWeek = await head.innerText();
  await page.locator('.weeknav').getByRole('button', { name: 'Next week' }).tap();
  await expect(page).toHaveURL(/#today\/plan\/\d{4}-\d{2}-\d{2}$/);
  const nextWeek = await head.innerText();
  expect(nextWeek).not.toBe(thisWeek);
  await page.reload();
  await expect(head).toHaveText(nextWeek);
  await page.locator('.weeknav').getByRole('button', { name: 'Previous week' }).tap();
  await expect(page).toHaveURL(/#today\/plan$/);
  await page.context().close();
});
