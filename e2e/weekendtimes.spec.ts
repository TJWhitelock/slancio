// "Different time at weekends" for planned cardio and study (31 Dec, Tom: "during the week I go at x time but on
// weekends it's a different time or not specific ... the same for cardio", and study), as the gym has it: a switch
// under the time, only with a weekend day, off to start; on, an optional Weekend start time, empty until picked. In the
// browser on a touch phone at 390 px, light and dark. Screenshots go to SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { addSubject, pickChip, pickTime, timeField } from './pick.ts';
import { aboutYou, DEFAULTS, setupFlow, tapDays, toCardioWeek } from './shell.ts';

const SHOTS = process.env.CW_SHOTS ?? 'test-results/weekendtimes';

async function phone(browser: Browser, baseURL: string, user: string, width = 390, at?: Date): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  if (at) await page.clock.install({ time: at });
  await page.goto('/');
  return page;
}
/** A shot of the screen in light, then in dark. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-light.png` });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png` });
  await page.emulateMedia({ colorScheme: 'light' });
}
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
const weekendRow = (page: Page) => page.getByRole('switch', { name: 'Different time at weekends' });
const weekendTime = (page: Page) => page.getByRole('button', { name: /^Weekend (cardio start|study) time/ });
/** Your day as set-up asks it once a time is set: up at 07:00, to bed at 22:30. */
async function yourDay(page: Page): Promise<void> {
  await setupFlow(page, { until: 'week' });
  await pickTime(page, 'Wake up', '07:00');
  await pickTime(page, 'Go to bed', '22:30');
  await next(page).click();
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
}

test('Cardio: Different time at weekends only with a weekend cardio day, off and empty to start; the week has the Saturday run at the weekend time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Monday morning: Your first week is the whole week (set-up audit C16 shows what is left of it).
  const page = await phone(browser, baseURL, 'cardiowkend@example.com', 390, new Date(2027, 0, 11, 9, 0));
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Cardio'] }, until: 'ex-cardio' });
  // Runs on Tuesday, Thursday and Friday: no weekend day, no switch.
  await DEFAULTS['ex-cardio']?.(page, { 'ex-cardio': ['Run'] });
  await toCardioWeek(page);
  await DEFAULTS['ex-cardio-week']?.(page, {
    'ex-cardio-days': ['Tuesday', 'Thursday', 'Friday'],
    'cardio-per': '3',
    'cardio-long': 'Fri',
  });
  await expect(page.getByRole('button', { name: /^Cardio start time/ })).toContainText('Not set');
  await expect(weekendRow(page)).toHaveCount(0);
  // Saturday in place of Friday: the switch, off, and no weekend time yet.
  await tapDays(page, 'Days you could do cardio', ['Friday', 'Saturday']);
  const long = page.getByRole('group', { name: 'A longer one on', exact: true });
  // A second pick within the option's tap guard (optiontap.ts, 180 ms after Fri) is ignored: tapped again until it is on.
  await expect(async () => {
    await pickChip(long, 'Sat');
    await expect(long.getByRole('button', { name: 'Sat', exact: true })).toHaveAttribute('aria-pressed', 'true', {
      timeout: 500,
    });
  }).toPass();
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'false');
  await expect(weekendTime(page)).toHaveCount(0);
  expect(((await weekendRow(page).boundingBox())?.height ?? 0) >= 44).toBe(true);
  const order = await page
    .locator('#app [data-q="cardio-time"], #app [data-q="cardio-weekend"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-q')));
  expect(order).toEqual(['cardio-time', 'cardio-weekend']);
  await weekendRow(page).scrollIntoViewIfNeeded();
  await shoot(page, 'cardio-weekend-off');
  await pickTime(page, 'Cardio start time (optional)', '07:00');
  await weekendRow(page).click();
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'true');
  await expect(weekendTime(page)).toContainText('Not set');
  await pickTime(page, 'Weekend cardio start time (optional)', '09:00');
  await expect(weekendTime(page)).toContainText('09:00');
  await weekendTime(page).scrollIntoViewIfNeeded();
  await shoot(page, 'cardio-weekend-on');
  await next(page).click();
  // A time set brings Your day; then Your first week says both times, and places Saturday's run at 09:00.
  await yourDay(page);
  await expect(page.getByRole('button', { name: /^Change times\./ })).toHaveAccessibleName(
    'Change times. Cardio 07:00, weekends 09:00',
  );
  const week = page.getByRole('list', { name: 'Your first week' }).getByRole('listitem');
  await expect(week.filter({ hasText: /^Sat/ })).toContainText('09:00');
  await expect(week.filter({ hasText: /^Sat/ })).not.toContainText('07:00');
  await expect(week.filter({ hasText: /^Tue/ })).toContainText('07:00');
  await week.filter({ hasText: /^Sat/ }).scrollIntoViewIfNeeded();
  await shoot(page, 'cardio-week-saturday');
  await page.context().close();
});

