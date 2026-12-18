// L1 review round 1 in the browser: a day gone by opens on its own Exercise and Diet pages (r1b #1), Plan week and
// Week review keep their own week (r1a #1, r1b #3), the week arrows keep 44px on small phones (r1a #2), Diet's food
// choices fit one row (r1a #8), the now line's time is readable (r1a #4), pages of an area switched off land on Today
// (r1b #7), an entry saved before an address was renamed gets the new one (r1b #8), and Settings' Back says "You"
// (r1a #16). Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { lastWeek, openSettings, openYou, toTab } from './shell.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number, m = 0): Date {
  return lastWeek(plus, h, m);
}
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Mon 7 Dec", as the app writes a day. */
const fmtD = (d: Date): string => `${DN[d.getDay()]} ${d.getDate()} ${MN[d.getMonth()]}`;

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  at: Date,
  width = 390,
  macros = false,
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill(
    'textarea[aria-label="Profile text"]',
    fixtureProfile(day(0, 12), (c) => {
      // Track macros meal by meal (18 Dec): Tick it's done shows no protein.
      if (!macros) return;
      c.settings.track.food = 'mfp';
      c.settings.macroBy = 'meal';
    }),
  );
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const chosen = (p: Page) => p.locator('.daynav .dayb[aria-current="true"]');

test('a day gone by: its foods removed on its Diet page, and Back goes to Today on that day (r1b #1)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Monday: a quick protein add on Diet.
  const page = await open(browser, baseURL, 'daypages@example.com', day(0, 12), 390, true);
  await toTab(page, 'Nutrition');
  await page.getByRole('button', { name: '+20 g protein' }).click();
  await expect(page.locator('ul.foods li.row')).toContainText('Protein +20 g');
  // Tuesday: Diet is about Tuesday; Monday's food is on Monday's own page, opened from Today.
  await page.clock.setFixedTime(day(1, 9));
  await page.reload();
  await toTab(page, 'Nutrition');
  await expect(page.locator('ul.foods li.row')).toHaveCount(0);
  await toTab(page, 'Today');
  await page.locator('.daynav .dayb').nth(0).click();
  const rows = page.locator('#app .daypages');
  await expect(rows.getByRole('button', { name: /^Nutrition/ })).toContainText('20');
  await rows.getByRole('button', { name: /^Nutrition/ }).click();
  await expect(page.locator('#app .navbar h1')).toHaveText(`Nutrition · ${fmtD(day(0, 12))}`);
  await expect(page).toHaveURL(/#diet\/day\/\d{4}-\d{2}-\d{2}$/);
  await expect(page.locator('#tabs')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Protein +20 g' }).click();
  await expect(page.locator('#toast')).toContainText('Removed');
  await expect(page.locator('ul.foods li.row')).toHaveCount(0);
  // Back: Today, still on Monday, with the focus back on the row that opened the page.
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(chosen(page)).toContainText(String(day(0, 12).getDate()));
  await expect(rows.getByRole('button', { name: /^Nutrition/ })).toBeFocused();
  await expect(page).toHaveURL(/#today$/);
  // Its Exercise page, from its row, says what the goal had that day and shows the day's card.
  await rows.getByRole('button', { name: /^Exercise/ }).click();
  await expect(page.locator('#app .navbar h1')).toHaveText(`Exercise · ${fmtD(day(0, 12))}`);
  // L1 r2 #3: nothing was chosen that day, so nothing is suggested for it.
  await expect(page.locator('.traincard')).toContainText('Nothing logged');
  // Today itself has no such rows: Exercise and Diet are its tabs.
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(rows).toHaveCount(0);
  await page.context().close();
});

test('Plan week and Week review have their own week: Today stays on its day (r1a #1, r1b #3)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'ownweek@example.com', day(2, 10));
  // Today on last Wednesday.
  await page.getByRole('button', { name: 'Last week' }).click();
  const lastWed = day(-5, 10);
  await expect(chosen(page)).toContainText(String(lastWed.getDate()));
  // Plan week opens on Today's week, and its arrows move its own week only.
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  await expect(page.locator('.weeknav h2')).toHaveText(`Week of ${fmtD(day(-7, 10))}`);
  await page.locator('.weeknav').getByRole('button', { name: 'Next week' }).click();
  await page.locator('.weeknav').getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator('.weeknav h2')).toHaveText(`Week of ${fmtD(day(7, 10))}`);
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(chosen(page)).toContainText(String(lastWed.getDate()));
  // Week review opens on this week, whatever day Today is on.
  await openYou(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Week review/ })
    .click();
  await expect(page.locator('.weeknav h2')).toHaveText(`Week of ${fmtD(day(0, 10))}`);
  await page.locator('.weeknav').getByRole('button', { name: 'Previous week' }).click();
  await expect(page.locator('.weeknav h2')).toHaveText(`Week of ${fmtD(day(-7, 10))}`);
  await toTab(page, 'Today');
  await expect(chosen(page)).toContainText(String(lastWed.getDate()));
  await page.context().close();
});

