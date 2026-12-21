// The whole app in a real browser: two people, two phones for one person, offline, sync conflicts,
// hostile text, undo, expired sign-in, a shared phone, deleting data and signing out.
// Every check is a soft assertion, so one run reports all of them.
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { fixtureProfile, MARK } from './fixture.ts';
import { addToToday, openSettings, toTrends, goTab, here, setHandle, setupFlow } from './shell.ts';
import { pickBorn } from './pick.ts';

type Row = { user: string; name: string; t: number };
const db = async (page: Page): Promise<Row[]> => (await page.request.get('/__db')).json();
const mode = (page: Page, m: 'ok' | 'down' | 'expired') => page.request.post('/__mode', { data: m });
// Settings is a row on You, behind the round initial button at the top of each tab; everything else is a tab.
// You and Settings cover the tab bar, so going to a tab from them closes them first (Escape).
const tab = async (page: Page, t: string): Promise<void> => {
  if (t === 'Settings') return openSettings(page);
  if (!(await page.locator('#tabs').count())) await page.keyboard.press('Escape');
  await goTab(page, t);
};
const check = (name: string, ok: boolean) => expect.soft(ok, name).toBe(true);
/** Every phone's clock: Monday of this week at 09:00, a weekday, so Today has more than one row to tick whatever day
 *  the test runs (the test plan's weekend has one: final review r1 S1). */
const n = new Date();
const AT = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0);

