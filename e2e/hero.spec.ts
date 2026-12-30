// Today's hero (Phase 13, redesigned in D): one card about the next thing to do, with its button; what is still open
// late in the day; the exam line; a single count; a neutral ring at zero; and day one like any other day.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, MARK, seed } from './fixture.ts';
import { logMeal, toTab, openSettings, dayOff } from './shell.ts';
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
  await seed(page, fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}

// End-to-end review #17 (28 Dec): no "Start here" getting-started list; the top card is what's next from day one.
test('day one: the top card is what is on now, with its button and the day ring, before and after the first log', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayone@example.com', [12, 15]);
  const hero = page.locator('.todayhero');
  const asAnyDay = async (): Promise<void> => {
    // At 12:15 on Monday, the reading block is on now.
    await expect(hero.getByRole('heading', { level: 2 })).toHaveText(MARK.block);
    await expect(hero.locator('.over')).toHaveText('Now · 12:00–12:30');
    await expect(hero.getByRole('button', { name: 'Mark as done' })).toBeVisible();
    await expect(hero.getByRole('button', { name: /^\d+ of \d+ done today$/ })).toBeVisible();
    await expect(hero.getByText('Start here')).toHaveCount(0);
    await expect(hero.getByText('Tick something on your schedule')).toHaveCount(0);
    await expect(hero.getByRole('img', { name: /steps done/ })).toHaveCount(0);
    // Nor the old "Check these" notice (28 Dec), though the test plan holds the old starting point it listed. The
    // notices row shows only its first line, so it is opened to see every card behind it.
    const notices = page.locator('button.noticerow');
    if ((await notices.count()) && (await notices.getAttribute('aria-expanded')) === 'false') await notices.click();
    await expect(page.getByText('Check what was filled in for you')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Check these' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'These are right' })).toHaveCount(0);
  };
  await asAnyDay();
  await logMeal(page);
  await asAnyDay();
  // Nor is the list repeated in the notes once something is logged (the "Getting started" note went too).
  await page.getByRole('button', { name: /Notes for today/ }).click();
  // Its notes are the measurements' (progress photos went, batch F).
  await expect(page.getByText('Take your starting measurements')).toBeVisible();
  await expect(page.getByText('Take your starting photos')).toHaveCount(0);
  await expect(page.getByText('Getting started')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hide this' })).toHaveCount(0);
  await page.context().close();
});

test('late in the day, the top card says what is still open, one thing at a time, with a way to deal with it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'late@example.com', [12, 15]);
  await logMeal(page); // past day one
  // An exam date, so the top card has its fullest set of lines.
  await openSettings(page);
  // The exam is on Study's Plans and exams (Targets and dates went on 14 Dec).
  await page.getByRole('button', { name: /^Study/ }).click();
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
  // The exam line left Today on 14 Dec (Study's exam card has it): the hero is about the next thing only.
  await expect(hero.locator('.examline')).toHaveCount(0);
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
  await logMeal(page); // past day one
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

test('day off is a row in This day, and a day off clears the top card, kindly', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'dayoff@example.com', [23, 0]);
  await logMeal(page); // past day one
  // A row with the day off as its value (no single-choice chip), in This day on the top bar (14 Dec).
  await dayOff(page);
  await page.locator('#sheet').getByRole('radio', { name: 'Sick day' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'This day', exact: true }).click();
  await expect(page.locator('#sheet').getByRole('button', { name: 'Day off: Sick day' })).toContainText('Sick day');
  await page.keyboard.press('Escape');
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
  await logMeal(page); // past day one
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
