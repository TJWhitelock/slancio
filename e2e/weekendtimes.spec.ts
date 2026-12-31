// "Different time at weekends" for planned cardio and study (31 Dec, Tom: "during the week I go at x time but on
// weekends it's a different time or not specific ... the same for cardio", and study), as the gym has it: a switch
// under the time, only with a weekend day, off to start; on, an optional Weekend start time, empty until picked. In the
// browser on a touch phone at 390 px, light and dark. Screenshots go to SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { addSubject, pickChip, pickTime } from './pick.ts';
import { aboutYou, DEFAULTS, setupFlow, tapDays } from './shell.ts';

const SHOTS = process.env.CW_SHOTS ?? 'test-results/weekendtimes';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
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
const weekendTime = (page: Page) => page.getByRole('button', { name: /^Weekend start time/ });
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
  const page = await phone(browser, baseURL, 'cardiowkend@example.com');
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await setupFlow(page, { answers: { 'ex-plan': ['Cardio'] }, until: 'ex-cardio' });
  // Runs on Tuesday, Thursday and Friday: no weekend day, no switch.
  await DEFAULTS['ex-cardio']?.(page, {
    'ex-cardio': ['Run'],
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
  await pickTime(page, 'Weekend start time (optional)', '09:00');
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
  const page = await phone(browser, baseURL, 'studywkend@example.com');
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
  await pickTime(page, 'Weekend start time (optional)', '10:00');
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
