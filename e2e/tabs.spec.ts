// Study, Eat and Progress (Phase G): one hero per tab like Today's, number tiles for figures, a faint example with
// one kind line and one action where a new person has nothing yet, the week grid drawn as fills, and made-up examples
// in the placeholders.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureBackup, fixtureProfile } from './fixture.ts';
import {
  lastWeek,
  openSettings,
  openYou,
  toTab,
  toTrends,
  toWeekReview,
  goTab,
  setupFlow,
  closeSettings,
} from './shell.ts';
import { addSubject, exerciseSessions, logFood, pickBorn, pickOption, pickSplit, pickTicks, pickTime } from './pick.ts';

/** Track macros meal by meal (18 Dec): the meals list with Add food on the hero. */
function withMacroBy(backup: string, macros: boolean): string {
  if (!macros) return backup;
  const b = JSON.parse(backup) as { docs: { cfg: { data: { settings: Record<string, unknown> } } } };
  b.docs.cfg.data.settings.macroBy = 'meal';
  return JSON.stringify(b);
}
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  data: boolean,
  at?: Date,
  macros = false,
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // The phone's clock, fixed at `at` (the made-up data then ends the day before it).
  if (at) await page.clock.setFixedTime(at);
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    const t = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    await welcome.click();
    await page.fill(
      'textarea[aria-label="Profile text"]',
      data
        ? withMacroBy(fixtureBackup(t, macros ? 'mfp' : 'meals'), macros)
        : fixtureProfile(undefined, (c) => {
            if (macros) c.settings.track.food = 'mfp';
          }),
    );
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('Study and Diet each lead with one hero and number tiles; Trends has none', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Track macros (18 Dec): Diet's hero is protein then.
  const page = await open(browser, baseURL, 'herodata@example.com', true, undefined, true);
  const hero = page.locator('#app .hero');

  await toTab(page, 'Study');
  await expect(hero).toHaveCount(1);
  const timer = page.getByRole('region', { name: 'Study timer' });
  await expect(timer).toHaveClass(/\bhero\b/);
  await expect(timer.locator('.bigtime')).toHaveText(/0:00/);
  await expect(timer.locator('.btn:not(.tonal):not(.text)')).toHaveText(['Start timer']);
  // Phase L5 (design), deliberately: each study plan's card, with its exams, in place of the number tiles. The week's
  // hours: the tab's top line until the owner's navigation (11 Dec); now the plan's card.
  await expect(page.locator('#app dl.figs')).toHaveCount(0);
  await expect(page.locator('#app .plancard .pline').first()).toContainText(/this week/);
  await expect(page.getByRole('list', { name: 'Exams for Practice Exam' })).toContainText(/in 60 days/);
  await expect(page.getByRole('heading', { level: 2, name: 'Hours by week' })).toBeVisible();
  await expect(page.locator('.chart svg[aria-label="Study hours by week"]')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'By subject' })).toBeVisible();
  await expect(page.locator('#app .sample')).toHaveCount(0);
  // One helper sentence at most (review L6): the mechanics lines are gone.
  await expect(page.getByText(/To fix the time of a study block/)).toHaveCount(0);
  await expect(page.getByText(/The time is kept if you close the app/)).toHaveCount(0);

  await toTab(page, 'Nutrition');
  await expect(hero).toHaveCount(1);
  const eat = page.getByRole('region', { name: 'Protein today' });
  await expect(eat).toHaveClass(/\bhero\b/);
  await expect(eat.getByRole('heading', { level: 2 })).toHaveText(/^\d+ of 100 g$/);
  await expect(page.locator('#app .meals')).not.toContainText('suggested');
  await eat.getByRole('button', { name: 'Add food' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Add food' })).toBeVisible();
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await expect(eat.getByRole('button', { name: 'Add food' })).toBeFocused();

  // The food by week left Nutrition for Trends (14 Dec), a page of You with no hero of its own. The macro is a
  // segmented control, not chips; five choices there, protein among them.
  await expect(page.getByRole('radiogroup', { name: 'Macro' })).toHaveCount(0);
  await toTrends(page);
  await expect(page.getByRole('radiogroup', { name: 'Macro' }).getByRole('radio')).toHaveCount(5);
  await expect(page.locator('#app .macbox .chips')).toHaveCount(0);
  await expect(hero).toHaveCount(0);
  await expect(page.locator('#app dl.figs dt').first()).toBeVisible();
  await page.context().close();
});

