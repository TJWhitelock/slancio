// Choose what you track: switching an area off hides it everywhere; MyFitnessPal mode makes food one item; and
// set-up can make a study-only plan.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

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
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^What you track/ }).click();
  await expect(page.getByRole('heading', { name: 'What you track' })).toBeVisible();
}
async function setSwitch(page: Page, name: string, on: boolean): Promise<void> {
  const sw = page.getByRole('switch', { name: new RegExp(`^${name}`) });
  if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(on));
}
const tabNames = (page: Page) => page.locator('#tabs button').allInnerTexts();
/** The ring's parts, from its key (which opens when the ring is tapped). */
async function ringKey(page: Page): Promise<string[]> {
  const ring = page.locator('.todayhero .ringbtn');
  if ((await ring.getAttribute('aria-expanded')) !== 'true') await ring.click();
  return page.locator('ul.ringkey li b').allInnerTexts();
}

test('switching training off hides the Train tab, the workout and its part of the ring; on brings them back', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await withPlan(browser, baseURL);
  await trackPage(page);
  await setSwitch(page, 'Training', true);
  await page.getByLabel('Tick meals').check();
  expect(await tabNames(page)).toContain('Train');
  await page.click('#tabs button:has-text("Today")');
  // Monday of this week has a gym block in the starter plan.
  await page.locator('.daynav .dayb').first().click();
  await expect(page.getByRole('button', { name: /^More for Gym session/ })).toHaveCount(1);

  await trackPage(page);
  await setSwitch(page, 'Training', false);
  expect(await tabNames(page)).toEqual(['Today', 'Study', 'Eat', 'Progress']);
  // The four tabs left share the whole bar, with no gap where Train was.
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
  await page.click('#tabs button:has-text("Today")');
  await page.locator('.daynav .dayb').first().click();
  await expect(page.getByRole('button', { name: /^More for Gym session/ })).toHaveCount(0);
  await page.click('#tabs button:has-text("Today")');
  expect(await ringKey(page)).toEqual(['Plan', 'Eat', 'Move']);
  // A saved link to the hidden tab lands on Today.
  await page.goto('/#gym');
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  await expect(page).toHaveURL(/#today$/);

  await trackPage(page);
  await setSwitch(page, 'Training', true);
  expect(await tabNames(page)).toContain('Train');
  await page.click('#tabs button:has-text("Today")');
  expect(await ringKey(page)).toEqual(['Plan', 'Train', 'Eat', 'Move']);
  await page.context().close();
});

test('in MyFitnessPal mode, food on Today is one row for the day’s totals', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await withPlan(browser, baseURL);
  await trackPage(page);
  await page.getByLabel('MyFitnessPal totals').check();
  await page.click('#tabs button:has-text("Today")');
  // One row for the day's totals, and no meal rows.
  const food = page.locator('ul.timeline').first();
  await expect(food.getByText('Not entered yet')).toBeVisible();
  await expect(food.getByText(/^(Breakfast|Lunch|Dinner|Snack)/)).toHaveCount(0);
  await food.getByRole('button', { name: /MyFitnessPal totals/ }).click();
  await page.locator('#sheet').getByLabel('Calories', { exact: true }).fill('1850');
  await page.locator('#sheet').getByLabel('Protein (g)').fill('95');
  await page.locator('#sheet').getByRole('button', { name: 'Save totals' }).click();
  // Entered totals are done, so the row folds away with the other done things.
  await page.getByRole('button', { name: /^Show done/ }).click();
  await expect(page.getByRole('list', { name: 'Done' }).getByText(/Entered: 1850 kcal, 95 g protein/)).toBeVisible();
  // Eat offers the totals in this mode, and not when meals are ticked.
  await page.click('#tabs button:has-text("Eat")');
  await expect(page.getByRole('button', { name: /MyFitnessPal totals/ })).toHaveCount(1);
  await trackPage(page);
  await page.getByLabel('Tick meals').check();
  await page.click('#tabs button:has-text("Eat")');
  await expect(page.getByRole('heading', { name: /^Your plan/ })).toBeVisible();
  // Totals already entered for the day can still be changed or cleared after switching to meals...
  const upd = page.getByRole('button', { name: 'Update MyFitnessPal totals' });
  await expect(upd).toHaveCount(1);
  await upd.click();
  await page.locator('#sheet').getByRole('button', { name: 'Clear totals' }).click();
  // ...and with none entered, the button is gone in tick-meals mode.
  await expect(page.getByRole('button', { name: /MyFitnessPal totals/ })).toHaveCount(0);
  await page.context().close();
});

test('set-up can make a study-only plan: no Train or Eat tab, and a ring with just the plan', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'setup@example.com');
  await page.click('text=Build my plan');
  await expect(page.getByRole('heading', { name: 'What do you want to track?' })).toBeVisible();
  // The step bar has one mark per step, filling the bar on one line.
  const marks = page.locator('.strip.steps span');
  const fitsOneLine = async (n: number) => {
    await expect(marks).toHaveCount(n);
    const g = await page.locator('.strip.steps').evaluate((bar) => {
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
  // Four steps whatever is switched on or off, filling the bar on one line.
  await fitsOneLine(4);
  await setSwitch(page, 'Training', false);
  await setSwitch(page, 'Daily habits', false);
  await page.getByLabel('Don’t track food').check();
  await setSwitch(page, 'Weigh-ins', false);
  await fitsOneLine(4);
  const next = page.getByRole('button', { name: 'Next' });
  await next.click(); // to Your week
  await expect(page.getByRole('heading', { level: 1, name: 'Your week' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your study' })).toBeVisible();
  // Training is left out of the week while it is off, and comes back when it is switched on again.
  await expect(page.getByRole('heading', { name: 'Training' })).toHaveCount(0);
  const back = page.getByRole('button', { name: 'Back' });
  await back.click();
  await setSwitch(page, 'Training', true);
  await next.click();
  await expect(page.getByRole('heading', { name: 'Training' })).toBeVisible();
  await back.click();
  await setSwitch(page, 'Training', false);
  await next.click();
  await expect(page.getByRole('heading', { name: 'Training' })).toHaveCount(0);
  // The same for study.
  await back.click();
  await setSwitch(page, 'Study', false);
  await next.click();
  await expect(page.getByRole('heading', { name: 'Your study' })).toHaveCount(0);
  await back.click();
  await setSwitch(page, 'Study', true);
  await next.click();
  await page.getByLabel('Study hours a week').fill('10');
  await next.click();
  await expect(page.getByRole('heading', { name: 'Your goal' })).toBeVisible();
  // Food and habits are off: the goal is all this step asks.
  await expect(page.getByRole('heading', { name: 'Food targets' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^(Daily habits|Weigh-ins)$/ })).toHaveCount(0);
  await expect(page.getByLabel('Calories a day')).toHaveCount(0);
  await next.click();
  await expect(page.getByRole('heading', { name: 'Check your plan' })).toBeVisible();
  await expect(page.getByText(/weights sessions/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  expect(await tabNames(page)).toEqual(['Today', 'Study', 'Progress']);
  expect(await ringKey(page)).toEqual(['Plan']);
  // Nothing logged yet: Progress says what will appear, not a page of empty charts.
  await page.click('#tabs button:has-text("Progress")');
  await expect(page.getByRole('heading', { name: 'Your progress starts here' })).toBeVisible();
  await expect(page.getByText(/study hours against your target/)).toBeVisible();
  await expect(page.getByText(/your lifts going up/)).toHaveCount(0);
  await page.context().close();
});
