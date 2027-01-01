// Exercise (batch G; Tom's review, 28 Dec, items 4, 7, 10 and 20; the approved mockup's Recommended frames): "Your
// workouts" opens every split in place; cardio with several activities has a sessions-a-week stepper for each; physio
// entries from the library count towards weekly sets; easy goal-plan sessions can be done as a ride, swim or row.
// Each changed screen at 390 px in dark (screenshots to EG_SHOTS), with no sideways scroll, no button under 44 px and
// no word split. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { defaultCardio, swappable, weekPlan } from '../src/shared/model/cardio.ts';
import { addD, dow, iso, wkStart } from '../src/shared/model/dates.ts';
import type { Goal } from '../src/shared/model/goalplan.ts';
import { chooseSplit, saveCardio } from '../src/shared/model/exerciseplan.ts';
import { fixturePlan, seed, who } from './fixture.ts';
import {
  aboutYou,
  answerAbility,
  DEFAULTS,
  openSettings,
  perEach,
  setupFlow,
  toCardioWeek,
  toPage,
  toTab,
} from './shell.ts';

const SHOTS = process.env.EG_SHOTS ?? 'test-results/exerciseg';
async function phone(browser: Browser, baseURL: string, user: string, width = 390, at?: Date): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  if (at) await page.clock.setFixedTime(at);
  await page.goto('/');
  return page;
}
/** What breaks the layout rules: sideways scroll, buttons under 44 px or off the screen, a word split over two lines. */
async function problems(page: Page, within?: string): Promise<string[]> {
  await page.waitForTimeout(250);
  return page.evaluate((scope) => {
    const out: string[] = [],
      w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w + 0.5) out.push('scrolls sideways');
    const sel = scope
      ? `${scope} button, ${scope} small, ${scope} p, ${scope} .what`
      : '#app button, #app small, #app h1, #app .what, #app p, #sheet button, #sheet small, #sheet .what';
    for (const e of document.querySelectorAll<HTMLElement>(sel)) {
      const r = e.getBoundingClientRect();
      if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
      const name = (e.textContent ?? '').trim().slice(0, 40);
      if (r.left < -0.5 || r.right > w + 0.5) out.push(`${name}: off the screen`);
      // A segmented control's hit area reaches past its drawn box, as everywhere in the app (physio.spec's big()).
      // The hit area the button's ::after adds above and below, as drawn (physio.spec's big()).
      const after = getComputedStyle(e, '::after'),
        pad =
          after.content !== 'none' && after.display !== 'none' && after.position === 'absolute'
            ? Math.max(0, -(Number.parseFloat(after.top) || 0) - (Number.parseFloat(after.bottom) || 0))
            : 0;
      if (e.tagName === 'BUTTON' && !e.closest('.seg') && (r.height + pad < 43.5 || r.width < 43.5))
        out.push(`${name}: under 44px`);
      const cs = getComputedStyle(e),
        line = e.clientWidth - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight),
        walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode())
        for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
          const rg = document.createRange();
          rg.setStart(t, m.index);
          rg.setEnd(t, m.index + m[0].length);
          const rs = [...rg.getClientRects()];
          const wide = rs.reduce((a, x) => a + x.width, 0) > line + 0.5;
          if (!wide && new Set(rs.map((x) => Math.round(x.top))).size > 1) out.push(`${name}: "${m[0]}" split`);
        }
    }
    return [...new Set(out)];
  }, within);
}
/** The app's largest type with the phone's text at 200%, or back to normal. */
const big = (page: Page, on: boolean) =>
  page.evaluate((o) => {
    document.documentElement.style.setProperty('--fs', o ? '1.35' : '');
    document.documentElement.style.fontSize = o ? '200%' : '';
  }, on);
/** A picture at 390 px, and the layout rules checked (on the whole screen, or only on what `within` names: the rest of
 *  some screens is older than this batch and checked by its own specs). */
async function shoot(page: Page, name: string, within?: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: !within });
  expect(await problems(page, within), name).toEqual([]);
}