test('Study: Different time at weekends only with a weekend study day, off and empty to start; the week has Saturday’s study at the weekend time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A Monday morning: Your first week is the whole week (set-up audit C16 shows what is left of it).
  const page = await phone(browser, baseURL, 'studywkend@example.com', 390, new Date(2027, 0, 11, 9, 0));
  await aboutYou(page, { areas: ['Study'], quick: true });
  await setupFlow(page, { until: 'study' });
  // Weekdays only: the study time, no switch.
  await addSubject(page, 'Spanish', 'Day', 1, 0, { days: 'Weekdays' });
  await expect(page.getByRole('button', { name: /^Study time/ })).toContainText('Not set');
  await expect(weekendRow(page)).toHaveCount(0);
  // A subject at weekends: the switch, off, and no weekend time yet.
  await addSubject(page, 'Maths', 'Day', 1, 0, { days: 'Weekends' });
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'false');
  await expect(weekendTime(page)).toHaveCount(0);
  expect(((await weekendRow(page).boundingBox())?.height ?? 0) >= 44).toBe(true);
  const order = await page
    .locator('#app [data-q="study-time"], #app [data-q="study-weekend"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-q')));
  expect(order).toEqual(['study-time', 'study-weekend']);
  await weekendRow(page).scrollIntoViewIfNeeded();
  await shoot(page, 'study-weekend-off');
  await pickTime(page, 'Study time (optional)', '19:30');
  await weekendRow(page).click();
  await expect(weekendRow(page)).toHaveAttribute('aria-checked', 'true');
  await expect(weekendTime(page)).toContainText('Not set');
  await pickTime(page, 'Weekend study time (optional)', '10:00');
  await expect(weekendTime(page)).toContainText('10:00');
  await weekendTime(page).scrollIntoViewIfNeeded();
  await shoot(page, 'study-weekend-on');
  await next(page).click();
  await yourDay(page);
  await expect(page.getByRole('button', { name: /^Change times\./ })).toHaveAccessibleName(
    'Change times. Study 19:30, weekends 10:00',
  );
  const week = page.getByRole('list', { name: 'Your first week' }).getByRole('listitem');
  await expect(week.filter({ hasText: /^Sat/ })).toContainText('10:00');
  await expect(week.filter({ hasText: /^Sat/ })).not.toContainText('19:30');
  await expect(week.filter({ hasText: /^Mon/ })).toContainText('19:30');
  await week.filter({ hasText: /^Sat/ }).scrollIntoViewIfNeeded();
  await shoot(page, 'study-week-saturday');
  await page.context().close();
});

/** Clears an optional time from its picker. */
async function clearTime(page: Page, label: string, shown: string): Promise<void> {
  await timeField(page, label, shown).click();
  await page.locator('#sheet').getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(timeField(page, label, 'Not set')).toBeVisible();
}
/** Next until Your first week is back (a page opened from its Times sheet). */
async function backToWeek(page: Page): Promise<void> {
  for (let i = 0; i < 6 && (await page.locator('#fl-h').textContent()) !== 'Your first week'; i++) {
    await next(page).click();
    await page.waitForTimeout(200);
  }
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
}
/** Weights (18:00, Monday, Wednesday, Friday) and runs (Tuesday, Thursday, Saturday) to Your cardio week. */
async function gymAndRuns(page: Page): Promise<void> {
  await setupFlow(page, {
    answers: { 'ex-plan': ['Weight training', 'Cardio'], 'gym-time': '18:00' },
    until: 'ex-cardio',
  });
  await DEFAULTS['ex-cardio']?.(page, { 'ex-cardio': ['Run'] });
  await toCardioWeek(page);
  await DEFAULTS['ex-cardio-week']?.(page, {
    'ex-cardio-days': ['Tuesday', 'Thursday', 'Saturday'],
    'cardio-per': '3',
    'cardio-long': 'Sat',
  });
}

