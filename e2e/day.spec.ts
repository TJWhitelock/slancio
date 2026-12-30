// Redesign D, Today: a week strip of seven days across the width (arrow keys move the day, and the week buttons are
// labelled), a line for now in the schedule, done rows kept in place, and one add button that reaches every way of
// adding to the day.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { addD } from '../src/shared/model/dates.ts';
import { fixturePlan, seed } from './fixture.ts';
import { lastWeek, goTab, here, dayOff, stripWeek } from './shell.ts';

/** Last week's Monday plus `plus` days, at a time: the page is never ahead of the server (lastWeek in shell.ts). */
function day(plus: number, h: number, m = 0): Date {
  return lastWeek(plus, h, m);
}
/** A habit timed in minutes (16 Dec: brisk minutes left Today's habits, so the tests of a minutes box use this). */
const withRead = (c: Parameters<NonNullable<Parameters<typeof fixturePlan>[1]>>[0]): void => {
  c.habits.push({ k: 'read', label: 'Read', t: 'mins', goal: 20 });
};
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  at: Date,
  tweak?: Parameters<typeof fixturePlan>[1],
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await seed(page, fixturePlan(day(0, 12), tweak));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (p: Page) => p.locator('#sheet');

test('a line marks now: under what has started and above what is to come, only on today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'nowline@example.com', day(0, 15, 10));
  const tl = page.locator('ul.timeline').first();
  const line = tl.locator('li.nowline');
  await expect(line).toHaveCount(1);
  // Read out as "Now, 15:10", and the time is on the line's flag.
  await expect(line).toContainText('Now, 15:10');
  await expect(line.locator('.nl')).toHaveText('15:10');
  // Between lunch and the snack in the list (Phase L3, on purpose: meals sit by part of the day with no clock time
  // of their own, so the rows are told apart by name, not by their 12:30 and 16:00 any more)...
  const around = await line.evaluate((li) =>
    [li.previousElementSibling, li.nextElementSibling].map((x) => x?.querySelector('.what')?.textContent?.trim()),
  );
  expect(around).toEqual(['Lunch', 'Snack']);
  // ...and on screen: a 2px accent line drawn between the two rows.
  const box = await line.locator('.nl').evaluate((el) => {
    const r = el.getBoundingClientRect(),
      li = el.closest('li') as Element,
      p = (li.previousElementSibling as Element).getBoundingClientRect(),
      n = (li.nextElementSibling as Element).getBoundingClientRect(),
      probe = document.createElement('i');
    probe.style.color = 'var(--accent)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const cs = getComputedStyle(el, '::before');
    return {
      mid: (r.top + r.bottom) / 2,
      prevBottom: p.bottom,
      nextTop: n.top,
      h: cs.height,
      accent: cs.backgroundColor === accent,
    };
  });
  expect(box.mid).toBeGreaterThanOrEqual(box.prevBottom - 2);
  expect(box.mid).toBeLessThanOrEqual(box.nextTop + 2);
  // The line runs the whole width of the day's card, edge to edge, with its time flag where it was (owner, 17 Dec).
  const across = await line.locator('.nl').evaluate((el) => {
    const r = el.getBoundingClientRect(),
      card = (el.closest('ul.timeline') as Element).getBoundingClientRect(),
      flag = (el.querySelector('b') as Element).getBoundingClientRect();
    return { l: r.left - card.left, r: card.right - r.right, flag: flag.left - card.left };
  });
  expect(Math.abs(across.l)).toBeLessThanOrEqual(1);
  expect(Math.abs(across.r)).toBeLessThanOrEqual(1);
  expect(across.flag).toBeGreaterThan(8);
  expect(box.h).toBe('2px');
  expect(box.accent).toBe(true);
  // Another day has no now.
  await page.locator('.daynav .dayb').nth(1).click();
  await expect(page.locator('li.nowline')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.locator('li.nowline')).toHaveCount(1);
  // Nor does a day off.
  await dayOff(page);
  await sheet(page).getByRole('radio', { name: 'Holiday' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('li.nowline')).toHaveCount(0);
  await page.context().close();
});