test('the week arrows keep 44px on small phones, and the days stay round (r1a #2)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'arrows@example.com', day(2, 10), 320);
  for (const w of [320, 360, 375, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    for (const a of ['Last week', 'Next week']) {
      const b = await page.getByRole('button', { name: a }).boundingBox();
      expect(b?.width ?? 0, `${a} at ${w}`).toBeGreaterThanOrEqual(44);
      expect(b?.height ?? 0, `${a} at ${w}`).toBeGreaterThanOrEqual(44);
    }
    // Every day fits its column, its date still a circle.
    const dn = await page.locator('.daynav .dayb .dn').first().boundingBox();
    expect(Math.abs((dn?.width ?? 0) - (dn?.height ?? 0)), `round at ${w}`).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `no sideways scroll at ${w}`).toBe(w);
  }
  await page.context().close();
});

test("the food by week's choices fit one row on Trends; the lifts have their range (r1a #5, #8)", async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'macrow@example.com', day(2, 10), 390, true);
  // The food by week is on Trends since 14 Dec (something logged first, so Trends has charts).
  await toTab(page, 'Nutrition');
  await page.getByRole('button', { name: '+20 g protein' }).click();
  await page.goto('/#you/trends');
  const sec = page.getByRole('region', { name: /daily average by week/ });
  const tops = await sec
    .getByRole('radiogroup', { name: 'Macro' })
    .getByRole('radio')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops.length).toBeGreaterThanOrEqual(3);
  expect(new Set(tops).size).toBe(1);
  await expect(sec.getByRole('radio', { name: 'Protein' })).toHaveCount(1);
  // On Trends it follows the page's own range (14 Dec), so it has no range of its own.
  await expect(sec.getByRole('radiogroup', { name: 'Time range' })).toHaveCount(0);
  // Exercise's lifts have theirs.
  await toTab(page, 'Exercise');
  const lifts = page.getByRole('region', { name: 'Lifts' });
  await lifts.getByRole('radio', { name: 'All' }).click();
  await expect(lifts).toContainText('Lifts you log show here.');
  await lifts.getByRole('radio', { name: 'Month', exact: true }).click();
  await expect(lifts).toContainText('Lifts you log in the last month show here.');
  await page.context().close();
});

test('the now line, You, Settings and pages of an area switched off (r1a #4, #7, #16; r1b #7, #8)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'nownits@example.com', day(0, 12, 10), 390, true);
  // The now line's time: at least 11px, as every overline.
  const now = page.locator('.nowline .nl b');
  await expect(now).toHaveText('12:10');
  expect(Number.parseFloat(await now.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(11);
  // You: protein against the week's days ("4 of 7 days on target", the owner's option C, 11 Dec).
  await openYou(page);
  await expect(page.locator('#app dl.figs > div.s-eat')).toContainText(/\d+ of 7\s*days on target/);
  // Settings' Back says where it goes.
  await page.locator('#app').getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back to You' })).toHaveText('You');
  // Training and food off: their pages' addresses land on Today.
  await page.getByRole('button', { name: /^What you track/ }).click();
  // Phase L2: the areas are Exercise and Diet, each a switch.
  await page.getByRole('switch', { name: /^Exercise/ }).click();
  await page.getByRole('switch', { name: /^Nutrition/ }).click();
  await toTab(page, 'Today');
  for (const h of ['#exercise/programme', '#diet/ideas', '#diet/shopping', '#gym/trainer']) {
    await page.goto(`/${h}`);
    await expect(page.locator('#tabs'), h).toBeVisible();
    // Layout D: a page of an area that is off goes to Track's area that is still on (Study here).
    await expect(page.locator('#app.v-study'), h).toBeVisible();
    await expect(page, h).toHaveURL(/#study$/);
  }
  // An entry saved by an older version under an old address (#progress/week): going back to it shows Week review at
  // its new address.
  await page.evaluate(() => {
    history.replaceState(null, '', '#progress/week');
    history.pushState({ from: '#progress/week', sd: 1, under: '#progress/week' }, '', '#more/habits');
  });
  await page.reload();
  await expect(page.locator('#app .navbar h1')).toHaveText('Habits');
  await page.getByRole('button', { name: 'Back to Week review' }).click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Week review');
  await expect(page).toHaveURL(/#you\/week$/);
  await openSettings(page);
  await page.context().close();
});