test('“Your workouts”: every other split opens in place with its workouts, what it suits and its skip line', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'egsplits@example.com');
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await toPage(page, 'ex-lift-week', { 'ex-aim': 'Build muscle' });
  await DEFAULTS['ex-lift-week']?.(page, { 'ex-mins': '75 min' });
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: 'See others' }).click();
  const others = sheet.getByRole('group', { name: 'Others' }),
    open = others.getByRole('button', { name: /^See the workouts: / }).first(),
    name = ((await open.getAttribute('aria-label')) ?? '').replace('See the workouts: ', '');
  // Closed to start with: a line on what it suits, no workouts.
  await expect(others.locator('.spitem').first()).toContainText('Suits: ');
  await expect(others.locator('.spfacts')).toHaveCount(0);
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await open.click();
  // Opened in place, under its row: its workouts and what skipping a day costs.
  const shut = others.getByRole('button', { name: `Hide the workouts: ${name}` });
  await expect(shut).toHaveAttribute('aria-expanded', 'true');
  const facts = others.locator('.spitem').first().locator('.spfacts');
  await expect(facts).toBeVisible();
  await expect(facts.locator('.spwork li').first()).toContainText(':');
  await expect(facts).toContainText('If you skip a day:');
  // Minutes for the 75 chosen, said on its row as the card says them (the workouts as built for it).
  await expect(others.locator('.spitem').first().locator('small').first()).toContainText(/about \d+/);
  await shoot(page, 'your-workouts-open');
  await shut.click();
  await expect(others.locator('.spfacts')).toHaveCount(0);
  // The row still picks it.
  await others.locator('.spitem > .rowb').first().click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-q="split-line"] .what')).toHaveText(`Workouts: ${name}`);
  await page.context().close();
});

