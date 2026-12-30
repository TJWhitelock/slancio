// More "When" choices for a to-do (batch O6, Tom's decision 30 Dec): Just the day, Repeat… on the weekdays picked (one
// weekly block on each, deleted from one day or all of them), or On a date… for that date only. The add sheet opened
// from the schedule editor is as it was. Made-up data only.
import { mkdirSync } from 'node:fs';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { addToToday, lastWeek, openSettings, said, stripWeek, toTab } from './shell.ts';
import { pickChoice, pickDate, pickTime, spoken } from './pick.ts';

const SHOTS = 'test-results/todowhen';
const NAME = 'Fixturewhen Call';
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Wednesday of last week, the test's today (lastWeek in shell.ts: never ahead of the server). */
const WED = (h = 10): Date => lastWeek(2, h);
async function open(browser: Browser, baseURL: string, user: string, dark = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: dark ? 'dark' : 'light' });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(WED());
  await seed(page, fixturePlan(lastWeek(-14)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (p: Page) => p.locator('#sheet');
const toast = (p: Page) => p.locator('#toast');
const days = (p: Page) => sheet(p).getByRole('group', { name: 'Repeat on' });
const quick = (p: Page, name: string) => sheet(p).getByRole('button', { name, exact: true });
/** The weekdays pressed in Repeat's chips, Monday first, by name. */
const pressed = async (p: Page): Promise<string[]> =>
  days(p)
    .locator('button[aria-pressed="true"]')
    .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? ''));
/** The labels of the rows on a day of the week strip (`weeks` from today's week, `n`th day, Monday first). */
async function rowsOn(p: Page, weeks: number, n: number): Promise<string[]> {
  await p.goto('/#today');
  for (let i = 0; i < Math.abs(weeks); i++) await stripWeek(p, weeks < 0 ? -1 : 1);
  await p.locator('.daynav .dayb').nth(n).click();
  const labels = await p.locator('ul.timeline li.row .what').allInnerTexts();
  const back = p.getByRole('button', { name: 'Back to today' });
  if (await back.count()) await back.click();
  return labels;
}
/** Adds NAME from Today's add button, repeating on `tap`'s days (the chips tapped after Repeat… is chosen). */
async function addRepeat(p: Page, tap: (p: Page) => Promise<void>): Promise<void> {
  await toTab(p, 'Today');
  await addToToday(p);
  await sheet(p).getByLabel('What is it').fill(NAME);
  await pickChoice(p, 'When', 'Repeat…');
  await tap(p);
  await sheet(p).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(p)).toHaveCount(0);
}
const monWedFri = async (p: Page): Promise<void> => {
  await days(p).getByRole('button', { name: 'Monday' }).click();
  await days(p).getByRole('button', { name: 'Friday' }).click();
};

