// Batch F4 (fine-comb audit, 30 Dec), in the browser on a 390 px phone, light and dark: M5, the workouts on the days
// ahead walked forward in calendar order (Tue, Wed, Thu: Full body A, B, A on Your week, Your first week and Today);
// L2, a new runner's run/walk called Run/walk with its minutes saying the walks are in them; L4, Log something else
// with Walking and Something else (named). Each test has its own made-up user; the clock is pinned to a Monday.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { aboutYou, setupFlow, toTab } from './shell.ts';
import { pickOption, pickTime } from './pick.ts';

const AT = new Date('2026-12-28T12:30:00');
// Outside test-results, which Playwright empties on every run (shots/ is ignored by git).
const SHOTS = 'shots/f4';

async function open(browser: Browser, baseURL: string | undefined, user: string, scheme: 'light' | 'dark') {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: scheme,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  await page.goto('/');
  return page;
}
const q = (page: Page): Locator => page.locator('#fl-q');
const next = (page: Page): Locator => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const days = (page: Page) => page.getByRole('group', { name: 'Days you could train', exact: true });
const chip = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();
const settle = (p: Page) => p.waitForTimeout(400);
/** Next until the page asked shows. */
async function nextTo(page: Page, text: string): Promise<void> {
  for (let i = 0; i < 6 && (await q(page).textContent()) !== text; i++) await next(page).click();
  await expect(q(page)).toHaveText(text);
}
/** Your first week's row for a weekday ("Tue"). */
const fwDay = (page: Page, d: string): Locator =>
  page.locator('li.fwday', { has: page.locator('.fwdname', { hasText: d }) });
