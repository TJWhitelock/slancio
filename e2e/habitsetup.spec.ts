// Habits as a set-up area (owner, 28 Dec: the corrected habits set-up): the fourth tick on "What should Slancio
// plan?", "Which habits?" (one list) with nothing picked, "Your habits" with nothing filled in, the daily habit sheets
// (Steps' empty goal with its one line and i step, Water's tick; no How often, "when" or "new for you", Tom's review),
// and Settings › Habits with "+ Add a habit". Each test signs in as its own made-up person.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { aboutYou, DEFAULTS, openSettings, toPage, toTab } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string, w = 390, h = 844): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
/** Every button on screen at least 44px each way (a chip's tap area reaches 4px past it, as the app draws them). */
async function small(page: Page, sel: string): Promise<string[]> {
  return page.locator(sel).evaluateAll((els) =>
    els
      .map((e) => {
        const r = e.getBoundingClientRect(),
          chip = e.classList.contains('chip'),
          hh = r.height + (chip ? 8 : 0);
        // 43.5, as the other specs: a 44 px button can measure 43.99 during a transition.
        return r.width && (r.width < 43.5 || hh < 43.5) ? `${e.textContent?.trim()} ${r.width}x${hh}` : '';
      })
      .filter(Boolean),
  );
}
/** Words drawn over two lines inside `sel`. */
const splitWords = (page: Page, sel: string): Promise<string[]> =>
  page.locator(sel).evaluateAll((els) =>
    els.flatMap((el) => {
      const out: string[] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        const s = t.textContent ?? '';
        for (const m of s.matchAll(/\S+/g)) {
          const rg = document.createRange();
          rg.setStart(t, m.index ?? 0);
          rg.setEnd(t, (m.index ?? 0) + m[0].length);
          const tops = new Set([...rg.getClientRects()].filter((q) => q.width).map((q) => Math.round(q.top)));
          if (tops.size > 1) out.push(m[0]);
        }
      }
      return out;
    }),
  );
