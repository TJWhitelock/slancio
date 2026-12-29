// Aims per meal (food rework PR 1, owner 22 Dec 2026): the Nutrition tab's meals show each meal's aim (the day's
// targets split 25 : 30 : 35 : 10) in place of an idea, with no shuffle and one foot line; the day's totals have a
// small aims table; "Tick meals" shows the meal and its tick only; the meal sheet is the aim, Recent and "Type what you
// had". Today is unchanged. The clock is pinned (a Wednesday at 12:30), so nothing depends on the day the run is on.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { goTab, openSettings, toTab } from './shell.ts';

/** Wednesday 16 Dec 2026, 12:30. */
const AT = new Date(2026, 11, 16, 12, 30);
type Mode = 'meal' | 'day' | 'tick';

/** Before this release: lunch saved as eating out today and tomorrow (the phone's choices), and dinner pinned as
 *  eating out every day (the plan), with yesterday's lunch logged so Recent has a meal. */
const OUT = {
  pins: [{ slot: 'dinner', id: 'out', days: [0, 1, 2, 3, 4, 5, 6] }],
  choices: JSON.stringify({ v: 4, days: { '2026-12-16': { out: ['lunch'] }, '2026-12-17': { out: ['lunch'] } } }),
  month: {
    '2026-12-15': { meals: { lunch: { id: 'own', n: 'Tuna jacket potato', kcal: 520, p: 34, done: true, own: true } } },
  },
};

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  mode: Mode,
  width = 390,
  out = false,
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  const file = JSON.parse(
    fixturePlan(AT, (c) => {
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      c.settings.track.kcal = true;
      c.settings.track.food = mode === 'tick' ? 'meals' : 'mfp';
      if (mode === 'meal') c.settings.macroBy = 'meal';
      else delete c.settings.macroBy;
      if (out)
        c.settings.mealPrefs = {
          ...c.settings.mealPrefs,
          ideas: { v: 1, quickWeekdays: false, protein: false, breakfast: 'any', pins: OUT.pins },
        } as typeof c.settings.mealPrefs;
    }),
  ) as { docs: Record<string, unknown> };
  if (out) file.docs['m-2026-12'] = { t: 1, data: OUT.month };
  await seed(page, JSON.stringify(file));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  if (out) {
    // The phone's choices, kept once the app has this account (it clears another account's on first load).
    await page.evaluate((v) => localStorage.setItem('plantracker:ideas', v), OUT.choices);
    await page.reload();
    await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate(() => localStorage.getItem('plantracker:ideas'))).toBe(OUT.choices);
  }
  await goTab(page, 'Nutrition');
  return page;
}
const meals = (p: Page) => p.getByRole('region', { name: 'Meals today' });
const rows = (p: Page) => meals(p).locator('ul.meals li.row.meal');
/** A screen for the owner, as a phone shows it: `at` (the meals) in the middle of the screen, unless a sheet is open. */
async function shot(page: Page, name: string, at = 'section[aria-labelledby="mp-h"]'): Promise<void> {
  await expect(page.locator('#toast.on')).toHaveCount(0, { timeout: 15_000 });
  if (!(await page.locator('#sheet').isVisible()))
    await page.locator(at).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/aims-${name}.png` });
}
/** Every button in `where` is 44px or more each way, and nothing is wider than the screen. */
async function tapsAndWidth(page: Page, where: string, width: number): Promise<void> {
  const small = await page.locator(where).evaluate((root) =>
    [...root.querySelectorAll('button, [role="radio"]')]
      .map((b) => b.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5))
      .map((r) => `${r.width}x${r.height}`),
  );
  expect(small).toEqual([]);
  // What reaches past the screen's edge, named, so a failure says where.
  const over = await page.evaluate(
    (w) =>
      [...document.querySelectorAll('#app *')]
        .filter((e) => e.getBoundingClientRect().right > w + 0.5 && !e.closest('.scroll'))
        .map((e) => `${e.tagName.toLowerCase()}.${e.className}`)
        .slice(0, 5),
    width,
  );
  expect(over).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

test('per meal: each meal says its aim, no idea or shuffle; the sheet has the aim, and logging still works', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'aimsa@example.com', 'meal');
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).locator('.what')).toHaveText(['Breakfast', 'Lunch', 'Snack', 'Dinner']);
  await expect(rows(page).locator('small')).toHaveText([
    'Aim 500 kcal · 30 g protein',
    'Aim 600 kcal · 36 g protein',
    'Aim 200 kcal · 12 g protein',
    'Aim 700 kcal · 42 g protein',
  ]);
  await expect(meals(page).getByRole('button', { name: /^Another idea for/ })).toHaveCount(0);
  await expect(meals(page).locator('small.foot')).toHaveText('Aims: your day’s targets split 25 : 30 : 35 : 10.');
  await tapsAndWidth(page, 'section[aria-labelledby="mp-h"]', 390);
  await shot(page, '1-per-meal');
  // The sheet: the aim, then Type what you had; no idea, no eating out, no options to edit.
  const lunch = rows(page).filter({ hasText: 'Lunch' });
  await lunch.locator('button.rowbtn').click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('Aim 600 kcal · 36 g protein');
  await expect(sheet.getByRole('button', { name: /^I had the idea/ })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: /^Eating out/ })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: /options…$/ })).toHaveCount(0);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  await shot(page, '2-meal-sheet');
  await sheet.getByRole('button', { name: 'Type what you had' }).click();
  await expect(sheet.getByRole('checkbox', { name: /^Keep it as one of my/ })).toHaveCount(0);
  await sheet.getByLabel('What you ate').fill('Bean chilli');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(lunch).toHaveClass(/\bdone\b/);
  await expect(lunch.locator('.what')).toHaveText('Bean chilli');
  await expect(rows(page).filter({ hasText: 'Dinner' }).locator('small')).toHaveText('Aim 700 kcal · 42 g protein');
  // Today is as it was: its meal rows say no aim.
  await goTab(page, 'Today');
  await expect(page.locator('ul.timeline li.row.plan', { hasText: 'Dinner' })).toBeVisible();
  await expect(page.locator('ul.timeline')).not.toContainText('Aim');
  await page.context().close();
});

test('daily total: Enter today’s totals, then a small Aim per meal table of kcal and protein', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'aimsb@example.com', 'day');
  // The hero's button enters the totals: no second row for it (readiness P5).
  await expect(page.getByRole('button', { name: 'Enter today’s totals' })).toBeVisible();
  // No meals to log, so no Meals today section (batch E: it held only an empty heading).
  await expect(meals(page)).toHaveCount(0);
  const t = page.getByRole('table', { name: 'Aim per meal' });
  await expect(t.locator('thead th')).toHaveText(['kcal', 'Protein']);
  await expect(t.locator('tbody tr')).toHaveText([
    /Breakfast\s*500\s*30 g/,
    /Lunch\s*600\s*36 g/,
    /Snack\s*200\s*12 g/,
    /Dinner\s*700\s*42 g/,
  ]);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('Aims: your day');
  // At 390 px the table fits its card: nothing to scroll.
  expect(
    await page.locator('table.aims').evaluate((t) => t.scrollWidth <= (t.parentElement as HTMLElement).clientWidth),
  ).toBe(true);
  await shot(page, '3-daily-total', 'table.aims');
  await page.context().close();
});

test('Tick meals: each meal is its name and a tick, with no aim and no idea', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'aimsc@example.com', 'tick');
  await expect(rows(page).locator('.what')).toHaveText([
    'Breakfast · not logged yet',
    'Lunch · not logged yet',
    'Snack · not logged yet',
    'Dinner · not logged yet',
  ]);
  await expect(rows(page).locator('small')).toHaveCount(0);
  await expect(page.locator('#app')).not.toContainText('Aim');
  await expect(meals(page).getByRole('button', { name: /^Another idea for/ })).toHaveCount(0);
  await rows(page).filter({ hasText: 'Lunch' }).locator('button.rowbtn').click();
  await expect(page.locator('#sheet')).not.toContainText('Aim');
  await expect(page.locator('#sheet').getByRole('button', { name: 'Type what you had' })).toBeVisible();
  await page.keyboard.press('Escape');
  await shot(page, '4-tick');
  await page.context().close();
});

test('320 px with text at 200%: the aims rows fit, the table fits its card with nothing to scroll, every tap 44 px', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'aimsd@example.com', 'meal', 320);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expect(rows(page)).toHaveCount(4);
  await tapsAndWidth(page, 'section[aria-labelledby="mp-h"]', 320);
  await shot(page, '5-narrow-per-meal');
  // Enter the day's totals (batch E: chosen in Settings › What you track): the table fits too.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await page.getByLabel('Enter the day’s totals').check();
  await toTab(page, 'Nutrition');
  await expect(page.getByRole('table', { name: 'Aim per meal' })).toBeVisible();
  // At this size each meal's name goes above its figures, so the table fits its card: nothing scrolls inside it, and
  // every meal, figure and header (Protein too) is inside the card without scrolling.
  await expect(page.locator('table.aims tbody tr')).toHaveCount(4);
  await expect(page.locator('.aimsbox .scroll, .aimsbox [tabindex]')).toHaveCount(0);
  const fit = await page.locator('.aimsbox').evaluate((box) => {
    const b = box.getBoundingClientRect(),
      t = box.querySelector('table') as HTMLTableElement,
      cells = [...t.querySelectorAll('th, td')].filter((c) => c.getBoundingClientRect().width > 0);
    return {
      scrolls: box.scrollWidth > box.clientWidth + 0.5 || t.scrollWidth > t.clientWidth + 0.5,
      out: cells.filter((c) => c.getBoundingClientRect().right > b.right + 0.5).map((c) => c.textContent),
      overflowing: cells.filter((c) => c.scrollWidth > c.clientWidth + 0.5).map((c) => c.textContent),
    };
  });
  expect(fit).toEqual({ scrolls: false, out: [], overflowing: [] });
  await expect(page.getByRole('columnheader', { name: 'Protein' })).toBeInViewport();
  await expect(page.getByRole('row', { name: /Dinner/ })).toContainText('42 g');
  await tapsAndWidth(page, 'section[aria-labelledby="ap-h"]', 320);
  await shot(page, '6-narrow-daily-total', 'table.aims');
  await page.context().close();
});

test('a meal saved or pinned as Eating out before this release: its aim, Recent and Type what you had, and both log', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'aimse@example.com', 'meal', 390, true);
  await expect(rows(page).locator('small')).toHaveText([
    'Aim 500 kcal · 30 g protein',
    'Aim 600 kcal · 36 g protein',
    'Aim 200 kcal · 12 g protein',
    'Aim 700 kcal · 42 g protein',
  ]);
  await expect(meals(page)).not.toContainText('Eating out');
  const sheet = page.locator('#sheet');
  // Lunch (saved as eating out today): one of the recent meals logs it.
  const lunch = rows(page).filter({ hasText: 'Lunch' });
  await lunch.locator('button.rowbtn').click();
  await expect(sheet).toContainText('Aim 600 kcal · 36 g protein');
  await expect(sheet.getByRole('button', { name: 'Type what you had' })).toBeVisible();
  await expect(sheet).not.toContainText(/Eating (out|in)/);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  await shot(page, '7-was-eating-out');
  await sheet.getByRole('button', { name: /^Tuna jacket potato/ }).click();
  await expect(sheet).toBeHidden();
  await expect(lunch).toHaveClass(/\bdone\b/);
  await expect(lunch.locator('.what')).toHaveText('Tuna jacket potato');
  // Dinner (pinned as eating out every day): typed.
  const dinner = rows(page).filter({ hasText: 'Dinner' });
  await dinner.locator('button.rowbtn').click();
  await expect(sheet).toContainText('Aim 700 kcal · 42 g protein');
  await expect(sheet).not.toContainText(/Eating (out|in)/);
  await sheet.getByRole('button', { name: 'Type what you had' }).click();
  await sheet.getByLabel('What you ate').fill('Bean chilli');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(dinner).toHaveClass(/\bdone\b/);
  await expect(dinner.locator('.what')).toHaveText('Bean chilli');
  // Nothing stored about eating out was taken away: tomorrow's lunch is still saved as it was.
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('plantracker:ideas') ?? '{}'));
  expect(kept.days['2026-12-17']?.out).toEqual(['lunch']);
  await page.context().close();
});