test('the add button reaches every way of adding to the day, and the focus comes back to it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'fabpaths@example.com', day(2, 15, 10));
  const fab = page.getByRole('button', { name: 'Add to today' });
  // A round 56px button that floats above the tab bar, at the right.
  const geo = await fab.evaluate((b) => {
    const r = b.getBoundingClientRect(),
      t = (document.querySelector('#tabs') as Element).getBoundingClientRect();
    return { w: r.width, h: r.height, pos: getComputedStyle(b).position, above: r.bottom <= t.top, right: r.right };
  });
  expect(geo).toMatchObject({ w: 56, h: 56, pos: 'fixed', above: true });
  expect(geo.right).toBeGreaterThan(390 - 40);
  await expect(page.getByRole('button', { name: 'Add something to today' })).toHaveCount(0);
  // Each row opens the sheet for it, and closing that sheet puts the focus back on the add button.
  const paths: [RegExp, RegExp][] = [
    [/^To-do/, /^Add to your day$/],
    // End-to-end review #18 (28 Dec): exercise that wasn't planned, as Exercise's own "Log something else".
    [/^Exercise/, /^Log something else$/],
    [/^Food/, /^Add food$/],
    [/^Weigh-in/, /^Morning weigh-in$/],
    // Phase L5: the Log time sheet (today's is "Log study time").
    [/^Study time/, /^Log study (time$|for )/],
  ];
  await fab.click();
  await expect(sheet(page).getByRole('heading', { name: 'Add to today' })).toBeVisible();
  const rows = sheet(page).locator('.list').getByRole('button');
  // The test plan keeps body measurements on: the body log has its own row too (F review r1a #3).
  await expect(rows).toHaveCount(paths.length + 1);
  await page.keyboard.press('Escape');
  await expect(fab).toBeFocused();
  for (const [row, title] of paths) {
    await fab.click();
    await sheet(page).getByRole('button', { name: row }).click();
    await expect(sheet(page).locator('.shead h2')).toHaveText(title);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(fab).toBeFocused();
  }
  // The body log row goes straight to its page (F review r2 #2), not to a second sheet with another weigh-in.
  await fab.click();
  await sheet(page)
    .getByRole('button', { name: /^Body log/ })
    .click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Body log' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Today' }).click();
  // To-do adds to the day on screen.
  await fab.click();
  await sheet(page)
    .getByRole('button', { name: /^To-do/ })
    .click();
  await sheet(page).getByLabel('What is it').fill('Fabthing');
  await sheet(page).locator('.shead').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('ul.timeline li.row', { hasText: 'Fabthing' })).toBeVisible();
  // A day to come: only To-do (no food, weigh-in or study can have happened yet).
  await page.locator('.daynav .dayb').nth(4).click();
  await page.getByRole('button', { name: 'Add to this day' }).click();
  await expect(sheet(page).locator('.list').getByRole('button')).toHaveCount(1);
  await expect(sheet(page).getByRole('button', { name: /^To-do/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Back to today' }).click();
  // On a day off there is nothing to do, so no To-do; the rest are still there.
  await dayOff(page);
  await sheet(page).getByRole('radio', { name: 'Holiday' }).click();
  await page.keyboard.press('Escape');
  await fab.click();
  await expect(sheet(page).getByRole('button', { name: /^To-do/ })).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: /^Food/ })).toBeVisible();
  // Exercise logged on a day off shows on the schedule, done (batch C review): nothing was planned, but it was done.
  await expect(page.getByText('Nothing planned on a day off.')).toBeVisible();
  await sheet(page)
    .getByRole('button', { name: /^Exercise/ })
    .click();
  await sheet(page).getByRole('radio', { name: 'Running' }).click();
  await sheet(page).getByLabel('Minutes (optional)').fill('20');
  await sheet(page).locator('.shead').getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('ul.timeline li.row.done', { hasText: /Run/ })).toContainText('20 min');
  await expect(page.getByText('Nothing planned on a day off.')).toHaveCount(0);
  await page.context().close();
});

