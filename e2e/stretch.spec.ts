// Yoga batch C in the browser, on a phone (owner, 19 Dec: recommended answers Q9 to Q12 and their mockups). "Stretch at
// the end of sessions?" in set-up (nothing selected; skippable) and in Settings › Exercise; the optional last step in
// workout mode, read first and then the player; "Tick Stretch for today too?" asked once and remembered; the stretch
// library with minutes a week per area and "What stretching does"; Meditate's "What the research says"; Before bed and
// the Wind-down technique read-then-do, ticked for last night until midday. Nothing on Today. Then the step, the
// stretch, the library and the settings at 320px in dark with large text. Every control at least 44px. Made-up people.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { firstRun, openSettings, setupFlow, toPage, toTab, toWorkout } from './shell.ts';

/** Every control on show is at least 44px tall and wide (the agreed rule), counting a hit area drawn wider. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="switch"]:visible, [role="radio"]:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    // A chip's and a segmented choice's hit area reach 4px above and below them, as everywhere in the app.
    const pad = (await b.evaluate((e) => e.classList.contains('chip') || !!e.closest('.seg.thumb:not(.tap)'))) ? 8 : 0;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height + pad), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  text: string,
  o: { w?: number; h?: number; at?: Date } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: o.w ?? 390, height: o.h ?? 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: o.at ?? new Date() });
  await page.goto('/');
  await page.getByText('I was sent a profile file').tap();
  await page.fill('textarea[aria-label="Profile text"]', text);
  await page.getByRole('button', { name: 'Import and start' }).tap();
  await expect(page.locator('#tabs')).toBeVisible();
  // "Your plan is loaded" goes before any picture.
  await page.clock.runFor(6000);
  return page;
}
const shot = (p: Page | Locator, name: string) => p.screenshot({ path: `test-results/yogac-${name}.png` });
const still = (sheet: Locator) =>
  sheet.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
const STRETCH = { k: 'hs', label: 'Stretch', sub: '', routine: 'stretch' as const };

test('the last step in workout mode, the player, the tick asked once, the library and the help', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
      browser,
      baseURL,
      'stretchstep@example.com',
      fixtureProfile(undefined, (c) => {
        c.settings.stretchEnd = 5;
        c.habits.push(STRETCH);
      }),
    ),
    sheet = page.locator('#sheet');
  // Nothing new on Today.
  await toTab(page, 'Today');
  await expect(page.locator('#app')).not.toContainText('Last step');
  await expect(page.locator('#app')).not.toContainText('Stretch, 5 minutes');

  await toWorkout(page);
  const step = page.locator('section[aria-labelledby="stw-h"]');
  await expect(step.getByRole('heading', { name: 'Last step' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(step).toContainText('Stretch, 5 minutes');
  await expect(step).toContainText(/After (legs|upper body)\. Optional\./);
  await big(step);
  await shot(page, 'step');
  await step.getByRole('button', { name: /^Stretch, 5 minutes/ }).tap();

  // Read first: each stretch and its hold.
  await expect(sheet.locator('.shead h2')).toHaveText(/^After (legs|upper body)$/);
  await expect(sheet).toContainText('Stretch, 5 minutes. Optional.');
  await expect(sheet).toContainText('30 s each side');
  await expect(sheet.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'list');

  // At my own pace, through to the end.
  await sheet.getByRole('button', { name: 'At my own pace' }).tap();
  await expect(sheet.locator('.rtname')).toBeVisible();
  for (let i = 0; i < 12 && (await sheet.getByRole('button', { name: 'Next', exact: true }).count()); i++)
    await sheet.getByRole('button', { name: 'Next', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Finish', exact: true }).tap();

  // Asked once, with three answers; Yes, always ticks Stretch and is remembered.
  await expect(sheet).toContainText('Tick Stretch for today too?');
  for (const l of ['Yes, always', 'Not this time', 'No, keep them separate'])
    await expect(sheet.getByRole('button', { name: l, exact: true })).toBeVisible();
  await big(sheet);
  await shot(sheet, 'ask');
  await sheet.getByRole('button', { name: 'Yes, always', exact: true }).tap();
  await expect(sheet).toContainText('Stretch is ticked for today.');
  await expect(sheet).not.toContainText('Tick Stretch for today too?');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(sheet).toHaveCount(0);

  // The same again: no question, ticked as remembered.
  await step.getByRole('button', { name: /^Stretch, 5 minutes/ }).tap();
  await sheet.getByRole('button', { name: 'At my own pace' }).tap();
  for (let i = 0; i < 12 && (await sheet.getByRole('button', { name: 'Next', exact: true }).count()); i++)
    await sheet.getByRole('button', { name: 'Next', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Finish', exact: true }).tap();
  await expect(sheet).toContainText('Stretch is ticked for today.');
  await expect(sheet).not.toContainText('Tick Stretch for today too?');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await page.getByRole('button', { name: 'Minimise workout' }).tap();

  // Settings › Exercise: the answers as given, the library and the help screen.
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).tap();
  const sizes = page.getByRole('radiogroup', { name: 'Stretch at the end of sessions?' });
  await expect(sizes.getByRole('radio', { name: '5 minutes' })).toHaveAttribute('aria-checked', 'true');
  const tick = page.getByRole('radiogroup', { name: 'Tick Stretch for today too?' });
  await expect(tick.getByRole('radio', { name: 'Yes, always' })).toHaveAttribute('aria-checked', 'true');
  const group = page.locator('section[aria-labelledby="ex-stretch"]');
  await group.scrollIntoViewIfNeeded();
  await big(group);
  await shot(page, 'settings');
  await page.getByRole('button', { name: 'Stretches', exact: true }).tap();
  await expect(sheet.locator('.shead h2')).toHaveText('Stretches');
  for (const n of ['After a run', 'After a ride or row', 'After legs', 'After upper body'])
    await expect(sheet.getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Minutes a week by area' })).toBeVisible();
  await expect(sheet).toContainText('Hamstrings');
  await expect(sheet).not.toContainText(/target|goal|plenty|enough/i);
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'library');
  await sheet.getByRole('button', { name: 'What stretching does' }).tap();
  await expect(sheet).toContainText('Stretching builds range.');
  await expect(sheet).toContainText('It makes little difference to soreness.');
  await still(sheet);
  await shot(sheet, 'help');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();

  // Nothing new on Today, still.
  await toTab(page, 'Today');
  await expect(page.locator('#app')).not.toContainText('Last step');
  await page.context().close();
});

test('set-up asks “Stretch at the end of sessions?” last, nothing selected; the answer is kept', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: 'stretchsetup@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await firstRun(page, { first: 'Robin', areas: ['Exercise'], flow: 'stay' });
  await toPage(page, 'ex-stretch');
  await expect(page.locator('#fl-q')).toHaveText('Stretch at the end of sessions?');
  const sizes = page.getByRole('radiogroup', { name: 'Stretch at the end of sessions?' });
  for (const l of ['No', '5 minutes', '10 minutes'])
    await expect(sizes.getByRole('radio', { name: l, exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('section.flowstep')).toContainText('For flexibility. Optional.');
  await big(page.locator('section.flowstep'));
  await shot(page, 'setup');
  await sizes.getByRole('radio', { name: '10 minutes', exact: true }).click();
  await setupFlow(page);
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).tap();
  await expect(
    page
      .getByRole('radiogroup', { name: 'Stretch at the end of sessions?' })
      .getByRole('radio', { name: '10 minutes' }),
  ).toHaveAttribute('aria-checked', 'true');
  await ctx.close();
});

test('Before bed and Wind-down, read then done, ticked for last night until midday; the research screen', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // 09:00, with the plan started last week, so the habits were in yesterday's plan.
  const now = new Date(),
    morning = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0),
    lastWeek = new Date(morning.getTime() - 7 * 86400000);
  const page = await open(
      browser,
      baseURL,
      'stretchwind@example.com',
      fixtureProfile(lastWeek, (c) => {
        c.habits.push({ k: 'hy', label: 'Yoga', sub: '', routine: 'yoga' });
        c.habits.push({ k: 'hm', label: 'Meditate', sub: '', routine: 'meditate' });
      }),
      { at: morning },
    ),
    sheet = page.locator('#sheet');
  await toTab(page, 'Today');
  await page.getByRole('button', { name: 'Routines for Yoga' }).tap();
  await sheet.getByRole('button', { name: /^Before bed/ }).tap();
  await sheet.getByRole('button', { name: 'Read it, then put the phone down' }).tap();
  await expect(sheet).toContainText('Read it, then put the phone down.');
  await expect(sheet.locator('.rtcount')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Tick Yoga for last night' })).toBeVisible();
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'bed-read');
  await sheet.getByRole('button', { name: 'Tick Yoga for last night' }).tap();
  await expect(sheet).toContainText('Yoga is ticked for last night.');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  // Today's Yoga row is still not ticked: the tick went to last night.
  const yoga = page.locator('li.row', { has: page.getByRole('button', { name: 'Routines for Yoga' }) });
  await expect(yoga).not.toHaveClass(/\bdone\b/);

  await page.getByRole('button', { name: 'Options for Meditate' }).tap();
  await sheet.getByRole('button', { name: 'Techniques' }).tap();
  await sheet.getByRole('button', { name: 'What the research says' }).tap();
  await expect(sheet).toContainText('Effects are small on average, and differ a lot between people.');
  await expect(sheet).toContainText('It isn’t for everyone. Stopping is fine.');
  await still(sheet);
  await shot(sheet, 'research');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await page.getByRole('button', { name: 'Options for Meditate' }).tap();
  await sheet.getByRole('button', { name: 'Techniques' }).tap();
  await sheet.getByRole('button', { name: /^Wind-down/ }).tap();
  await expect(sheet.getByRole('button', { name: 'Tick Meditate for last night' })).toBeVisible();
  await still(sheet);
  await big(sheet);
  await shot(sheet, 'winddown');
  await page.context().close();
});

test('at 320px in dark with large text: the step, the stretch, the library and the settings fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(
      browser,
      baseURL,
      'stretchnarrow@example.com',
      fixtureProfile(undefined, (c) => {
        c.settings.look = 'night';
        c.settings.stretchEnd = 10;
        c.habits.push(STRETCH);
      }),
      { w: 320, h: 640 },
    ),
    sheet = page.locator('#sheet');
  const large = () => page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
  const fits = async (k: string) => {
    const s = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      sheet: (() => {
        const e = document.querySelector('#sheet .spage');
        return e ? e.scrollWidth - e.clientWidth : 0;
      })(),
    }));
    expect.soft(s.w, `${k} sideways`).toBeLessThanOrEqual(s.vw);
    expect.soft(s.sheet, `${k} sheet sideways`).toBeLessThanOrEqual(0);
  };
  await toWorkout(page);
  await large();
  const step = page.locator('section[aria-labelledby="stw-h"]');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(step).toContainText('Stretch, 10 minutes');
  await fits('step');
  await big(step);
  await shot(page, 'dark-step');
  await step.getByRole('button', { name: /^Stretch, 10 minutes/ }).tap();
  await large();
  await expect(sheet).toContainText('2 × 30 s each side');
  await still(sheet);
  await fits('stretch');
  await big(sheet);
  await shot(page, 'dark-list');
  await sheet.getByRole('button', { name: 'Start', exact: true }).tap();
  await large();
  await expect(sheet.locator('.rtcount')).toBeVisible();
  await still(sheet);
  await fits('player');
  await big(sheet);
  await shot(page, 'dark-player');
  await sheet.getByRole('button', { name: 'Stop', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Choose another' }).tap();
  await large();
  await expect(sheet.getByRole('heading', { name: 'Minutes a week by area' })).toBeVisible();
  await still(sheet);
  await fits('library');
  await big(sheet);
  await shot(page, 'dark-library');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await page.getByRole('button', { name: 'Minimise workout' }).tap();
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).tap();
  await large();
  const group = page.locator('section[aria-labelledby="ex-stretch"]');
  await group.scrollIntoViewIfNeeded();
  await fits('settings');
  await big(group);
  await shot(page, 'dark-settings');
  await page.context().close();
});
