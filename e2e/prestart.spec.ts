// Days before the plan's start date are read-only (Tom, 30 Dec), in the browser on a touch phone at 390 px, light and
// dark: Today reads "Your plan starts …" with the day's plan to read and nothing to tick, start, swipe or add; Exercise
// and Study start nothing; the start date itself is as before; a starting weight is logged from Body; and moving the
// start earlier in Settings makes the day normal again. Screenshots go to SHOTS. Made-up plan only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addD, iso, wkStart } from '../src/shared/model/dates.ts';
import { fixturePlan, MARK, seed, who } from './fixture.ts';
import { goTab, lastWeek, openSettings, toTab } from './shell.ts';

const SHOTS = process.env.O7_SHOTS ?? 'test-results/prestart';
// Last week's Wednesday at 10:00; the plan starts on this week's Monday.
const NOW = lastWeek(2, 10);
const START = addD(wkStart(iso(NOW)), 7);

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  await seed(
    page,
    fixturePlan(NOW, (c) => {
      c.settings.start = START;
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
/** A full-page shot in light, then in dark. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
}
const startsWords = (d: string): string => {
  const x = new Date(`${d}T12:00:00`);
  return `Your plan starts ${x.toLocaleDateString('en-GB', { weekday: 'short' })} ${x.getDate()} ${x.toLocaleDateString('en-GB', { month: 'short' })}`;
};

test('a day before the start: the plan to read and the line; nothing to tick, start, swipe or add; the start day as before', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'prestarta@example.com'),
    app = page.locator('#app');
  const line = startsWords(START);
  await expect(app.getByRole('heading', { name: line, exact: true })).toBeVisible();
  // The day's rows are there to read.
  const rows = app.locator('ul.timeline > li.row');
  await expect(rows.filter({ hasText: MARK.block })).toBeVisible();
  await expect(app.locator('ul.habits li.row', { hasText: 'Steps' })).toBeVisible();
  // Nothing to tick, open, type in or swipe; no add button and no hero button.
  await expect(
    app.locator('main button[aria-pressed], ul.timeline button, ul.habits button, ul.habits input'),
  ).toHaveCount(0);
  await expect(page.locator('.fab')).toHaveCount(0);
  await expect(app.getByRole('button', { name: /^(Start workout|Mark as done|Start timer)$/ })).toHaveCount(0);
  await shoot(page, 'today-before-start');
  const r = rows.filter({ hasText: MARK.block }),
    box = await r.boundingBox();
  if (!box) throw new Error('no row');
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(app.locator('.swipe, .trays button')).toHaveCount(0);
  // This day: no day off.
  await page.getByRole('button', { name: 'This day' }).click();
  await expect(page.locator('#sheet')).toContainText(line);
  await expect(page.locator('#sheet').getByRole('button', { name: /^Day off/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // Exercise and Study start nothing on it.
  await goTab(page, 'Exercise');
  await expect(app).toContainText(line);
  await expect(app.getByRole('button', { name: 'Start workout' })).toHaveCount(0);
  await goTab(page, 'Study');
  await expect(page.getByRole('button', { name: 'Log time' })).toHaveCount(0);
  await shoot(page, 'study-before-start');
  // The start date itself is as before: no line, rows to tick, the add button.
  await toTab(page, 'Today');
  // The week's arrows sit under the strip on a touch phone (a swipe moves the week): pressed as quick.spec.ts does.
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('.daynav .wk-next')?.click());
  await page.locator('.daynav .dayb').nth(0).click();
  await expect(app.getByRole('heading', { name: line })).toHaveCount(0);
  await expect(page.locator('.fab')).toBeVisible();
  await page.context().close();
});

test('moving the start earlier makes the days it takes in normal', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'prestartb@example.com'),
    app = page.locator('#app');
  await expect(app.getByRole('heading', { name: startsWords(START), exact: true })).toBeVisible();
  // A starting weight before day 1 is logged from Body (the review's decision): its box takes it, and keeps it.
  await page.goto('/#more/body');
  const box = page.getByRole('spinbutton', { name: /^Weight on .* in kg$/ });
  await box.fill('70.5');
  await box.blur();
  await expect(page.locator('#toast')).not.toContainText("can't be changed");
  await page.reload();
  await expect(page.getByRole('spinbutton', { name: /^Weight on .* in kg$/ })).toHaveValue('70.5');
  await page.goto('/#today');
  await expect(app.getByRole('heading', { name: startsWords(START), exact: true })).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await page.getByRole('button', { name: /^Plan, From/ }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: /^Plan start date\b/ }).click();
  const mon = new Date(`${wkStart(iso(NOW))}T12:00:00`);
  await page
    .getByRole('group', { name: 'Plan start date: choose a date' })
    .getByRole('button', {
      name: mon
        .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        .replace(',', ''),
    })
    .click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await toTab(page, 'Today');
  await expect(app.getByRole('heading', { name: /^Your plan starts/ })).toHaveCount(0);
  await expect(page.locator('.fab')).toBeVisible();
  const steps = app.locator('ul.habits li.row', { hasText: 'Steps' }).getByRole('button');
  await steps.click();
  await expect(steps).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});
