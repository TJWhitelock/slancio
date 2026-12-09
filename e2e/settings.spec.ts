// Phase F, Settings and where features live: the hub's grouped rows with their values; Appearance as Theme and
// Accent, with every old saved look still showing its own colours; one value per sheet, with dates as a second step;
// programmes on Train, meal ideas and the shopping list on Eat, the week on Progress; and the old addresses.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

/** Signs in as `user` (letters only, @example.com), importing the test plan with `settings` changed when it is new. */
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  settings: Record<string, unknown> = {},
  colorScheme: 'light' | 'dark' = 'light',
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    const p = JSON.parse(fixtureProfile());
    Object.assign(p.docs.cfg.data.settings, settings);
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(p));
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const TRACK_ALL = { train: true, study: true, habits: true, food: 'meals', weight: true, kcal: true };
const title = (p: Page, name: string) => p.getByRole('heading', { level: 1, name, exact: true });
const sheet = (p: Page) => p.locator('#sheet');
const cssVar = (p: Page, n: string) =>
  p.evaluate((x) => getComputedStyle(document.documentElement).getPropertyValue(x).trim(), n);
const mode = (p: Page) => p.evaluate(() => document.documentElement.getAttribute('data-mode'));
const saved = (p: Page) =>
  p.evaluate(async () => {
    const r = await fetch('/api/docs', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    const j = (await r.json()) as { docs?: { cfg?: { data?: { settings?: Record<string, unknown> } } } };
    return j.docs?.cfg?.data?.settings ?? {};
  });

test('the hub: grouped rows with their values, Appearance, Add to Calendar and Sign out', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'settingshub@example.com');
  await page.goto('/#more');
  await expect(title(page, 'Settings')).toBeVisible();
  const app = page.locator('#app');
  // The account, then each group under its overline.
  await expect(app.locator('.acct')).toContainText('settingshub@example.com');
  for (const g of ['Your plan', 'App', 'Your data'])
    await expect(app.getByRole('heading', { level: 2, name: g, exact: true })).toBeVisible();
  // Rows say their current value, so it is read with the name.
  await expect(app.getByRole('button', { name: 'What you track, 6 of 6' })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Workouts, 3 a week' })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Meals, 100 g protein' })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Appearance, Berry · Auto' })).toBeVisible();
  await expect(app.getByRole('button', { name: /^Targets and dates, Week \d+ of 26$/ })).toBeVisible();
  // A count says what it counts (F review r1a #4).
  await expect(app.getByRole('button', { name: 'Habits, 1 habit', exact: true })).toBeVisible();
  // Each row has its icon tile, and the old four-palette picker and Match my phone are gone.
  expect(await app.locator('.rowb .itile svg').count()).toBeGreaterThanOrEqual(11);
  await expect(app.locator('.looks')).toHaveCount(0);
  await expect(app.getByText('Match my phone')).toHaveCount(0);
  // Rows are tall enough to tap.
  for (const b of await app.locator('.group .rowb').all())
    expect((await b.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  // The calendar paragraph is now a row with its detail in a sheet.
  await app.getByRole('button', { name: 'Add to Calendar' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Add to Calendar' })).toBeVisible();
  const dl = page.waitForEvent('download');
  await sheet(page).getByRole('button', { name: 'Save file', exact: true }).click();
  expect((await dl).suggestedFilename()).toBe('slancio-week.ics');
  await expect(sheet(page)).toHaveCount(0);

  // Sign out asks first.
  await app.getByRole('button', { name: 'Sign out' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Sign out' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'Sign out' })).toBeFocused();

  // Workouts still leads to the programmes, which live on Train (F review r1a #6).
  await app.getByRole('button', { name: /^Workouts/ }).click();
  await app.getByRole('button', { name: 'Programme, Your own' }).click();
  await expect(title(page, 'Pick a programme')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#gym/programme');
});

test('Appearance: Theme and Accent change the colours and are saved in the old fields', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'appearance@example.com');
  await page.goto('/#more');
  await page
    .locator('#app')
    .getByRole('button', { name: /^Appearance/ })
    .click();
  await expect(title(page, 'Appearance')).toBeVisible();
  expect(page.url()).toMatch(/#more\/appearance$/);
  const theme = page.getByRole('radiogroup', { name: 'Theme' }),
    accent = page.getByRole('radiogroup', { name: 'Accent' });
  await expect(theme.getByRole('radio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'true');
  await expect(accent.getByRole('radio', { name: 'Berry' })).toHaveAttribute('aria-checked', 'true');
  expect(await mode(page)).toBe('light');

  await theme.getByRole('radio', { name: 'Dark' }).click();
  await expect.poll(() => mode(page)).toBe('dark');
  expect(await cssVar(page, '--accent')).toBe('#f07aa6');
  await expect.poll(async () => (await saved(page)).look).toBe('night');

  await accent.getByRole('radio', { name: 'Sage' }).click();
  await expect.poll(() => cssVar(page, '--accent')).toBe('#6fcf9c');
  await expect.poll(async () => (await saved(page)).look).toBe('ocean');

  await theme.getByRole('radio', { name: 'Light' }).click();
  await expect.poll(() => cssVar(page, '--accent')).toBe('#2f6b4f');
  await expect.poll(async () => saved(page)).toMatchObject({ look: 'sage', matchPhone: false });

  // Auto follows the phone: dark when it is dark.
  await theme.getByRole('radio', { name: 'Auto' }).click();
  await expect.poll(async () => saved(page)).toMatchObject({ look: 'sage', matchPhone: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('#app').getByRole('button', { name: 'Back to Settings' }).click();
  await expect.poll(() => mode(page)).toBe('dark');
  await expect(page.locator('#app').getByRole('button', { name: 'Appearance, Sage · Auto' })).toBeVisible();
});

// Each old saved look and Match my phone: the colours on a light phone, and what Appearance shows for it.
const OLD: { user: string; look: string; match: boolean; accent: string; mode: string; shows: string }[] = [
  { user: 'oldberry', look: 'berry', match: false, accent: '#a8235a', mode: 'light', shows: 'Berry · Light' },
  { user: 'oldnight', look: 'night', match: true, accent: '#f07aa6', mode: 'dark', shows: 'Berry · Dark' },
  { user: 'oldsage', look: 'sage', match: true, accent: '#2f6b4f', mode: 'light', shows: 'Sage · Auto' },
  { user: 'oldocean', look: 'ocean', match: false, accent: '#6fcf9c', mode: 'dark', shows: 'Sage · Dark' },
];
for (const o of OLD)
  test(`an old saved look (${o.look}${o.match ? ', match my phone' : ''}) loads in its own colours`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await open(browser, baseURL, `${o.user}@example.com`, { look: o.look, matchPhone: o.match });
    await expect.poll(() => mode(page)).toBe(o.mode);
    expect(await cssVar(page, '--accent')).toBe(o.accent);
    await page.goto('/#more');
    await expect(page.locator('#app').getByRole('button', { name: `Appearance, ${o.shows}` })).toBeVisible();
    // Opening Appearance changes nothing.
    await page
      .locator('#app')
      .getByRole('button', { name: /^Appearance/ })
      .click();
    await expect(title(page, 'Appearance')).toBeVisible();
    await page.reload();
    await expect(title(page, 'Appearance')).toBeVisible();
    expect(await saved(page)).toMatchObject({ look: o.look, matchPhone: o.match });
    expect(await cssVar(page, '--accent')).toBe(o.accent);
  });

test('Targets: each row edits one value in a sheet, saved only on Save', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'onevalue@example.com');
  await page.goto('/#more/targets');
  await expect(title(page, 'Targets and dates')).toBeVisible();
  const app = page.locator('#app');
  const protein = app.getByRole('button', { name: 'Protein a day, 100 g' });
  await protein.click();
  await expect(sheet(page).getByRole('heading', { name: 'Protein a day' })).toBeVisible();
  const box = sheet(page).getByLabel('Protein a day (g)');
  await expect(box).toHaveValue('100');
  // Cancel keeps the old value.
  await box.fill('140');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(protein).toBeVisible();
  await expect(protein).toBeFocused();
  // Not a number: it says so, and nothing is saved.
  await protein.click();
  await sheet(page).getByLabel('Protein a day (g)').fill('-5');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Enter a number from 0 to 1000');
  // More than the plan can keep says so too, rather than saving a number that is cut down later.
  await sheet(page).getByLabel('Protein a day (g)').fill('5000');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Enter a number from 0 to 1000');
  await sheet(page).getByLabel('Protein a day (g)').fill('120');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'Protein a day, 120 g' })).toBeVisible();
  await expect.poll(async () => (await saved(page)).protein).toBe(120);

  // Text values too: the class's name, and it renames the classes row.
  await app.getByRole('button', { name: /^Name of your class/ }).click();
  await sheet(page).getByRole('textbox', { name: 'Name of your class' }).fill('Yoga');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(app.getByRole('button', { name: 'Yoga classes a week, 1' })).toBeVisible();

  // No subjects yet: a line says what they are for, and the subjects are a list (F review r1b #9).
  const subjects = app.getByRole('region', { name: 'Study subjects' });
  await expect(subjects.getByText(/^None yet\./)).toBeVisible();
  await expect(subjects.getByRole('list')).toBeVisible();
  // A subject is added in a sheet and removed from its row.
  await app.getByRole('button', { name: 'Add a subject' }).click();
  await sheet(page).getByRole('textbox', { name: 'Subject' }).fill('History');
  await sheet(page).getByRole('button', { name: 'Add' }).click();
  await expect(app.getByText('History', { exact: true })).toBeVisible();
  await expect(subjects.getByRole('listitem').filter({ hasText: 'History' })).toHaveCount(1);
  await expect(subjects.getByText(/^None yet\./)).toHaveCount(0);
  await app.getByRole('button', { name: 'Remove History' }).click();
  await expect(app.getByText('History', { exact: true })).toHaveCount(0);
  await expect.poll(async () => (await saved(page)).className).toBe('Yoga');
});

test('dates are a second step inside the sheet, and the plan saves on Save', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'datestep@example.com');
  await page.goto('/#more/targets');
  const app = page.locator('#app');
  // The imported plan has reached the account.
  await expect.poll(async () => (await saved(page)).start).toBeTruthy();
  const before = (await saved(page)).start as string;
  const planRow = app.getByRole('button', { name: /^Plan, From/ });
  await planRow.click();
  await expect(sheet(page).getByRole('heading', { name: 'Plan', exact: true })).toBeVisible();
  // Plan length is rows with a check, not chips.
  const lengths = sheet(page).getByRole('radiogroup', { name: 'Plan length' });
  await expect(lengths.getByRole('radio', { name: '26 weeks' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(page).locator('.chip')).toHaveCount(0);
  await lengths.getByRole('radio', { name: '12 weeks' }).click();

  // The calendar replaces the sheet's body, with a chevron back to it; no other sheet opens.
  const field = sheet(page).getByRole('button', { name: /^Plan start date/ });
  const was = await field.innerText();
  await field.click();
  await expect(sheet(page).getByRole('heading', { name: 'Plan start date' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Back to Plan' })).toBeVisible();
  await expect(sheet(page).getByRole('group', { name: /Plan start date: choose a date/ })).toBeVisible();
  // Back leaves the step and keeps the sheet (and the length picked).
  await sheet(page).getByRole('button', { name: 'Back to Plan' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Plan', exact: true })).toBeVisible();
  await expect(field).toBeFocused();
  await expect(lengths.getByRole('radio', { name: '12 weeks' })).toHaveAttribute('aria-checked', 'true');

  // Pick a day: back on the sheet with it shown, but nothing saved yet, so Cancel leaves the plan as it was.
  const rowText = (await planRow.textContent()) ?? '';
  const cal = sheet(page).locator('.cald');
  const next = cal.locator('button:not([aria-disabled])');
  await field.click();
  const pickD = await next.last().getAttribute('data-d');
  await next.last().click();
  await expect(sheet(page).getByRole('heading', { name: 'Plan', exact: true })).toBeVisible();
  await expect(field).not.toHaveText(was);
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(planRow).toHaveText(rowText);
  expect((await saved(page)).start).toBe(before);
  // Again, and Save.
  await planRow.click();
  await lengths.getByRole('radio', { name: '12 weeks' }).click();
  await field.click();
  await next.last().click();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(async () => saved(page)).toMatchObject({ start: pickD, weeks: 12 });
  await expect(app.getByRole('button', { name: /^Plan, From .* · 12 weeks$/ })).toBeVisible();

  // The exam: an optional date, cleared from the step's header.
  await app.getByRole('button', { name: 'Exam, None' }).click();
  await sheet(page).getByLabel('Exam name').fill('Finals');
  await sheet(page)
    .getByRole('button', { name: /^Exam date/ })
    .click();
  await sheet(page).locator('.cald button:not([aria-disabled])').last().click();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(app.getByRole('button', { name: /^Exam, Finals · / })).toBeVisible();
  // Cancel and Escape each throw away a changed name and date (F review r1b #2).
  const examRow = app.getByRole('button', { name: /^Exam, Finals · / }),
    examText = (await examRow.textContent()) ?? '';
  // Once the saved exam has reached the account.
  await expect.poll(async () => (await saved(page)).examName).toBe('Finals');
  const savedExam = (await saved(page)).exam;
  for (const close of ['Cancel', 'Escape'] as const) {
    await examRow.click();
    await sheet(page).getByLabel('Exam name').fill('Resits');
    await sheet(page)
      .getByRole('button', { name: /^Exam date/ })
      .click();
    await sheet(page).locator('.cald button:not([aria-disabled])').first().click();
    if (close === 'Cancel') await sheet(page).getByRole('button', { name: 'Cancel' }).click();
    else await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(examRow).toHaveText(examText);
    expect(await saved(page)).toMatchObject({ examName: 'Finals', exam: savedExam });
  }
  await expect(app.getByRole('switch', { name: 'Ease training before the exam' })).toBeVisible();
  await app.getByRole('button', { name: /^Exam, Finals/ }).click();
  await sheet(page)
    .getByRole('button', { name: /^Exam date/ })
    .click();
  await sheet(page).getByRole('button', { name: 'Clear' }).click();
  await expect(sheet(page).getByRole('button', { name: /^Exam date Not set/ })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(app.getByRole('button', { name: 'Exam, None' })).toBeVisible();
  await expect.poll(async () => (await saved(page)).exam).toBe('');
});

test('Backup and export: grouped rows, each action as before', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'backuprows@example.com');
  await page.goto('/#more/data');
  await expect(title(page, 'Backup and export')).toBeVisible();
  const app = page.locator('#app');
  let dl = page.waitForEvent('download');
  await app.getByRole('button', { name: 'Save a backup file' }).click();
  expect((await dl).suggestedFilename()).toMatch(/^slancio-backup-\d{4}-\d\d-\d\d\.json$/);
  dl = page.waitForEvent('download');
  await app.getByRole('button', { name: 'Download weigh-ins as a spreadsheet' }).click();
  expect((await dl).suggestedFilename()).toMatch(/^slancio-weigh-ins-/);
  dl = page.waitForEvent('download');
  await app.getByRole('button', { name: /^Export my profile/ }).click();
  expect((await dl).suggestedFilename()).toBe('slancio-profile.json');
  for (const [row, head] of [
    ['Copy as text', 'Your backup'],
    ['Restore a backup or import a profile', 'Restore a backup'],
    [/^Reset the plan settings/, 'Reset plan'],
    ['Delete all my data', 'Delete all data'],
  ] as const) {
    await app.getByRole('button', { name: row }).click();
    await expect(sheet(page).getByRole('heading', { name: head })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
  }
});

test('programmes live on Train, meal ideas and the shopping list on Eat, the week on Progress', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'featurehomes@example.com');
  const app = page.locator('#app');
  // Train → Programme.
  await page.click('#tabs button:has-text("Train")');
  await app.getByRole('button', { name: 'Programme, Your own' }).click();
  await expect(title(page, 'Pick a programme')).toBeVisible();
  expect(page.url()).toMatch(/#gym\/programme$/);
  await app.getByRole('button', { name: 'Back to Train' }).click();
  await expect(title(page, 'Train')).toBeVisible();
  await expect(app.getByRole('button', { name: /^Programme/ })).toBeFocused();
  // Settings → Workouts no longer sends people off to pick one.
  await page.goto('/#more/workouts');
  await expect(title(page, 'Workouts')).toBeVisible();
  await expect(app.getByRole('button', { name: 'Pick a programme' })).toHaveCount(0);
  await expect(app.getByRole('radiogroup', { name: 'Workout' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Eat → Meal ideas, Shopping list.
  await page.click('#tabs button:has-text("Eat")');
  await app.getByRole('button', { name: 'Meal ideas', exact: true }).click();
  await expect(title(page, 'Meal ideas')).toBeVisible();
  expect(page.url()).toMatch(/#food\/ideas$/);
  await app.getByRole('button', { name: 'Back to Eat' }).click();
  await app.getByRole('button', { name: /^Shopping list/ }).click();
  await expect(title(page, 'Shopping list')).toBeVisible();
  expect(page.url()).toMatch(/#food\/shopping$/);
  // A reload stays, and Back with nothing behind goes up to Eat.
  await page.reload();
  await expect(title(page, 'Shopping list')).toBeVisible();
  await app.getByRole('button', { name: 'Back to Eat' }).click();
  await expect(title(page, 'Eat')).toBeVisible();
  // Settings → Meals no longer has them.
  await page.goto('/#more/meals');
  await expect(title(page, 'Meals')).toBeVisible();
  await expect(app.getByRole('button', { name: /^Meal ideas|^Ideas for your week/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Habits are edited from Today's Habits section too; back returns there, to the same button.
  await page.click('#tabs button:has-text("Today")');
  await app.getByRole('button', { name: 'Edit habits' }).click();
  await expect(title(page, 'Habits')).toBeVisible();
  await app.getByRole('button', { name: 'Back to Today' }).click();
  await expect(app.getByRole('button', { name: 'Edit habits' })).toBeFocused();

  // Today's "Week" opens the week on Progress, first segment; a day in it opens that day on Today.
  await page.click('#tabs button:has-text("Today")');
  await app.locator('#yd-week').click();
  await expect(title(page, 'Progress')).toBeVisible();
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Progress');
  const show = app.getByRole('radiogroup', { name: 'Show' });
  await expect(show.getByRole('radio').first()).toHaveText('Week');
  await expect(show.getByRole('radio', { name: 'Week' })).toHaveAttribute('aria-checked', 'true');
  await expect(app.locator('.weeknav h2')).toBeFocused();
  await expect(app.locator('table.weekgrid')).toBeVisible();
  await show.getByRole('radio', { name: 'Trends' }).click();
  await expect(app.locator('table.weekgrid')).toHaveCount(0);
  await show.getByRole('radio', { name: 'Week' }).click();
  await app.locator('.weekgrid thead button').nth(2).click();
  await expect(title(page, 'Today')).toBeVisible();
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toBeFocused();
  // Its own address too.
  await page.goto('/#progress/week');
  await expect(app.locator('table.weekgrid')).toBeVisible();
});

test('old addresses and page keys still open the pages, in their new homes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'oldroutes@example.com');
  for (const [old, now, name, back] of [
    ['#more/programme', '#gym/programme', 'Pick a programme', 'Train'],
    ['#more/mealplan', '#food/ideas', 'Meal ideas', 'Eat'],
    ['#more/shopping', '#food/shopping', 'Shopping list', 'Eat'],
    ['#more/look', '#more/habits', 'Habits', 'Settings'],
    ['#more/data', '#more/data', 'Backup and export', 'Settings'],
  ] as const) {
    await page.goto(`/${old}`);
    await expect(title(page, name)).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.hash), old).toBe(now);
    await expect(page.locator('#app').getByRole('button', { name: `Back to ${back}` })).toBeVisible();
    // A tab's page sits over its tab: closing it shows that tab (F review r1b #5).
    if (back !== 'Settings') {
      await page.keyboard.press('Escape');
      await expect(page.locator('#tabs button[aria-current="page"]'), old).toHaveText(back);
    }
  }
  // The old link to Log body opens the Body log page on Progress (F review r1a #3).
  await page.goto('/#body');
  await expect(title(page, 'Body log')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#progress/body');
});

test('Progress is This week and Trends; body logging is a + on the weight chart and in the + button', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'logbody@example.com', { track: { ...TRACK_ALL, body: true } });
  const app = page.locator('#app');
  await page.click('#tabs button:has-text("Progress")');
  const show = app.getByRole('radiogroup', { name: 'Show' });
  expect((await show.getByRole('radio').allInnerTexts()).map((x) => x.trim())).toEqual(['Week', 'Trends']);
  // The view is in the address, so a reload stays on it (F review r1b #4).
  await show.getByRole('radio', { name: 'Trends' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#progress/trends');
  await page.reload();
  await expect(app.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Trends' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // Leaving and coming back by the tab bar, or by Settings' Done, keeps the view too (F review r2 #1).
  await page.click('#tabs button:has-text("Today")');
  await page.click('#tabs button:has-text("Progress")');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#progress/trends');
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#progress/trends');
  await page.reload();
  await expect(app.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Trends' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await show.getByRole('radio', { name: 'Week' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#progress/week');
  // A weigh-in first, so Trends has its charts.
  await page.click('#tabs button:has-text("Today")');
  await page.getByRole('button', { name: 'Add to today' }).click();
  await sheet(page)
    .getByRole('button', { name: /^Weigh-in/ })
    .click();
  await sheet(page).getByLabel('Weight in kg').fill('66.5');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // The + button has a way into the body log too.
  await page.getByRole('button', { name: 'Add to today' }).click();
  await sheet(page)
    .getByRole('button', { name: /^Body log/ })
    .click();
  await expect(title(page, 'Body log')).toBeVisible();
  await expect(app.getByRole('heading', { name: 'Measurements' })).toBeVisible();
  await app.getByRole('button', { name: 'Back to Today' }).click();
  await expect(title(page, 'Today')).toBeVisible();
  await page.click('#tabs button:has-text("Progress")');
  await show.getByRole('radio', { name: 'Trends' }).click();
  // The + on the weight chart: a weigh-in, or the whole body log.
  await app.getByRole('button', { name: 'Log body' }).first().click();
  await expect(sheet(page).getByRole('heading', { name: 'Log body' })).toBeVisible();
  await sheet(page)
    .getByRole('button', { name: /^Measurements, photos/ })
    .click();
  await expect(title(page, 'Body log')).toBeVisible();
  await expect(app.getByLabel('Waist (cm)')).toBeVisible();
});

test('Schedule and Meals: segmented day and meal, and the choices that were on the page open in sheets', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'choicesheets@example.com');
  const app = page.locator('#app');
  await page.goto('/#more/schedule');
  await expect(title(page, 'Schedule')).toBeVisible();
  const days = app.getByRole('radiogroup', { name: 'Day' });
  await expect(days).toHaveClass(/seg/);
  await days.getByRole('radio', { name: 'Wed' }).click();
  await expect(app.getByRole('heading', { name: 'Every Wednesday' })).toBeVisible();
  // The day's blocks (the add and copy rows name the day, so they are left out).
  const blocks = () => app.locator('.rows .row:has(.time)').allInnerTexts();
  const wedRows = await blocks();
  // Copying a day: a sheet with the days as rows.
  await app.getByRole('button', { name: 'Copy Wednesday to another day' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Copy Wednesday' })).toBeVisible();
  await sheet(page).getByRole('radio', { name: 'Tuesday' }).click();
  await sheet(page).getByRole('button', { name: 'Copy' }).click();
  await expect(page.locator('#toast')).toContainText('Copied');
  await days.getByRole('radio', { name: 'Tue' }).click();
  // Tuesday now has exactly Wednesday's blocks (F review r1b #6).
  await expect(app.getByRole('heading', { name: 'Every Tuesday' })).toBeVisible();
  expect(await blocks()).toEqual(wedRows);
  await expect(app.getByText('Gym session')).toBeVisible();
  await expect(app.locator('.chips')).toHaveCount(0);

  await page.goto('/#more/meals');
  const meal = app.getByRole('radiogroup', { name: 'Meal' });
  await expect(meal).toHaveClass(/seg/);
  await meal.getByRole('radio', { name: 'Lunch' }).click();
  const mon = app.getByRole('button', { name: /^Monday/ });
  await mon.click();
  await expect(sheet(page).getByRole('heading', { name: 'Monday, lunch' })).toBeVisible();
  await sheet(page).getByRole('radio', { name: 'Eating out' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'Monday, Eating out' })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Monday, Eating out' })).toBeFocused();
  await expect(app.locator('.chips')).toHaveCount(0);
});

/** Words split across lines inside `sel`: each word of each text is measured on its own and must sit on one line. */
const brokenWords = (p: Page, sel: string) =>
  p.locator(sel).evaluateAll((els) => {
    const out: string[] = [];
    for (const el of els) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const t = n.textContent ?? '';
        for (const m of t.matchAll(/\S+/g)) {
          const r = document.createRange();
          r.setStart(n, m.index ?? 0);
          r.setEnd(n, (m.index ?? 0) + m[0].length);
          // Line boxes of one word: more than one (on different heights) means it was broken mid-word.
          const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
          if (tops.size > 1) out.push(m[0]);
        }
      }
    }
    return out;
  });

test('at 320px with large text, rows never break mid-word and segmented controls still fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'narrowrows@example.com');
  await page.setViewportSize({ width: 320, height: 700 });
  const big = async (): Promise<void> => {
    await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
    // Measured once the page has finished sliding in (a pushed page starts 24px to the right).
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  };
  await page.goto('/#more');
  await big();
  await expect(title(page, 'Settings')).toBeVisible();
  // Every row's title and value (F review r1a #1: "Sche dule").
  expect(await brokenWords(page, '#app .row .what, #app .row .val')).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
  // The account card's sync line stays inside the card.
  const spill = await page
    .locator('.group.acct')
    .evaluate((c) =>
      [...c.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 0.5),
    );
  expect(spill).toBe(false);
  // Schedule's days: two rows of 44px buttons when one row no longer fits, read out in full (F review r1a #2, and
  // r2 #4: initials in one row were only 40px wide).
  await page.goto('/#more/schedule');
  await big();
  const days = page.getByRole('radiogroup', { name: 'Day' });
  await expect(days.getByRole('radio', { name: 'Wednesday' })).toHaveText('Wed', { useInnerText: true });
  for (const r of await days.getByRole('radio').all()) {
    expect(await r.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    expect((await r.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  // Meals: the four meals in two columns.
  await page.goto('/#more/meals');
  await big();
  const meal = page.getByRole('radiogroup', { name: 'Meal' });
  const boxes = await meal.getByRole('radio').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(new Set(boxes.map(Math.round)).size).toBe(2);
  for (const r of await meal.getByRole('radio').all())
    expect(await r.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  // At an ordinary size the days are the short names.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.documentElement.style.removeProperty('--fs'));
  await page.goto('/#more/schedule');
  await expect(days.getByRole('radio', { name: 'Wednesday' })).toHaveText('Wed', { useInnerText: true });
});