/** Every control on show is at least 44px tall and wide. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="radio"]:visible, input:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText().catch(() => ''));
    expect.soft(Math.round(r.height), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}

for (const scheme of ['light', 'dark'] as const) {
  test(`M5 (${scheme}): Tue, Wed and Thu get Full body A, B, A on Your week, Your first week and Today`, async ({
    browser,
    baseURL,
  }) => {
    const page = await open(browser, baseURL, `daysahead${scheme[0]}@example.com`, scheme);
    // Light: Just the days (Exercise's day pages); dark: Days and times (Today's gym rows).
    const times = scheme === 'dark';
    await aboutYou(page, { areas: ['Exercise'], quick: true, planBy: times ? 'Days and times' : 'Just the days' });
    await expect(q(page)).toHaveText('What do you want to plan?');
    await page
      .getByRole('group', { name: 'What do you want to plan?' })
      .getByRole('button', { name: 'Weight training' })
      .click();
    await next(page).click();
    await expect(q(page)).toHaveText('Your training');
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'General fitness');
    await next(page).click();
    await expect(q(page)).toHaveText('Your training week');
    for (const d of ['Tuesday', 'Wednesday', 'Thursday']) await days(page).getByRole('button', { name: d }).click();
    await chip(page, 'How long', '45 min');
    if (times) await pickTime(page, 'Start time', '18:00');
    await nextTo(page, 'Your week');
    // Your week: A, B, A.
    await expect(page.locator('section.flowstep')).toContainText('Full body A · 45 min');
    const preview = await page.locator('section.flowstep').innerText();
    const order = [...preview.matchAll(/Full body ([AB]) · 45 min/g)].map((m) => m[1]);
    expect(order).toEqual(['A', 'B', 'A']);
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/m5-your-week-${scheme}.png`, fullPage: true });
    await next(page).click();
    // Days and times asks Your day (wake and bed) before Your first week (set-up times): its default answers.
    await setupFlow(page, { until: 'Your first week' });
    // Your first week: the same.
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await expect(fwDay(page, 'Tue')).toContainText('Full body A');
    await expect(fwDay(page, 'Wed')).toContainText('Full body B');
    await expect(fwDay(page, 'Thu')).toContainText('Full body A');
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/m5-first-week-${scheme}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
    // Today's coming days: Tuesday A, Wednesday B, Thursday A.
    for (const [i, w] of [
      [1, 'A'],
      [2, 'B'],
      [3, 'A'],
    ] as const) {
      await page.locator('.daynav .dayb').nth(i).click();
      if (times) {
        // Days and times: the gym row says the workout planned.
        await expect(app(page)).toContainText(`Planned: Full body ${w}`);
        await expect(app(page)).not.toContainText(`Planned: Full body ${w === 'A' ? 'B' : 'A'}`);
        if (i === 2) {
          await settle(page);
          await page.screenshot({ path: `${SHOTS}/m5-today-wed-${scheme}.png`, fullPage: true });
        }
      } else {
        // Just the days: the day's Exercise row opens its Exercise page, which says the workout planned.
        await app(page)
          .getByRole('button', { name: /^Exercise/ })
          .click();
        await expect(app(page).locator('.navbar h1')).toHaveText(/^Exercise · /);
        await expect(app(page).locator('#next-h')).toHaveText(`Full body ${w}`);
        if (i === 2) {
          await settle(page);
          await page.screenshot({ path: `${SHOTS}/m5-exercise-wed-${scheme}.png`, fullPage: true });
        }
        await page.goBack();
        await expect(page.locator('#tabs')).toBeVisible();
      }
    }
  });

  test(`L2 (${scheme}): a new runner's sessions are Run/walk, the minutes with the walks said`, async ({
    browser,
    baseURL,
  }) => {
    const page = await open(browser, baseURL, `runwalknew${scheme[0]}@example.com`, scheme);
    await aboutYou(page, { areas: ['Exercise'], quick: true, planBy: 'Days and times' });
    await expect(q(page)).toHaveText('What do you want to plan?');
    await page
      .getByRole('group', { name: 'What do you want to plan?' })
      .getByRole('button', { name: 'Cardio' })
      .click();
    await next(page).click();
    await expect(q(page)).toHaveText('Cardio');
    for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])
      await days(page).getByRole('button', { name: d }).click();
    await page
      .getByRole('group', { name: 'Cardio you like', exact: true })
      .getByRole('button', { name: 'Run' })
      .click();
    await page
      .getByRole('group', {
        name: 'How long can you run without stopping, at a pace where you could chat?',
        exact: true,
      })
      .getByRole('button', { name: 'A minute or two', exact: true })
      .click();
    const per = page.getByRole('group', { name: 'Cardio sessions a week' });
    while (Number(await per.locator('output').textContent()) < 3)
      await page.getByRole('button', { name: 'More, cardio sessions a week' }).click();
    const start = page.getByRole('button', { name: /^Cardio start time/ });
    if (await start.count()) await pickTime(page, 'Cardio start time', '07:00');
    await nextTo(page, 'Your week');
    await expect(page.locator('section.flowstep')).toContainText('Run/walk · Stage 1');
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/l2-your-week-${scheme}.png`, fullPage: true });
    await next(page).click();
    // Days and times asks Your day (wake and bed) before Your first week (set-up times): its default answers.
    await setupFlow(page, { until: 'Your first week' });
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    const fw = page.getByRole('list', { name: 'Your first week' });
    await expect(fw).toContainText('Run/walk · 32 min, walks included');
    await expect(fw).not.toContainText('Easy run');
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/l2-first-week-${scheme}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
    // Today: the first day with a session ahead says Run/walk with the stage's run and walk minutes under it.
    for (let i = 0; i < 7; i++) {
      await page.locator('.daynav .dayb').nth(i).click();
      if ((await app(page).innerText()).includes('Run/walk')) break;
    }
    await expect(app(page)).toContainText('Run/walk');
    await expect(app(page)).toContainText('Stage 1: run 1 min, walk 2 min, 8 times');
    await expect(app(page)).toContainText('07:00–07:32');
    await expect(app(page)).not.toContainText('Easy run');
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/l2-today-${scheme}.png`, fullPage: true });
    // The Cardio plan: This week by its name, the walks in the minutes.
    await toTab(page, 'Exercise');
    await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
    await expect(app(page).locator('.navbar h1')).toHaveText('Cardio plan');
    await expect(app(page)).toContainText(/This week: Run\/walk · [^.]*, walks included\./);
    await expect(app(page)).not.toContainText(/Easy run|This week: Run ·/);
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/l2-cardio-plan-${scheme}.png`, fullPage: true });
  });

  test(`L4 (${scheme}): Log something else has Walking and Something else, which keeps its name`, async ({
    browser,
    baseURL,
  }) => {
    const page = await open(browser, baseURL, `logelse${scheme[0]}@example.com`, scheme);
    await aboutYou(page, { areas: ['Exercise'], quick: true, planBy: 'Just the days' });
    await page
      .getByRole('group', { name: 'What do you want to plan?' })
      .getByRole('button', { name: 'Weight training' })
      .click();
    await next(page).click();
    await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym' }).click();
    await pickOption(page, 'Lifting so far', 'Some');
    await pickOption(page, 'Main aim', 'General fitness');
    await next(page).click();
    for (const d of ['Tuesday', 'Wednesday', 'Thursday']) await days(page).getByRole('button', { name: d }).click();
    await chip(page, 'How long', '45 min');
    await nextTo(page, 'Your week');
    await next(page).click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
    // Today's + sheet names them.
    await page.getByRole('button', { name: /^Add/ }).first().click();
    await expect(sheet(page)).toContainText('A run, swim, ride, walk, class or something else');
    await sheet(page)
      .getByRole('button', { name: /^Exercise/ })
      .click();
    const what = sheet(page).getByRole('radiogroup', { name: 'What you did' });
    await expect(what.getByRole('radio')).toHaveText([
      'Running',
      'Cycling',
      'Swimming',
      'Rowing',
      'A class',
      'Walking',
      'Something else',
    ]);
    await what.getByRole('radio', { name: 'Something else' }).tap();
    await sheet(page).getByLabel('Name', { exact: true }).fill('Five-a-side');
    await sheet(page).getByLabel('Minutes (optional)').fill('60');
    await settle(page);
    await big(sheet(page));
    await sheet(page).screenshot({ path: `${SHOTS}/l4-something-else-${scheme}.png` });
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page)).toBeHidden();
    // Today and Exercise show it by its name.
    await expect(app(page)).toContainText('Five-a-side');
    await toTab(page, 'Exercise');
    await expect(app(page)).toContainText('Five-a-side');
    // Opened again: its name is kept; a walk is logged as a walk.
    await app(page)
      .getByRole('button', { name: /Five-a-side/ })
      .first()
      .click();
    await expect(sheet(page).getByLabel('Name', { exact: true })).toHaveValue('Five-a-side');
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page)).toBeHidden();
    await app(page).getByRole('button', { name: 'Log something else' }).tap();
    await sheet(page).getByRole('radiogroup', { name: 'What you did' }).getByRole('radio', { name: 'Walking' }).tap();
    await expect(sheet(page).getByLabel('Name', { exact: true })).toHaveCount(0);
    await sheet(page).getByLabel('Minutes (optional)').fill('40');
    await settle(page);
    await sheet(page).screenshot({ path: `${SHOTS}/l4-walking-${scheme}.png` });
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(app(page)).toContainText('Walk');
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/l4-exercise-${scheme}.png`, fullPage: true });
  });
}
