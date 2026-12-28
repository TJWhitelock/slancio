// Habits as a set-up area (owner, 28 Dec: the corrected habits set-up): the fourth tick on "What should Slancio
// plan?", "Which habits?" with nothing picked and one note at a fourth new one, "Your habits" with nothing filled in,
// the habit sheet (an empty goal with its one line, the Steps i step, the moment kept in the Note), and Settings ›
// Habits with "+ Add a habit". Each test signs in as its own made-up person.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { iso } from '../src/shared/model/dates.ts';
import { fixturePlan, seed, who } from './fixture.ts';
import { aboutYou, openSettings, toTab } from './shell.ts';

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
        return r.width && (r.width < 44 || hh < 44) ? `${e.textContent?.trim()} ${r.width}x${hh}` : '';
      })
      .filter(Boolean),
  );
}
const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('first run with Habits alone: Which habits?, the fourth-new note, Your habits, the Steps sheet, then Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'habitsetupa@example.com');
  await aboutYou(page, { areas: ['Habits'], quick: true, planBy: 'Just the days' });
  const q = page.locator('#fl-q');
  await expect(q).toHaveText('Which habits?');
  await expect(page.locator('#fl-h')).toHaveText('Habits');
  await expect(page.getByText('Pick any, or add your own. One to three is a good start.')).toBeVisible();
  await expect(page.getByText('Simple daily habits often feel automatic after about two months.')).toHaveCount(1);
  for (const g of ['Body', 'Mind', 'Hobbies', 'People'])
    await expect(page.getByRole('heading', { name: g, exact: true })).toBeVisible();
  const flow = page.locator('section.flowstep');
  await expect(flow.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next · 0 picked' })).toBeVisible();
  for (const n of ['Steps', 'Clean between teeth', 'Read'])
    await flow.getByRole('button', { name: n, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Next · 3 picked' })).toBeVisible();
  // A fourth new one: one note, the pick held until answered.
  await flow.getByRole('button', { name: 'Water', exact: true }).click();
  await expect(page.getByText('That’s four new ones this month. Add now, or save it for later?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next · 3 picked' })).toBeVisible();
  await page.getByRole('button', { name: 'Save it for later' }).click();
  await expect(page.getByText('That’s four new ones this month.', { exact: false })).toHaveCount(0);
  await expect(flow.getByRole('button', { name: 'Water', exact: true })).toHaveAttribute('aria-pressed', 'false');
  expect(await small(page, 'section.flowstep button')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await page.getByRole('button', { name: 'Next · 3 picked' }).click();

  // Your habits: nothing filled in.
  await expect(q).toHaveText('Your habits');
  for (const n of ['Steps', 'Clean between teeth', 'Read']) {
    const row = page.getByRole('button', { name: new RegExp(`^Set up ${n}`) });
    await expect(row).toContainText('Tap to set up');
  }
  await page.getByRole('button', { name: /^Set up Steps/ }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByLabel('Goal a day')).toHaveValue('');
  await expect(sheet.getByText('Your usual day plus 500 to 1,000 is a good start.')).toBeVisible();
  await expect(sheet.getByRole('radiogroup', { name: 'How often' }).getByRole('radio', { checked: true })).toHaveCount(
    0,
  );
  // The i step, opened only by choice.
  await expect(sheet.getByText(/pedometer/)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'About steps' }).click();
  await expect(sheet.locator('.shead h2')).toHaveText('About steps');
  await expect(
    sheet.getByText(
      'There’s no official UK step target. In large studies the pattern levels off at about 7,000 to 8,000 a day. 10,000 began as a pedometer’s name.',
    ),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Back to Steps' }).click();
  await sheet.getByLabel('Goal a day').fill('4500');
  await sheet.getByRole('radio', { name: 'Every day' }).click();
  await expect(sheet.getByText('Every day is the aim. A day or two off in a week is part of the plan.')).toBeVisible();
  await sheet.getByRole('button', { name: 'After something I already do' }).click();
  await sheet.getByLabel('After what?').fill('lunch');
  await sheet.getByRole('radio', { name: 'Yes', exact: true }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Steps/ })).toContainText(
    '4,500 a day · Every day · After lunch',
  );
  expect(await small(page, 'section.flowstep button')).toEqual([]);
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Today: the habits on its existing rows, the moment under the name.
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Today');
  const habits = page.locator('ul.habits');
  await expect(habits.locator('li.row')).toHaveCount(3);
  await expect(habits.locator('li.row', { hasText: 'Read' })).toBeVisible();
  await expect(
    habits.getByLabel(/^Steps, how many\. Goal 4500 a day|^Steps, how many\. Goal 4,500 a day/),
  ).toBeVisible();
  // A reload never brings the habits pages back.
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await page.context().close();
});

