// G5 (31 Dec): weights and cardio have their own days. Your training week asks "Days you could lift", the Cardio page
// "Days you could do cardio" (just above the sessions a week, once a run is ticked), both blank; Your week merges them,
// with a Swap only where both days can take what they get. Then a week where cardio must share a weights day: an easy
// session, said in a note, and said again on Exercise that day and on the Cardio plan, never on Today (31 Dec). On a
// 390 px phone in light and dark; the pictures go to shots/g5, which Playwright leaves alone. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { pickChip } from './pick.ts';
import { aboutYou, DEFAULTS, goTab, openSettings, setupFlow, stepTo, tapDays } from './shell.ts';

const SHOTS = 'shots/g5';
const RUN_Q = 'How long can you run without stopping, at a pace where you could chat?';
const q = (page: Page) => page.locator('#fl-q');
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
async function phone(
  browser: Browser,
  baseURL: string,
  user: string,
  scheme: 'light' | 'dark',
  at?: Date,
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: scheme,
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  if (at) await page.clock.setFixedTime(at);
  await page.goto('/');
  return page;
}
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
/** Every button on the page at least 44 px each way. */
async function targets(page: Page): Promise<void> {
  for (const b of await page.locator('#app section.flowstep button:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
const ALL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** The chips of a day list that are on, by day name. */
async function onDays(page: Page, group: string): Promise<string[]> {
  const g = page.getByRole('group', { name: group, exact: true }),
    out: string[] = [];
  for (const d of ALL)
    if ((await g.getByRole('button', { name: d, exact: true }).getAttribute('aria-pressed')) === 'true') out.push(d);
  return out;
}
const row = (page: Page, day: string) => page.locator('#app .ywrow').filter({ hasText: new RegExp(`^${day}`) });

/** Weight training and Cardio: the gym, Some, General fitness; lift on `lift`, 3 sessions of 45 minutes; Run, 30
 *  minutes or more for 3 to 12 months, on `cardio`, 3 a week of 30 minutes, the longer one on Sunday; no set sessions.
 *  `shots` names the pictures of Your training week and Cardio. Stops on Your week. */
async function toWeek(page: Page, lift: string[], cardio: string[], shots?: string): Promise<void> {
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await expect(q(page)).toHaveText('What do you want to plan?');
  const plan = page.getByRole('group', { name: 'What do you want to plan?' });
  await pickChip(plan, 'Weight training');
  await pickChip(plan, 'Cardio');
  await next(page).click();
  await DEFAULTS['ex-training']?.(page, {});
  await next(page).click();
  // Your training week: "Days you could lift", blank, and the line saying only workouts go on them.
  await expect(q(page)).toHaveText('Your training week');
  expect(await onDays(page, 'Days you could lift')).toEqual([]);
  await expect(page.getByRole('group', { name: 'Days you could train', exact: true })).toHaveCount(0);
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose the days you could lift');
  await tapDays(page, 'Days you could lift', lift);
  await expect(page.locator('[data-q="avail"] .fhint')).toHaveText('Workouts only go on these days.');
  await stepTo(page, 'Weight training sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'How long', exact: true }), '45 min');
  if (shots) {
    await targets(page);
    await shoot(page, `${shots}-1-training-week`);
  }
  await next(page).click();
  // Cardio: no days until a run is ticked; then "Days you could do cardio", blank, just above the sessions a week.
  await expect(q(page)).toHaveText('Cardio');
  const days = page.getByRole('group', { name: 'Days you could do cardio', exact: true });
  await expect(days).toHaveCount(0);
  await pickChip(page.getByRole('group', { name: 'Cardio you like', exact: true }), 'Run');
  await page
    .getByRole('group', { name: RUN_Q, exact: true })
    .getByRole('button', { name: '30 minutes or more' })
    .click();
  await page
    .getByRole('group', { name: 'Running regularly for', exact: true })
    .getByRole('button', { name: '3–12 months' })
    .click();
  await expect(days).toBeVisible();
  expect(await onDays(page, 'Days you could do cardio')).toEqual([]);
  const order = await page
    .locator('section.flowstep [data-q]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-q')));
  expect(order.indexOf('cardio-avail')).toBe(order.indexOf('cardio-per') - 1);
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose the days you could do cardio');
  await tapDays(page, 'Days you could do cardio', cardio);
  await expect(page.locator('[data-q="cardio-avail"] .fhint')).toHaveText(
    'Cardio only goes on these days, on a weights day only when the others are taken.',
  );
  await stepTo(page, 'Cardio sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'Each one lasts about', exact: true }), '30 min');
  // "A longer one on": None, then the cardio days, Monday first.
  const long = page.getByRole('group', { name: 'A longer one on', exact: true });
  await expect(long.getByRole('button')).toHaveText(['None', ...cardio.map((d) => d.slice(0, 3))]);
  await pickChip(long, 'Sun');
  if (shots) {
    await targets(page);
    await shoot(page, `${shots}-2-cardio`);
  }
  await next(page).click();
  await expect(q(page)).toHaveText('Set sessions');
  await DEFAULTS['ex-sets']?.(page, {});
  await next(page).click();
  await expect(q(page)).toHaveText('Your week');
}

for (const scheme of ['light', 'dark'] as const) {
  test(`separate lists: lift Mon, Wed, Fri; cardio Tue, Thu and the weekend; merged, Swap only where both days can (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `cardiodays${scheme === 'dark' ? 'd' : 'l'}@example.com`, scheme);
    await toWeek(
      page,
      ['Monday', 'Wednesday', 'Friday'],
      ['Tuesday', 'Thursday', 'Saturday', 'Sunday'],
      `separate-390-${scheme}`,
    );
    for (const d of ['Mon', 'Wed', 'Fri']) {
      await expect(row(page, d).locator('.p-g')).toHaveCount(1);
      await expect(row(page, d).locator('.p-c')).toHaveCount(0);
      // A weights day can't take cardio or rest from a day not ticked for lifting: no Swap.
      await expect(row(page, d).getByRole('button', { name: /^Swap/ })).toHaveCount(0);
    }
    for (const d of ['Tue', 'Thu']) await expect(row(page, d)).toContainText('Easy run · 30 min');
    await expect(row(page, 'Sun')).toContainText('Long run');
    await expect(row(page, 'Sat')).toContainText('Rest');
    for (const d of ['Tue', 'Thu', 'Sat', 'Sun'])
      await expect(row(page, d).getByRole('button', { name: /^Swap/ })).toHaveCount(1);
    await expect(page.locator('#app .ywsum')).toHaveText('3 weights · 3 cardio · 1 rest day');
    await expect(page.locator('#app')).not.toContainText('Cardio and weights on');
    await targets(page);
    await shoot(page, `separate-390-${scheme}-3-week`);
    // Tuesday's Swap offers only Saturday's rest: no weights day can take its cardio.
    await row(page, 'Tue').getByRole('button', { name: /^Swap/ }).click();
    const sheet = page.locator('#sheet');
    await expect(sheet.getByRole('button', { name: 'Rest' })).toHaveAccessibleDescription(/Saturday/);
    await expect(sheet.getByRole('button', { name: 'Weights' })).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await next(page).click();
    await expect(page.locator('#fl-h')).toHaveText('Your first week');
    await page.context().close();
  });

  test(`cardio must share a weights day: lift Mon, Wed, Fri; cardio Wed and the weekend; Wednesday easy, said (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `cardioshare${scheme === 'dark' ? 'd' : 'l'}@example.com`, scheme);
    await toWeek(page, ['Monday', 'Wednesday', 'Friday'], ['Wednesday', 'Saturday', 'Sunday']);
    await expect(row(page, 'Wed').locator('.p-g')).toHaveCount(1);
    await expect(row(page, 'Wed').locator('.p-c')).toHaveCount(1);
    await expect(row(page, 'Wed')).toContainText('Easy run · 30 min');
    for (const d of ['Tue', 'Thu']) {
      await expect(row(page, d)).toContainText('Rest');
      await expect(row(page, d).getByRole('button', { name: /^Swap/ })).toHaveCount(0);
    }
    await expect(page.locator('#app .ywrow').getByRole('button', { name: /^Swap/ })).toHaveCount(0);
    await expect(page.locator('#app .ywsum')).toHaveText('3 weights · 3 cardio · 2 rest days');
    await expect(page.locator('#app')).toContainText('Cardio and weights on Wednesday.');
    // The hard session that would have shared Wednesday's legs is an easy run, and said (follow-up to G5).
    await expect(page.locator('#app')).toContainText('Easy run, not intervals: legs on Wednesday.');
    await expect(page.locator('#app')).not.toContainText(/Interval|Tempo|Hard/);
    await targets(page);
    await shoot(page, `share-390-${scheme}-4-week`);
    await page.context().close();
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`a plan saved before the two lists: Settings › Exercise › Your week opens Your training week, its days asked and focused (${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `cardioblank${scheme === 'dark' ? 'd' : ''}@example.com`, scheme);
    await seed(page, fixturePlan());
    await page.goto('/');
    await openSettings(page);
    await page
      .locator('#app')
      .getByRole('button', { name: /^Exercise/ })
      .click();
    await page
      .locator('#app')
      .getByRole('button', { name: /^Your week/ })
      .click();
    // Never a made-up week: the page asking for the days you could lift, its gap said, the focus on its chips.
    await expect(q(page)).toHaveText('Your training week');
    await expect(page.locator('#app .ywrows')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveText('Choose the days you could lift');
    await expect(page.locator('[data-q="avail"] :focus')).toHaveCount(1);
    await shoot(page, `blank-390-${scheme}-lift-days`);
    // Back goes back to Settings › Exercise, as Your week's would, and says so (persona round 2, item 11).
    await expect(page.getByRole('button', { name: 'Back to Exercise' })).toBeVisible();
    await page.context().close();
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`the easy run made on a legs day is said on Exercise that day and on the Cardio plan, never on Today (31 Dec, ${scheme})`, async ({
    browser,
    baseURL,
  }) => {
    if (!baseURL) throw new Error('no baseURL');
    const NOTE = 'Easy run, not intervals: legs on Wednesday.',
      // Exercise on the legs day itself, that day being today, says "today" (review, 31 Dec).
      TODAY_NOTE = 'Easy run, not intervals: legs today.';
    // Set up on Monday 4 January 2027: lift Monday, Wednesday and Friday; cardio Wednesday and the weekend.
    const page = await phone(
      browser,
      baseURL,
      `cardionote${scheme === 'dark' ? 'd' : 'l'}@example.com`,
      scheme,
      new Date(2027, 0, 4, 10, 0),
    );
    // The sync note after the clock is moved on and the page reloaded: gone before a picture is taken.
    const synced = page.getByText('Combined with changes from your other device');
    await toWeek(page, ['Monday', 'Wednesday', 'Friday'], ['Wednesday', 'Saturday', 'Sunday']);
    await expect(page.locator('#app')).toContainText(NOTE);
    await setupFlow(page);
    await expect(page.locator('#tabs')).toBeVisible();
    // Wednesday: Exercise says it under the day's cardio.
    await page.clock.setFixedTime(new Date(2027, 0, 6, 10, 0));
    await page.goto('/');
    await expect(page.locator('#tabs')).toBeVisible();
    await expect(page.locator('#app')).not.toContainText('not intervals');
    await goTab(page, 'Exercise');
    const cardio = page.locator('#app section.sgroup').filter({ has: page.getByRole('heading', { name: 'Cardio' }) });
    await expect(cardio.locator('small', { hasText: TODAY_NOTE })).toBeVisible();
    await expect(cardio).not.toContainText(NOTE);
    await expect(synced).toHaveCount(0, { timeout: 15000 });
    await shoot(page, `notes-390-${scheme}-train-wednesday`);
    // The Cardio plan's This week says it too.
    await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
    const week = page.locator('#app section.sgroup').filter({ has: page.locator('#cp-week') });
    await expect(week.locator('small', { hasText: NOTE })).toBeVisible();
    await expect(synced).toHaveCount(0, { timeout: 15000 });
    await shoot(page, `notes-390-${scheme}-cardio-plan`);
    // Thursday's Exercise doesn't, and Today never does.
    await page.clock.setFixedTime(new Date(2027, 0, 7, 10, 0));
    await page.goto('/');
    await expect(page.locator('#tabs')).toBeVisible();
    await expect(page.locator('#app')).not.toContainText('not intervals');
    await goTab(page, 'Exercise');
    await expect(page.locator('#app')).toContainText('Cardio');
    await expect(page.locator('#app')).not.toContainText('not intervals');
    await page.context().close();
  });
}
