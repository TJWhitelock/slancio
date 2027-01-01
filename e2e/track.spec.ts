// Choose what you track: switching an area off hides it everywhere; MyFitnessPal mode makes food one item; and
// set-up can make a study-only plan.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { addSubject } from './pick.ts';
import { fixturePlan, seed } from './fixture.ts';
import { closeSettings, toTab, toTrends, openSettings, here, firstRun, stripWeek } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
async function withPlan(browser: Browser, baseURL: string): Promise<Page> {
  const page = await open(browser, baseURL, 'track@example.com');
  if (await seed(page, fixturePlan())) await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
/** Opens Settings → What you track. */
async function trackPage(page: Page): Promise<void> {
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await expect(page.getByRole('heading', { name: 'What you track' })).toBeVisible();
}
async function setSwitch(page: Page, name: string, on: boolean): Promise<void> {
  const sw = page.getByRole('switch', { name: new RegExp(`^${name}`) });
  if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(on));
}
/** Where you can go, in the old tabs' names: Today, the areas on (Health's segments, then Study), You. The bottom bar
 *  is Home, Health (with Exercise or Nutrition on), Study (with Study on) and You. */
const tabNames = async (page: Page): Promise<string[]> => {
  if (await page.locator('#app.v-more').count()) await closeSettings(page);
  // The You tab is always last; its initial is drawn, not part of its name.
  const bottom = (await page.locator('#tabs button').allInnerTexts()).map((t) => t.split('\n').pop()?.trim() ?? '');
  const areas: string[] = [];
  if (bottom.includes('Health')) {
    await page.locator('#tabs button.t-health').click();
    const segs = page.getByRole('tablist', { name: 'Health' }).getByRole('tab');
    // One of the two on: no segments, and Health is that area.
    if (await segs.count()) areas.push(...(await segs.allInnerTexts()).map((t) => t.trim()));
    else areas.push({ '#exercise': 'Exercise', '#diet': 'Nutrition' }[new URL(page.url()).hash] ?? '?');
  }
  if (bottom.includes('Study')) areas.push('Study');
  expect(bottom).toEqual([
    'Home',
    ...(bottom.includes('Health') ? ['Health'] : []),
    ...(bottom.includes('Study') ? ['Study'] : []),
    'You',
  ]);
  return ['Today', ...areas, 'You'];
};
/** The ring's parts, from its key (which opens when the ring is tapped). */
async function ringKey(page: Page): Promise<string[]> {
  const ring = page.locator('.todayhero .ringbtn');
  if ((await ring.getAttribute('aria-expanded')) !== 'true') await ring.click();
  return page.locator('ul.ringkey li b').allInnerTexts();
}

test('switching Exercise off hides the Exercise tab, the workout and its part of the ring; on brings them back', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await withPlan(browser, baseURL);
  await trackPage(page);
  await setSwitch(page, 'Exercise', true);
  await page.getByLabel('Tick meals').check();
  expect(await tabNames(page)).toContain('Exercise');
  await toTab(page, 'Today');
  // Next week's Monday has a gym block in the starter plan. (A switch applies from today: days gone by keep the plan
  // they had, so a day to come is the one to look at.)
  const nextMonday = async (): Promise<void> => {
    await stripWeek(page, 1);
    await page.locator('.daynav .dayb').first().click();
  };
  await nextMonday();
  await expect(page.locator('ul.timeline li.row.gym')).toHaveCount(1);

  await trackPage(page);
  await setSwitch(page, 'Exercise', false);
  expect(await tabNames(page)).toEqual(['Today', 'Nutrition', 'Study', 'You']);
  // The tabs left share the whole bar, with no gap where Exercise was.
  const edges = await page.locator('#tabs button').evaluateAll((b) => {
    const r = b.map((x) => x.getBoundingClientRect()),
      bar = ((b[0] as HTMLElement).parentElement as HTMLElement).getBoundingClientRect();
    return {
      right: Math.round((r[r.length - 1]?.right ?? 0) - bar.right),
      spread: Math.round(Math.max(...r.map((x) => x.width)) - Math.min(...r.map((x) => x.width))),
    };
  });
  expect(Math.abs(edges.right)).toBeLessThanOrEqual(1);
  expect(edges.spread).toBeLessThanOrEqual(1);
  await toTab(page, 'Today');
  await nextMonday();
  await expect(page.locator('ul.timeline li.row.gym')).toHaveCount(0);
  // The ring of that day.
  expect(await ringKey(page)).toEqual(['Plan', 'Nutrition', 'Habits']);
  await page.getByRole('button', { name: 'Back to today' }).click();
  // A saved link to the hidden area lands on Health's other area, Nutrition (13 Dec).
  await page.goto('/#exercise');
  await expect(here(page)).toHaveText('Health');
  await expect(page).toHaveURL(/#diet$/);

  await trackPage(page);
  await setSwitch(page, 'Exercise', true);
  expect(await tabNames(page)).toContain('Exercise');
  await toTab(page, 'Today');
  await nextMonday();
  expect(await ringKey(page)).toEqual(['Plan', 'Exercise', 'Nutrition', 'Habits']);
  await page.context().close();
});