test('Settings › Habits: + Add a habit, Phone on charge’s choices, and the note at a fourth new one this month', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('habitsetupb@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  const today = iso(new Date());
  // Three new habits added today.
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.track.habits = true;
      c.habits = ['Read', 'Shower', 'Volunteer'].map((label, i) => ({
        k: `hs${i}`,
        label,
        sub: '',
        added: today,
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
  // A fourth new one this month: the note comes before the sheet, so nothing typed is lost.
  const sheet = page.locator('#sheet');
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await expect(page.getByText('That’s four new ones this month. Add now, or save it for later?')).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Save it for later' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('That’s four new ones this month.', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await page.getByRole('button', { name: 'Add now' }).click();
  await sheet.getByRole('button', { name: 'Phone on charge', exact: true }).click();
  const way = sheet.getByRole('group', { name: 'Which way?' });
  await expect(way.getByRole('button')).toHaveText(['Outside the bedroom', 'Across the room', 'On silent']);
  await expect(way.getByRole('button', { pressed: true })).toHaveCount(0);
  await way.getByRole('button', { name: 'Across the room' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Phone on charge/ })).toContainText('Across the room');
  // The fifth: no note.
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await sheet.getByRole('button', { name: 'Up by…', exact: true }).click();
  await expect(sheet.getByRole('button', { name: /^Time/ })).toContainText('Not set');
  await sheet.getByRole('radio', { name: 'Most days already' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Up by…/ })).toBeVisible();
  await toTab(page, 'Today');
  await expect(page.locator('ul.habits li.row', { hasText: 'Phone on charge' })).toContainText('Across the room');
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
        { k: 'hs0', label: 'Steps', sub: 'After lunch', start: 'steps', t: 'count', goal: 4500 },
        { k: 'hs1', label: 'Clean between teeth', sub: '', start: 'teeth', when: { open: true } },
      ];
    }),
  );
  await page.goto('/#more/habits');
  await expect(page.locator('#app h1').first()).toHaveText('Habits');
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
  const split = (sel: string): Promise<string[]> =>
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
  expect(await split('ul.hrows')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await page.getByRole('button', { name: /^Edit Steps/ }).click();
  await expect(page.locator('#sheet').getByLabel('Goal a day')).toHaveValue('4500');
  expect(await split('#sheet .sbody')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  // Today: the counted Steps row's name wraps whole beside its number box, never mid-word.
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    location.hash = '#today';
  });
  await expect(page.locator('ul.habits')).toBeVisible();
  expect(await split('ul.habits')).toEqual([]);
  expect(await sideways(page)).toBe(0);
  await ctx.close();
});

test('Habits as the only tick, with nothing picked: Next switches Habits off and goes on to Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'habitsetupd@example.com');
  await aboutYou(page, { areas: ['Habits'], quick: true, planBy: 'Just the days' });
  await expect(page.locator('#fl-q')).toHaveText('Which habits?');
  await page.getByRole('button', { name: 'Next · 0 picked' }).click();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('ul.habits')).toHaveCount(0);
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).click();
  await expect(page.getByText('Daily habits are switched off.', { exact: false })).toBeVisible();
  await page.context().close();
});

test('Phone on charge: tapped before midday, it ticks last night', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('habitsetupe@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  // A Tuesday morning.
  const at = new Date(2026, 11, 15, 8, 0);
  await page.clock.setFixedTime(at);
  await seed(
    page,
    fixturePlan(at, (c) => {
      c.settings.start = '2026-11-30';
      c.settings.track.habits = true;
      c.habits = [{ k: 'ph', label: 'Phone on charge', sub: '', start: 'phone', where: 'across' }];
    }),
  );
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const row = page.locator('ul.habits li.row', { hasText: 'Phone on charge' }).locator('button.rowbtn');
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  // Monday's page has it ticked; today's own record does not.
  await page.locator('.daynav .dayb').nth(0).click();
  await expect(
    page.locator('ul.habits li.row', { hasText: 'Phone on charge' }).locator('button.rowbtn'),
  ).toHaveAttribute('aria-pressed', 'true');
  await ctx.close();
});

test('physio’s Make a habit for this: the fourth-new note first, as in Settings', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('habitsetupf@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  const today = iso(new Date());
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.track.habits = true;
      c.habits = ['Read', 'Shower', 'Volunteer'].map((label, i) => ({ k: `hs${i}`, label, sub: '', added: today }));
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
  await expect(sheet.getByText('That’s four new ones this month. Add now, or save it for later?')).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Add a habit' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save it for later' }).click();
  await expect(sheet.getByText('That’s four new ones this month.', { exact: false })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Make a habit for this' }).click();
  await sheet.getByRole('button', { name: 'Add now' }).click();
  await expect(sheet.getByRole('heading', { name: 'Add a habit' })).toBeVisible();
  await expect(sheet.getByLabel('Name')).toHaveValue('Single-leg stand');
  await ctx.close();
});
