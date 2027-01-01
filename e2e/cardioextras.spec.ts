// Leftovers batch 5, cardio extras (23 Dec, Recommended), in the browser on a touch phone: a 2 km row goal from Train
// for something, rows by the metre; a ride logged as to work, with a route saved and offered next time, and removed in
// Settings; and a row's own split per 500 m. Each test signs in as its own made-up person, with the phone's clock
// pinned at a fixed time of day.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { defaultCardio } from '../src/shared/model/cardio.ts';
import { iso, wkStart } from '../src/shared/model/dates.ts';
import { saveCardio } from '../src/shared/model/exerciseplan.ts';
import type { Cfg } from '../src/shared/model/types.ts';
import { fixturePlan, seed } from './fixture.ts';
import { answerGym, lastWeek, openSettings, pickAim, said, toTab } from './shell.ts';

const SHOTS = 'test-results/cardioextras';
const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
/** The test account's plan with a cardio plan of its own (no sessions) from the clock's Monday. */
function plan(at: Date, night = false): string {
  const mon = wkStart(iso(at));
  return fixturePlan(at, (c) => {
    if (night) c.settings.look = 'night';
    Object.assign(c, ok(saveCardio(c, { ...defaultCardio(mon), own: true, fixed: [] }, mon)));
  });
}
async function open(browser: Browser, baseURL: string, user: string, text: string, at: Date, w = 390, h = 844) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: at });
  await seed(page, text);
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const toast = (p: Page): Locator => p.locator('#toast');
const settle = (p: Page) => p.waitForTimeout(400);
/** Every control on show is at least 44px tall and wide. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="radio"]:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
/** Text at 200% (review): nothing scrolls sideways, on the page or in the sheet. */
async function fits200(page: Page, k: string): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await settle(page);
  const r = await page.evaluate(() => ({
    w: document.documentElement.scrollWidth,
    vw: window.innerWidth,
    sheet: (() => {
      const e = document.querySelector('#sheet .spage');
      return e ? e.scrollWidth - e.clientWidth : 0;
    })(),
  }));
  expect.soft(r.w, `${k} sideways`).toBeLessThanOrEqual(r.vw);
  expect.soft(r.sheet, `${k} sheet sideways`).toBeLessThanOrEqual(0);
}
/** "Log something else" on the Exercise tab, with what was done picked. */
async function logElse(page: Page, what: string): Promise<Locator> {
  await toTab(page, 'Exercise');
  await app(page).getByRole('button', { name: 'Log something else' }).tap();
  const s = sheet(page);
  await expect(s).toBeVisible();
  await s.getByRole('radiogroup', { name: 'What you did' }).getByRole('radio', { name: what }).tap();
  return s;
}

