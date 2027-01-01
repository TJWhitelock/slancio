// Exercise › Your week (Option A, owner's decisions of 27 Dec): "What do you want to plan?" with nothing picked, then
// Your training, Your training week, Cardio, Set sessions and the week, where a swap exchanges two days so the counts
// stay. Each page at 390 px and at 320 px with the phone's text at 200% (the app's largest type), in dark: every
// button at least 44 px, no sideways scroll, no word split over two lines, nothing off the screen. Screenshots go to
// SHOTS. Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addSetSession, pickChip, pickOption } from './pick.ts';
import { aboutYou, answerAbility, DEFAULTS, perEach, stepTo } from './shell.ts';
import { who } from './fixture.ts';

const SHOTS = process.env.YW_SHOTS ?? 'test-results/yourweek';
const RUN_Q = 'How long can you run without stopping, at a pace where you could chat?';
async function phone(browser: Browser, baseURL: string, user: string, width: number): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const q = (page: Page) => page.locator('#fl-q');
const next = (page: Page) => page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
const at = (page: Page, key: string) => expect(page.locator(`section.flowstep[data-page="${key}"]`)).toBeVisible();
/** The app's largest type with the phone's text at 200%. */
const big = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });

/** What breaks the layout rules on the screen: sideways scroll, buttons under 44 px or off the screen, words split
 *  over two lines (unless the word alone is wider than its line) or past the edge. */
async function problems(page: Page): Promise<string[]> {
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const out: string[] = [],
      de = document.documentElement,
      w = de.clientWidth;
    if (de.scrollWidth > w + 0.5) out.push(`scrolls sideways by ${de.scrollWidth - w}px`);
    const els = document.querySelectorAll<HTMLElement>(
      '#app button, #app .flab, #app .ywpill, #app small, #app h1, #app .what, #app p, #app output, #sheet button, #sheet .what, #sheet small, #sheet h2',
    );
    for (const e of els) {
      const r = e.getBoundingClientRect();
      if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
      const name = (e.textContent ?? '').trim().slice(0, 40);
      if (r.left < -0.5 || r.right > w + 0.5) out.push(`${name}: off the screen`);
      if (e.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) out.push(`${name}: under 44px`);
      const cs = getComputedStyle(e),
        line = e.clientWidth - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight);
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
          const rg = document.createRange();
          rg.setStart(t, m.index);
          rg.setEnd(t, m.index + m[0].length);
          const rs = [...rg.getClientRects()];
          // A pill or a day's name never breaks a word, however narrow (its words are short).
          const wide = !e.matches('.ywpill, .ywday') && rs.reduce((a, x) => a + x.width, 0) > line + 0.5;
          if (!wide && new Set(rs.map((x) => Math.round(x.top))).size > 1) out.push(`${name}: "${m[0]}" split`);
          if (rs.some((x) => x.right > w + 0.5)) out.push(`${name}: "${m[0]}" off the screen`);
        }
      }
    }
    return [...new Set(out)];
  });
}
/** A full-page screenshot, then the checks. */
async function shoot(page: Page, name: string): Promise<void> {
  // A chip's tap fades in: the shot waits for it.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  expect(await problems(page), name).toEqual([]);
}
/** About you with Exercise, then "What do you want to plan?". */
async function start(page: Page): Promise<void> {
  await aboutYou(page, { areas: ['Exercise'], quick: true });
  await at(page, 'ex-plan');
}