// End-to-end review #18 (28 Dec): Exercise in the + sheet, a short line on every row, and Close in place of Done.
test('the + sheet: a line on every row, Close, and Exercise logs a session on the day on screen', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'fabexercise@example.com', day(2, 15, 10));
  const fab = page.getByRole('button', { name: 'Add to today' });
  await fab.click();
  await expect(sheet(page).getByRole('heading', { name: 'Add to today' })).toBeVisible();
  const rows = sheet(page).locator('.list').getByRole('button');
  await expect(rows).toHaveText([
    /^To-do\s*Just this day, or every week$/,
    /^Exercise\s*A run, swim, ride, walk, class or something else$/,
    /^Food\s*A snack, drink or meal out$/,
    /^Weigh-in\s*Today’s weight$/,
    /^Body log\s*Measurements$/,
    /^Study time\s*Time you’ve already done$/,
  ]);
  // Close, as the sheet has only links: no Done, no Cancel. It puts the focus back on the add button.
  const head = sheet(page).locator('.shead');
  await expect(head.getByRole('button', { name: 'Done' })).toHaveCount(0);
  await expect(head.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
  const close = head.getByRole('button', { name: 'Close', exact: true });
  expect((await close.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(fab).toBeFocused();
  // Monday, a day gone by: the day's weight, and Exercise logs to that day.
  await page.locator('.daynav .dayb').first().click();
  await page.getByRole('button', { name: 'Add to this day' }).click();
  await expect(sheet(page).locator('.shead h2')).toHaveText(/^Add to Mon \d{1,2} [A-Z][a-z]{2}$/);
  await expect(sheet(page).getByRole('button', { name: /^Weigh-in/ })).toHaveText(/The day’s weight$/);
  await sheet(page)
    .getByRole('button', { name: /^Exercise/ })
    .click();
  await expect(sheet(page).locator('.shead h2')).toHaveText('Log something else');
  await sheet(page).getByRole('radio', { name: 'Cycling' }).click();
  await sheet(page).getByLabel('Minutes (optional)').fill('35');
  await sheet(page).locator('.shead').getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('ul.timeline li.row.done', { hasText: /ride|cycl/i })).toBeVisible();
  // The day's Exercise row counts it (batch C review: it read "Nothing logged").
  await expect(page.locator('.daypages').getByRole('button', { name: /^Exercise/ })).toContainText('Ride · done');
  // Not on today: today's timeline has no ride.
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.locator('ul.timeline li.row', { hasText: /ride|cycl/i })).toHaveCount(0);
  await page.context().close();
});

test('the week strip: seven days across the width, arrow keys to change day, and no week arrows', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'weekkeys@example.com', day(2, 9)); // Wednesday
  const strip = page.locator('.daynav');
  const days = strip.locator('.days .dayb');
  await expect(days).toHaveCount(7);
  // The seven days fill the width, edge to edge, each 44px or more (owner, 28 Dec: the week arrows went).
  const fit = await strip.evaluate((s) => {
    const b = [...s.querySelectorAll('.days .dayb')].map((x) => x.getBoundingClientRect()),
      r = (s.querySelector('.days') as Element).getBoundingClientRect(),
      app = (document.querySelector('#app') as Element).getBoundingClientRect();
    return {
      min: Math.min(...b.map((x) => x.width)),
      left: (b[0]?.left ?? 0) - app.left,
      right: app.right - (b[6]?.right ?? 0),
      wide: r.width,
    };
  });
  expect(fit.min).toBeGreaterThanOrEqual(44);
  // Nothing between the days and the edges of the screen (the page's margin is bled through).
  expect(fit.left).toBeLessThanOrEqual(0.5);
  expect(fit.right).toBeLessThanOrEqual(0.5);
  const cur = strip.locator('.dayb[aria-current="true"]');
  const date = (plus: number) => String(day(plus, 9).getDate());
  // Each day says in words what its arc shows: the full date, today, and how much is done (or planned, to come).
  await expect(days.nth(2)).toHaveAccessibleName(
    new RegExp(`^Wednesday ${date(2)} [A-Z][a-z]{3,}, today, \\d+ of \\d+ done$`),
  );
  await expect(days.nth(4)).toHaveAccessibleName(new RegExp(`^Friday ${date(4)} [A-Z][a-z]{3,}, \\d+ planned$`));
  await expect(cur).toContainText('Wednesday');
  // Right and Left move a day, and the focus stays on the day chosen.
  await cur.focus();
  await page.keyboard.press('ArrowRight');
  await expect(cur).toContainText('Thursday');
  await expect(cur).toBeFocused();
  // Only the chosen day is marked current; today is named as today, not marked.
  await expect(strip.locator('.dayb.tdy')).not.toHaveAttribute('aria-current');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(cur).toContainText('Tuesday');
  await expect(cur).toBeFocused();
  // Home and End go to the ends of the week; past Monday is last week's Sunday.
  await page.keyboard.press('Home');
  await expect(cur.locator('.dn')).toHaveText(date(0));
  await page.keyboard.press('ArrowLeft');
  await expect(cur).toContainText('Sunday');
  await expect(cur.locator('.dn')).toHaveText(date(-1));
  await expect(cur).toBeFocused();
  await page.keyboard.press('End');
  await expect(cur.locator('.dn')).toHaveText(date(-1));
  await page.keyboard.press('ArrowRight');
  await expect(cur.locator('.dn')).toHaveText(date(0));
  await expect(cur).toBeFocused();
  // Every day is still a stop for Tab, so nobody needs the arrow keys.
  expect(await days.evaluateAll((b) => b.map((x) => (x as HTMLElement).tabIndex))).toEqual([0, 0, 0, 0, 0, 0, 0]);
  // No week arrows on the screen (weekstrip.spec.ts: a swipe, the arrow keys and, for screen readers, buttons off it).
  await expect(strip.locator('.wkarrow')).toHaveCount(0);
  await stripWeek(page, 1);
  await expect(cur.locator('.dn')).toHaveText(date(7));
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(cur).toContainText('Wednesday');
  await expect(strip.locator('.dayb.tdy')).toHaveAttribute('aria-current', 'true');
  await page.context().close();
});