test('Cardio with Cycle, Swim and Row: a count for each with its usual length, the total, and the week holds them', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // This week's Monday, 10:00: the Cardio plan's week shows the days from today on, so a later weekday would leave
  // some sessions behind it (the test failed from Wednesday on, 30 Dec).
  const n = new Date(),
    monday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 10, 0);
  const page = await phone(browser, baseURL, 'egcounts@example.com', 390, monday);
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await toPage(page, 'ex-cardio', { 'ex-plan': ['Cardio'] });
  const likes = page.getByRole('group', { name: 'Cardio you like', exact: true });
  for (const c of ['Cycle', 'Swim', 'Row']) await likes.getByRole('button', { name: c, exact: true }).click();
  // Ride, swim and row each ask your experience (design B, 1 Jan); the days and counts are on Your cardio week.
  await answerAbility(page);
  await toCardioWeek(page);
  const days = page.getByRole('group', { name: 'Days you could do cardio', exact: true });
  for (const d of ['Monday', 'Tuesday', 'Thursday', 'Saturday', 'Sunday'])
    await days.getByRole('button', { name: new RegExp(`^${d}`) }).click();
  // One stepper each under "Sessions a week", each Not set to start with (L3, F2), and no one length for all.
  const counts = page.getByRole('group', { name: 'Sessions a week', exact: true });
  await expect(counts.locator('.peract .what')).toHaveText(['Cycle', 'Swim', 'Row']);
  await expect(counts.locator('output')).toHaveText(['Not set', 'Not set', 'Not set']);
  await expect(page.getByRole('group', { name: 'A longer one on', exact: true })).toHaveCount(0);
  await perEach(page);
  await expect(counts.locator('output')).toHaveText(['1', '1', '1']);
  await expect(page.getByRole('group', { name: 'Each one lasts about', exact: true })).toHaveCount(0);
  await expect(page.locator('.pertot')).toHaveText(/3 a week in all\s*Room for 5/);
  await counts.getByRole('button', { name: 'More cycle sessions' }).click();
  await expect(counts.locator('output')).toHaveText(['2', '1', '1']);
  await expect(page.locator('.pertot')).toHaveText(/4 a week in all\s*Room for 5/);
  // A usual length for Cycle, picked from its own sheet; Swim and Row left to Choose.
  await counts.getByRole('button', { name: 'Cycle, Usual length: Choose' }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: '45 min', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(counts.getByRole('button', { name: 'Cycle, Usual length: 45 min' })).toBeVisible();
  // The longer session goes to the activity with the most sessions, and the line says so.
  const long = page.locator('[data-q="cardio-long"]');
  await long.getByRole('button', { name: 'Sun', exact: true }).click();
  await expect(long.locator('.fhint')).toHaveText('One long ride a week, about 65 min: Cycle has the most sessions.');
  await shoot(page, 'cardio-counts');
  // The minus undoes the plus.
  await counts.getByRole('button', { name: 'Fewer cycle sessions' }).click();
  await expect(counts.locator('output')).toHaveText(['1', '1', '1']);
  await expect(long.locator('.fhint')).toHaveText(
    'One long ride a week, about 65 min: Cycle, Swim and Row have the most sessions, and Cycle comes first.',
  );
  await counts.getByRole('button', { name: 'More swim sessions' }).click();
  await counts.getByRole('button', { name: 'More swim sessions' }).click();
  await expect(counts.locator('output')).toHaveText(['1', '3', '1']);
  // At the room the days have, every plus stops.
  await expect(counts.getByRole('button', { name: /^More / })).toHaveCount(3);
  for (const b of await counts.getByRole('button', { name: /^More / }).all()) await expect(b).toBeDisabled();
  await expect(long.locator('.fhint')).toHaveText('One long swim a week, about 45 min: Swim has the most sessions.');
  // At 320 px with the app's largest type and the phone's text at 200%: still on the screen, 44 px buttons.
  await big(page, true);
  await page.setViewportSize({ width: 320, height: 844 });
  await shoot(page, 'cardio-counts-320-200pc');
  await big(page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
    .getByRole('radio', { name: 'No', exact: true })
    .click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your week: three swims (the long one among them), a ride and a row.
  const week = page.getByRole('list', { name: 'Your week' });
  await expect(week.locator('.ywitem small').filter({ hasText: /swim/i })).toHaveCount(3);
  await expect(week.locator('.ywitem small').filter({ hasText: /ride/i })).toHaveCount(1);
  await expect(week.locator('.ywitem small').filter({ hasText: /row/i })).toHaveCount(1);
  await expect(week.locator('.ywitem small').filter({ hasText: /^Long swim/ })).toHaveCount(1);
  await shoot(page, 'cardio-counts-week');
  // Saved: the Cardio plan's "Cardio sessions a week" has the same count for each, and a change there is the week's.
  await setupFlow(page, {});
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await page.getByRole('button', { name: /^Cardio sessions a week/ }).click();
  const sheet2 = page.locator('#sheet');
  await expect(sheet2.locator('.peract .what')).toHaveText(['Cycle', 'Swim', 'Row']);
  await expect(sheet2.locator('.peract output')).toHaveText(['1', '3', '1']);
  await expect(sheet2.locator('.pertot')).toHaveText(/5 a week in all\s*Room for 5/);
  await shoot(page, 'cardio-plan-counts');
  await sheet2.getByRole('button', { name: 'Fewer swim sessions' }).click();
  await sheet2.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet2).toHaveCount(0);
  await expect(page.locator('#app .cwk .what').filter({ hasText: /swim/i })).toHaveCount(2);
  await expect(page.locator('#app .cwk .what').filter({ hasText: /ride/i })).toHaveCount(1);
  // Settings › Exercise: each activity's own length (open point 4).
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Exercise/ })
    .click();
  await expect(page.locator('#app').getByRole('button', { name: /^Cardio Cycle, / })).toContainText(
    'Cycle 45 min, Swim 30 min, Row 30 min',
  );
  await page.context().close();
});