/** Weight training and Cardio, Run and Cycle, football on Saturday: every page, and a swap. */
async function walk(page: Page, tag: string, large: boolean): Promise<void> {
  await start(page);
  if (large) await big(page);
  // Nothing picked to start with; Next says what is missing.
  const plan = page.getByRole('group', { name: 'What do you want to plan?' });
  await expect(plan.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(plan.getByRole('button', { name: 'Weight training' })).toHaveAccessibleDescription(
    'Weights or bodyweight, at the gym or at home',
  );
  await expect(plan.getByRole('button', { name: 'Cardio' })).toHaveAccessibleDescription(
    'Running, cycling, swimming, rowing, classes',
  );
  await next(page).click();
  await expect(page.getByRole('alert')).toHaveText('Choose Weight training, Cardio or both');
  await pickChip(plan, 'Weight training');
  await pickChip(plan, 'Cardio');
  await shoot(page, `${tag}-1-plan`);
  await next(page).click();
  await at(page, 'ex-training');
  await DEFAULTS['ex-training']?.(page, {});
  await next(page).click();
  // Your training week.
  await at(page, 'ex-lift-week');
  await expect(q(page)).toHaveText('Your training week');
  const days = page.getByRole('group', { name: 'Days you could lift', exact: true });
  for (const d of ['Monday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])
    await days.getByRole('button', { name: new RegExp(`^${d}`) }).click();
  // Not set to start with (L3, F2), and no split shown until it is.
  await expect(page.getByRole('group', { name: 'Weight training sessions a week' }).locator('output')).toHaveText(
    'Not set',
  );
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toHaveCount(0);
  await stepTo(page, 'Weight training sessions a week', '3');
  await pickChip(page.getByRole('group', { name: 'How long', exact: true }), '45 min');
  await expect(page.getByRole('button', { name: /^Change workouts: full body, 3 days/ })).toBeVisible();
  const time = page.getByRole('button', { name: /^Start time/ });
  if (await time.count()) await expect(page.locator('#app')).not.toContainText(/\bgym\b/i);
  await shoot(page, `${tag}-2-training-week`);
  await DEFAULTS['ex-lift-week']?.(page, { 'ex-days': [], 'ex-mins': '45 min' });
  await next(page).click();
  // Cardio.
  await at(page, 'ex-cardio');
  await expect(q(page)).toHaveText('Cardio');
  // Its own days (G5, Q2): only once a run, ride, swim or row is ticked.
  const cardioDays = page.getByRole('group', { name: 'Days you could do cardio', exact: true });
  await expect(cardioDays).toHaveCount(0);
  const likes = page.getByRole('group', { name: 'Cardio you like', exact: true });
  await pickChip(likes, 'Run');
  await pickChip(likes, 'Cycle');
  await page
    .getByRole('group', { name: RUN_Q, exact: true })
    .getByRole('button', { name: '30 minutes or more' })
    .click();
  await page
    .getByRole('group', { name: 'Running regularly for', exact: true })
    .getByRole('button', { name: '3–12 months' })
    .click();
  for (const d of ['Monday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])
    await cardioDays.getByRole('button', { name: new RegExp(`^${d}`) }).click();
  // Batch G: runs and rides, a count each (Not set to start with, L3, F2) and no one length for all.
  await expect(page.getByRole('group', { name: 'Sessions a week', exact: true }).locator('output')).toHaveText([
    'Not set',
    'Not set',
  ]);
  await perEach(page);
  await expect(page.getByRole('group', { name: 'Each one lasts about', exact: true })).toHaveCount(0);
  // Cycle asks how long you can ride (M7, F2).
  await answerAbility(page);
  await pickChip(page.getByRole('group', { name: 'A longer one on', exact: true }), 'Sun');
  await shoot(page, `${tag}-3-cardio`);
  await next(page).click();
  // Set sessions.
  await at(page, 'ex-sets');
  await expect(q(page)).toHaveText('Set sessions');
  await page
    .getByRole('radiogroup', { name: 'Anything you already do on a fixed day?' })
    .getByRole('radio', { name: 'Yes, add them' })
    .click();
  await addSetSession(page, { act: 'Something else', name: 'Football', days: ['Saturday'], how: 'Hard' });
  await shoot(page, `${tag}-4-set-sessions`);
  await next(page).click();
  // Your week.
  await at(page, 'ex-preview');
  await expect(q(page)).toHaveText('Your week');
  // Next, as on every page (set-up audit F5).
  await expect(next(page)).toHaveText('Next');
  const rows = page.locator('#app .ywrow');
  await expect(rows).toHaveCount(7);
  await expect(rows.filter({ hasText: 'Weights' })).toHaveCount(3);
  await expect(rows.filter({ hasText: 'Football' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Football' }).getByRole('button', { name: /^Swap/ })).toHaveCount(0);
  const sum = page.locator('#app .ywsum');
  await expect(sum).toHaveText(/^3 weights · 2 cardio · 1 set session · /);
  // No weights the day before Saturday's match; Sunday can't hold the long run (football the day before): said.
  await expect(rows.filter({ hasText: /^Fri/ }).locator('.p-g')).toHaveCount(0);
  await expect(page.locator('#app')).toContainText('No long run: Football on Saturday.');
  await shoot(page, `${tag}-5-week`);
  // Tuesday is in neither list: no Swap, and nothing is swapped onto it (review, 27 Dec).
  await expect(rows.filter({ hasText: /^Tue/ }).getByRole('button', { name: /^Swap/ })).toHaveCount(0);
  // Swap a weights day: the sheet names the day each choice swaps with; the counts stay.
  const gymRow = rows.filter({ has: page.locator('.p-g') }).first(),
    gymDay = ((await gymRow.locator('.ywday').textContent()) ?? '').trim();
  await gymRow.getByRole('button', { name: /^Swap/ }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('button', { name: 'Cardio' })).toHaveAccessibleDescription(/^Swaps with /);
  await expect(sheet.getByRole('button', { name: 'Weights' })).toHaveAttribute('aria-pressed', 'true');
  await shoot(page, `${tag}-6-swap`);
  await sheet.getByRole('button', { name: 'Cardio' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(rows.filter({ hasText: gymDay }).first().locator('.p-c')).toHaveCount(1);
  await expect(sum).toHaveText(/^3 weights · 2 cardio · 1 set session · /);
  await next(page).click();
}

test('Your week at 390 px in dark: each page, a swap, and the week saved as shown', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'yourweeka@example.com', 390);
  await walk(page, '390', false);
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
});

test('Your week at 320 px with 200% text in dark: nothing wider than the screen, no word split', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'yourweekb@example.com', 320);
  await walk(page, '320-200', true);
});

test('Cardio only: the days you could do cardio are asked once Run is ticked, and a new runner gets up to 3 a week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'yourweekc@example.com', 390);
  await start(page);
  await pickChip(page.getByRole('group', { name: 'What do you want to plan?' }), 'Cardio');
  await next(page).click();
  await at(page, 'ex-cardio');
  const days = page.getByRole('group', { name: 'Days you could do cardio', exact: true });
  await expect(days).toHaveCount(0);
  await pickChip(page.getByRole('group', { name: 'Cardio you like', exact: true }), 'Run');
  await pickOption(page, RUN_Q, 'A minute or two');
  await expect(days).toBeVisible();
  for (const d of ['Monday', 'Tuesday', 'Thursday', 'Saturday'])
    await days.getByRole('button', { name: new RegExp(`^${d}`) }).click();
  await expect(page.getByText('New runners start with up to 3 a week.')).toBeVisible();
  const per = page.getByRole('group', { name: 'Cardio sessions a week' });
  await expect(per.locator('output')).toHaveText('Not set');
  await stepTo(page, 'Cardio sessions a week', '3');
  await expect(per.getByRole('button', { name: /^More/ })).toBeDisabled();
  // On the run/walk start alone, the ladder sets each run: no length or long day asked.
  await expect(page.getByRole('group', { name: 'Each one lasts about', exact: true })).toHaveCount(0);
  await next(page).click();
  await at(page, 'ex-sets');
  await DEFAULTS['ex-sets']?.(page, {});
  await next(page).click();
  await at(page, 'ex-preview');
  await expect(page.locator('#app .ywrow').filter({ has: page.locator('.p-c') })).toHaveCount(3);
  await expect(page.locator('#app .ywrow').filter({ has: page.locator('.p-g') })).toHaveCount(0);
});
