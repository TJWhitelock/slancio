// Choose what you track: switching an area off hides it everywhere; MyFitnessPal mode makes food one item; and
// set-up can make a study-only plan.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { closeSettings, toTab, toTrends, openSettings, here } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
async function withPlan(browser: Browser, baseURL: string): Promise<Page> {
  const page = await open(browser, baseURL, 'track@example.com');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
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
    await page.getByRole('button', { name: /^Next week/ }).click();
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
  // The ring of that day (today is day one here, whose ring counts the getting-started steps: L1 r1a #9).
  expect(await ringKey(page)).toEqual(['Plan', 'Nutrition', 'Move']);
  await page.getByRole('button', { name: 'Back to today' }).click();
  // A saved link to the hidden area lands on Health's other area, Nutrition (13 Dec).
  await page.goto('/#gym');
  await expect(here(page)).toHaveText('Health');
  await expect(page).toHaveURL(/#diet$/);

  await trackPage(page);
  await setSwitch(page, 'Exercise', true);
  expect(await tabNames(page)).toContain('Exercise');
  await toTab(page, 'Today');
  await nextMonday();
  expect(await ringKey(page)).toEqual(['Plan', 'Exercise', 'Nutrition', 'Move']);
  await page.context().close();
});

test('in MyFitnessPal mode, food on Today is one row for the day’s totals', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await withPlan(browser, baseURL);
  await trackPage(page);
  await page.getByLabel('MyFitnessPal totals').check();
  await toTab(page, 'Today');
  // One row for the day's totals, and no meal rows.
  const food = page.locator('ul.timeline').first();
  await expect(food.getByText('Not entered yet')).toBeVisible();
  await expect(food.getByText(/^(Breakfast|Lunch|Dinner|Snack)/)).toHaveCount(0);
  await food.getByRole('button', { name: /MyFitnessPal totals/ }).click();
  await page.locator('#sheet').getByLabel('Calories', { exact: true }).fill('1850');
  await page.locator('#sheet').getByLabel('Protein (g)').fill('95');
  await page.locator('#sheet').getByRole('button', { name: 'Save', exact: true }).click();
  // Entered totals are done: the row stays where it was, ticked, with the totals.
  await expect(food.locator('li.row.done').getByText('1850 kcal · 95 g protein')).toBeVisible();
  // Eat offers the totals in this mode, and not when meals are ticked.
  await toTab(page, 'Nutrition');
  await expect(page.getByRole('button', { name: /MyFitnessPal totals/ })).toHaveCount(1);
  await trackPage(page);
  await page.getByLabel('Tick meals').check();
  await toTab(page, 'Nutrition');
  await expect(page.getByRole('heading', { name: /^Meals/ })).toBeVisible();
  // Totals already entered for the day can still be changed or cleared after switching to meals...
  const upd = page.getByRole('button', { name: 'Update MyFitnessPal totals' });
  await expect(upd).toHaveCount(1);
  await upd.click();
  await page.locator('#sheet').getByRole('button', { name: 'Clear totals' }).click();
  // Clearing can be undone.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(upd).toHaveCount(1);
  await upd.click();
  await page.locator('#sheet').getByRole('button', { name: 'Clear totals' }).click();
  // ...and with none entered, the button is gone in tick-meals mode.
  await expect(page.getByRole('button', { name: /MyFitnessPal totals/ })).toHaveCount(0);
  await page.context().close();
});

test('set-up can make a study-only plan: no Exercise or Diet tab, and a ring with just the plan', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'setup@example.com');
  await page.click('text=Build my plan');
  await expect(page.getByRole('heading', { name: 'Your name' })).toBeVisible();
  // The step bar has one mark per step, filling the bar on one line (Phase L2: two steps, a name and the areas).
  const marks = page.locator('.stepbar span');
  const fitsOneLine = async (n: number) => {
    await expect(marks).toHaveCount(n);
    const g = await page.locator('.stepbar').evaluate((bar) => {
      const r = bar.getBoundingClientRect(),
        m = [...bar.querySelectorAll('span')].map((x) => x.getBoundingClientRect());
      return {
        tops: new Set(m.map((x) => Math.round(x.top))).size,
        gap: Math.abs((m[m.length - 1]?.right ?? 0) - r.right),
      };
    });
    expect(g.tops).toBe(1);
    expect(g.gap).toBeLessThanOrEqual(1);
  };
  await fitsOneLine(2);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your areas' })).toBeVisible();
  await fitsOneLine(2);
  await setSwitch(page, 'Exercise', false);
  await setSwitch(page, 'Nutrition', false);
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  expect(await tabNames(page)).toEqual(['Today', 'Study', 'You']);
  // Habits and weigh-ins off too (Settings: they are not areas of their own), and Study set up on its tab.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await setSwitch(page, 'Daily habits', false);
  await setSwitch(page, 'Weigh-ins', false);
  await toTab(page, 'Study');
  const study = page.getByRole('region', { name: 'Set up Study' });
  await study.getByLabel('Hours a week').fill('10');
  // Food and Exercise are off: nothing about them is asked.
  await expect(page.getByRole('heading', { name: 'Food targets' })).toHaveCount(0);
  await expect(page.getByLabel('Calories a day')).toHaveCount(0);
  await study.getByRole('button', { name: 'Done' }).click();
  await expect(study).toHaveCount(0);
  await toTab(page, 'Today');
  // A day's ring (next week's Monday: today is day one, whose ring counts the getting-started steps, L1 r1a #9).
  await page.getByRole('button', { name: /^Next week/ }).click();
  await page.locator('.daynav .dayb').first().click();
  expect(await ringKey(page)).toEqual(['Plan']);
  await page.getByRole('button', { name: 'Back to today' }).click();
  // Nothing logged yet: Progress shows a faint example of a chart and one line, not a page of empty charts; with
  // weigh-ins off, the example is a bar chart and there is no weigh-in button.
  await toTrends(page);
  await expect(page.getByRole('heading', { name: 'Nothing to chart yet' })).toBeVisible();
  await expect(page.locator('#app .sample .chart')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a weigh-in' })).toHaveCount(0);
  await page.context().close();
});
