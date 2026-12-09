// Study, Eat and Progress (Phase G): one hero per tab like Today's, number tiles for figures, a faint example with
// one kind line and one action where a new person has nothing yet, the week grid drawn as fills, and made-up examples
// in the placeholders.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureBackup, fixtureProfile } from './fixture.ts';
import { toTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, data: boolean): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    const t = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', data ? fixtureBackup(t) : fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const show = (page: Page, name: string) =>
  page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name }).click();

test('Study, Eat and Progress each lead with one hero and number tiles', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'herodata@example.com', true);
  const hero = page.locator('#app .hero');

  await toTab(page, 'Study');
  await expect(hero).toHaveCount(1);
  const timer = page.getByRole('region', { name: 'Study timer' });
  await expect(timer).toHaveClass(/\bhero\b/);
  await expect(timer.locator('.bigtime')).toHaveText(/0:00/);
  await expect(timer.locator('.btn:not(.tonal):not(.text)')).toHaveText(['Start the study timer']);
  const tiles = page.locator('#app dl.figs dt');
  await expect(tiles).toHaveText(['This week', 'This month', 'Practice Exam']);
  await expect(page.locator('#app dl.figs > div', { hasText: 'Practice Exam' })).toContainText(/60\s*days/);
  await expect(page.getByRole('heading', { level: 2, name: 'Hours by week' })).toBeVisible();
  await expect(page.locator('.chart svg[aria-label="Study hours by week"]')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'By subject' })).toBeVisible();
  await expect(page.locator('#app .sample')).toHaveCount(0);
  // One helper sentence at most (review L6): the mechanics lines are gone.
  await expect(page.getByText(/To fix the time of a study block/)).toHaveCount(0);
  await expect(page.getByText(/The time is kept if you close the app/)).toHaveCount(0);

  await toTab(page, 'Eat');
  await expect(hero).toHaveCount(1);
  const eat = page.getByRole('region', { name: 'Protein today' });
  await expect(eat).toHaveClass(/\bhero\b/);
  await expect(eat.getByRole('heading', { level: 2 })).toHaveText(/^\d+ of 100 g$/);
  await expect(page.locator('#app .meals')).not.toContainText('suggested');
  await eat.getByRole('button', { name: 'Add food' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Add food' })).toBeVisible();
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await expect(eat.getByRole('button', { name: 'Add food' })).toBeFocused();

  await toTab(page, 'Progress');
  await show(page, 'Week');
  await expect(hero).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'This week', exact: true })).toHaveClass(/\bhero\b/);
  await show(page, 'Trends');
  await expect(hero).toHaveCount(1);
  // The macro is a segmented control, not chips (single choice).
  await expect(page.getByRole('radiogroup', { name: 'Macro' }).getByRole('radio')).toHaveCount(5);
  await expect(page.locator('#app .chips')).toHaveCount(0);
  await expect(page.locator('#app dl.figs dt').first()).toBeVisible();
  await page.context().close();
});

test('the week grid is drawn as fills, and the week plan says what each choice means', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekfills@example.com', true);
  await toTab(page, 'Progress');
  await show(page, 'Week');
  const cells = page.locator('.weekgrid tbody td');
  expect(await cells.count()).toBeGreaterThan(20);
  // No "0/4" text in the cells: each is a fill, with the count for screen readers.
  for (const t of await page.locator('.weekgrid tbody td [aria-hidden="true"]').allInnerTexts())
    expect(t).not.toMatch(/\d+\/\d+/);
  await expect(
    page
      .locator('.weekgrid tbody td .sr')
      .filter({ hasText: /^\d+ of \d+/ })
      .first(),
  ).toBeAttached();
  await expect(page.locator('.weekgrid td.part .fill, .weekgrid td.full .fill').first()).toBeVisible();
  await expect(page.getByText('Done out of planned for each day. Tap a day to open it.')).toHaveCount(0);
  const plan = page.getByRole('radiogroup', { name: 'Plan the week as' });
  await expect(plan.getByRole('radio', { name: /^Busy/ })).toContainText(/2 workouts.*2 h 30 study/);
  await expect(plan.getByRole('radio', { name: /^Away/ })).toContainText('Days off from today');
  await expect(page.getByText(/Busy: a workout fewer and half the study/)).toHaveCount(0);
  await page.context().close();
});

