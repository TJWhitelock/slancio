// Phase F, Settings and where features live: the hub's grouped rows with their values; Appearance as Theme and
// Accent, with every old saved look still showing its own colours; one value per sheet, with dates as a second step;
// programmes on Exercise, meal ideas and the shopping list on Diet, the week on You (Phase L1); and the old addresses.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { openYou, toTrends, goTab, here } from './shell.ts';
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
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    const p = JSON.parse(fixtureProfile());
    // Festive mode off, so the colours checked here are the ones chosen whatever the month (advent.spec covers it).
    Object.assign(p.docs.cfg.data.settings, { festive: false }, settings);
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

test('the hub: grouped rows with their values, Appearance, Add to Calendar and Sign out', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'settingshub@example.com');
  await page.goto('/#more');
  await expect(title(page, 'Settings')).toBeVisible();
  const app = page.locator('#app');
  // Each group under its overline. (The account moved to the top of You in Phase L1.)
  await expect(app.locator('.acct')).toHaveCount(0);
  // One row per area (14 Dec), then the app and your data.
  for (const g of ['Your plan', 'App', 'Your data'])
    await expect(app.getByRole('heading', { level: 2, name: g, exact: true })).toBeVisible();
  // Rows say their current value, so it is read with the name.
  await expect(app.getByRole('button', { name: 'What you track, 4 of 4 areas' })).toBeVisible();
  await expect(app.getByRole('button', { name: /^Exercise, Your own · 3 days/ })).toBeVisible();
  // Tick it's done (18 Dec): the diet only, no protein.
  await expect(app.getByRole('button', { name: /^Nutrition, Vegetarian$/ })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Appearance, Berry · Auto' })).toBeVisible();
  // No Targets and dates or Goals pages (their values are on each area's page).
  await expect(app.getByRole('button', { name: /^(Targets and dates|Goals)/ })).toHaveCount(0);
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

  // Exercise leads to Your programme, which lives on Exercise (F r1a #6; one page since 14 Dec).
  await app.getByRole('button', { name: /^Exercise/ }).click();
  await app.getByRole('button', { name: /^Your programme, Your own/ }).click();
  await expect(title(page, 'Your programme')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#exercise/programme');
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
    accent = page.getByRole('radiogroup', { name: 'Colour' });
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

// Colours (owner, 15 Dec): six presets and more colours, no picker. A choice repaints at once, keeps the theme and
// stays after a reload; the day ring's colours never follow it.
test('Colour: a preset and a more colour repaint the app, keep the theme, and stay after a reload', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'colours@example.com');
  await page.goto('/#more/appearance');
  // One grid (owner, 15 Dec): the presets first, then the rest.
  const colour = page.getByRole('radiogroup', { name: 'Colour', exact: true }),
    more = colour;
  const names = await colour.getByRole('radio').allInnerTexts();
  expect(names.slice(0, 6)).toEqual(['Berry', 'Sage', 'Blue', 'Violet', 'Rose', 'Graphite']);
  expect(names.length).toBeGreaterThanOrEqual(18);
  await expect(page.getByRole('radiogroup', { name: 'More colours' })).toHaveCount(0);
  const before = await cssVar(page, '--accent'),
    ring = await cssVar(page, '--plan');
  await colour.getByRole('radio', { name: 'Blue' }).click();
  await expect(colour.getByRole('radio', { name: 'Blue' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => cssVar(page, '--accent')).not.toBe(before);
  expect(await cssVar(page, '--plan')).toBe(ring);
  await expect.poll(async () => saved(page)).toMatchObject({ look: 'berry', tint: 'blue' });

  // Another colour: one tap, and the preset is no longer ticked.
  await more.getByRole('radio', { name: 'Teal' }).click();
  await expect(more.getByRole('radio', { name: 'Teal' })).toHaveAttribute('aria-checked', 'true');
  await expect(colour.getByRole('radio', { name: 'Blue' })).toHaveAttribute('aria-checked', 'false');
  await expect.poll(async () => (await saved(page)).tint).toBe('h195');
  const teal = await cssVar(page, '--accent');
  await expect(page.locator('#sheet')).toHaveCount(0);

  // Dark keeps it, and so does a reload.
  await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' }).click();
  await expect.poll(() => mode(page)).toBe('dark');
  await expect.poll(async () => saved(page)).toMatchObject({ look: 'night', tint: 'h195' });
  await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Light' }).click();
  await page.reload();
  await expect.poll(() => cssVar(page, '--accent')).toBe(teal);
  await page.goto('/#more');
  await expect(page.locator('#app').getByRole('button', { name: 'Appearance, Teal · Light' })).toBeVisible();
  await page.context().close();
});

test('Colour at 320px in dark: every swatch is 44px or more to tap and nothing spills over', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'coloursnarrow@example.com', {}, 'dark');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/#more/appearance');
  const radios = page.locator('[role="radiogroup"].swgrid [role="radio"]');
  expect(await radios.count()).toBeGreaterThanOrEqual(18);
  // Measured once the page has finished sliding in: mid-slide it sits a few pixels to the right (release #74).
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  for (let i = 0; i < (await radios.count()); i++) {
    const b = await radios.nth(i).boundingBox();
    expect(Math.round(b?.height ?? 0), `swatch ${i}`).toBeGreaterThanOrEqual(44);
    expect(Math.round(b?.width ?? 0), `swatch ${i}`).toBeGreaterThanOrEqual(44);
    expect((b?.x ?? 0) + (b?.width ?? 0), `swatch ${i}`).toBeLessThanOrEqual(320);
  }
  await page.context().close();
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
  // Track macros (18 Dec): the protein target is theirs.
  const page = await open(browser, baseURL, 'onevalue@example.com', { track: { ...TRACK_ALL, food: 'mfp' } });
  // Each target is on its area's page (14 Dec): protein on Nutrition, the class on Cardio and classes, subjects on
  // Plans and exams.
  await page.goto('/#more/nutrition');
  await expect(title(page, 'Nutrition')).toBeVisible();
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
  await page.goto('/#more/cardio');
  await app.getByRole('button', { name: /^Name of your class/ }).click();
  await sheet(page).getByRole('textbox', { name: 'Name of your class' }).fill('Yoga');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(app.getByRole('button', { name: 'Yoga classes a week, 1' })).toBeVisible();

  // No subjects yet: a line says what they are for, and the subjects are a list (F review r1b #9).
  await page.goto('/#more/studyset');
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
  // The plan's start is on What you track (14 Dec).
  await page.goto('/#more/track');
  const app = page.locator('#app');
  // The imported plan has reached the account.
  await expect.poll(async () => (await saved(page)).start).toBeTruthy();
  const before = (await saved(page)).start as string;
  const planRow = app.getByRole('button', { name: /^Plan, From/ });
  await planRow.click();
  await expect(sheet(page).getByRole('heading', { name: 'Plan', exact: true })).toBeVisible();
  // How long training runs is in Goals now (Phase K): the sheet has the start date and a line saying so.
  await expect(sheet(page).getByRole('radiogroup', { name: 'Plan length' })).toHaveCount(0);
  // It says what the start date does, and how long training runs is a tap away (K-int r1a #6; on Your programme
  // since 14 Dec).
  await expect(sheet(page)).toContainText("Days before it don't count towards your targets.");
  await expect(sheet(page).getByRole('button', { name: 'How long training runs: Your programme' })).toBeVisible();
  await expect(sheet(page).locator('.chip')).toHaveCount(0);

  // The calendar replaces the sheet's body, with a chevron back to it; no other sheet opens.
  const field = sheet(page).getByRole('button', { name: /^Plan start date/ });
  const was = await field.innerText();
  await field.click();
  await expect(sheet(page).getByRole('heading', { name: 'Plan start date' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Back to Plan' })).toBeVisible();
  await expect(sheet(page).getByRole('group', { name: /Plan start date: choose a date/ })).toBeVisible();
  // Back leaves the step and keeps the sheet.
  await sheet(page).getByRole('button', { name: 'Back to Plan' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Plan', exact: true })).toBeVisible();
  await expect(field).toBeFocused();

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
  await field.click();
  await next.last().click();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(async () => saved(page)).toMatchObject({ start: pickD, weeks: 26 });
  await expect(app.getByRole('button', { name: /^Plan, From [^·]+$/ })).toBeVisible();

  // The exam: an optional date, cleared from the step's header (on Study's Plans and exams since 14 Dec).
  await page.goto('/#more/studyset');
  await app
    .getByRole('button', { name: /^Add an exam/ })
    .first()
    .click();
  await sheet(page).getByLabel('Exam name').fill('Finals');
  await sheet(page)
    .getByRole('button', { name: /^Exam date/ })
    .click();
  await sheet(page).locator('.cald button:not([aria-disabled])').last().click();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(app.getByRole('button', { name: /^Exam Finals, / })).toBeVisible();
  // Cancel and Escape each throw away a changed name and date (F review r1b #2).
  const examRow = app.getByRole('button', { name: /^Exam Finals, / }),
    examText = (await examRow.textContent()) ?? '';
  // Once the saved exam has reached the account. Phase L5: the exam is the study plan's own (its name there; the old
  // single exam fields only follow its date).
  const examOf = async (): Promise<unknown> =>
    ((await saved(page)).studyPlans as { exams: { name: string }[] }[] | undefined)?.[0]?.exams[0]?.name;
  await expect.poll(examOf).toBe('Finals');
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
    expect(await saved(page)).toMatchObject({ exam: savedExam });
    expect(await examOf()).toBe('Finals');
  }
  await expect(app.getByRole('switch', { name: 'Ease training before the exam' })).toBeVisible();
  await examRow.click();
  await sheet(page)
    .getByRole('button', { name: /^Exam date/ })
    .click();
  await sheet(page).getByRole('button', { name: 'Clear' }).click();
  await expect(sheet(page).getByRole('button', { name: /^Exam date Not set/ })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await saved(page)).exam).toBe('');
  // The Plan sheet's way to how long training runs opens Your programme.
  await page.goto('/#more/track');
  await planRow.click();
  await sheet(page).getByRole('button', { name: 'How long training runs: Your programme' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Your programme' })).toBeVisible();
});

test('Backup and export: grouped rows, each action as before', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'backuprows@example.com');
  await page.goto('/#more/data');
  await expect(title(page, 'Backup, export and delete')).toBeVisible();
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

test('programmes live on Exercise, meal ideas and the shopping list on Diet, the week on Today and You', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'featurehomes@example.com');
  const app = page.locator('#app');
  // Train → Programme.
  await goTab(page, 'Exercise');
  // The tab's last row opens Your programme (14 Dec), with Change programme on it.
  await app.getByRole('button', { name: 'Your programme, Your own · 3 days' }).click();
  await expect(title(page, 'Your programme')).toBeVisible();
  expect(page.url()).toMatch(/#exercise\/programme$/);
  await app.getByRole('button', { name: 'Back to Exercise' }).click();
  await expect(title(page, 'Health')).toBeVisible();
  await expect(here(page)).toHaveText('Exercise');
  await expect(app.getByRole('button', { name: /^Your programme/ })).toBeFocused();
  // Settings → Workouts no longer sends people off to pick one.
  await page.goto('/#more/workouts');
  await expect(title(page, 'Workouts')).toBeVisible();
  await expect(app.getByRole('button', { name: 'Pick a programme' })).toHaveCount(0);
  await expect(app.getByRole('radiogroup', { name: 'Workout' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Eat → Meal ideas, Shopping list.
  await goTab(page, 'Nutrition');
  await page.locator('#app .topbar').getByRole('button', { name: 'Meal ideas', exact: true }).click();
  await expect(title(page, 'Meal ideas')).toBeVisible();
  expect(page.url()).toMatch(/#diet\/ideas$/);
  await app.getByRole('button', { name: 'Back to Nutrition' }).click();
  await page.locator('#app .topbar').getByRole('button', { name: 'Shopping list' }).click();
  await expect(title(page, 'Shopping list')).toBeVisible();
  expect(page.url()).toMatch(/#diet\/shopping$/);
  // A reload stays, and Back with nothing behind goes up to Eat.
  await page.reload();
  await expect(title(page, 'Shopping list')).toBeVisible();
  await app.getByRole('button', { name: 'Back to Nutrition' }).click();
  await expect(title(page, 'Health')).toBeVisible();
  await expect(here(page)).toHaveText('Nutrition');
  // Settings → Meals no longer has them.
  await page.goto('/#more/meals');
  await expect(title(page, 'Meals')).toBeVisible();
  await expect(app.getByRole('button', { name: /^Meal ideas|^Ideas for your week/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Habits are edited from Today's Habits section too; back returns there, to the same button.
  await goTab(page, 'Today');
  await app.getByRole('button', { name: 'Edit habits' }).click();
  await expect(title(page, 'Habits')).toBeVisible();
  await app.getByRole('button', { name: 'Back to Today' }).click();
  await expect(app.getByRole('button', { name: 'Edit habits' })).toBeFocused();

  // Today's "Plan week" opens Plan week (Phase L1), at its own address; Back goes to Today.
  await goTab(page, 'Today');
  await app.locator('.topbar').getByRole('button', { name: 'Plan week' }).click();
  await expect(title(page, 'Plan week')).toBeVisible();
  expect(page.url()).toMatch(/#today\/plan$/);
  await expect(app.getByRole('radiogroup', { name: 'Plan the week as' })).toBeVisible();
  await app.getByRole('button', { name: 'Back to Today' }).click();
  await expect(app.locator('.topbar').getByRole('button', { name: 'Plan week' })).toBeFocused();
  // The week itself is Week review, on You; a day in it opens that day on Today.
  await openYou(page);
  await app.getByRole('button', { name: /^Week review/ }).click();
  await expect(title(page, 'Week review')).toBeVisible();
  await expect(app.locator('table.weekgrid')).toBeVisible();
  await app.locator('.weekgrid tbody th button').nth(2).click(); // a day to a row since the small fixes (11 Dec)
  await expect(page.getByRole('heading', { level: 1, name: /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/ })).toBeVisible();
  await expect(here(page)).toHaveText('Today');
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toBeFocused();
  // Its own address too, and the old one.
  await page.goto('/#you/week');
  await expect(app.locator('table.weekgrid')).toBeVisible();
  await page.goto('/#progress/week');
  await expect(title(page, 'Week review')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#you/week');
});

test('old addresses and page keys still open the pages, in their new homes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'oldroutes@example.com');
  for (const [old, now, name, back] of [
    ['#more/programme', '#exercise/programme', 'Your programme', 'Exercise'],
    ['#more/mealplan', '#diet/ideas', 'Meal ideas', 'Nutrition'],
    ['#more/shopping', '#diet/shopping', 'Shopping list', 'Nutrition'],
    ['#gym/programme', '#exercise/programme', 'Your programme', 'Exercise'],
    ['#food/shopping', '#diet/shopping', 'Shopping list', 'Nutrition'],
    ['#more/look', '#more/habits', 'Habits', 'Settings'],
    ['#more/data', '#more/data', 'Backup, export and delete', 'Settings'],
  ] as const) {
    await page.goto(`/${old}`);
    await expect(title(page, name)).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.hash), old).toBe(now);
    await expect(page.locator('#app').getByRole('button', { name: `Back to ${back}` })).toBeVisible();
    // A tab's page sits over its tab: closing it shows that tab (F review r1b #5).
    if (back !== 'Settings') {
      await page.keyboard.press('Escape');
      await expect(here(page), old).toHaveText(back);
    }
  }
  // The old links to Log body open the Body log page, on You since Phase L1 (F review r1a #3).
  for (const h of ['#body', '#progress/body']) {
    await page.goto(`/${h}`);
    await expect(title(page, 'Body log')).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#you/body');
    await expect(page.locator('#app').getByRole('button', { name: 'Back to You' })).toBeVisible();
  }
});

test('You has Week review and Trends; body logging is a + on the weight chart and in the + button', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'logbody@example.com', { track: { ...TRACK_ALL, body: true } });
  const app = page.locator('#app');
  // Phase L1: the Progress tab went; its two views are pages of You, each at its own address, so a reload stays.
  await expect(page.locator('#tabs button', { hasText: 'Progress' })).toHaveCount(0);
  await toTrends(page);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#you/trends');
  await page.reload();
  await expect(title(page, 'Trends')).toBeVisible();
  // Back with nothing behind (a reload) goes up to You: a tab since the owner's navigation (11 Dec), with the tab bar.
  await app.getByRole('button', { name: 'Back to You' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#you');
  await expect(here(page)).toContainText('You');
  await page.goto('/#progress/trends');
  await expect(title(page, 'Trends')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#you/trends');
  await page.keyboard.press('Escape');
  // A weigh-in first, so Trends has its charts.
  await goTab(page, 'Today');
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
  await expect(page.getByRole('heading', { level: 1, name: /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/ })).toBeVisible();
  await expect(here(page)).toHaveText('Today');
  await toTrends(page);
  // The + on the weight chart: a weigh-in, or the whole body log.
  await app.getByRole('button', { name: 'Log body' }).first().click();
  await expect(sheet(page).getByRole('heading', { name: 'Log body' })).toBeVisible();
  await sheet(page)
    .getByRole('button', { name: /^Measurements, photos/ })
    .click();
  await expect(title(page, 'Body log')).toBeVisible();
  await expect(app.getByLabel('Waist (cm)')).toBeVisible();
});

test('Your week and Meals: a day opens its editor (segmented days), copying is a sheet, and Meals leads to the preferences', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'choicesheets@example.com');
  const app = page.locator('#app');
  await page.goto('/#more/schedule');
  await expect(title(page, 'Your week')).toBeVisible();
  await app.getByRole('button', { name: /^Wednesday/ }).click();
  await expect(title(page, 'Edit a day')).toBeVisible();
  const days = app.getByRole('radiogroup', { name: 'Day' });
  await expect(days).toHaveClass(/seg/);
  await expect(app.getByRole('heading', { name: 'Every Wednesday' })).toBeVisible();
  // The day's blocks (the add and copy rows name the day, so they are left out).
  const blocks = () => app.locator('.rows .row:has(.time)').allInnerTexts();
  const wedRows = await blocks();
  // Copying a day: a sheet with the days to tick.
  await app.getByRole('button', { name: 'Copy to other days…' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Copy Wednesday' })).toBeVisible();
  await sheet(page).getByLabel('Tuesday').check();
  await sheet(page).getByRole('button', { name: 'Copy', exact: true }).click();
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
  // No meal for each weekday any more: pinned favourites, in the preferences, replace it (Phase I).
  await expect(app.getByRole('button', { name: /^Monday/ })).toHaveCount(0);
  await app.getByRole('button', { name: /^Meal preferences/ }).click();
  await expect(title(page, 'Meal preferences')).toBeVisible();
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
  // The account's sync line stays inside its row (on You since Phase L1; the You tab's profile row since 11 Dec).
  await page.goto('/#you');
  await big();
  await expect(page.locator('.youprof')).toContainText('narrowrows@example.com');
  const spill = await page
    .locator('.youprof')
    .evaluate((c) =>
      [...c.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 0.5),
    );
  expect(spill).toBe(false);
  // Schedule's days: two rows of 44px buttons when one row no longer fits, read out in full (F review r1a #2, and
  // r2 #4: initials in one row were only 40px wide).
  await page.goto('/#more/weekday');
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
  await page.goto('/#more/weekday');
  await expect(days.getByRole('radio', { name: 'Wednesday' })).toHaveText('Wed', { useInnerText: true });
});