test('a 2 km row goal: Train for something builds rows by the metre', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = lastWeek(1, 8),
    page = await open(browser, baseURL, 'cardioxrow@example.com', plan(at), at);
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app(page)).toContainText('A run, ride, pool swim or row, with or without a date');
  await app(page).getByRole('button', { name: 'Train for something' }).click();
  const s = sheet(page),
    what = s.getByRole('radiogroup', { name: 'What for' });
  await what.getByRole('radio', { name: '2 km row', exact: true }).tap();
  await pickAim(s, 'Go further');
  await expect(s).not.toContainText('How long you’ve been running');
  await s.getByRole('radiogroup', { name: 'Event day' }).getByRole('radio', { name: 'No date' }).tap();
  await s.getByLabel('Longest row without stopping, last 30 days (metres)').fill('800');
  const days = s.getByRole('group', { name: 'Days you could row' });
  for (const d of ['Tue', 'Thu', 'Sat']) await days.getByRole('button', { name: d }).tap();
  await s.getByRole('radiogroup', { name: 'Long row on' }).getByRole('radio', { name: 'Sat' }).tap();
  const yours = s.getByRole('region', { name: 'Your plan' });
  await expect(yours).toContainText('Long row 900 m');
  await expect(yours).toContainText('Easier week · long row 950 m');
  await expect(yours).toContainText(
    'Long rows step up by about a tenth, with an easier week after every four. Rows on',
  );
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/01-row-preview.png` });
  await answerGym(s);
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(toast(page)).toContainText('Plan saved');
  await expect(app(page).locator('#cp-h')).toContainText('2 km row');
  await expect(app(page)).toContainText('Add a run, ride, swim or class');
  await expect(app(page)).toContainText('900 m without stopping, easy');
  await page.context().close();
});

test('a ride to work, a route saved and offered next time, then removed in Settings', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = lastWeek(2, 19),
    page = await open(browser, baseURL, 'cardioxride@example.com', plan(at), at, 320, 700);
  let s = await logElse(page, 'Cycling');
  await s.getByRole('button', { name: 'To work' }).tap();
  await expect(s.getByRole('button', { name: 'To work' })).toHaveAttribute('aria-pressed', 'true');
  await s.getByLabel('Minutes (optional)').fill('25');
  await s.getByLabel('Distance in km (optional)').fill('6');
  await s.getByLabel('Route name (optional)').fill('Canal path');
  await big(s.locator('.workchip'));
  await settle(page);
  await s.screenshot({ path: `${SHOTS}/02-ride-to-work.png` });
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('Ticked off');
  await expect(app(page)).toContainText('25 min, 6 km, to work · done');
  // Next time: the route as a chip; a tap fills the distance and the name. A run has no To work.
  s = await logElse(page, 'Running');
  await expect(s.getByRole('button', { name: 'To work' })).toHaveCount(0);
  const chip = s.getByRole('group', { name: 'Saved routes' }).getByRole('button', { name: 'Canal path · 6 km' });
  await big(s.getByRole('group', { name: 'Saved routes' }));
  await chip.tap();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(s.getByLabel('Distance in km (optional)')).toHaveValue('6');
  await expect(s.getByLabel('Route name (optional)')).toHaveValue('Canal path');
  // 320 px with text at 200%: the chips and boxes fit, every tap 44 px.
  await fits200(page, 'log sheet');
  await big(s.getByRole('group', { name: 'Saved routes' }));
  await sheet(page).screenshot({ path: `${SHOTS}/02b-routes-200.png` });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await s.getByRole('button', { name: 'Cancel' }).tap();
  // Settings › Exercise › Cardio and classes: Saved routes, with Remove and Undo.
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Exercise/ })
    .tap();
  await app(page)
    .getByRole('button', { name: /^Cardio and classes/ })
    .tap();
  const routes = app(page).getByRole('region', { name: 'Saved routes' });
  await expect(routes).toContainText('Canal path6 km');
  await big(routes);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/03-saved-routes.png`, fullPage: true });
  await fits200(page, 'saved routes');
  await big(routes);
  await page.screenshot({ path: `${SHOTS}/03b-saved-routes-200.png`, fullPage: true });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await routes.getByRole('button', { name: 'Remove Canal path' }).tap();
  await expect(toast(page)).toContainText('Route removed');
  await expect(app(page).getByRole('region', { name: 'Saved routes' })).toHaveCount(0);
  // Undo puts it back.
  await toast(page).getByRole('button', { name: 'Undo' }).tap();
  await expect(app(page).getByRole('region', { name: 'Saved routes' })).toContainText('Canal path6 km');
  await page.context().close();
});

