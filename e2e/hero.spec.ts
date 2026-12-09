// Today's hero (Phase 13, redesigned in D): one card about the next thing to do, with its button; what is still open
// late in the day; the exam line; a single count; a neutral ring at zero; and "Start here" on day one.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile, MARK } from './fixture.ts';
import { toTab } from './shell.ts';
import { setExamDate } from './pick.ts';

/** Monday of this week at a given time. */
function monday(h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), h, m);
}

async function open(browser: Browser, baseURL: string, user: string, at?: [number, number]): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // Always a Monday (this week's), so the test plan's day is the same whatever day the tests run: on Mondays it has the
  // 12:00 reading block, gym at 18:00 and study at 19:30.
  if (at) await page.clock.setFixedTime(monday(at[0], at[1]));
  await page.goto('/');
  const welcome = page.getByText('Import a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('day one starts with "Start here" and the getting-started list, until the first tick', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayone@example.com', [12, 15]);
  const hero = page.locator('.todayhero');
  await expect(hero.getByRole('heading', { name: 'Start here' })).toBeVisible();
  await expect(hero.getByText('Tick something on your schedule')).toBeVisible();
  // Tick the first thing on the timeline; the day takes over: at 12:15 on Monday, the reading block is on now.
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText(MARK.block);
  await expect(hero.locator('.over')).toHaveText('Now · 12:00–12:30');
  await expect(hero.getByRole('button', { name: 'Mark as done' })).toBeVisible();
  await expect(hero.getByRole('heading', { name: 'Start here' })).toHaveCount(0);
  await expect(hero.getByText('Tick something on your schedule')).toHaveCount(0);
  await page.context().close();
});

test('late in the day, the top card says what is still open, one thing at a time, with a way to deal with it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'late@example.com', [12, 15]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  // An exam date, so the top card has its fullest set of lines.
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  const exam = new Date(monday(12, 0).getTime() + 40 * 864e5);
  await setExamDate(
    page,
    `${exam.getFullYear()}-${String(exam.getMonth() + 1).padStart(2, '0')}-${String(exam.getDate()).padStart(2, '0')}`,
  );
  await page.clock.setFixedTime(monday(23, 0));
  await page.reload();
  await toTab(page, 'Today');
  const hero = page.locator('.todayhero');
  await expect(hero.locator('.over')).toHaveText('Still open · 12:00');
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Fixtureblock Reading');
  await expect(hero.locator('.also')).toHaveText('Also open: Gym session, Study');
  await expect(hero.locator('.examline')).toContainText(/in \d+ days/);
  await expect(hero).not.toContainText('Nothing else is timed today');
  // It fits in under half the screen, with every line showing.
  expect((await hero.boundingBox())?.height ?? 999).toBeLessThan(844 * 0.5);
  // Mark the first as done; the next becomes the subject (the workout, under the block's name), with its own button.
  await hero.getByRole('button', { name: 'Mark as done' }).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText(MARK.workout);
  // The default block name is not repeated under the workout's own name.
  await expect(hero.locator('.hsub').first()).not.toContainText('Gym session');
  await expect(hero.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await expect(hero.getByRole('button', { name: 'Skip or change' })).toBeVisible();
  await page.context().close();
});

test('what is happening now keeps its place when something earlier is still open', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'nowopen@example.com', [12, 15]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  // 18:15 on Monday: the reading block (12:00) is still open, and the gym session (18:00) is happening now.
  await page.clock.setFixedTime(monday(18, 15));
  await page.reload();
  const hero = page.locator('.todayhero');
  await expect(hero.locator('.over')).toHaveText('Now · 18:00–19:00');
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText(MARK.workout);
  await expect(hero.getByRole('button', { name: 'Skip or change' })).toBeVisible();
  await expect(hero.locator('.also')).toHaveText('Still open: Fixtureblock Reading');
  await expect(hero.getByRole('button', { name: 'Start workout' })).toBeVisible();
  // The row the card is about is marked in the schedule.
  await expect(page.locator('ul.timeline li.row.next')).toHaveCount(1);
  // The row the card is about has the same name as the card.
  await expect(page.locator('ul.timeline li.row.next .what')).toHaveText(MARK.workout);
  await page.context().close();
});

test('day off is a row under the day, and a day off clears the top card, kindly', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayoff@example.com', [23, 0]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  // A row with the day off as its value (no single-choice chip), under the schedule and the habits.
  const rows = page.locator('.dayrows');
  await expect(rows.locator('.chip')).toHaveCount(0);
  await rows.getByRole('button', { name: 'Day off', exact: true }).click();
  await page.locator('#sheet').getByRole('radio', { name: 'Sick day' }).click();
  await page.keyboard.press('Escape');
  await expect(rows.getByRole('button', { name: 'Day off: Sick day' })).toContainText('Sick day');
  const hero = page.locator('.todayhero');
  await expect(hero.locator('.over')).toHaveText('Day off');
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Sick day');
  await expect(hero).toContainText('Nothing needs doing today');
  await expect(hero).not.toContainText('Still open');
  await expect(hero).not.toContainText(/streak|missed|behind/i);
  await page.context().close();
});

test('one count, a neutral ring at zero, and the ring explains itself on tap', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'count@example.com', [12, 15]);
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  const hero = page.locator('.todayhero');
  // The schedule's heading does not repeat the count.
  await expect(page.locator('section[aria-labelledby="yd-h"] .secth')).not.toContainText(/\d+ of \d+ done/);
  // The tracks are neutral: no pale colours before anything is done.
  const trk = hero.locator('.dayring .trk').first();
  const stroke = await trk.evaluate((el) => getComputedStyle(el).stroke);
  const line = await page.evaluate(() => {
    const i = document.createElement('i');
    i.style.color = 'var(--line)';
    document.body.append(i);
    const c = getComputedStyle(i).color;
    i.remove();
    return c;
  });
  expect(stroke).toBe(line);
  // The key is hidden until the ring is tapped.
  const ring = hero.getByRole('button', { name: /^\d+ of \d+ done today$/ });
  await expect(hero.locator('.ringkey')).toHaveCount(0);
  await ring.click();
  await expect(hero.locator('.ringkey')).toBeVisible();
  await expect(ring).toHaveAttribute('aria-expanded', 'true');
  // The key it opens is readable by screen readers, and the button says which part of the page it controls.
  const keyId = await ring.getAttribute('aria-controls');
  expect(keyId).toBeTruthy();
  await expect(page.locator(`#${keyId}`)).not.toHaveAttribute('aria-hidden', 'true');
  // It fits: the top card takes well under half the screen.
  const h = (await hero.boundingBox())?.height ?? 999;
  expect(h).toBeLessThan(844 * 0.5);
  await page.context().close();
});