test('Repeat…: the day on screen ticked to start, quick picks, and a block on each weekday picked from today on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'whenrepeat@example.com');
  const thisMon = await rowsOn(page, 0, 0);
  await toTab(page, 'Today');
  await addToToday(page);
  // Three choices; Just the day to start.
  await sheet(page)
    .getByRole('button', { name: /^When / })
    .click();
  await expect(sheet(page).getByRole('radiogroup', { name: 'When' }).getByRole('radio')).toHaveText([
    /^Just Wed \d+ \w+$/,
    'Repeat…',
    'On a date…',
  ]);
  await expect(sheet(page).getByRole('radio', { name: /^Just / })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('radio', { name: 'Repeat…' }).click();
  // Only the day on screen is ticked; neither quick pick is.
  expect(await pressed(page)).toEqual(['Wednesday']);
  await expect(quick(page, 'Every day')).toHaveAttribute('aria-pressed', 'false');
  await expect(quick(page, 'Weekdays')).toHaveAttribute('aria-pressed', 'false');
  // 44px to tap, each chip and quick pick.
  for (const b of [
    quick(page, 'Every day'),
    quick(page, 'Weekdays'),
    ...(await days(page).getByRole('button').all()),
  ]) {
    const box = await b.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  await quick(page, 'Every day').click();
  expect(await pressed(page)).toHaveLength(7);
  await expect(quick(page, 'Every day')).toHaveAttribute('aria-pressed', 'true');
  // A quick pick that's on, tapped again: back to just the day on screen.
  await quick(page, 'Every day').click();
  expect(await pressed(page)).toEqual(['Wednesday']);
  await expect(quick(page, 'Every day')).toHaveAttribute('aria-pressed', 'false');
  await quick(page, 'Weekdays').click();
  expect(await pressed(page)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  await quick(page, 'Weekdays').click();
  expect(await pressed(page)).toEqual(['Wednesday']);
  await expect(quick(page, 'Weekdays')).toHaveAttribute('aria-pressed', 'false');
  await quick(page, 'Every day').click();
  await quick(page, 'Weekdays').click();
  expect(await pressed(page)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  await expect(quick(page, 'Every day')).toHaveAttribute('aria-pressed', 'false');
  // A timed one: Tuesday off, so Monday, Wednesday, Thursday and Friday.
  await days(page).getByRole('button', { name: 'Tuesday' }).click();
  await expect(quick(page, 'Weekdays')).toHaveAttribute('aria-pressed', 'false');
  await sheet(page).getByLabel('What is it').fill(NAME);
  await pickTime(page, 'Start', '07:15');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(said(page)).toContainText('Added');
  await expect(page.locator('ul.timeline li.row', { hasText: NAME }).locator('.at')).toHaveText('07:15');
  // Monday of this week has gone by: as it was. Thursday, Friday and next Monday have it; Tuesday doesn't.
  expect(await rowsOn(page, 0, 0)).toEqual(thisMon);
  expect(await rowsOn(page, 0, 1)).not.toContain(NAME);
  expect(await rowsOn(page, 0, 3)).toContain(NAME);
  expect(await rowsOn(page, 0, 4)).toContain(NAME);
  expect(await rowsOn(page, 1, 0)).toContain(NAME);
  expect(await rowsOn(page, 0, 5)).not.toContain(NAME);
  // Your week (Settings › Your day): on each of the four weekdays' pages, and not Tuesday's.
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Your day/ })
    .click();
  await page.getByRole('button', { name: /^Monday/ }).click();
  await expect(page.locator('#app')).toContainText(NAME);
  for (const d of ['Tue', 'Wed', 'Thu', 'Fri']) {
    await page.getByRole('radio', { name: d }).click();
    if (d === 'Tue') await expect(page.locator('#app')).not.toContainText(NAME);
    else await expect(page.locator('#app')).toContainText(NAME);
  }
  await page.context().close();
});

test('No day picked says so; Just the day adds to that day only, as before', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'whenjust@example.com');
  await toTab(page, 'Today');
  await addToToday(page);
  await sheet(page).getByLabel('What is it').fill(NAME);
  await pickChoice(page, 'When', 'Repeat…');
  await days(page).getByRole('button', { name: 'Wednesday' }).click();
  expect(await pressed(page)).toEqual([]);
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page)).toContainText('Pick at least one day');
  // Back to Just the day: the chips go, and it is added to today only.
  await pickChoice(page, 'When', /^Just /);
  await expect(days(page)).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('ul.timeline li.row', { hasText: NAME })).toHaveCount(1);
  expect(await rowsOn(page, 1, 2)).not.toContain(NAME);
  await page.context().close();
});

test('On a date…: a calendar from today on; the to-do goes on that date only', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'whendate@example.com');
  const t = WED(),
    nextMon = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 5, 12);
  await toTab(page, 'Today');
  await addToToday(page);
  await sheet(page).getByLabel('What is it').fill(NAME);
  await pickChoice(page, 'When', 'On a date…');
  const field = sheet(page).getByRole('button', { name: /^Date / });
  await expect(field).toContainText('Not set');
  // Nothing picked yet: it says so and stays open.
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page)).toContainText('Pick a date from today to a year ahead');
  // Yesterday can't be picked; today can.
  await field.click();
  const cal = page.getByRole('group', { name: 'Date: choose a date' });
  const y = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1, 12);
  if (y.getMonth() === t.getMonth())
    await expect(cal.getByRole('button', { name: spoken(iso(y)) })).toHaveAttribute('aria-disabled', 'true');
  await expect(cal.getByRole('button', { name: spoken(iso(t)) })).not.toHaveAttribute('aria-disabled', 'true');
  await sheet(page).getByRole('button', { name: 'Back to Add to your day' }).click();
  await pickDate(page, 'Date', iso(nextMon));
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(said(page)).toContainText(/^Added to Mon \d+ \w+$/);
  await expect(page.locator('ul.timeline li.row', { hasText: NAME })).toHaveCount(0);
  expect(await rowsOn(page, 1, 0)).toContain(NAME);
  expect(await rowsOn(page, 2, 0)).not.toContain(NAME);
  await page.context().close();
});