test('a workout starts only on today: another day shows it as planned or as logged, with no Start', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Monday evening: start Monday's workout from Today and log a set.
  // The plan started the week before, so last Sunday is a day of the plan (a day before the start is read-only).
  const page = await open(browser, baseURL, 'gymdays@example.com', day(0, 18, 10), (c) => {
    c.settings.start = addD(c.settings.start, -7);
  });
  await page.locator(':is(ul.timeline, ul.habits) li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  await page.locator('.todayhero').getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('#app.v-workout')).toBeVisible();
  const set1 = page.getByRole('button', { name: 'Set 1 done' }).first();
  await set1.click();
  await expect(set1).toHaveAttribute('aria-pressed', 'true');
  // Wednesday morning.
  await page.clock.setFixedTime(day(2, 9));
  await page.reload();
  await goTab(page, 'Today');
  const start = page.locator('#app').getByRole('button', { name: 'Start workout' });
  const gymRow = page.locator('ul.timeline li.row.gym');
  /** Exercise is about today whatever day Today shows (Phase L1): no day strip, and today's card. Today is back on
   *  today after it, as Exercise put the day back. */
  const exerciseIsToday = async (): Promise<void> => {
    await goTab(page, 'Exercise');
    await expect(page.locator('.daynav')).toHaveCount(0);
    await expect(page.locator('.traincard .over')).not.toHaveText(/^(Planned|Not finished|Rest day)$/);
    await goTab(page, 'Today');
    await expect(page.locator('.daynav .dayb[aria-current="true"]')).toContainText('today');
  };
  // Monday, now past: what was logged still shows ("Not finished"), and opens to show the set, but nothing starts.
  await page.locator('.daynav .dayb').nth(0).click();
  await expect(start).toHaveCount(0);
  await expect(gymRow).toContainText('Not finished');
  await gymRow.locator('button.rowbtn').click();
  await expect(page.locator('#app.v-workout')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set 1 done' }).first()).toHaveAttribute('aria-pressed', 'true');
  // It can still be taken off that day (asking first, as a set is logged), but not swapped; Undo puts it back.
  await page.getByRole('button', { name: 'More for this workout' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Swap workout' })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Cancel workout' }).click();
  // Wait for the step itself (its back chevron), so the menu's own "Cancel workout" row is not the one found.
  await expect(sheet(page).getByRole('button', { name: /^Back to / })).toBeVisible();
  await expect(sheet(page)).toContainText('This clears the sets you logged.');
  await sheet(page).locator('.sbody:not([hidden])').getByRole('button', { name: 'Cancel workout' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveCount(0);
  // Out of workout mode on Monday's own Exercise page (L1 r1b #1), not today's tab.
  await expect(page.locator('#app .navbar h1')).toHaveText(/^Exercise · Mon \d+ [A-Z][a-z]+$/);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  // Monday's workout is back: open it again, from its page.
  await page.locator('.traincard').getByRole('button', { name: 'Open workout' }).click();
  await expect(page.getByRole('button', { name: 'Set 1 done' }).first()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await goTab(page, 'Today');
  await exerciseIsToday();
  // Last Sunday, past with nothing logged: "Planned: <workout>, no sets logged".
  await stripWeek(page, -1);
  await page.locator('.daynav .dayb').nth(6).click();
  await expect(gymRow).toContainText(/Planned: .+, no sets logged/);
  await expect(start).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to today' }).click();
  // Friday, to come: the workout is shown as planned, as information only.
  await page.locator('.daynav .dayb').nth(4).click();
  await expect(gymRow).toContainText(/Planned: \S+/);
  await expect(gymRow).not.toContainText('no sets logged');
  await expect(start).toHaveCount(0);
  await gymRow.locator('button.rowbtn').click();
  await expect(sheet(page).getByRole('heading', { name: 'Gym session' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /Different workout|Start workout/ })).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: 'No workout this day' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(here(page)).toHaveText('Today');
  await exerciseIsToday();
  // Today (Wednesday) still starts as before.
  // (Here from its row: at 09:00 the hero is about the 12:00 block. On Monday the hero's own button started it.)
  await gymRow.locator('button.rowbtn').click();
  await expect(here(page)).toHaveText('Exercise');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('button', { name: 'Set 1 done' }).first()).toBeVisible();
  await page.context().close();
});

test('other days read kindly: the weekday, what was ticked off, or what is planned; and "Just your habits left"', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // A plan of notes and habits only, so once the notes are past only habits are left to do.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'habitsleft@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(day(2, 9));
  await page.goto('/');
  const prof = JSON.parse(fixturePlan(day(0, 12)));
  const c = prof.docs.cfg.data;
  for (const k of Object.keys(c.schedule))
    c.schedule[k] = [{ id: `w${k}`, s: '07:00', e: '', label: 'Wake up', kind: 'note' }];
  c.settings.track.food = 'off';
  c.settings.track.weight = false;
  await seed(page, JSON.stringify(prof));
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const hero = page.locator('.todayhero');
  // Monday, past, nothing ticked: its name, and a kind line that it can still be ticked.
  await page.locator('.daynav .dayb').nth(0).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Monday');
  await expect(hero.locator('.hsub')).toHaveText('Nothing ticked off. You can still tick things here.');
  await expect(hero).not.toContainText(/\d+ of \d+ done/);
  await page.locator('ul.rows.habits li.row').first().locator('button.rowbtn').click();
  await expect(hero.locator('.hsub')).toHaveText(/^1 of \d+ ticked off$/);
  // Friday, to come: its name and what is planned.
  await page.locator('.daynav .dayb').nth(4).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Friday');
  await expect(hero.locator('.hsub')).toHaveText(/^\d+ planned$/);
  // Today, with only habits left to do.
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Just your habits left');
  await ctx.close();
});

test('row details: a habit ring goes to its box, the time column grows with the text, and focus rings fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'rowdetails@example.com', day(2, 9), withRead);
  // Tapping the ring beside a minutes box goes to the box (it is not an inert tick).
  const brisk = page.locator('ul.rows.habits li.row', { hasText: 'Read' });
  await brisk.locator('.tickl').click();
  await expect(brisk.getByRole('spinbutton')).toBeFocused();
  // In the schedule, a row's ring stops at its "···" rather than running under it.
  const meal = page.locator('ul.timeline li.row', { has: page.locator('button.dots') }).first();
  await meal.locator('button.rowbtn').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(meal.locator('button.rowbtn')).toBeFocused();
  const [btnRight, dotsLeft] = await meal.evaluate((li) => [
    (li.querySelector('button.rowbtn') as Element).getBoundingClientRect().right,
    (li.querySelector('button.dots') as Element).getBoundingClientRect().left,
  ]);
  expect(btnRight).toBeLessThanOrEqual(dotsLeft + 0.5);
  // At double the text size, "07:00" still fits its column.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const spill = await page
    .locator('ul.timeline .at')
    .evaluateAll((els) => els.filter((e) => e.textContent && e.scrollWidth > e.clientWidth + 0.5).length);
  expect(spill).toBe(0);
  // In a grouped list the keyboard focus ring sits just inside the card, with the card's own radius: on a card's only
  // row (Settings' Sign out; Today's Day off row moved to "This day" on 14 Dec) its corners follow the card's.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  await page.getByRole('button', { name: 'You', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const off = page.getByRole('button', { name: 'Sign out' });
  // Once the page has slid in (its title's place is measured before and after).
  await expect(off).toBeVisible();
  await page.waitForTimeout(500);
  const titleX = (): Promise<number> =>
    off.evaluate((b) => (b.querySelector('.what') as Element).getBoundingClientRect().left);
  const x0 = await titleX();
  await off.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(off).toBeFocused();
  const ring = await off.evaluate((b) => {
    const card = b.closest('.group') as Element,
      r = b.getBoundingClientRect(),
      c = card.getBoundingClientRect(),
      s = getComputedStyle(b);
    return {
      offset: s.outlineOffset,
      radius: s.borderTopLeftRadius,
      cardRadius: getComputedStyle(card).borderTopLeftRadius,
      inside: r.left >= c.left - 0.5 && r.right <= c.right + 0.5 && r.bottom <= c.bottom + 0.5,
      title: (b.querySelector('.what') as Element).getBoundingClientRect().left - r.left,
    };
  });
  expect(ring).toMatchObject({ offset: '-2px', radius: ring.cardRadius, inside: true });
  // ...clear of the words (the title starts at least 8px inside the ring), and nothing moved.
  expect(ring.title).toBeGreaterThanOrEqual(8);
  expect(await titleX()).toBe(x0);
  await page.context().close();
});
