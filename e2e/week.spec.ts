// Phase 18, the week: a grid of the days by area with targets, planning a week as busy or away, and the Sunday review.
// Since Phase L1 the week is Week review, a page of You, and planning the week is Plan week, opened from Today's
// "Plan week" (both were on the Progress tab).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { lastWeek, toTab, toWeekReview, here, openNotices } from './shell.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number): Date {
  return lastWeek(plus, h);
}
async function open(browser: Browser, baseURL: string, user: string, at: Date): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile(day(0, 12)));
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('the week view: a grid of the days, targets, other weeks, and a day opens from it', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'week@example.com', day(2, 20)); // Wednesday evening
  await page.locator(':is(ul.timeline, ul.habits) li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
  // Week review, on You, with no day strip and no tab bar (You is drawn over the tabs). The focus starts on its title.
  await toWeekReview(page);
  // This week: named by its Monday, with no way back to it needed.
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await expect(page.getByRole('button', { name: 'Back to this week' })).toHaveCount(0);
  await expect(page.locator('#tabs')).toHaveCount(0);
  await expect(page.locator('#app .navbar h1')).toBeFocused();
  await expect(page.locator('.daynav')).toHaveCount(0);
  // Planning the week is on Plan week now, not here.
  await expect(page.getByRole('radiogroup', { name: 'Plan the week as' })).toHaveCount(0);
  const grid = page.locator('table.weekgrid');
  // A day to a row since the small fixes (11 Dec), so each day is a 44px target; the areas are across the top.
  await expect(grid.getByRole('rowheader')).toHaveCount(7);
  // Read out in full (on a phone they show as initials).
  const areas = grid.getByRole('columnheader');
  await expect(areas).toHaveCount(5);
  for (const [i, name] of ['Plan', 'Exercise', 'Nutrition', 'Move', 'Study'].entries())
    await expect(areas.nth(i)).toHaveAccessibleName(name);
  // Wednesday's row shows the tick just made, in whichever area it was.
  // (Drawn as a fill since Phase G; the count is read out.)
  await expect(grid.locator('tbody tr:nth-of-type(3) td .sr').filter({ hasText: /^1 of / })).toHaveCount(1);
  // The weekly score (14 Dec) in place of days on plan.
  await expect(page.getByRole('region', { name: 'Targets so far' })).toContainText(/\d+% of your plan|Good week/);
  // Another week, and back.
  await page.locator('.weeknav').getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator('.weeknav h2')).toContainText('Week of');
  await expect(page.locator('.weeknav').getByRole('button', { name: 'Next week' })).toBeFocused(); // focus stays put
  await page.getByRole('button', { name: 'Back to this week' }).click();
  // This week: named by its Monday, with no way back to it needed.
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await expect(page.getByRole('button', { name: 'Back to this week' })).toHaveCount(0);
  // Tapping Friday opens Friday's day, on Today.
  await grid.getByRole('button', { name: /^Fri/ }).click();
  await expect(page.locator('table.weekgrid')).toHaveCount(0);
  await expect(here(page)).toHaveText('Today');
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toContainText('Fri');
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toBeFocused();
  await page.context().close();
});

test('a week planned as busy has lighter targets, and away makes the days off', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekplan@example.com', day(0, 9));
  const targets = page.getByRole('region', { name: 'Targets so far' }),
    plan = page.getByRole('radiogroup', { name: 'Plan the week as' }),
    planWeek = async (): Promise<void> => {
      await toTab(page, 'Today');
      await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
      await expect(page.locator('#app .navbar h1')).toHaveText('Plan week');
    };
  await toWeekReview(page);
  await expect(targets).toContainText(/Workouts\s*0\s*of 3/);
  // "Plan week", by Today's schedule heading, has the choice (Phase L1: it was on Progress's week).
  await planWeek();
  expect(page.url()).toMatch(/#today\/plan$/);
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await plan.getByRole('radio', { name: 'Busy' }).click();
  await expect(page.locator('#toast')).toContainText('busy week');
  await toWeekReview(page);
  await expect(targets).toContainText(/Workouts\s*0\s*of 2/);
  await expect(targets).toContainText(/Study\s*0 min\s*of 2 h 30 min/);
  await planWeek();
  await plan.getByRole('radio', { name: 'Away' }).click();
  await toWeekReview(page);
  await expect(page.locator('table.weekgrid td.off')).toHaveCount(5 * 7); // five areas by seven days
  // Back on Today, the day is now a day off. (Escape closes Week review to You, the tab it opens from since the
  // owner's navigation, 11 Dec.)
  await page.keyboard.press('Escape');
  await toTab(page, 'Today');
  await expect(page.locator('.todayhero .over')).toHaveText('Day off');
  await expect(page.locator('.todayhero h2')).toHaveText('Holiday');
  // Undo puts the week back as it was: busy, with no days off.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.todayhero .over')).not.toHaveText('Day off');
  await toWeekReview(page);
  await expect(page.locator('table.weekgrid td.off')).toHaveCount(0);
  await planWeek();
  await expect(plan.getByRole('radio', { name: 'Busy' })).toHaveAttribute('aria-checked', 'true');
  await plan.getByRole('radio', { name: 'Normal' }).click();
  await toWeekReview(page);
  await expect(targets).toContainText(/Workouts\s*0\s*of 3/);
  await page.context().close();
});