test('a new person sees a faint example, one kind line and one action, never an empty page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'heroempty@example.com', false);
  const ghost = page.locator('#app .sample');

  await toTab(page, 'Study');
  await expect(page.locator('#app .hero')).toHaveCount(1);
  await expect(ghost).toHaveCount(1);
  await expect(ghost.locator('.sampleart')).toHaveAttribute('aria-hidden', 'true');
  await expect(ghost.locator('.sampleart svg')).toBeAttached();
  await expect(ghost.locator('p')).toHaveText('Your study hours build up here, week by week.');
  await expect(ghost.getByRole('button')).toHaveText(['Log study time']);
  await expect(page.getByText(/No study logged/)).toHaveCount(0);

  await toTab(page, 'Eat');
  await expect(page.locator('#app .hero')).toHaveCount(1);
  await expect(ghost).toHaveCount(1);
  await expect(ghost.locator('p')).toHaveText('Each day’s protein shows here as you log it.');
  await expect(ghost.getByRole('button')).toHaveText(['See meal ideas']);

  await toTab(page, 'Progress');
  await expect(page.getByRole('region', { name: 'This week', exact: true })).toContainText('Nothing to count yet');
  await show(page, 'Trends');
  await expect(page.getByRole('heading', { level: 2, name: 'Nothing to chart yet' })).toBeVisible();
  await expect(page.getByText('Your progress starts here')).toHaveCount(0);
  await expect(ghost).toHaveCount(1);
  await expect(ghost.locator('.sampleart svg').first()).toBeAttached();
  await expect(ghost.getByRole('button')).toHaveText(['Go to Today']);
  // The weigh-in is the hero's one button.
  await page.locator('#app .hero').getByRole('button', { name: 'Add a weigh-in' }).click();
  await expect(page.locator('#sheet').getByLabel('Weight in kg')).toBeVisible();
  await page.context().close();
});

test('made-up examples in the placeholders', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'privacyph@example.com', false);
  await toTab(page, 'Study');
  await page.getByRole('button', { name: 'Add a subject' }).click();
  await expect(page.getByLabel('New subject')).toHaveAttribute('placeholder', 'e.g. Subject A');
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  await page.getByRole('button', { name: 'Add a subject' }).click();
  await expect(page.locator('#sheet').getByRole('textbox', { name: 'Subject' })).toHaveAttribute(
    'placeholder',
    'e.g. Subject A',
  );
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: /^Exam/ }).click();
  await expect(page.locator('#sheet').getByRole('textbox', { name: 'Exam name' })).toHaveAttribute(
    'placeholder',
    'e.g. Practice Exam',
  );
  await page.context().close();
});

/** Words split across lines inside `sel`: each word is measured on its own and must sit on one line. */
const brokenWords = (p: Page, sel: string) =>
  p.locator(sel).evaluateAll((els) => {
    const out: string[] = [];
    for (const el of els) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode())
        // Words joined by no-break spaces ("1\u00a0h") count as one: they must stay on one line too (G r2 #4).
        for (const m of (n.textContent ?? '').matchAll(/[^ \t\n\r]+/g)) {
          const r = document.createRange();
          r.setStart(n, m.index ?? 0);
          r.setEnd(n, (m.index ?? 0) + m[0].length);
          const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
          if (tops.size > 1) out.push(m[0]);
        }
    }
    return out;
  });