test('Your first week’s Times sheet says the weekend times on its Cardio and Study rows, the gym’s way', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'timesweekend@example.com');
  await aboutYou(page, { areas: ['Exercise', 'Study'], quick: true });
  await gymAndRuns(page);
  await pickTime(page, 'Cardio start time (optional)', '07:00');
  await weekendRow(page).click();
  await pickTime(page, 'Weekend cardio start time (optional)', '09:00');
  await next(page).click();
  await setupFlow(page, { until: 'study' });
  await addSubject(page, 'Spanish', 'Day', 1, 0, { days: 'Weekdays' });
  await addSubject(page, 'Maths', 'Day', 1, 0, { days: 'Weekends' });
  await pickTime(page, 'Study time (optional)', '19:30');
  await weekendRow(page).click();
  await pickTime(page, 'Weekend study time (optional)', '10:00');
  await next(page).click();
  await yourDay(page);
  const sheet = page.locator('#sheet'),
    times = page.getByRole('button', { name: /^Change times\./ });
  await expect(times).toHaveAccessibleName(
    'Change times. Gym 18:00 · cardio 07:00, weekends 09:00 · study 19:30, weekends 10:00',
  );
  await times.click();
  await expect(sheet.getByRole('heading', { name: 'Times' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Change cardio. 07:00, weekends 09:00', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Change study. 19:30, weekends 10:00', exact: true })).toBeVisible();
  await shoot(page, 'times-sheet-both');
  // Weekdays any time: only the weekend time is said, never "Not set".
  await sheet.getByRole('button', { name: /^Change study\./ }).click();
  await clearTime(page, 'Weekday study time (optional)', '19:30');
  await backToWeek(page);
  await times.click();
  await expect(sheet.getByRole('button', { name: 'Change study. at weekends 10:00', exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: /^Change cardio\./ }).click();
  await clearTime(page, 'Weekday cardio start time (optional)', '07:00');
  await backToWeek(page);
  await times.click();
  await expect(sheet.getByRole('button', { name: 'Change cardio. at weekends 09:00', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Change study. at weekends 10:00', exact: true })).toBeVisible();
  await expect(sheet).not.toContainText('Not set');
  await shoot(page, 'times-sheet-weekends');
  await page.context().close();
});

/** The words of an element, each on one line, and its box. */
const layout = (page: Page, q: string) =>
  page.locator(`#app [data-q="${q}"] button[role="switch"]`).evaluate((row) => {
    const what = row.querySelector('.what') as HTMLElement,
      sw = row.querySelector('.switch') as HTMLElement,
      text = what.firstChild as Text,
      split: string[] = [];
    for (const m of (text.textContent ?? '').matchAll(/\S+/g)) {
      const rg = document.createRange();
      rg.setStart(text, m.index);
      rg.setEnd(text, m.index + m[0].length);
      if (new Set([...rg.getClientRects()].map((x) => Math.round(x.top))).size > 1) split.push(m[0]);
    }
    return {
      split,
      height: row.getBoundingClientRect().height,
      under: sw.getBoundingClientRect().top >= what.getBoundingClientRect().bottom - 0.5,
      right:
        Math.max(row.getBoundingClientRect().right, sw.getBoundingClientRect().right) <=
        document.documentElement.clientWidth + 0.5,
    };
  });

test('At 320 px with 200% text the gym’s and cardio’s weekend switch keep whole words, the switch under them', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'narrowweekend@example.com', 320);
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Weight training', 'Cardio'] }, until: 'ex-lift-week' });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
  await DEFAULTS['ex-lift-week']?.(page, { 'ex-days': ['Monday', 'Wednesday', 'Saturday'] });
  await expect(weekendRow(page)).toBeVisible();
  for (const [q, shot] of [
    ['gym-weekend', 'narrow-gym-switch'],
    ['cardio-weekend', 'narrow-cardio-switch'],
  ] as const) {
    if (q === 'cardio-weekend') {
      await next(page).click();
      await DEFAULTS['ex-cardio']?.(page, { 'ex-cardio': ['Run'] });
      await toCardioWeek(page);
      await DEFAULTS['ex-cardio-week']?.(page, {
        'ex-cardio-days': ['Tuesday', 'Thursday', 'Sunday'],
        'cardio-per': '3',
        'cardio-long': 'Sun',
      });
    }
    await expect(weekendRow(page)).toBeVisible();
    const l = await layout(page, q);
    expect(l.split, q).toEqual([]);
    expect(l.under, q).toBe(true);
    expect(l.right, q).toBe(true);
    expect(l.height, q).toBeGreaterThanOrEqual(44);
    await weekendRow(page).scrollIntoViewIfNeeded();
    await shoot(page, shot);
  }
  await page.context().close();
});