test('on Sunday evening Today shows how the week went, with a way into next week', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'review@example.com', day(6, 18)); // Sunday, 6pm
  // In the notices row since 14 Dec, named by the week's score.
  await openNotices(page);
  const card = page.getByRole('region', { name: /of your plan|Good week/ });
  await expect(card).toContainText('Your week');
  // Phase L1: the way into next week is Plan week, for next week.
  await card.getByRole('button', { name: 'Plan next week' }).click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Plan week');
  await expect(page.locator('#app .navbar h1')).toBeFocused();
  await expect(page.locator('.weeknav h2')).toContainText('Week of');
  await expect(page.getByRole('radiogroup', { name: 'Plan the week as' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Today' }).click();
  // Today is still on today: Plan week's week is its own (L1 r1a #1).
  await expect(page.locator('.daynav').getByRole('button', { name: 'Back to today' })).toHaveCount(0);
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('#yd-h')).toBeFocused();
  await page.context().close();
});

test('on Monday it looks back at last week, once the plan has run a week', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'reviewmon@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(day(0, 9));
  await page.goto('/');
  // A plan that started last Monday.
  const prof = JSON.parse(fixtureProfile());
  const lm = day(-7, 12);
  prof.docs.cfg.data.settings.start = `${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, '0')}-${String(lm.getDate()).padStart(2, '0')}`;
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(prof));
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  await openNotices(page);
  const card = page.getByRole('region', { name: /of your plan|Good week/ });
  await expect(card).toContainText('Last week');
  await expect(card).toContainText(/\d+% of your plan|Good week · \d+%/);
  await ctx.close();
});

test('every day in Week review is a 44px target, at 390 and 320 and with large text, with nothing clipped', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weektaps@example.com', day(2, 20));
  await toWeekReview(page);
  for (const [w, fs] of [
    [390, 1],
    [320, 1],
    [320, 1.3],
  ] as const) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.evaluate((f) => document.documentElement.style.setProperty('--fs', String(f)), fs);
    const days = page.locator('table.weekgrid').getByRole('button');
    await expect(days).toHaveCount(7);
    for (const b of await days.all()) {
      const box = await b.boundingBox();
      expect(box?.width ?? 0, `${w}px, text ×${fs}`).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0, `${w}px, text ×${fs}`).toBeGreaterThanOrEqual(44);
    }
    // Nothing off the side, and no heading cut short.
    expect(await page.locator('.weekgrid-wrap').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    expect(
      await page
        .locator('.weekgrid th')
        .evaluateAll((ts) => ts.filter((t) => t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent)),
    ).toEqual([]);
  }
  // Still the same way in: a day opens on Today.
  await page.locator('table.weekgrid').getByRole('button', { name: /^Fri/ }).click();
  await expect(page.locator('.daynav .dayb[aria-current="true"]')).toContainText('Fri');
  await page.context().close();
});

test('a Busy week carries into the next in one tap, and three running ask once about a smaller plan (ranked list 18)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'busyrun@example.com', day(0, 9));
  const plan = page.getByRole('radiogroup', { name: 'Plan the week as' }),
    next = page.getByRole('button', { name: 'Busy next week too' }),
    ask = page.getByRole('group', { name: 'Three busy weeks' });
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Plan week');
  await expect(next).toHaveCount(0);
  await plan.getByRole('radio', { name: 'Busy' }).click();
  await next.click();
  await expect(page.locator('#toast')).toContainText('busy week');
  await expect(next).toHaveCount(0);
  await expect(ask).toHaveCount(0);
  // The next week is Busy, and can be carried on again.
  await page.getByRole('button', { name: /^Next week/ }).click();
  await expect(plan.getByRole('radio', { name: 'Busy' })).toHaveAttribute('aria-checked', 'true');
  await expect(ask).toHaveCount(0);
  await next.click();
  await page.getByRole('button', { name: /^Next week/ }).click();
  // The third Busy week running: asked once, never on Today.
  await expect(ask).toContainText('Would a smaller normal plan fit better?');
  expect(
    (await ask.getByRole('button', { name: 'Keep it as it is' }).boundingBox())?.height ?? 0,
  ).toBeGreaterThanOrEqual(44);
  await ask.getByRole('button', { name: 'Keep it as it is' }).click();
  await expect(ask).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Keep it as it is' }).click();
  await expect(ask).toHaveCount(0);
  await page.context().close();
});

test('the weekly check on Plan week: from Friday, "Too much" offers next week as Busy (ranked list 6)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekcheck@example.com', day(4, 12));
  await toTab(page, 'Today');
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  const check = page.getByRole('group', { name: 'How was the load this week?' });
  await expect(check).toBeVisible();
  const load = check.getByRole('radiogroup', { name: 'Load' }),
    busy = check.getByRole('button', { name: 'Plan next week as Busy' });
  await expect(busy).toHaveCount(0);
  await load.getByRole('radio', { name: 'Too much' }).click();
  await expect(load.getByRole('radio', { name: 'Too much' })).toHaveAttribute('aria-checked', 'true');
  await check.getByRole('radiogroup', { name: 'Sleep' }).getByRole('radio', { name: 'Not enough time' }).click();
  expect((await busy.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await busy.click();
  await expect(page.locator('#toast')).toContainText('busy week');
  await expect(busy).toHaveCount(0);
  // Never on Today.
  await toTab(page, 'Today');
  await expect(page.getByRole('group', { name: 'How was the load this week?' })).toHaveCount(0);
  await page.context().close();
});