/** Text at 200% (as the 320 px checks use). */
const bigText = (page: Page): Promise<void> =>
  page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('first run with Habits alone: Which habits?, Your habits, the Steps and Water sheets, then Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'habitsetupa@example.com');
  await aboutYou(page, { areas: ['Habits'], quick: true });
  const q = page.locator('#fl-q');
  await expect(q).toHaveText('Which habits?');
  await expect(page.locator('#fl-h')).toHaveText('Habits');
  await expect(page.getByText('Pick any, or add your own. One to three is a good start.')).toBeVisible();
  // One list of the researched starts, each with what it asks for (Tom's review, 28 Dec); no headings, no two-months line.
  await expect(page.getByText('two months', { exact: false })).toHaveCount(0);
  await expect(page.locator('section.flowstep h3')).toHaveCount(0);
  const flow = page.locator('section.flowstep');
  const list = flow.getByRole('group', { name: 'Which habits?' });
  await expect(list.locator('button .what')).toHaveText(['Steps', 'Water', 'Stretch', 'Meditate', 'Read']);
  await expect(list.locator('button small')).toHaveText([
    'A goal a day',
    '6 to 8 glasses of fluid a day',
    '2, 5 or 10 minutes',
    '2, 5 or 10 minutes',
    '5, 10 or 20 minutes',
  ]);
  await expect(list.getByRole('button', { name: 'Stretch', exact: true })).toHaveAccessibleDescription(
    '2, 5 or 10 minutes',
  );
  await expect(flow.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(page.locator('section.flowstep > button.btn:not(.tonal):not(.text)')).toBeVisible();
  for (const n of ['Steps', 'Water', 'Stretch', 'Read'])
    await flow.getByRole('button', { name: n, exact: true }).click();
  await expect(list.locator('.tick.on')).toHaveCount(4);
  // A fourth: no note (Tom's review, 28 Dec).
  await expect(page.getByText('four new ones', { exact: false })).toHaveCount(0);
  expect(await small(page, 'section.flowstep button')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();

  // Your habits: nothing filled in; Water has nothing to fill in.
  await expect(q).toHaveText('Your habits');
  for (const n of ['Steps', 'Stretch', 'Read']) {
    const row = page.getByRole('button', { name: new RegExp(`^Set up ${n}`) });
    await expect(row).toContainText('Tap to set up');
  }
  await expect(page.getByRole('button', { name: /^Edit Water/ })).toContainText('A tick each day');
  const sheet = page.locator('#sheet');
  const gone = async (): Promise<void> => {
    for (const x of ['How often', 'When will you do it?', 'Is this new for you?'])
      await expect(sheet.getByText(x, { exact: false }), x).toHaveCount(0);
  };
  await page.getByRole('button', { name: /^Edit Water/ }).click();
  await expect(sheet.getByText('6 to 8 glasses of fluid a day (recommended)')).toBeVisible();
  await expect(sheet.getByText('Tea and coffee count too.')).toBeVisible();
  await expect(sheet.locator('input')).toHaveCount(0);
  await gone();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: /^Set up Steps/ }).click();
  await expect(sheet.getByLabel('Goal a day')).toHaveValue('');
  await expect(sheet.getByText('Your usual day plus 500 to 1,000 is a good start.')).toBeVisible();
  await gone();
  // Done waits for a goal.
  await expect(sheet.getByRole('button', { name: 'Done', exact: true })).toBeDisabled();
  // The i step, opened only by choice.
  await expect(sheet.getByText(/pedometer/)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'About steps' }).click();
  await expect(sheet.locator('.shead h2')).toHaveText('About steps');
  await expect(
    sheet.getByText(
      'There’s no official UK step target. In large studies most of the benefit came by about 7,000 a day, with smaller gains above that. 10,000 appears to have begun as a pedometer’s name.',
    ),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Back to Steps' }).click();
  await sheet.getByLabel('Goal a day').fill('4500');
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Steps/ })).toContainText('4,500 a day');
  expect(await small(page, 'section.flowstep button')).toEqual([]);
  // Stretch and Read set up too: Next waits for every habit picked (set-up audit C17).
  await DEFAULTS['habits-list']?.(page, {});
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your day came first (set-up audit C2), so Your first week follows, as for any timed plan.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();

  // Today: the habits on its existing rows; Water a tick with the recommended amount under its name.
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Today');
  const habits = page.locator('ul.habits');
  await expect(habits.locator('li.row')).toHaveCount(4);
  await expect(habits.locator('li.row', { hasText: 'Read' })).toBeVisible();
  const water = habits.locator('li.row', { hasText: 'Water' });
  await expect(water).toContainText('6 to 8 glasses of fluid a day (recommended)');
  await expect(water.locator('input')).toHaveCount(0);
  await water.locator('button.rowbtn').click();
  await expect(water.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    habits.getByLabel(/^Steps, how many\. Goal 4500 a day|^Steps, how many\. Goal 4,500 a day/),
  ).toBeVisible();
  // A reload never brings the habits pages back.
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await page.context().close();
});