test('at 320px with large text: the week grid fits, schedule words stay whole, and day buttons are 44px', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'narrowtabs@example.com', true);
  await page.setViewportSize({ width: 320, height: 700 });
  const big = async (): Promise<void> => {
    await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  };
  const sideways = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // Progress's week grid fits the screen, with nothing to scroll inside it either (F review r2 #4).
  await toTab(page, 'Progress');
  await show(page, 'Week');
  await big();
  expect(await sideways()).toBe(0);
  expect(await page.locator('.weekgrid-wrap').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  // Today's schedule never breaks a word in the middle ("sandwic|h").
  await toTab(page, 'Today');
  await big();
  expect(await brokenWords(page, '#app .timeline .what')).toEqual([]);
  expect(await sideways()).toBe(0);
  // Schedule's day buttons are 44px wide and tall, however many rows that takes.
  await page.goto('/#more/schedule');
  await big();
  for (const r of await page.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').all()) {
    const b = await r.boundingBox();
    expect(b?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await page.context().close();
});

test('G review: the Study hero’s overline is overline size, the exam tile has its date, and Trends keeps one helper line', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'gfixdata@example.com', true);
  await toTab(page, 'Study');
  // An overline that is a heading still reads as an overline: 11px, not the hero's title size (r1a #1).
  await expect(page.locator('#tm-h')).toHaveCSS('font-size', '11px');
  // The exam's countdown says when it is (r1b #3).
  await expect(page.locator('#app dl.figs > div', { hasText: 'Practice Exam' })).toContainText(
    /60\s*days · \d{1,2} [A-Z][a-z]{2}/,
  );
  // Trends: one helper line; what the charts mean is behind the info button (r1a #4).
  await toTab(page, 'Progress');
  await show(page, 'Trends');
  for (const gone of [/Dots are weigh-ins/, /Best set in this period/, /Dashed line/, /Change since your first/])
    await expect(page.locator('#app').getByText(gone)).toHaveCount(0);
  // The hero's line is the one helper line on the screen.
  await expect(page.locator('#app small.foot')).toHaveCount(0);
  const info = page.getByRole('button', { name: 'About these charts' });
  await info.click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'About these charts' })).toBeVisible();
  await expect(sheet).toContainText('Targets count only the days you’ve been on the plan.');
  await expect(sheet).toContainText('the line is the seven-day average');
  await expect(sheet).toContainText('the best set in this period');
  await expect(sheet).toContainText('the dashed line is your target');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(info).toBeFocused();
  // The week: named by its Monday, the plan question doesn't repeat "This week" (r1a #12), and a day gone by with
  // nothing done has an edge you can see (r1a #10).
  await show(page, 'Week');
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await expect(page.getByRole('radiogroup', { name: 'Plan the week as' })).toBeVisible();
  await expect(page.locator('.weekgrid tbody td:is(.zero,.part,.full):not(.future)').first()).toHaveCSS(
    'box-shadow',
    /inset/,
  );
  await page.context().close();
});

test('G review: Eat says when MyFitnessPal totals leave out protein or calories, and offers no meal ideas there', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'gfixmfp@example.com', false);
  await toTab(page, 'Eat');
  // A unit after a target has its space: "/ 200 g" (r1b #8).
  await page.getByRole('button', { name: 'Show carbs, fat and fibre' }).click();
  await expect(page.locator('#app dl.figs').first()).toContainText(/\/ \d+ g/);
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^What you track/ }).click();
  await page.getByLabel('MyFitnessPal totals').check();
  await toTab(page, 'Eat');
  // An empty week in this mode has no "See meal ideas" (r1b #2).
  await expect(page.locator('#app .sample')).toHaveCount(1);
  await expect(page.locator('#app .sample').getByRole('button')).toHaveCount(0);
  // Totals with calories only: protein is "not entered", not 0 (r1b #1)...
  const sheet = page.locator('#sheet'),
    hero = page.locator('.eathero');
  await page.getByRole('button', { name: 'Enter MyFitnessPal totals' }).click();
  await sheet.getByLabel('Calories', { exact: true }).fill('1500');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Protein not entered');
  await expect(hero.locator('.herobar')).toHaveCount(0);
  await expect(hero).toContainText('1500 of');
  // ...and with protein only, calories are.
  await page.getByRole('button', { name: 'Update MyFitnessPal totals' }).click();
  await sheet.getByLabel('Calories', { exact: true }).fill('');
  await sheet.getByLabel('Protein (g)').fill('90');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('90 of 100 g');
  await expect(hero).toContainText('Calories not entered');
  await page.context().close();
});

/** Figures that run onto a second line ("0 of 7" with "of 7" under it): each must stay on one line. */
const wrapped = (p: Page, sel: string) =>
  p.locator(sel).evaluateAll((els) =>
    els
      .filter((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1;
      })
      .map((el) => el.textContent ?? ''),
  );