async function phone(
  browser: Browser,
  baseURL: string,
  user: string,
  errors: string[],
  dark = false,
): Promise<[BrowserContext, Page]> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  page.on('pageerror', (e) => errors.push(`${user} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(`${user} console: ${m.text()}`);
  });
  await page.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`CSP VIOLATION ${e.violatedDirective} ${e.blockedURI}`),
    ),
  );
  return [ctx, page];
}

test('the whole app, end to end', { tag: '@smoke' }, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const errors: string[] = [];
  const alex = 'alex@example.com',
    samEmail = 'sam@example.com';

  // Alex, phone A: a new account starts blank, and she imports her profile.
  const [ca, a] = await phone(browser, baseURL, alex, errors);
  await a.goto('/');
  await a.waitForTimeout(1000);
  check(
    "a new account starts on the setup screen, not anyone's plan",
    (await a.locator('text=Your whole day, on one plan').count()) === 1 && (await a.locator('#tabs').count()) === 0,
  );
  await a.click('text=I was sent a profile file');
  await a.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await a.click('text=Import and start');
  await a.waitForTimeout(1800);
  check('importing a profile opens the plan', (await a.locator('#tabs').count()) === 1);
  check('the app opens on Today', (await here(a).innerText()).trim() === 'Today');
  await tab(a, 'Today');
  check(
    'her profile is saved to her account',
    (await db(a)).some((r) => r.user === alex && r.name === 'cfg'),
  );
  check('her plan is on screen', (await a.innerText('#app')).includes(MARK.block));
  await a.locator(':is(ul.timeline, ul.habits) li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
  await a.waitForTimeout(1700);
  check(
    'ticking a row saves a day to her account',
    (await db(a)).some((r) => r.user === alex && r.name.startsWith('m-')),
  );
  const ticked = await a.locator('li.row.done').count();

  // Sam, a separate account: blank, and he goes through set-up.
  const [, t] = await phone(browser, baseURL, samEmail, errors);
  await t.goto('/');
  await t.waitForTimeout(1000);
  check(
    "a second person sees a blank set-up, not Alex's plan",
    (await t.locator('text=Your whole day, on one plan').count()) === 1,
  );
  await t.click('text=Get started');
  // About you and the areas (one screen since 14 Dec), then the set-up flow (15 Dec).
  check('set-up asks About you', (await t.getByRole('heading', { level: 1, name: 'About you' }).count()) === 1);
  await t.getByLabel('First name').fill('Sam');
  await t.getByLabel('Last name (optional)').fill('Lee');
  await t.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  await pickBorn(t, 'March', 1996);
  await setHandle(t, 'app_sam_lee');
  // Two pages (onboarding redesign, 20 Dec): then which areas.
  await t.getByRole('button', { name: 'Next', exact: true }).click();
  check(
    'and which areas',
    (await t.getByRole('heading', { level: 1, name: 'What should Slancio plan?' }).count()) === 1,
  );
  for (const a of ['Exercise', 'Nutrition', 'Study', 'Your week'])
    await t.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await t.click('text=Create my plan');
  // The set-up flow (15 Dec): each area chosen, one screen each, then the last look and Today.
  await setupFlow(t);
  check('the areas are set up in the flow', (await t.locator('.setupcard').count()) === 0);
  await t.waitForTimeout(1800);
  await tab(t, 'Today');
  const tomText = await t.innerText('body');
  check('the set-up screens create a plan', (await t.locator('#tabs').count()) === 1 && tomText.includes('Schedule'));
  check("Sam does not see any of Alex's plan", !Object.values(MARK).some((m) => tomText.includes(m)));
  check(
    "Sam's plan is stored under Sam only",
    (await db(t)).some((r) => r.user === samEmail && r.name === 'cfg'),
  );

  // Alex, phone B: everything follows her.
  const [, bp] = await phone(browser, baseURL, alex, errors);
  await bp.goto('/');
  await bp.waitForTimeout(1500);
  await tab(bp, 'Today');
  check(
    "Alex's second phone gets her plan and ticks, with no set-up screen",
    (await bp.locator('li.row.done').count()) === ticked &&
      (await bp.locator('text=Your whole day, on one plan').count()) === 0,
  );

  // Two phones change the same month at once: both changes survive.
  const td = new Date(AT),
    yd = new Date(td.getTime() - 86_400_000);
  if (yd.getMonth() === td.getMonth()) {
    const yBtn = (p: Page) =>
      p
        .getByRole('button', {
          name: new RegExp(`^\\w+ ${yd.getDate()} ${yd.toLocaleString('en-GB', { month: 'short' })}`),
        })
        .first();
    // Weeks start on Monday, so on a Monday yesterday is in last week's strip: step back a week first.
    const showYesterday = async (p: Page): Promise<void> => {
      if (td.getDay() === 1) await p.getByRole('button', { name: 'Last week' }).first().click();
      await yBtn(p).click();
    };
    await showYesterday(bp);
    await bp.waitForTimeout(300);
    // The day's done count, as the ring in the hero says it.
    const doneOf = async (p: Page): Promise<number> =>
      Number(((await p.locator('.todayhero .ringbtn').getAttribute('aria-label')) ?? '').match(/^(\d+)/)?.[1] ?? -1);
    const bBefore = await doneOf(bp);
    await bp.locator(':is(ul.timeline, ul.habits) li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
    await bp.waitForTimeout(2600);
    const aBefore = await doneOf(a);
    await a.locator(':is(ul.timeline, ul.habits) li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
    await a.waitForTimeout(3500);
    await a.reload();
    await a.waitForTimeout(1500);
    const aToday = await doneOf(a);
    await showYesterday(a);
    await a.waitForTimeout(300);
    const aYday = await doneOf(a);
    check('two phones changing the same month keep both changes', aToday === aBefore + 1 && aYday === bBefore + 1);
    await a.getByRole('button', { name: 'Back to today' }).click();
  }

  // Gym.
  await tab(a, 'Exercise');
  check('the gym screen shows her workout', (await a.innerText('#app')).includes(MARK.workout));
  await a.click('button:has-text("Start workout")');
  const kg1 = a.getByLabel(/ set 1 weight in kg$/);
  await kg1.fill('20');
  await kg1.press('Enter');
  await a.click('button[aria-label="Set 1 done"]');
  await a.waitForTimeout(400);
  check(
    'logging a set starts the rest timer, in the workout dock',
    (await a.locator('#app.v-workout .wdock .rest').count()) === 1,
  );
  await a.click('.wdock button:has-text("Skip")');
  await a.getByRole('button', { name: 'Minimise workout' }).click();

  // Food, offline and then back online.
  await tab(a, 'Nutrition');
  // A meal is an idea until it is logged (Phase I): its row opens its sheet, and "I had the idea" logs it.
  const firstMeal = (p: Page) => p.locator('ul.meals li.row').first();
  if (await firstMeal(a).evaluate((li) => li.classList.contains('done'))) {
    await firstMeal(a).locator('button.rowbtn').click(); // start from not had
    await a.locator('#sheet').getByRole('button', { name: 'Not had after all' }).click();
  }
  await expect(firstMeal(a)).not.toHaveClass(/\bdone\b/);
  await mode(a, 'down');
  await firstMeal(a).locator('button.rowbtn').click();
  await a
    .locator('#sheet')
    .getByRole('button', { name: /^I had the idea/ })
    .click();
  await a.waitForTimeout(2500);
  await tab(a, 'Settings');
  await a.click('text=Backup, export and delete');
  check('offline status is shown', (await a.innerText('#syncnote')).includes('Offline'));
  await mode(a, 'ok');
  await a.evaluate(() => window.dispatchEvent(new Event('online')));
  await a.waitForTimeout(2500);
  check(
    'changes made offline reach the account when back online',
    (await a.innerText('#syncnote')).includes('Saved to your account'),
  );
  await bp.reload();
  await bp.waitForTimeout(1500);
  await tab(bp, 'Nutrition');
  check(
    'the other phone gets the meal logged offline',
    await firstMeal(bp).evaluate((li) => li.classList.contains('done')),
  );

  // Trends (Progress's charts, on You since Phase L1) and the body log.
  await toTrends(a);
  await a.click('button[aria-label="Log body"] >> nth=0');
  await a.click('#sheet button:has-text("Measurements, photos")');
  await a.fill('input[aria-label^="Weight on"]', '58.4');
  await a.press('input[aria-label^="Weight on"]', 'Enter');
  await a.fill('label:has-text("Waist (cm)") input', '70');
  await a.click('button:has-text("Save for") >> nth=0');
  await a.click('button[aria-label="Back to Trends"]');
  await a.waitForTimeout(300);
  check('weight shows on the chart', (await a.locator('.chart svg[aria-label="Weight trend"]').count()) === 1);

  // More: editors and sheets.
  await tab(a, 'Settings');
  // The week's schedule is Settings' Your week row (14 Dec: one row per area).
  await a.getByRole('button', { name: /^Your week/ }).click();
  await a.getByRole('button', { name: /^Monday/ }).click();
  await a.click('ul.rows li.row > button.rowbtn >> nth=0');
  await a.keyboard.press('Escape');
  await a.waitForTimeout(200);
  check('Escape closes a sheet', (await a.locator('#sheet').count()) === 0);
  await a.getByRole('button', { name: 'Back to Your week' }).click();
  await a.getByRole('button', { name: 'Back to Settings' }).click();
  const bg = async () =>
    (await a.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg'))).trim();
  // Appearance: Theme (Auto, Light, Dark) and Accent, on their own page.
  await a.getByRole('button', { name: /^Appearance/ }).click();
  const theme = (n: string) => a.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: n });
  check(
    'the theme is Auto (follow the phone) by default',
    (await theme('Auto').getAttribute('aria-checked')) === 'true',
  );
  await theme('Dark').click();
  await a.waitForTimeout(200);
  check('picking Dark turns the app dark', (await bg()) === '#0e0d10');
  await a.reload();
  // A reload stays on the page (its address is #more/appearance).
  await a.getByRole('heading', { name: 'Appearance', level: 1 }).waitFor();
  check('the chosen theme survives a reload', (await bg()) === '#0e0d10');
  await theme('Light').click();
  await a.waitForTimeout(200);
  check('picking Light turns it light again', (await bg()) === '#f6f4ef');
  await theme('Auto').click();
  check('Auto can be picked again', (await theme('Auto').getAttribute('aria-checked')) === 'true');
  await a.getByRole('button', { name: 'Back to Settings' }).click();

  // Injection: hostile text shows as text and never runs.
  const evil = '<img src=x onerror="window.__pwned=1">';
  await a.getByRole('button', { name: 'Back to You' }).click();
  await tab(a, 'Today');
  await addToToday(a);
  await a.fill('label:has-text("What is it") input', evil);
  await a.locator('#sheet .shead').getByRole('button', { name: 'Add', exact: true }).click();
  await a.waitForTimeout(2500);
  check(
    'hostile text is shown as plain text and does not run',
    (await a.innerText('#app')).includes(evil) &&
      (await a.evaluate(() => (window as { __pwned?: number }).__pwned)) === undefined,
  );

  // Undo instead of "are you sure".
  await a.click('ul.rows li.row:has-text("onerror") button.dots');
  await a.click('#sheet button:has-text("Remove from today")');
  await a.waitForTimeout(300);
  const gone = !(await a.innerText('#app')).includes(evil);
  await a.click('#toast button:has-text("Undo")');
  await a.waitForTimeout(300);
  check('removing something offers Undo, and Undo puts it back', gone && (await a.innerText('#app')).includes(evil));
  await addToToday(a);
  await a.locator('#sheet .shead').getByRole('button', { name: 'Add', exact: true }).click();
  await a.waitForTimeout(200);
  check(
    'a form problem is shown inside the form and announced',
    (await a.locator('#sheet .err[role=alert]').count()) === 1,
  );
  await a.keyboard.press('Escape');

  // Expired sign-in.
  await mode(a, 'expired');
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await a.waitForTimeout(1500);
  check(
    'an expired sign-in shows the sign-in banner',
    (await a.locator('text=Your sign-in has expired').count()) === 1,
  );
  await mode(a, 'ok');

  // Dark mode loads cleanly.
  const [, dk] = await phone(browser, baseURL, alex, errors, true);
  await dk.goto('/');
  await dk.waitForTimeout(1500);
  await tab(dk, 'Exercise');

  // A shared phone: Sam signs in on Alex's phone without her signing out.
  await ca.addCookies([{ name: 'testuser', value: samEmail, url: baseURL }]);
  await a.reload();
  await a.waitForTimeout(1500);
  const shared = await a.innerText('body');
  const left = await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('plantracker:m-')));
  check(
    "a different person on the same phone never sees the previous person's data",
    !shared.includes(MARK.block) && !shared.includes(evil) && left.length === 0,
  );
  await ca.addCookies([{ name: 'testuser', value: alex, url: baseURL }]);
  await a.reload();
  await a.waitForTimeout(1500);
  check("switching back loads Alex's data from her account", (await a.innerText('#app')).includes(evil));

  // Sam deletes all his data (kept 7 days, so it can be restored: delete-undo.spec.ts). He stays signed in.
  await tab(t, 'Settings');
  await t.click('text=Backup, export and delete');
  await t.click('button:has-text("Delete all my data")');
  await t.click('#sheet button:has-text("Delete for good now")');
  check(
    'deleting for good needs the word DELETE typed first',
    await t.locator('#sheet').getByRole('button', { name: 'Delete for good', exact: true }).isDisabled(),
  );
  await t.click('#sheet button[aria-label="Back to Delete all data"]');
  await Promise.all([t.waitForNavigation(), t.click('#sheet button:has-text("Delete all data")')]);
  await t.getByRole('region', { name: /^Your old data can be restored until/ }).waitFor();
  const afterDelete = await db(a);
  check(
    'deleting removes every row for that person and nobody else',
    !afterDelete.some((r) => r.user === samEmail) && afterDelete.some((r) => r.user === alex),
  );

  // Export her profile, then sign out.
  await tab(a, 'Settings');
  await a.click('text=Backup, export and delete');
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('text=Export my profile')]);
  const path = await dl.path();
  const { readFile } = await import('node:fs/promises');
  const prof = JSON.parse(await readFile(path, 'utf8')) as { kind?: string; docs: Record<string, unknown> };
  check(
    'the exported profile holds the plan only, no logged days',
    prof.kind === 'setup' && Object.keys(prof.docs).join() === 'cfg',
  );
  // Sign out is a row on the Settings hub.
  await a.getByRole('button', { name: 'Back to Settings' }).click();
  await a.getByRole('button', { name: 'Sign out' }).click();
  await Promise.all([a.waitForNavigation(), a.click('#sheet button:has-text("Sign out")')]);
  const st = await ca.storageState();
  const mine = st.origins.flatMap((o) => o.localStorage.map((i) => i.name)).filter((n) => n.startsWith('plantracker'));
  check("signing out removes this phone's copy", a.url().endsWith('/cdn-cgi/access/logout') && mine.length === 0);

  check('no security policy violations', !errors.some((e) => e.includes('CSP')));
  expect.soft(errors, 'no errors in the browser').toEqual([]);
});