test('Settings › Habits: + Add a habit from the one list, Stretch’s sizes, no note at a fourth new one', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('habitsetupb@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  // Three habits already.
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.track.habits = true;
      c.habits = ['Read', 'Shower', 'Volunteer'].map((label, i) => ({
        k: `hs${i}`,
        label,
        when: { open: true },
      }));
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).click();
  await expect(page.getByRole('button', { name: /^Set up Read/ })).toContainText('Tap to set up');
  // One Steps: no separate steps switch on the page.
  await expect(page.getByRole('button', { name: /^Steps,? / })).toHaveCount(0);
  // A fourth: the sheet straight away, no note (Tom's review, 28 Dec).
  const sheet = page.locator('#sheet');
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await expect(sheet.getByRole('heading', { name: 'Add a habit' })).toBeVisible();
  await expect(page.getByText('four new ones', { exact: false })).toHaveCount(0);
  const pick = sheet.getByRole('group', { name: 'Which habit?' });
  await expect(pick.locator('button .what')).toHaveText(['Steps', 'Water', 'Stretch', 'Meditate', 'Read', 'Yoga']);
  await expect(pick.locator('button small').last()).toHaveText('Routines to follow');
  await expect(sheet.getByRole('button', { name: '+ Your own' })).toBeVisible();
  await pick.getByRole('button', { name: 'Stretch', exact: true }).click();
  const size = sheet.getByRole('group', { name: 'How long' });
  await expect(size.getByRole('button')).toHaveText(['2 min', '5 min', '10 min']);
  await expect(size.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await expect(sheet.getByText('How often', { exact: false })).toHaveCount(0);
  await size.getByRole('button', { name: '5 min' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Stretch/ })).toContainText('5 min');
  // Yoga keeps How often, with none selected; no "when" or "new for you".
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await sheet.getByRole('group', { name: 'Which habit?' }).getByRole('button', { name: 'Yoga', exact: true }).click();
  const often = sheet.getByRole('radiogroup', { name: 'How often' });
  await expect(often.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(sheet.getByText('Is this new for you?')).toHaveCount(0);
  await often.getByRole('radio', { name: 'Times a week' }).click();
  await sheet.getByRole('radiogroup', { name: 'Times a week' }).getByRole('radio', { name: '2' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Yoga/ })).toBeVisible();
  await toTab(page, 'Today');
  await expect(page.locator('ul.habits li.row', { hasText: 'Stretch' })).toContainText('5 min');
  await ctx.close();
});

test('320 px with text at 200%, dark: the habit rows and the sheet fit, with no word split over lines', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('habitsetupc@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.look = 'night';
      c.settings.track.habits = true;
      c.habits = [
        { k: 'hs0', label: 'Steps', start: 'steps', t: 'count', goal: 4500 },
        { k: 'hs1', label: 'Clean between teeth', when: { open: true } },
        { k: 'hs2', label: 'Water', start: 'water' },
        { k: 'hs3', label: 'Stretch', start: 'stretch', routine: 'stretch' },
      ];
    }),
  );
  await page.goto('/#more/habits');
  await expect(page.locator('#app h1').first()).toHaveText('Habits');
  await bigText(page);
  const split = (sel: string): Promise<string[]> => splitWords(page, sel);
  expect(await split('ul.hrows')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await page.getByRole('button', { name: /^Edit Steps/ }).click();
  await expect(page.locator('#sheet').getByLabel('Goal a day')).toHaveValue('4500');
  expect(await split('#sheet .sbody')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  // Water's sheet, with its long line, and Stretch's size chips (review of batch B).
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page.getByRole('button', { name: /^Edit Water/ }).click();
  await expect(page.locator('#sheet').getByText('6 to 8 glasses of fluid a day (recommended)')).toBeVisible();
  expect(await split('#sheet .sbody')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page.getByRole('button', { name: /^Set up Stretch/ }).click();
  await expect(page.locator('#sheet').getByRole('group', { name: 'How long' })).toBeVisible();
  expect(await split('#sheet .sbody')).toEqual([]);
  expect(await small(page, '#sheet .chips button')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  // The one list of starts on "Add a habit": each name and line whole.
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await expect(page.locator('#sheet .hbopts')).toBeVisible();
  expect(await split('#sheet .sbody')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  // Today: the counted Steps row's name wraps whole beside its number box, never mid-word.
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    location.hash = '#today';
  });
  await expect(page.locator('ul.habits')).toBeVisible();
  // Water's long line among them.
  await expect(page.locator('ul.habits li.row', { hasText: 'Water' })).toContainText('6 to 8 glasses');
  expect(await split('ul.habits')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await ctx.close();
});

test('320 px with text at 200%: set-up’s "Which habits?" fits, every row 44 px, no word split over lines', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'habitsetupe@example.com', 320, 640);
  await aboutYou(page, { areas: ['Habits'], quick: true });
  await expect(page.locator('#fl-q')).toHaveText('Which habits?');
  await page.locator('section.flowstep').getByRole('button', { name: 'Water', exact: true }).click();
  await bigText(page);
  expect(await splitWords(page, 'section.flowstep')).toEqual([]);
  expect(await small(page, 'section.flowstep button')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await page.context().close();
});

test('Habits as the only tick, with nothing picked: Next switches Habits off and goes on to Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'habitsetupd@example.com');
  await aboutYou(page, { areas: ['Habits'], quick: true });
  await expect(page.locator('#fl-q')).toHaveText('Which habits?');
  // Nothing picked: asked to pick one or skip Habits (set-up audit C17).
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
  await expect(page.getByRole('alert')).toHaveText('Pick a habit, or skip Habits');
  await page.getByRole('button', { name: 'Skip Habits' }).click();
  // Your day was asked first (set-up audit C2): Your first week, then Today.
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('ul.habits')).toHaveCount(0);
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).click();
  await expect(page.getByText('Habits are switched off.', { exact: false })).toBeVisible();
  await page.context().close();
});