test('a repeating to-do comes off one weekday, or all its days with one Undo; from the row menu or the editor', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'whendelete@example.com');
  await addRepeat(page, monWedFri);
  const row = page.locator('ul.timeline li.row', { hasText: NAME });
  // The row's menu: Delete says the days, and offers this weekday or all of them.
  await row.getByRole('button', { name: `Options for ${NAME}` }).click();
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(sheet(page)).toContainText(
    `“${NAME}” is on Mon, Wed, Fri. To leave it out just today, skip it instead.`,
  );
  await expect(sheet(page).getByRole('button', { name: 'Delete from every Wednesday' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Delete from all its days' }).click();
  await expect(toast(page)).toContainText('Deleted');
  await expect(row).toHaveCount(0);
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(row).toHaveCount(1);
  expect(await rowsOn(page, 0, 4)).toContain(NAME);
  // Every Wednesday only: Monday and Friday keep it.
  await toTab(page, 'Today');
  await row.getByRole('button', { name: `Options for ${NAME}` }).click();
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Delete from every Wednesday' }).click();
  await expect(row).toHaveCount(0);
  expect(await rowsOn(page, 0, 4)).toContain(NAME);
  expect(await rowsOn(page, 1, 0)).toContain(NAME);
  // The block's editor (Your day › Friday): all its days too.
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Your day/ })
    .click();
  await page.getByRole('button', { name: /^Friday/ }).click();
  await page.locator('#app li.row', { hasText: NAME }).getByRole('button').first().click();
  await expect(sheet(page)).toContainText(`“${NAME}” is on Mon, Fri.`);
  await expect(sheet(page).getByRole('button', { name: 'Delete from every Friday' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Delete from all its days' }).click();
  await expect(toast(page)).toContainText('Deleted');
  await expect(page.locator('#app')).not.toContainText(NAME);
  expect(await rowsOn(page, 1, 0)).not.toContain(NAME);
  expect(await rowsOn(page, 0, 4)).not.toContain(NAME);
  // Last week's Friday (gone by) never had it.
  expect(await rowsOn(page, -1, 4)).not.toContain(NAME);
  await page.context().close();
});

test('the editor’s add sheet is as it was: no When, one weekday', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'whenfixed@example.com');
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Your day/ })
    .click();
  await page.getByRole('button', { name: /^Tuesday/ }).click();
  await page.getByRole('button', { name: 'Add a block to every Tuesday' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Add a block to every Tuesday' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^When / })).toHaveCount(0);
  await expect(days(page)).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: /^Date / })).toHaveCount(0);
  await sheet(page).getByLabel('What is it').fill(NAME);
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('#app')).toContainText(NAME);
  expect(await rowsOn(page, 1, 1)).toContain(NAME);
  expect(await rowsOn(page, 1, 2)).not.toContain(NAME);
  await page.context().close();
});

test('timed study repeating: on Plan week on each of its days', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'whenstudy@example.com');
  await toTab(page, 'Today');
  await addToToday(page);
  await sheet(page).getByLabel('What is it').fill('Fixturewhen Revise');
  await pickChoice(page, 'Type', /^Study/);
  await pickTime(page, 'Start', '06:30');
  await pickTime(page, 'End', '07:00');
  await pickChoice(page, 'When', 'Repeat…');
  await monWedFri(page);
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  const fit = page.locator('section[aria-labelledby="pw-fit"] .fitday');
  // Plan week lists today on: Wednesday to Sunday, with it on Wednesday and Friday.
  await expect(fit.nth(0)).toContainText('Fixturewhen Revise');
  await expect(fit.nth(1)).not.toContainText('Fixturewhen Revise');
  await expect(fit.nth(2)).toContainText('Fixturewhen Revise');
  await expect(fit.nth(2)).toContainText('06:30–07:00');
  await page.context().close();
});

test('screens at 390px, light and dark: Repeat’s chips, the date picker, Plan week', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  mkdirSync(SHOTS, { recursive: true });
  for (const [dark, user] of [
    [false, 'whenshotsa@example.com'],
    [true, 'whenshotsb@example.com'],
  ] as const) {
    const look = dark ? 'dark' : 'light';
    const page = await open(browser, baseURL, user, dark);
    await toTab(page, 'Today');
    await addToToday(page);
    await sheet(page).getByLabel('What is it').fill('Fixturewhen Revise');
    await pickChoice(page, 'Type', /^Study/);
    await pickTime(page, 'Start', '07:00');
    await pickTime(page, 'End', '07:30');
    await pickChoice(page, 'When', 'Repeat…');
    await monWedFri(page);
    await days(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/repeat-${look}.png` });
    await pickChoice(page, 'When', 'On a date…');
    await sheet(page)
      .getByRole('button', { name: /^Date / })
      .click();
    await expect(page.getByRole('group', { name: 'Date: choose a date' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/date-${look}.png` });
    await sheet(page).getByRole('button', { name: 'Back to Add to your day' }).click();
    // Repeat's days are kept while the sheet is open.
    await pickChoice(page, 'When', 'Repeat…');
    expect(await pressed(page)).toEqual(['Monday', 'Wednesday', 'Friday']);
    await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
    const fit = page.locator('section[aria-labelledby="pw-fit"]');
    await expect(fit).toContainText('Fixturewhen Revise');
    await page.locator('#pw-fit').evaluate((e) => e.scrollIntoView({ block: 'start' }));
    // The sheet's slide away has finished.
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}/planweek-${look}.png` });
    // Delete from its menu (the hero's "Skip or change"): this weekday or all its days.
    await toTab(page, 'Today');
    await page
      .getByRole('region', { name: 'Fixturewhen Revise' })
      .getByRole('button', { name: 'Skip or change' })
      .click();
    await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(sheet(page).getByRole('button', { name: 'Delete from all its days' })).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/delete-${look}.png` });
    await page.context().close();
  }
});