test('the week grid is drawn as fills, and the week plan says what each choice means', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Last week's Wednesday: the data ends the day before, so its week has days done on any day the test runs.
  const page = await open(browser, baseURL, 'weekfills@example.com', true, lastWeek(2));
  await toWeekReview(page);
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
  // The week's plan is on Plan week (Phase L1), from Today's schedule heading.
  await toTab(page, 'Today');
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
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

  // Study's and Nutrition's week charts are the real (empty) weeks, never a made-up example (combined review, 14 Dec).
  await toTab(page, 'Study');
  await expect(page.locator('#app .hero')).toHaveCount(1);
  await expect(ghost).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Hours by week' })).toBeVisible();
  await expect(page.getByText(/No study logged/)).toHaveCount(0);

  await toTab(page, 'Nutrition');
  await expect(page.locator('#app .hero')).toHaveCount(1);
  await expect(ghost).toHaveCount(0);
  // Tick it's done (18 Dec): the hero counts meals; no protein week.
  await expect(page.locator('#app .pwline')).toHaveCount(0);

  // You's week review has nothing to count yet; Trends shows its example.
  await openYou(page);
  // Nobody is counted against before they have logged anything (L1 r1b #4).
  await expect(page.getByRole('button', { name: /^Week review/ })).toHaveText(/^Week review\s*Nothing to count yet$/);
  await toTrends(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Nothing to chart yet' })).toBeVisible();
  await expect(page.getByText('Your progress starts here')).toHaveCount(0);
  await expect(ghost).toHaveCount(1);
  await expect(ghost.locator('.sampleart svg').first()).toBeAttached();
  await expect(ghost.getByRole('button')).toHaveText(['Go to Today']);
  // You's Body row (the owner's navigation, 11 Dec: it was a section with a weigh-in button) opens the Body log.
  await openYou(page);
  await page.locator('#app').getByRole('button', { name: /^Body/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Body log' })).toBeVisible();
  await page.context().close();
});

test('made-up examples in the placeholders', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'privacyph@example.com', false);
  await toTab(page, 'Study');
  // Phase L5: a subject is added from the timer's "···"; a new plan's name has a made-up example too.
  await page.getByRole('button', { name: 'More for the study timer' }).click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Add a subject/ })
    .click();
  await expect(page.locator('#sheet').getByRole('textbox', { name: 'Subject' })).toHaveAttribute(
    'placeholder',
    'e.g. Subject A',
  );
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Add a plan' }).click();
  await expect(page.locator('#sheet').getByRole('textbox', { name: 'Plan name' })).toHaveAttribute(
    'placeholder',
    'e.g. Spanish',
  );
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  // Subjects are on Study's Plans and exams (14 Dec).
  await page.goto('/#more/studyset');
  await page.getByRole('button', { name: 'Add a subject' }).click();
  await expect(page.locator('#sheet').getByRole('textbox', { name: 'Subject' })).toHaveAttribute(
    'placeholder',
    'e.g. Subject A',
  );
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await page
    .getByRole('button', { name: /^(Exam |Add an exam)/ })
    .first()
    .click();
  await expect(page.locator('#sheet').getByRole('textbox', { name: 'Exam name' })).toHaveAttribute(
    'placeholder',
    'e.g. Part A',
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
  // The week grid (Week review, on You) fits the screen, with nothing to scroll inside it either (F review r2 #4).
  await toWeekReview(page);
  await big();
  expect(await sideways()).toBe(0);
  expect(await page.locator('.weekgrid-wrap').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  // Today's schedule never breaks a word in the middle ("sandwic|h").
  await toTab(page, 'Today');
  await big();
  expect(await brokenWords(page, '#app .timeline .what')).toEqual([]);
  expect(await sideways()).toBe(0);
  // Edit a day's day buttons are 44px wide and tall, however many rows that takes.
  await page.goto('/#more/weekday');
  await big();
  await expect(page.getByRole('radiogroup', { name: 'Day' }).getByRole('radio')).toHaveCount(7);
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
  // The exam's countdown says when it is (r1b #3; Phase L5: on the plan's card).
  await expect(page.getByRole('list', { name: 'Exams for Practice Exam' })).toContainText(
    /60\s*days · \d{1,2} [A-Z][a-z]{2}/,
  );
  // Trends: one helper line; what the charts mean is behind the info button (r1a #4).
  await toTrends(page);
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
  // The lifts and the food by week moved to Exercise and Diet (Phase L1): their lines went with them.
  await expect(sheet).not.toContainText('the best set in this period');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(info).toBeFocused();
  // The week: named by its Monday (its plan question moved to Plan week, Phase L1), and a day gone by with nothing
  // done has an edge you can see (r1a #10).
  await toWeekReview(page);
  await expect(page.locator('.weeknav h2')).toHaveText(/^Week of /);
  await expect(page.getByRole('radiogroup', { name: 'Plan the week as' })).toHaveCount(0);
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
  await toTab(page, 'Nutrition');
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await page.getByLabel('Track macros').check();
  await toTab(page, 'Nutrition');
  // A unit after a target has its space: "of 2000 kcal" (r1b #8; the macro tiles went on 14 Dec). Track macros only
  // (18 Dec).
  await expect(page.locator('.eathero .hsub')).toContainText(/of \d+ kcal/);
  // An empty week in this mode has no "See meal ideas" (r1b #2), and no example (14 Dec).
  await expect(page.locator('#app .sample')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'See meal ideas' })).toHaveCount(0);
  // Totals with calories only: protein is "not entered", not 0 (r1b #1)...
  const sheet = page.locator('#sheet'),
    hero = page.locator('.eathero');
  await page.getByRole('button', { name: 'Enter today’s totals' }).click();
  await sheet.getByLabel('Calories', { exact: true }).fill('1500');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Protein not entered');
  await expect(hero.locator('.herobar')).toHaveCount(0);
  await expect(hero).toContainText('1500 of');
  // ...and with protein only, calories are.
  await page.getByRole('button', { name: 'Change today’s totals' }).click();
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
      // (A tab's h1 is for screen readers only since Phase L1: drawn 1px wide on purpose.)
      '#app .figs > div, #app .figs dt, #app .btn, #app h1:not(.sr), #app h2, #app .seg button, #app .weekgrid th, #app .targets b',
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
  // 09:00 on Monday of this week: a weekday, so Today has a study row whatever day the tests run (final review r1 S1).
  const n = new Date();
  const monday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0);
  const page = await open(browser, baseURL, 'narrowall@example.com', true, monday);
  await page.setViewportSize({ width: 320, height: 700 });
  const big = async (): Promise<void> => {
    await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  };
  // The tabs, and (Phase L1) You and its pages, which took over from Progress, and Plan week. You's History too (it
  // took the Logbook's place, 14 Dec).
  for (const [tab, view] of [
    ['Today', ''],
    ['Study', ''],
    ['Exercise', ''],
    ['Nutrition', ''],
    ['You', ''],
    ['You', 'History'],
    ['You', 'Week review'],
    ['You', 'Trends'],
    ['Today', 'Plan week'],
  ] as const) {
    if (tab === 'You') {
      await openYou(page);
      if (view === 'History') await page.getByRole('tab', { name: 'History' }).click();
      else if (view)
        await page
          .locator('#app')
          .getByRole('button', { name: new RegExp(`^${view}`) })
          .click();
    } else {
      await toTab(page, tab);
      // Plan week from Today's top bar (13 Dec: the one way in).
      if (view) await page.locator('#app .topbar').getByRole('button', { name: view, exact: true }).click();
    }
    await big();
    expect(await overflow(page), `${tab} ${view}`).toEqual([]);
    expect(await brokenWords(page, TAB_WORDS), `${tab} ${view}`).toEqual([]);
    expect(await wrapped(page, '#app .targets b'), `${tab} ${view}`).toEqual([]);
    if (tab === 'Today' && !view) {
      // A study row's length is joined by no-break spaces, so "1 h 30" never splits across lines (G r2 #4).
      const subs = await page.locator('#app .timeline .row small').allInnerTexts();
      expect(subs.some((x) => /\d\u00a0h/.test(x))).toBe(true);
      expect(subs.filter((x) => /\d h\b/.test(x))).toEqual([]);
    }
  }
  await page.context().close();
});