test('physio’s Make a habit for this: the habit sheet straight away, no note at a fourth', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('habitsetupf@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.track.habits = true;
      c.habits = ['Read', 'Shower', 'Volunteer'].map((label, i) => ({ k: `hs${i}`, label }));
      c.physio = {
        v: 1,
        items: [{ id: 'px1', n: 'Single-leg stand', sets: 3, u: 'sec', hold: 30, often: { day: 1 } }],
      };
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Exercise');
  const sheet = page.locator('#sheet');
  await page.getByRole('button', { name: /^Single-leg stand 3 × 30 s/ }).click();
  await sheet.getByRole('button', { name: 'Make a habit for this' }).click();
  await expect(sheet.getByRole('heading', { name: 'Add a habit' })).toBeVisible();
  await expect(sheet.getByText('four new ones', { exact: false })).toHaveCount(0);
  await expect(sheet.getByLabel('Name')).toHaveValue('Single-leg stand');
  await ctx.close();
});

test('Water: Count what you drink, off by default; on, what you drink from and how many, then − and + on Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('watercounta@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.track.habits = true;
      c.habits = [{ k: 'hw', label: 'Water', start: 'water' }];
    }),
  );
  await page.goto('/#more/habits');
  await expect(page.locator('#app h1').first()).toHaveText('Habits');
  const sheet = page.locator('#sheet');
  await page.getByRole('button', { name: /^Edit Water/ }).click();
  const sw = sheet.getByRole('switch', { name: 'Count what you drink' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(sheet.getByText('A tick each day')).toBeVisible();
  await expect(sheet.locator('input')).toHaveCount(0);
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  // Nothing chosen, nothing filled in; no brand names.
  const from = sheet.getByRole('group', { name: 'Drink from' });
  await expect(from.getByRole('button')).toHaveText([
    'Glass 250 ml',
    'Bottle 500 ml',
    'Large bottle 1.2 L',
    'Your own size',
  ]);
  await expect(from.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(sheet.getByLabel('How many a day')).toHaveValue('');
  await expect(sheet.getByText('A tick each day')).toHaveCount(0);
  expect(await small(page, '#sheet .sbody button')).toEqual([]);
  // Done says what's missing, and keeps the sheet open.
  const done = sheet.getByRole('button', { name: 'Done', exact: true });
  await done.click();
  await expect(sheet.getByRole('alert')).toHaveText('Choose what you drink from and how many a day.');
  await from.getByRole('button', { name: 'Your own size' }).click();
  await expect(sheet.getByLabel('Your own size (ml)')).toHaveValue('');
  await from.getByRole('button', { name: 'Bottle 500 ml' }).click();
  await expect(sheet.getByLabel('Your own size (ml)')).toHaveCount(0);
  await expect(sheet.getByText('6 to 8 glasses of fluid a day (recommended), about 3 to 4 bottles')).toBeVisible();
  await done.click();
  await expect(sheet.getByRole('alert')).toHaveText('Choose how many a day.');
  await sheet.getByLabel('How many a day').fill('2');
  await done.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Water/ })).toContainText('2 a day · Bottle 500 ml');

  // Today: "0 of 2" with − and +; done at the goal.
  await page.evaluate(() => {
    location.hash = '#today';
  });
  const water = page.locator('ul.habits li.row', { hasText: 'Water' });
  await expect(water).toContainText('Bottle 500 ml. 6 to 8 glasses of fluid a day (recommended)');
  await expect(water.locator('output')).toHaveText('0 of 2');
  const fewer = water.getByRole('button', { name: 'One fewer, Water' }),
    more = water.getByRole('button', { name: 'One more, Water' });
  await expect(fewer).toBeDisabled();
  expect(await small(page, 'ul.habits li.row:has(.hbcount) button')).toEqual([]);
  await more.click();
  await expect(water.locator('output')).toHaveText('1 of 2');
  await expect(water).not.toHaveClass(/\bdone\b/);
  await more.click();
  await expect(water.locator('output')).toHaveText('2 of 2');
  await expect(water).toHaveClass(/\bdone\b/);
  await fewer.click();
  await expect(water.locator('output')).toHaveText('1 of 2');
  // A reload keeps the count.
  await page.reload();
  await expect(page.locator('ul.habits li.row', { hasText: 'Water' }).locator('output')).toHaveText('1 of 2');

  // Off again: a single tick, nothing to fill in.
  await page.goto('/#more/habits');
  await page.getByRole('button', { name: /^Edit Water/ }).click();
  await expect(sheet.getByRole('group', { name: 'Drink from' }).getByRole('button', { pressed: true })).toHaveText(
    'Bottle 500 ml',
  );
  await expect(sheet.getByLabel('How many a day')).toHaveValue('2');
  await sheet.getByRole('switch', { name: 'Count what you drink' }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Water/ })).toContainText('A tick each day');
  await page.evaluate(() => {
    location.hash = '#today';
  });
  const tick = page.locator('ul.habits li.row', { hasText: 'Water' });
  await expect(tick).toContainText('6 to 8 glasses of fluid a day (recommended)');
  await expect(tick.locator('output')).toHaveCount(0);
  await expect(tick.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'false');
  await ctx.close();
});