test('in MyFitnessPal mode, food on Today is one row for the day’s totals', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await withPlan(browser, baseURL);
  await trackPage(page);
  await page.getByLabel('Enter the day’s totals').check();
  await toTab(page, 'Today');
  // One row for the day's totals, and no meal rows.
  const food = page.locator('ul.timeline').first();
  await expect(food.getByText('Not entered yet')).toBeVisible();
  await expect(food.getByText(/^(Breakfast|Lunch|Dinner|Snack)/)).toHaveCount(0);
  await food.getByRole('button', { name: /The day’s totals/ }).click();
  await page.locator('#sheet').getByLabel('Calories', { exact: true }).fill('1850');
  await page.locator('#sheet').getByLabel('Protein (g)').fill('95');
  await page.locator('#sheet').getByRole('button', { name: 'Save', exact: true }).click();
  // Entered totals are done: the row stays where it was, ticked, with the totals.
  await expect(food.locator('li.row.done').getByText('1,850 kcal · 95 g protein')).toBeVisible();
  // Eat offers the totals in this mode, and not when meals are ticked.
  await toTab(page, 'Nutrition');
  await expect(page.getByRole('button', { name: 'Change today’s totals', exact: true })).toHaveCount(1);
  await trackPage(page);
  await page.getByLabel('Tick meals').check();
  await toTab(page, 'Nutrition');
  await expect(page.getByRole('heading', { name: /^Meals/ })).toBeVisible();
  // Tick meals shows no macros (18 Dec), so no totals either, even ones entered earlier that day.
  await expect(page.getByRole('button', { name: /today’s totals/i })).toHaveCount(0);
  await page.context().close();
});

test('set-up can make a study-only plan: no Exercise or Diet tab, and a ring with the plan (and Habits, the weight tracked)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'setup@example.com');
  // One screen (14 Dec): only Study ticked; the set-up flow then asks about Study alone (first run phase 1).
  await firstRun(page, { areas: ['Study'], flow: 'stay', quick: true });
  await expect(page.locator('#fl-h')).toHaveText('Study');
  // Food and Exercise are off: nothing about them is asked. Your day came first (set-up audit C2) and stays, so Study
  // can be dropped, with Undo (C1), as Study could beside Your week before.
  await expect(page.getByRole('radiogroup', { name: 'A daily goal for calories and protein' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Don’t plan Study' })).toHaveCount(1);
  await addSubject(page, 'Course A', 'Week', 10, 0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // The slim first run (23 Dec): no Habits step; Your first week, then Start.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  expect(await tabNames(page)).toEqual(['Today', 'Study', 'You']);
  // Habits and weigh-ins off too (Settings: they are not areas of their own).
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await setSwitch(page, 'Habits', false);
  // Weigh-ins are one row that opens their page (readiness R12): Never leaves no weigh-in days.
  await page.getByRole('button', { name: /^Weigh-ins/ }).click();
  await page.getByRole('radiogroup', { name: 'How often you weigh in' }).getByRole('radio', { name: 'Never' }).click();
  await toTab(page, 'Today');
  // A day's ring (next week's Monday).
  await stripWeek(page, 1);
  await page.locator('.daynav .dayb').first().click();
  // Your day was asked first (set-up audit C2), so the study has its place that day and the ring counts it. (No 0 of 0
  // ring when there is nothing to count, persona round 2 item 10: unit-tested in test/screens/track.test.ts.)
  await expect(page.locator('.todayhero .ringbtn')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to today' }).click();
  // Nothing logged yet: Progress shows empty axes (readiness P12) and one line, not a page of empty charts; with
  // weigh-ins off there is no weigh-in button.
  await toTrends(page);
  await expect(page.getByRole('heading', { name: 'Nothing to chart yet' })).toBeVisible();
  await expect(page.locator('#app .sample .chart')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a weigh-in' })).toHaveCount(0);
  await page.context().close();
});