test('at 320px with large text, the first run, its set-up flow and a set-up card fit', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 700 } });
  await ctx.addCookies([{ name: 'testuser', value: 'narrowsetup@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  const fits = async (where: string): Promise<void> => {
    // A page slides in from the side: measure once it has arrived.
    await page.waitForFunction(() =>
      (document.getElementById('app')?.getAnimations() ?? []).every((a) => a.playState !== 'running'),
    );
    await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
    expect(await overflow(page), where).toEqual([]);
    expect(await brokenWords(page, WORDS), where).toEqual([]);
  };
  // About you's two pages (onboarding redesign, 20 Dec), filled in, and the sheet for Friends...
  await page.getByLabel('First name').fill('Alexandria');
  await page.getByLabel('Last name (optional)').fill('Montgomery-Smith');
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  await pickBorn(page, 'March', 1996);
  await fits('About you');
  await page.getByRole('button', { name: /Username and photo, for Friends/ }).click();
  await expect(page.locator('#sheet #fr-handle')).toBeVisible();
  await fits('Username and photo');
  await page.locator('#sheet').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  for (const a of ['Exercise', 'Nutrition', 'Study', 'Your week'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await fits('What should Slancio plan?');
  await page.getByRole('button', { name: 'Create my plan' }).click();
  // ...each screen of the set-up flow (15 Dec), with every part it can show open...
  const pick = (g: string, n: string) =>
    page.getByRole('radiogroup', { name: g }).getByRole('radio', { name: n, exact: true }).click();
  // Exercise a page a question (onboarding redesign, 20 Dec): each page measured.
  const gymPage =
    (key: string, q: string, name: string): (() => Promise<void>) =>
    async () => {
      await fits(key);
      await pickOption(page, q, name);
    };
  await setupFlow(page, {
    on: {
      'ex-what': async () => {
        const what = page.getByRole('group', { name: 'What do you want to plan?' });
        await what.getByRole('button', { name: 'Gym' }).click();
        await what.getByRole('button', { name: 'Cardio' }).click();
        await fits('Exercise');
      },
      'gym-where': gymPage('gym-where', 'Where do you train?', 'Gym'),
      'gym-equip': gymPage('gym-equip', 'What does your gym have?', 'Mix'),
      'gym-level': gymPage('gym-level', 'How much lifting have you done?', 'Some'),
      'gym-aim': gymPage('gym-aim', 'What’s your aim?', 'General fitness'),
      'gym-lifts': gymPage('gym-lifts', 'How many workouts a week?', '3'),
      'gym-split': async () => {
        await fits('gym-split');
        await pickSplit(page, 'suggested');
      },
      'gym-days': async () => {
        await pickTime(page, 'What time do you usually go?', '18:00');
        await fits('gym-days');
      },
      // Cardio's pages (20 Dec), each measured.
      'cardio-acts': async () => {
        await page
          .getByRole('group', { name: 'What cardio do you do, or want to do?' })
          .getByRole('button', { name: 'Cycle' })
          .click();
        await fits('cardio-acts');
      },
      'cardio-set': async () => {
        await fits('cardio-set');
        await pickOption(page, 'Do you have sessions on set days?', 'No');
      },
      'cardio-way': async () => {
        await fits('cardio-way');
        await pickOption(page, 'Shall Slancio suggest your week?', 'Suggest sessions');
      },
      'cardio-days': async () => {
        await page
          .getByRole('group', { name: 'Sessions a week', exact: true })
          .getByRole('button', { name: '2' })
          .click();
        await page.getByRole('group', { name: 'A ride, usually' }).getByRole('button', { name: '45 min' }).click();
        await fits('cardio-days');
      },
      'cardio-week': async () => fits('cardio-week'),
      // Nutrition and the calculator's pages (20 Dec), each measured.
      'diet-main': async () => {
        await pick('What do you eat?', 'Pescatarian');
        await pickTicks(page, 'Allergies', ['None']);
        await logFood(page, 'Track macros');
        await pick('A daily goal for calories and protein', 'Work them out for me');
        await fits('Nutrition');
      },
      'calc-body': async () => {
        // Born comes from About you (17 Dec): the calculator asks neither it nor an age.
        await expect(page.getByLabel('Age')).toHaveCount(0);
        await expect(page.getByRole('button', { name: /^Born / })).toHaveCount(0);
        await page.getByLabel('Height (cm)').fill('170');
        await page.getByLabel('Weight (kg)').fill('70');
        await fits('calc-body');
      },
      'calc-day': async () => {
        await pick('Your day, mostly', 'Physical job');
        await exerciseSessions(page, '5 or more');
        await fits('calc-day');
      },
      'calc-aim': async () => {
        await pick('Your aim', 'Build muscle');
        await pick('How fast?', 'Slow');
        await fits('calc-aim');
      },
      'calc-result': async () => {
        await pick('Keep your height and weight so Slancio can update your targets as your weight changes?', 'Yes');
        await pick('How often you weigh in', 'Once a week');
        await fits('calc-result');
      },
      study: async () => {
        await addSubject(page, 'Professional Certificate', 'Day', 0, 45, { days: 'Weekdays' });
        await fits('Study');
      },
      week: async () => {
        await pickTime(page, 'Wake up', '07:00');
        await pickTime(page, 'Go to bed', '23:00');
        await pick('Do you work set hours?', 'Yes');
        await fits('Your week');
        await pick('Do you work set hours?', 'No');
      },
    },
  });
  // ...and a set-up card, for an area switched off and on again later.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  const study = page.getByRole('switch', { name: /^Study/ });
  await study.click();
  await expect(study).toHaveAttribute('aria-checked', 'false');
  await study.click();
  await expect(study).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await closeSettings(page);
  await goTab(page, 'Study');
  await expect(page.getByRole('region', { name: 'Set up Study' })).toBeVisible();
  await fits('Study card');
  await ctx.close();
});

test('G review: a picker sheet whose field goes away (changed on another phone) closes rather than stays empty', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'pickgone@example.com', true);
  await toTab(page, 'Study');
  // The running timer's subject field (with no subject chosen) is there only while there are subjects. (Before the
  // timer starts, the subject is behind the hero's "···", Phase L5.)
  await page.getByRole('button', { name: 'Start timer' }).click();
  await page
    .locator('#app')
    .getByRole('button', { name: /^Subject/ })
    .first()
    .click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('radio', { name: 'Subject A' })).toBeVisible();
  // The same person on another phone removes both subjects, so Study's subject field goes.
  const other = await open(browser, baseURL, 'pickgone@example.com', true);
  await other.goto('/#more/studyset');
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