test('Physio from the library counts towards weekly sets: the app takes its own calf sets off, says which, with Undo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who('egphysio@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  // Upper/lower over four days, new to lifting (10 sets a muscle at most): a standing calf raise in each lower day.
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      const r = chooseSplit(c, { id: 'ul4', level: 'new' }, iso(new Date()));
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
    }),
  );
  await page.goto('/');
  await toTab(page, 'Exercise');
  const list = page.locator('#app section[aria-labelledby="px-h"]'),
    sheet = page.locator('#sheet');
  await list.getByRole('button', { name: 'Add an exercise' }).click();
  await sheet.getByRole('button', { name: /^Exercise/ }).click();
  await sheet.getByLabel('Search').fill('calf');
  await sheet.getByRole('radio', { name: 'Standing calf raise' }).click();
  await sheet.getByRole('radiogroup', { name: 'Counted in' }).getByRole('radio', { name: 'Reps' }).click();
  await sheet.getByRole('button', { name: 'Sets Choose' }).click();
  await sheet.getByRole('radio', { name: '2', exact: true }).click();
  await sheet.getByRole('button', { name: 'Reps Choose' }).click();
  await sheet.getByRole('radio', { name: '15', exact: true }).click();
  await sheet.getByRole('radio', { name: 'With gym' }).click();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  // Said on the page, with Undo, until put away (review S6): what counts and what the app took off its own lifts.
  const note = list.locator('.pxnote');
  await expect(note).toContainText(
    'Standing calf raise from your physio counts towards calves. Taken off: 2 sets of standing calf raise (Lower A, Lower B).',
  );
  await page.waitForTimeout(8000);
  await expect(note).toBeVisible();
  await shoot(page, 'physio-note', '#app section[aria-labelledby="px-h"]');
  // At 320 px with the app's largest type and the phone's text at 200%: on the screen, 44 px buttons, no word split.
  await big(page, true);
  await page.setViewportSize({ width: 320, height: 844 });
  await note.scrollIntoViewIfNeeded();
  await shoot(page, 'physio-note-320-200pc', '#app section[aria-labelledby="px-h"]');
  await big(page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  // The physio's numbers stay as given.
  await expect(list).toContainText('2 × 15 · with gym sessions');
  // Each workout the entry joins says so, and the note is there too.
  await page.getByRole('button', { name: /^Your programme/ }).click();
  const rows = page.locator('#app section[aria-labelledby="pg-wk"] .rowb'),
    pnote = page.locator('#app section[aria-labelledby="pg-wk"] .pxnote');
  await expect(rows.locator('.pxplus')).toHaveText(Array(4).fill('+ 1 from your physio'));
  await expect(pnote).toBeVisible();
  await shoot(page, 'physio-workout-rows', '#app section[aria-labelledby="pg-wk"]');
  // Undo: the calf sets come back, the note goes, and the entry stays.
  await pnote.getByRole('button', { name: 'Undo' }).click();
  await expect(pnote).toHaveCount(0);
  await rows.filter({ hasText: 'Lower B' }).click();
  const calf = page.locator('#app .row').filter({ hasText: 'Standing calf raise' }).first();
  await expect(calf).toContainText('2 × 10–15');
  await ctx.close();
});

/** A half marathon plan that started two weeks ago, its runs on today's weekday and two days after (the long one last,
 *  no hard session: newer), and in each of the two weeks before, the easy run done as a ride and the long run run. */
function swapPlan(dist: Goal['dist'] = 'half'): string {
  const t = iso(new Date()),
    mon = wkStart(t),
    start = addD(mon, -14),
    d0 = dow(t),
    g: Goal = {
      dist,
      date: addD(mon, 7 * 12 + 6),
      days: [d0, (d0 + 2) % 7, (d0 + 4) % 7].sort((a, b) => a - b),
      longDay: (d0 + 4) % 7,
      from: dist === 'half' ? 60 : 400,
      start,
      ...(dist === 'half' ? { newer: true as const } : {}),
    },
    plan = { ...defaultCardio(start), own: true as const, goal: g },
    text = JSON.parse(
      // The plan from the goal's start (first-week fix, 31 Dec: no session before the plan's start, so the two weeks of
      // swaps are in the plan).
      fixturePlan(new Date(`${start}T12:00:00`), (c) => {
        const r = saveCardio(c, plan, start);
        if (!r.ok) throw new Error(r.problem);
        Object.assign(c, r.cfg);
        // The stretch step after sessions, 5 minutes (open point 2: it follows the activity picked).
        c.settings.stretchEnd = 5;
      }),
    ) as { docs: Record<string, { t: number; data: Record<string, unknown> }> };
  for (const back of [14, 7]) {
    const w = weekPlan({ plan, date: addD(mon, -back) }),
      easy = w.sessions.find((x) => swappable(g, x)),
      long = w.sessions.find((x) => x.type === 'long');
    for (const [x, act] of [
      [easy, 'cycle'],
      [long, 'run'],
    ] as const)
      if (x)
        (text.docs[`m-${x.date.slice(0, 7)}`] ??= { t: 1, data: {} }).data[x.date] = {
          cardio: [{ id: x.id, act, type: x.type, mins: x.mins }],
        };
  }
  return JSON.stringify(text);
}