test('320 px with text at 200%: the counted Water’s sheet and its Today row fit, no word split over lines', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('watercountb@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.look = 'night';
      c.settings.track.habits = true;
      c.habits = [{ k: 'hw', label: 'Water', start: 'water', t: 'count', goal: 12, ml: 1200 }];
    }),
  );
  await page.goto('/#more/habits');
  await expect(page.locator('#app h1').first()).toHaveText('Habits');
  await bigText(page);
  await page.getByRole('button', { name: /^Edit Water/ }).click();
  await expect(page.locator('#sheet').getByLabel('How many a day')).toHaveValue('12');
  expect(await splitWords(page, '#sheet .sbody')).toEqual([]);
  expect(await small(page, '#sheet .sbody button')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page.evaluate(() => {
    location.hash = '#today';
  });
  const water = page.locator('ul.habits li.row', { hasText: 'Water' });
  await expect(water.locator('output')).toHaveText('0 of 12');
  expect(await splitWords(page, 'ul.habits')).toEqual([]);
  expect(await small(page, 'ul.habits li.row:has(.hbcount) button')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await ctx.close();
});

// Fine comb 31 Dec, L2: a reload on the habits pages (as a phone does when the app comes back) went straight to Today
// after them, so Your first week never showed. A reload now comes back to the same page, then Your first week.
test('a reload on the habits pages comes back to the same page, then Your first week (L2, 31 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'habitsetupg@example.com');
  await aboutYou(page, { areas: ['Nutrition', 'Habits'], quick: true });
  await toPage(page, 'habits-pick');
  const q = page.locator('#fl-q'),
    flow = page.locator('section.flowstep');
  // On "Which habits?": a reload keeps it.
  await page.reload();
  await expect(q).toHaveText('Which habits?');
  await flow.getByRole('button', { name: 'Read', exact: true }).click();
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
  await expect(q).toHaveText('Your habits');
  // On "Your habits": a reload comes back to it, with Read there.
  await page.reload();
  await expect(q).toHaveText('Your habits');
  await expect(page.getByRole('button', { name: /^Set up Read/ })).toBeVisible();
  // Read set up: Next waits for it (set-up audit C17).
  await DEFAULTS['habits-list']?.(page, {});
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Then Your first week, with Start, as without the reload.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await page.context().close();
});
