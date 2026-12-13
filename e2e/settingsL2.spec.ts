// Phase L2 in the browser, on a touch phone: Settings grouped by area (each row with its value, each group page with
// Back to the row that opened it), the old Settings addresses, and the L1 round 2 routing fixes (a day page address
// for today opens the tab; Diet for a day to come, or a day before the plan, lands on Today; Plan week keeps its week
// in its address). Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { openSettings, toTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByText('Import a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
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

test('Settings: a group per area, rows with their values; each opens its page and Back returns to it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'hubrows@example.com');
  await openSettings(page);
  const app = page.locator('#app');
  const heads = await app.locator('h2.over').allInnerTexts();
  expect(heads.map((h) => h.toLowerCase())).toEqual(
    ['Exercise', 'Study', 'Diet', 'Planner', 'Your plan', 'App', 'Your data'].map((h) => h.toLowerCase()),
  );
  for (const name of [
    'Weight training, 3 days',
    'Cardio and classes, Fixtureclass Barre, 1 a week',
    'Steps, 8,000',
    'Plans and exams, 1 plan',
    'Diet, Vegetarian',
    // Phase L3: the work hours' pattern.
    'Work, 5 days a week',
    'Wake and bed, 07:00 – 22:30',
  ])
    await expect(app.getByRole('button', { name }), name).toBeVisible();
  // A group page: its rows, and Back to the hub with the focus on the row that opened it.
  await app.getByRole('button', { name: /^Weight training/ }).tap();
  await expect(title(page, 'Weight training')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#more/weights');
  // Phase L4: the split (none chosen: the workouts are your own) and the programme list apart.
  for (const r of ['Split, Your own', 'Programme, None', 'Workouts, 3 a week', 'Goal, Ongoing'])
    await expect(app.getByRole('button', { name: r })).toBeVisible();
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  await expect(app.getByRole('button', { name: /^Weight training/ })).toBeFocused();
  // Diet: the diet type on its page, from today; the row shows it after.
  await app.getByRole('button', { name: 'Diet, Vegetarian' }).tap();
  await app.getByRole('radio', { name: 'Pescatarian' }).tap();
  await expect(page.locator('#toast')).toContainText('Diet: Pescatarian');
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  await expect(app.getByRole('button', { name: 'Diet, Pescatarian' })).toBeFocused();
  // Meal suggestions is a switch in place.
  const ideas = app.getByRole('switch', { name: /^Meal suggestions/ });
  await expect(ideas).toHaveAttribute('aria-checked', 'true');
  await ideas.tap();
  await expect(ideas).toHaveAttribute('aria-checked', 'false');
  // Cardio and classes: a cardio plan from there, shown on the row.
  await app.getByRole('button', { name: /^Cardio and classes/ }).tap();
  await app.getByRole('radiogroup', { name: 'Cardio sessions a week' }).getByRole('radio', { name: '3' }).tap();
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  await expect(app.getByRole('button', { name: 'Cardio and classes, Running · Fixtureclass Barre' })).toBeVisible();
  // Steps opens its one-value sheet.
  await app.getByRole('button', { name: /^Steps/ }).tap();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Steps a day' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(app.getByRole('button', { name: /^Steps/ })).toBeFocused();
  // Planner's rows: Work opens the work hours' own page (Phase L3, deliberately: it opened the week's schedule), and
  // Plan week.
  await app.getByRole('button', { name: /^Work,/ }).tap();
  await expect(title(page, 'Work')).toBeVisible();
  await expect(app.getByRole('radiogroup', { name: 'Your work pattern' })).toBeVisible();
  await app.getByRole('button', { name: 'Back to Settings' }).tap();
  await expect(app.getByRole('button', { name: /^Work,/ })).toBeFocused();
  // Plan week opens from Today's top bar only (13 Dec): no row here.
  await expect(app.getByRole('button', { name: 'Plan week' })).toHaveCount(0);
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
    ['#more/meals', 'Meals'],
    ['#more/mealprefs', 'Meal preferences'],
    ['#more/targets', 'Targets and dates'],
    ['#more/goals', 'Goals'],
    ['#more/look', 'Habits'],
    ['#more/notify', 'Reminders'],
    ['#more/appearance', 'Appearance'],
    ['#more/weights', 'Weight training'],
    ['#more/cardio', 'Cardio and classes'],
    ['#more/studyset', 'Plans and exams'],
    ['#more/diettype', 'Diet'],
  ] as const) {
    // A fresh load each time, so nothing is behind the page.
    await page.goto('about:blank');
    await page.goto(`/${h}`);
    await expect(title(page, t), h).toBeVisible();
    // Opened from an address, Back goes up to the hub.
    await page.locator('#app').getByRole('button', { name: 'Back to Settings' }).tap();
    await expect(title(page, 'Settings'), h).toBeVisible();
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
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Exercise');
  await page.goto(`/#diet/day/${t}`);
  await expect(page).toHaveURL(/#diet$/);
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Diet');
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