test('An easy goal-plan run done as a ride: logged as a ride, said on its row and line; the note after two weeks; the help', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who('egswap@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, swapPlan());
  await page.goto('/');
  await toTab(page, 'Exercise');
  // Today's easy run, from the Exercise tab's Cardio: "Do it as…", nothing picked.
  await page.getByRole('button', { name: 'Time and distance: Easy run' }).click();
  const sheet = page.locator('#sheet'),
    as = sheet.getByRole('group', { name: 'Do it as… (optional)' });
  await expect(as.getByRole('button')).toHaveText(['Ride', 'Swim', 'Row']);
  for (const b of await as.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  await expect(sheet.getByRole('button', { name: 'Done as planned' })).toBeVisible();
  // The last step is the run's until a swap is picked, then the ride's at once (open point 2).
  await expect(sheet.getByRole('button', { name: /^Stretch, 5 minutes/ })).toContainText('After a run');
  await as.getByRole('button', { name: 'Ride' }).click();
  await expect(sheet.getByRole('button', { name: /^Stretch, 5 minutes/ })).toContainText('After a ride or row');
  // The session's own minutes, which can be changed; then it is saved as a ride.
  const mins = sheet.getByLabel('Minutes');
  await expect(mins).not.toHaveValue('');
  await expect(sheet.getByText('Logged as a ride.')).toBeVisible();
  await shoot(page, 'swap-picked', '#sheet');
  // The swap sheet at 320 px with the app's largest type and the phone's text at 200% (review S8).
  await big(page, true);
  await page.setViewportSize({ width: 320, height: 844 });
  await shoot(page, 'swap-picked-320-200pc', '#sheet');
  await big(page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  // Tapped again, the pick goes, and the usual buttons are back (nothing assumed).
  await as.getByRole('button', { name: 'Ride' }).click();
  await expect(sheet.getByRole('button', { name: 'Done as planned' })).toBeVisible();
  // The last step is the run's until a swap is picked, then the ride's at once (open point 2).
  await expect(sheet.getByRole('button', { name: /^Stretch, 5 minutes/ })).toContainText('After a run');
  await as.getByRole('button', { name: 'Ride' }).click();
  await expect(sheet.getByRole('button', { name: /^Stretch, 5 minutes/ })).toContainText('After a ride or row');
  await mins.fill('35');
  await sheet.getByRole('button', { name: 'Save as a ride' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(
    page
      .locator('#app')
      .getByText(/done as a ride/)
      .first(),
  ).toBeVisible();
  // The Cardio plan: done as a ride on its row, on the ride's line, the note after two weeks of swaps, and the help.
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(page.locator('#app .cwk')).toContainText('done as a ride');
  await expect(page.locator('#app .doneby')).toHaveText('Done: Ride · 35 min.');
  const note = page.locator('#app .floornote');
  await expect(note).toContainText('Two runs a week keep this plan on its steps.');
  await expect(note.getByRole('button')).toHaveText(['Keep swapping', 'Run both']);
  await expect(page.locator('#app .crosshelp')).toHaveText(
    'Your other cardio stays in your week. An easy session can be done as a ride, swim or row for the same time and effort. The long and hard sessions stay as they are.',
  );
  await expect(page.locator('#app')).not.toContainText(/\b(rests?|protects?|easier on|safe|safer)\b/);
  await shoot(page, 'goal-plan-swap');
  await note.getByRole('button', { name: 'Keep swapping' }).click();
  await expect(note).toHaveCount(0);
  // Undone from its sheet: "Not done after all" (the run is as planned again).
  await toTab(page, 'Exercise');
  await page.getByRole('button', { name: 'Time and distance: Easy run' }).click();
  await expect(sheet.getByText('Done as a ride.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Not done after all' }).click();
  await expect(page.locator('#app').getByText(/done as a ride/)).toHaveCount(0);
  // Today has nothing new: no "Do it as…" there.
  await toTab(page, 'Today');
  await expect(page.locator('#app')).not.toContainText('Do it as');
  await ctx.close();
});

test('The goal sheet: a fourth easy session on a three-run marathon plan, equal choices and none picked', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who('egfourth@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  const t = iso(new Date()),
    mon = wkStart(t),
    g: Goal = { dist: 'marathon', date: addD(mon, 7 * 20 + 6), days: [2, 4, 6], longDay: 6, from: 100, start: mon };
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      const r = saveCardio(c, { ...defaultCardio(mon), own: true, goal: g }, t);
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
    }),
  );
  await page.goto('/');
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await page.getByRole('button', { name: 'Change the plan' }).click();
  const sheet = page.locator('#sheet'),
    four = sheet.getByRole('group', { name: 'A fourth easy session fits here: a run, or a ride, swim or row.' });
  await four.scrollIntoViewIfNeeded();
  await expect(four.getByRole('button')).toHaveText(['Run', 'Ride', 'Swim', 'Row', 'No fourth session']);
  for (const b of await four.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  await expect(sheet.locator('[data-q="goal-fourth"] .fhint')).toHaveText(
    /^Easy effort, about \d+ min, in the weeks the long run passes two hours\.$/,
  );
  await four.getByRole('button', { name: 'Ride' }).click();
  await expect(four.getByRole('button', { name: 'Ride' })).toHaveAttribute('aria-pressed', 'true');
  await shoot(page, 'goal-fourth', '[data-q="goal-fourth"]');
  // Four days: not asked.
  await sheet
    .getByRole('group', { name: /^Days you could run/ })
    .getByRole('button', { name: /^M/ })
    .first()
    .click();
  await expect(four).toHaveCount(0);
  await ctx.close();
});

test('A swim plan’s easy session done as a ride opens with the plan’s easy-session minutes, not an empty box', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who('egswimswap@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, swapPlan('swim1500'));
  await page.goto('/');
  await toTab(page, 'Exercise');
  // Named by the metre, as the plan sets it.
  await page.getByRole('button', { name: /^Time and distance: \d+ m easy swim$/ }).click();
  const sheet = page.locator('#sheet'),
    as = sheet.getByRole('group', { name: 'Do it as… (optional)' });
  await expect(as.getByRole('button')).toHaveText(['Ride', 'Row']);
  await as.getByRole('button', { name: 'Ride' }).click();
  // By the metre in the plan: the plan's easy-session minutes (30), which can be changed.
  await expect(sheet.getByLabel('Minutes')).toHaveValue('30');
  await ctx.close();
});

test('The goal sheet: no day left for a fourth session says so, and offers none', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('egnofourth@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  const t = iso(new Date()),
    mon = wkStart(t),
    g: Goal = { dist: 'marathon', date: addD(mon, 7 * 20 + 6), days: [2, 4, 6], longDay: 6, from: 100, start: mon };
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      const r = saveCardio(c, { ...defaultCardio(mon), own: true, goal: g }, t);
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
      // The days you could do cardio are the run days only (G5).
      c.settings.cardioAvail = [2, 4, 6];
    }),
  );
  await page.goto('/');
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await page.getByRole('button', { name: 'Change the plan' }).click();
  const row = page.locator('#sheet [data-q="goal-fourth"]');
  await row.scrollIntoViewIfNeeded();
  await expect(row).toHaveText(
    'A fourth easy session would fit this plan, but every day you could do cardio has a run or weights.',
  );
  await expect(row.getByRole('button')).toHaveCount(0);
  await ctx.close();
});
