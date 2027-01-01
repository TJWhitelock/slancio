// H2 (audit, 30 Dec): a goal plan ("Train for something") starts from a 20-minute run, so a run/walk starter is never
// offered a run distance: not on set-up's goal page (1 Jan: greyed with the reason), not on the cardio plan. Once the ladder reaches a
// 20-minute run and a session on it is done, a one-time card says an event can be set up now; its button opens the
// goal sheet, and it doesn't come back. On a touch phone at 390 px, light and dark. Made-up people only.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { firstRun, lastWeek, pickGoal, runAnswer, setupFlow, toTab } from './shell.ts';

const SHOTS = process.env.H2_SHOTS ?? 'test-results/h2';
const Q = 'Running experience';
const WHY = 'Opens once you can run 20 minutes without stopping.';
async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  return ctx.newPage();
}
/** An answer to the run question, as a person taps it (a second tap within the answer's short pause is ignored). */
async function answer(p: Page, a: string): Promise<void> {
  await p.waitForTimeout(300);
  await runAnswer(p, a);
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
/** A screenshot in light and in dark. */
async function shoot(page: Page, name: string, el?: Locator): Promise<void> {
  // A message from loading (a new account's first sync) would cover the page: the shot waits for it to go.
  await page
    .locator('#toast')
    .waitFor({ state: 'hidden', timeout: 15000 })
    .catch(() => {});
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    if (el) await el.screenshot({ path: `${SHOTS}/${name}-${scheme}.png` });
    else await page.screenshot({ path: `${SHOTS}/${name}-${scheme}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('a run/walk starter (“A minute or two”, runs only) is never offered a run distance: set-up’s goal page, Your first week, the cardio plan', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'racestart@example.com');
  await page.goto('/');
  await firstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await setupFlow(page, {
    answers: { 'ex-plan': ['Cardio'], 'ex-cardio': ['Run'], 'cardio-run': 'A minute or two' },
    on: {
      'ex-cardio': async (p) => {
        // Run picked: the scale starts empty.
        const likes = p.getByRole('group', { name: 'Cardio you like', exact: true });
        await likes.getByRole('button', { name: 'Run' }).click();
        await expect(
          p.getByRole('radiogroup', { name: Q, exact: true }).getByRole('radio', { checked: true }),
        ).toHaveCount(0);
        await answer(p, 'A minute or two');
        await shoot(p, 'setup-cardio-runwalk');
      },
      // Your cardio goal (1 Jan, decision 6): Get quicker greyed with the reason; Go further offers only "30 minutes
      // without stopping", each run distance greyed with the reason as its name, and a tap on one does nothing.
      'ex-goal': async (p) => {
        const aims = p.getByRole('radiogroup', { name: 'What’s your goal?', exact: true });
        await expect(aims.getByRole('radio', { name: /^Get quicker/ })).toBeDisabled();
        await expect(aims.getByRole('radio', { name: /^Get quicker/ })).toContainText(WHY);
        await aims.getByRole('radio', { name: /^Go further/ }).click();
        const dists = p.getByRole('group', { name: 'At what distance?', exact: true });
        await expect(dists.getByRole('button', { name: '30 minutes without stopping', exact: true })).toBeVisible();
        const k5 = dists.getByRole('button', { name: `5k: ${WHY}`, exact: true });
        await expect(k5).toHaveAttribute('aria-disabled', 'true');
        await k5.click({ force: true });
        await expect(k5).toHaveAttribute('aria-pressed', 'false');
        await expect(dists.getByRole('button', { name: /^Marathon: / })).toHaveAttribute('aria-disabled', 'true');
        await shoot(p, 'setup-goal-runwalk');
        await aims.getByRole('radio', { name: /^General fitness/ }).click();
      },
    },
    until: 'Your first week',
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.waitForTimeout(500);
  await expect(sheet(page)).toHaveCount(0);
  await shoot(page, 'first-week-runwalk');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveCount(0);
  await toTab(page, 'Exercise');
  await expect(app(page).getByRole('article', { name: 'You can set up an event now' })).toHaveCount(0);
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app(page).getByRole('region', { name: 'Run/walk start' })).toContainText('Stage 1 of 12');
  await expect(app(page).getByRole('button', { name: /^Train for something/ })).toHaveCount(0);
  await expect(app(page).getByRole('button', { name: /^Suggest a week for me|^Make your own week/ })).toHaveCount(1);
  await shoot(page, 'cardio-plan-runwalk');
  await page.context().close();
});

test('reaching a 20-minute run: Train for something comes back, and after a session on it the card shows once', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'racecard@example.com');
  // Tuesday, 08:00.
  await page.clock.setFixedTime(lastWeek(1, 8));
  await seed(page, fixturePlan(lastWeek(0, 12)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).tap();
  await app(page).getByRole('button', { name: 'Start a cardio plan' }).tap();
  await app(page)
    .getByRole('button', { name: /^Make your own week/ })
    .tap();
  // Your own week, with a run/walk session on Tuesday in place of the suggested one.
  await app(page)
    .getByRole('button', { name: /Tuesday/ })
    .first()
    .tap();
  await sheet(page).getByRole('button', { name: 'Remove this session' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  const train = app(page).getByRole('button', { name: /^Train for something/ });
  // Before any run: offered (no run/walk start yet).
  await expect(train).toHaveCount(1);
  await app(page).getByRole('button', { name: 'Add a session' }).tap();
  await sheet(page).getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }).tap();
  await sheet(page).getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Tuesday' }).tap();
  await runAnswer(page, 'A minute or two');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  const sect = app(page).getByRole('region', { name: 'Run/walk start' });
  await expect(sect).toContainText('Stage 1 of 12');
  await expect(train).toHaveCount(0);
  // Up the ladder by hand: stage 9 (a 15-minute run) still isn't enough; stage 10 (20 minutes) is.
  for (let s = 2; s <= 9; s++) {
    await sect.getByRole('button', { name: 'Next stage' }).tap();
    await expect(sect).toContainText(`Stage ${s} of 12`);
  }
  await expect(train).toHaveCount(0);
  await sect.getByRole('button', { name: 'Next stage' }).tap();
  await expect(sect).toContainText('Stage 10 of 12');
  await expect(sect).toContainText('Run 20 min, walk 2 min, run 5 min · not done yet');
  await expect(train).toHaveCount(1);
  // No card before a session on it.
  const card = (p: Page) => app(p).getByRole('article', { name: 'You can set up an event now' });
  await expect(card(page)).toHaveCount(0);

  // Today's run/walk session, done.
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  await expect(card(page)).toHaveCount(0);
  await app(page).getByRole('button', { name: 'Time and distance: Run/walk' }).tap();
  await expect(sheet(page)).toContainText('Then run 20 min, walk 2 min, run 5 min.');
  await sheet(page).getByRole('button', { name: 'Done as planned' }).tap();
  await expect(sheet(page)).toHaveCount(0);

  // The card, on Exercise (not on Today: cards aren't shown there).
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText('Your run/walk sessions have a run of 20 minutes.');
  const open = card(page).getByRole('button', { name: 'Set up an event: You can set up an event now' }),
    got = card(page).getByRole('button', { name: 'Got it: You can set up an event now' });
  await expect(open).toBeVisible();
  await expect(got).toBeVisible();
  for (const b of [open, got]) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await card(page).scrollIntoViewIfNeeded();
  await shoot(page, 'card', card(page));
  await shoot(page, 'card-exercise');
  await toTab(page, 'Today');
  await expect(card(page)).toHaveCount(0);
  await toTab(page, 'Exercise');
  await expect(card(page)).toBeVisible();

  // Got it on the last card on Exercise: the list goes with it, and the focus goes to the screen's title, not the
  // page (review of H2: Exercise's list pointed at a heading that isn't there). Undo brings the card back.
  const focused = () => page.evaluate(() => document.activeElement?.id ?? '');
  await got.click();
  await expect(card(page)).toHaveCount(0);
  await expect.poll(focused).toBe('tab-h');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(card(page)).toBeVisible();

  // Its button opens the goal sheet, with the run distances; closing it answers the card, which goes, with the focus
  // on what comes next (not lost on the page); it stays gone (a reload, the cardio plan).
  await open.click();
  await expect(sheet(page).getByRole('heading', { name: 'Train for something' })).toBeVisible();
  await expect(
    sheet(page).getByRole('radiogroup', { name: 'What for' }).getByRole('radio', { name: '5k', exact: true }),
  ).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
  await expect.poll(focused).toBe('tab-h');
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await toTab(page, 'Exercise');
  await expect(app(page).getByRole('button', { name: 'Time and distance: Run/walk' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).tap();
  await expect(app(page).getByRole('region', { name: 'Run/walk start' })).toContainText('done once');
  await expect(card(page)).toHaveCount(0);
  await expect(train).toHaveCount(1);
  await page.context().close();
});

test('a run/walk starter who rides too: ride distances on set-up’s goal page, no run distances until 20 minutes (review of H2)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'raceride@example.com');
  await page.goto('/');
  await firstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await setupFlow(page, {
    answers: { 'ex-plan': ['Cardio'], 'ex-cardio': ['Run', 'Cycle'], 'cardio-run': 'A minute or two' },
    on: {
      'ex-goal': async (p) => {
        await pickGoal(p, 'Go further');
        const dists = p.getByRole('group', { name: 'At what distance?', exact: true });
        await expect(dists.getByRole('button', { name: '50 km ride', exact: true })).toBeEnabled();
        await expect(dists.getByRole('button', { name: '50 km ride', exact: true })).not.toHaveAttribute(
          'aria-disabled',
        );
        await expect(dists.getByRole('button', { name: `10k: ${WHY}`, exact: true })).toHaveAttribute(
          'aria-disabled',
          'true',
        );
        await expect(p.locator('[data-q="goal-dist"] .fhint')).toHaveText(
          'Run distances: opens once you can run 20 minutes without stopping.',
        );
        await shoot(p, 'setup-goal-runwalk-ride');
        await pickGoal(p, 'General fitness');
      },
    },
    until: 'Your first week',
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveCount(0);
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app(page).getByRole('region', { name: 'Run/walk start' })).toContainText('Stage 1 of 12');
  await expect(app(page).getByRole('button', { name: /^Train for something/ })).toHaveCount(1);
  await page.context().close();
});
