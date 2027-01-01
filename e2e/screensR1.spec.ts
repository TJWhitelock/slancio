// Screens review r1 in the browser, on a touch phone: a 40-character study plan name keeps the card's width at 320px
// (no word broken in the middle), the Work page's and Your split's segmented controls are 44px tall at 320 and 390,
// and the cardio sheet's "When did you go?" is what happened (the planned time only as a hint, never a time later than
// now), shown on the Exercise tab once ticked. Made-up data only.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { said, lastWeek, openSettings, toTab } from './shell.ts';
import { pickChoice, pickTime, timeField } from './pick.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number): Date {
  return lastWeek(plus, h);
}
async function open(browser: Browser, baseURL: string, user: string, at: Date, width: number, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await seed(page, fixturePlan(day(0, 12)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');

/** Each radio of a segmented control at least 44px tall. */
async function segTall(group: Locator): Promise<void> {
  await expect(group).toBeVisible();
  const hs = await group.getByRole('radio').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(hs.length).toBeGreaterThan(1);
  for (const h of hs) expect(h).toBeGreaterThanOrEqual(44);
}

const LONG = 'Conversational Spanish for Travellers II';

test('a 40-character plan name takes the card’s width at 320px, and no word breaks in the middle', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  expect(LONG).toHaveLength(40);
  const page = await open(browser, baseURL, 'longname@example.com', day(2, 12), 320, 640);
  await toTab(page, 'Study');
  const plans = page.getByRole('region', { name: 'Subjects', exact: true });
  await plans.getByRole('button', { name: 'Add a subject' }).tap();
  await sheet(page).getByLabel('Subject name').fill(LONG);
  await sheet(page).getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Daily' }).tap();
  await sheet(page).getByLabel('Minutes a study day').fill('30');
  // No days chosen to start with (fine comb 31 Dec): every day, tapped.
  for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    await sheet(page).getByRole('group', { name: 'Days you study' }).getByRole('button', { name: d }).tap();
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  const card = plans.locator('.plancard', { hasText: LONG });
  await expect(card.locator('.ptgt')).toHaveText('30 min every day · no exam');
  const m = await card.locator('.phead').evaluate((head) => {
    const name = head.querySelector('.pname') as HTMLElement,
      tgt = head.querySelector('.ptgt') as HTMLElement,
      text = [...name.childNodes].find((n) => n.nodeType === Node.TEXT_NODE) as Text,
      s = text.data,
      broken: string[] = [];
    // A word broken over two lines has two boxes.
    for (const w of s.matchAll(/\S+/g)) {
      const r = document.createRange();
      r.setStart(text, w.index);
      r.setEnd(text, w.index + w[0].length);
      if ([...r.getClientRects()].filter((x) => x.width > 0).length > 1) broken.push(w[0]);
    }
    const nb = name.getBoundingClientRect(),
      tb = tgt.getBoundingClientRect(),
      hb = head.getBoundingClientRect();
    return { broken, nameW: nb.width, headW: hb.width, below: tb.top >= nb.bottom - 1, right: hb.right };
  });
  expect(m.broken).toEqual([]);
  // The name has the whole width; the target is on the line below it.
  expect(m.nameW).toBeGreaterThan(m.headW - 2);
  expect(m.below).toBe(true);
  expect(m.right).toBeLessThanOrEqual(320);
  // A short name still shares its line with the target.
  const short = plans.locator('.plancard').first();
  const same = await short.locator('.phead').evaluate((head) => {
    const nb = (head.querySelector('.pname') as HTMLElement).getBoundingClientRect(),
      tb = (head.querySelector('.ptgt') as HTMLElement).getBoundingClientRect();
    return tb.top < nb.bottom && tb.left > nb.left;
  });
  expect(same).toBe(true);
  await page.context().close();
});

for (const [width, user] of [
  [320, 'segtapsnarrow@example.com'],
  [390, 'segtapswide@example.com'],
] as const) {
  test(`segmented controls on Work and Your split are 44px tall at ${width}px`, async ({ browser, baseURL }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await open(browser, baseURL, user, day(2, 9), width);
    // Work: a rota of weeks (How it repeats, Weeks in the rota, Week of the rota) and a day's Working / Day off.
    await openSettings(page);
    await app(page)
      .getByRole('button', { name: /^Your day/ })
      .tap();
    await app(page)
      .getByRole('button', { name: /^Work, / })
      .tap();
    await pickChoice(page, 'Pattern', 'Repeating rota');
    // Nothing is chosen for the person (H6): how it repeats, then how many weeks.
    await app(page).getByRole('radiogroup', { name: 'How it repeats' }).getByRole('radio', { name: 'Weeks' }).tap();
    await app(page).getByRole('radiogroup', { name: 'Weeks in the rota' }).getByRole('radio', { name: '2' }).tap();
    for (const g of ['How it repeats', 'Weeks in the rota', 'Week of the rota'])
      await segTall(app(page).getByRole('radiogroup', { name: g }));
    await app(page).locator('.workday').first().locator('button').first().tap();
    await segTall(app(page).getByRole('radiogroup', { name: /: working$/ }));
    // Your split: once a split is chosen, Easier week.
    await toTab(page, 'Exercise');
    await app(page)
      .getByRole('button', { name: /^Your programme, / })
      .tap();
    await app(page).getByRole('button', { name: 'Change programme' }).tap();
    await expect(app(page).locator('.navbar h1')).toHaveText('Change programme');
    await app(page).getByRole('button', { name: 'Choose Full body, 3 days' }).tap();
    await sheet(page).getByRole('button', { name: 'Use Full body, 3 days' }).tap();
    await expect(page.locator('#toast')).toContainText('Done. Your past workouts are kept.');
    await app(page)
      .getByRole('button', { name: /^Your programme, / })
      .tap();
    await segTall(app(page).getByRole('radiogroup', { name: 'Easier week' }));
    await page.context().close();
  });
}

test('the cardio sheet: no made-up time as a hint, never later than now, and the Exercise row shows the time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Saturday at 08:00: a fixed long run today.
  const page = await open(browser, baseURL, 'cardiowhen@example.com', day(5, 8), 390);
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).tap();
  await app(page).getByRole('button', { name: 'Start a cardio plan' }).tap();
  await app(page).getByRole('button', { name: 'Set sessions, None' }).tap();
  await app(page).getByRole('button', { name: 'Add a set session' }).tap();
  await sheet(page).getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Saturday' }).tap();
  // Nothing is chosen to start with (fine comb 31 Dec): the activity too.
  await sheet(page)
    .getByRole('radiogroup', { name: 'Activity' })
    .getByRole('radio', { name: 'Running', exact: true })
    .tap();
  await sheet(page).getByRole('radiogroup', { name: 'Kind of session' }).getByRole('radio', { name: 'Long' }).tap();
  await sheet(page).getByLabel('Distance in km (optional)').fill('10');
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('Set session added');
  await page.getByRole('button', { name: 'Back to Cardio plan' }).click();
  await expect(app(page).locator('.navbar h1')).toHaveText('Cardio plan');
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  await expect(app(page).getByRole('button', { name: 'Time and distance: 10 km long run' })).toBeVisible();
  const row = app(page).locator('li.row', { hasText: '10 km long run' });
  await app(page).getByRole('button', { name: 'Time and distance: 10 km long run' }).tap();
  // Running batch 1: "Done as planned" or "Did part of it" first.
  await expect(sheet(page).getByRole('button', { name: 'Done as planned' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Did part of it' }).tap();
  // Nothing logged yet: the box is empty. The session has no time of its own: any time that day, none made up for a
  // hint (point 7, 30 Dec), and one can be added for the day.
  await expect(timeField(sheet(page), 'When did you go?', 'Not set')).toBeVisible();
  await expect(sheet(page)).not.toContainText('Planned for');
  await expect(sheet(page).getByRole('button', { name: 'Add a time' })).toBeVisible();
  // A time later than now is refused.
  await sheet(page).getByLabel('Minutes (optional)').fill('62');
  await pickTime(page, 'When did you go?', '09:30');
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  await expect(sheet(page).getByRole('alert')).toHaveText('That’s after now. Pick an earlier time.');
  // Earlier: saved, and shown on the row.
  await pickTime(page, 'When did you go?', '07:15');
  await sheet(page).getByRole('button', { name: 'Save' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(row).toContainText('62 min, at 07:15');
  await page.context().close();
});