test('a row logged in metres with a time shows its own split per 500 m', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = lastWeek(3, 18),
    page = await open(browser, baseURL, 'cardioxsplit@example.com', plan(at, true), at, 320, 700);
  const s = await logElse(page, 'Rowing');
  await expect(s.getByLabel('Route name (optional)')).toHaveCount(0);
  await expect(s.getByRole('button', { name: 'To work' })).toHaveCount(0);
  await s.getByLabel('Minutes (optional)').fill('25');
  // Review: rows by the metre, as the row goal.
  await s.getByLabel('Distance in metres (optional)').fill('6000');
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('Ticked off');
  await expect(app(page)).toContainText('25 min, 6000 m, 2:05 /500 m · done');
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/04-row-split.png`, fullPage: true });
  await page.context().close();
});

// Fine comb 31 Dec, L4: a class arrived with Spin chosen, and with no length asked it was planned as 30 minutes. The
// class and its minutes start unset, and Save asks for them, in your own week's sheet and in a set session's.
test('a class in your own week: no class chosen, the minutes asked, and Save says what is missing (L4, 31 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = lastWeek(1, 8),
    page = await open(browser, baseURL, 'cardioxclass@example.com', plan(at), at);
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await app(page).getByRole('button', { name: 'Add a session', exact: true }).click();
  const s = sheet(page);
  await s.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'A class', exact: true }).tap();
  const cls = s.getByRole('radiogroup', { name: 'Class' });
  await expect(cls.getByRole('radio')).toHaveCount(6);
  await expect(cls.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(s.getByLabel('Minutes', { exact: true })).toHaveValue('');
  await s.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Wednesday' }).tap();
  await s.getByRole('radiogroup', { name: 'Each week' }).getByRole('radio', { name: 'Keep the same' }).tap();
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose the class, the minutes.');
  await cls.getByRole('radio', { name: 'Yoga', exact: true }).tap();
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose the minutes.');
  await s.getByLabel('Minutes', { exact: true }).fill('45');
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s).toHaveCount(0);
  // Saved with its class and minutes: open again, they are as given.
  await app(page)
    .getByRole('button', { name: /^Yoga class/ })
    .click();
  await expect(cls.getByRole('radio', { name: 'Yoga', exact: true })).toBeChecked();
  await expect(s.getByLabel('Minutes', { exact: true })).toHaveValue('45');
  await page.context().close();
});

test('a set session that is a class: no class chosen, the minutes asked, and Save says what is missing (L4, 31 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = lastWeek(1, 8),
    mon = wkStart(iso(at)),
    page = await open(
      browser,
      baseURL,
      'cardioxsetclass@example.com',
      fixturePlan(at, (c) => void Object.assign(c, ok(saveCardio(c, defaultCardio(mon), mon)))),
      at,
    );
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await app(page).getByRole('button', { name: 'Set sessions, None' }).click();
  await app(page).getByRole('button', { name: 'Add a set session' }).click();
  const s = sheet(page);
  await s.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'A class', exact: true }).tap();
  const cls = s.getByRole('radiogroup', { name: 'Class' });
  await expect(cls.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(s.getByLabel('Minutes', { exact: true })).toHaveValue('');
  await s.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Friday' }).tap();
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose the class, the minutes.');
  await cls.getByRole('radio', { name: 'Pilates', exact: true }).tap();
  await s.getByLabel('Minutes', { exact: true }).fill('50');
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('Set session added');
  await expect(app(page)).toContainText('Pilates class');
  await page.context().close();
});

// Fine comb 31 Dec, the pre-fills found in G3b: Add a set session had the day, the activity and Long chosen. Each starts
// unset, and Save says what is missing.
test('Add a set session: no day, activity or kind chosen, and Save says what is missing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const at = lastWeek(1, 8),
    mon = wkStart(iso(at)),
    page = await open(
      browser,
      baseURL,
      'cardioxsetunset@example.com',
      fixturePlan(at, (c) => void Object.assign(c, ok(saveCardio(c, defaultCardio(mon), mon)))),
      at,
    );
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await app(page).getByRole('button', { name: 'Set sessions, None' }).click();
  await app(page).getByRole('button', { name: 'Add a set session' }).click();
  const s = sheet(page);
  for (const g of ['Day', 'Activity', 'Kind of session'])
    await expect(s.getByRole('radiogroup', { name: g }).getByRole('radio', { checked: true }), g).toHaveCount(0);
  await s.getByRole('button', { name: 'Save' }).tap();
  // The kind is asked once it is known what the session is (a class has none).
  await expect(s.getByRole('alert')).toHaveText('Choose the day, what it is.');
  await s.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Saturday' }).tap();
  await s.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running', exact: true }).tap();
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(s.getByRole('alert')).toHaveText('Choose the kind of session.');
  await s.getByRole('radiogroup', { name: 'Kind of session' }).getByRole('radio', { name: 'Long' }).tap();
  await s.getByRole('button', { name: 'Save' }).tap();
  await expect(said(page)).toContainText('Set session added');
  await page.context().close();
});