/** What sticks out sideways: the page itself, and any figure tile or row wider than its box. */
const overflow = (p: Page) =>
  p.evaluate(() => {
    const out: string[] = [];
    const d = document.documentElement;
    if (d.scrollWidth > d.clientWidth) out.push(`page ${d.scrollWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>(
      // The week grid's row names ("Move", "Study") and the targets' figures ("0 of 7") too (G r2 #2).
      '#app .figs > div, #app .figs dt, #app .btn, #app h1, #app h2, #app .seg button, #app .weekgrid th, #app .targets b',
    ))
      if (el.scrollWidth > el.clientWidth + 1)
        out.push(`${el.className || el.tagName}: ${el.textContent?.slice(0, 30)}`);
    // A row's "···" reaches 10px into the card's padding on purpose; anything further is cut off.
    for (const el of document.querySelectorAll<HTMLElement>('#app .row'))
      if (el.scrollWidth > el.clientWidth + 12)
        out.push(`row ${el.scrollWidth - el.clientWidth}: ${el.textContent?.slice(0, 30)}`);
    return out;
  });
const WORDS = '#app h1, #app h2, #app .what, #app dt, #app dd, #app .btn, #app .over, #app .lifts .ln, #app .targets b';
/** On the tabs, the schedule rows' lines too: a length such as "1\u00a0h" never splits (G r2 #4). */
const TAB_WORDS = `${WORDS}, #app .timeline .row small`;

test('at 320px with large text, every tab fits: nothing sideways, no word broken, no figure cut off', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'narrowall@example.com', true);
  await page.setViewportSize({ width: 320, height: 700 });
  const big = async (): Promise<void> => {
    await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  };
  for (const [tab, view] of [
    ['Today', ''],
    ['Study', ''],
    ['Train', ''],
    ['Eat', ''],
    ['Progress', 'Week'],
    ['Progress', 'Trends'],
  ] as const) {
    await toTab(page, tab);
    if (view) await show(page, view);
    await big();
    expect(await overflow(page), `${tab} ${view}`).toEqual([]);
    expect(await brokenWords(page, TAB_WORDS), `${tab} ${view}`).toEqual([]);
    expect(await wrapped(page, '#app .targets b'), `${tab} ${view}`).toEqual([]);
    if (tab === 'Today') {
      // A study row's length is joined by no-break spaces, so "1 h 30" never splits across lines (G r2 #4).
      const subs = await page.locator('#app .timeline .row small').allInnerTexts();
      expect(subs.some((x) => /\d\u00a0h/.test(x))).toBe(true);
      expect(subs.filter((x) => /\d h\b/.test(x))).toEqual([]);
    }
  }
  await page.context().close();
});

test('at 320px with large text, every set-up step fits', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 700 } });
  await ctx.addCookies([{ name: 'testuser', value: 'narrowsetup@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Build my plan' }).click();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
    const h = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
    expect(await overflow(page), h).toEqual([]);
    expect(await brokenWords(page, WORDS), h).toEqual([]);
    if (!(await next.count())) break;
    await next.click();
  }
  await expect(page.getByRole('button', { name: 'Create my plan' })).toBeVisible();
  await ctx.close();
});

test('G review: a picker sheet whose field goes away (changed on another phone) closes rather than stays empty', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'pickgone@example.com', true);
  await toTab(page, 'Study');
  await page
    .locator('#app')
    .getByRole('button', { name: /^Subject/ })
    .first()
    .click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('radio', { name: 'Subject A' })).toBeVisible();
  // The same person on another phone removes both subjects, so Study's subject field goes.
  const other = await open(browser, baseURL, 'pickgone@example.com', true);
  await other.locator('#app .pagehead .me').click();
  await other.getByRole('button', { name: /^Targets and dates/ }).click();
  for (const s of ['Subject A', 'Subject B']) await other.getByRole('button', { name: `Remove ${s}` }).click();
  await expect(other.getByText('None yet.', { exact: false })).toBeVisible();
  await expect
    .poll(() => other.evaluate(async () => /"subjects":\[\]/.test(await (await fetch('/api/docs')).text())))
    .toBe(true);
  // Back on the first phone, the account's copy comes in: the field has gone, and so has its sheet.
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(sheet).toHaveCount(0);
  await other.context().close();
  await page.context().close();
});
