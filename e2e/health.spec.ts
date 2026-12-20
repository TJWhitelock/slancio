// Your health (backlog C1–C4, owner, 20 Dec, every Recommended answer): the first run's optional screen straight after
// About you, the "What changes" preview, the Exercise step under a stop, the Nutrition step under pregnancy and under
// Eating, now, What you track with locked rows, and Settings › Your data › Health answers with Save and Undo. Made-up
// people only.
import { test, expect, type Page } from '@playwright/test';
import { firstRun, openSettings, setupFlow } from './shell.ts';
import { logFood, pickChoice, pickTicks } from './pick.ts';

test.use({ actionTimeout: 15_000 });

const Q_CHEST =
  'Do you get chest pain, or feel dizzy or faint, when you’re active? Or breathless at rest or with very little effort?';
const Q_BABY = 'Are you pregnant, or have you had a baby in the last 12 months?';
const Q_EAT = 'Is there anything about eating you’d like Slancio to allow for?';
const STOP =
  'Slancio isn’t suggesting workouts or cardio. A training plan can’t judge this. Sessions you add yourself, and logging, still work.';
/** A screenshot for the review, once any sheet has gone and the page has stopped moving. */
async function shots(page: Page, name: string): Promise<void> {
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `test-results/health-${name}.png`, fullPage: true });
}
const chip = (page: Page, q: string, name: string) =>
  page.getByRole('group', { name: q, exact: true }).getByRole('button', { name, exact: true });
async function phone(browser: import('@playwright/test').Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
/** Four months on, as the Due month list says it ("April 2027"). */
const dueLabel = (): string => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + 4);
  return d.toLocaleString('en-GB', { month: 'long', year: 'numeric' });
};

test('first run: Your health, What changes, and the Nutrition step under pregnancy; Settings › Health answers', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'healtha@example.com');
  await firstRun(page, { areas: ['Exercise', 'Nutrition'], flow: 'stay', health: 'stay' });
  const h = page.locator('#fl-h');
  await expect(h).toHaveText('Your health');
  await expect(h).toBeFocused();
  await expect(page.getByText('All optional. Never shared.')).toBeVisible();
  // Nothing selected; every chip 44px or more; no "Rather not say".
  await expect(page.locator('#app [aria-pressed="true"]')).toHaveCount(0);
  for (const b of await page.locator('#app .chips.tap .chip').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(page.getByText(/rather not/i)).toHaveCount(0);
  await expect(page.getByText('What changes')).toHaveCount(0);
  await shots(page, '1-screen');
  // A stop: the preview says what changes, without naming anything back.
  await chip(page, Q_CHEST, 'Yes').click();
  await expect(page.getByText(STOP)).toBeVisible();
  await shots(page, '2-stop');
  // The chosen chip again clears it: blank is not said.
  await chip(page, Q_CHEST, 'Yes').click();
  await expect(chip(page, Q_CHEST, 'Yes')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('What changes')).toHaveCount(0);
  // Pregnant: its follow-ups, and the due month.
  await chip(page, Q_BABY, 'Pregnant').click();
  await expect(page.getByRole('group', { name: 'Have you been told to limit exercise?' })).toBeVisible();
  await pickChoice(page, 'Due month', dueLabel());
  await expect(page.getByText('No hard cardio is suggested.', { exact: false })).toBeVisible();
  await expect(page.getByText('Lose fat isn’t offered, and calorie targets stay at 1,400 kcal or more.')).toBeVisible();
  await expect(page.getByText(/^From \w+: 200 kcal more a day\.$/)).toBeVisible();
  await shots(page, '3-pregnant');
  // Eating, in the past: switches, off to start with.
  await chip(page, Q_EAT, 'Yes, in the past').click();
  await expect(page.getByRole('switch', { name: 'Weigh-ins' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Off to start with. Switch any back on.')).toBeVisible();
  await shots(page, '4-eating-past');
  await chip(page, Q_EAT, 'No').click();
  await setupFlow(page, {
    health: async () => {},
    nutrition: async () => {
      const pick = (g: string, n: string) =>
        page.getByRole('radiogroup', { name: g }).getByRole('radio', { name: n, exact: true }).click();
      await pick('What do you eat?', 'Everything');
      await pickTicks(page, 'Allergies', ['None']);
      await logFood(page, 'Track macros');
      await pick('A daily goal for calories and protein', 'Work them out for me');
      // No "Lose fat", and one line under Aim (Mockup 4).
      const aim = page.getByRole('radiogroup', { name: 'Your aim' });
      await expect(aim.getByRole('radio', { name: 'Hold steady' })).toBeVisible();
      await expect(aim.getByRole('radio', { name: 'Lose fat' })).toHaveCount(0);
      await expect(
        page.getByText('Lose fat isn’t offered, and calorie targets stay at 1,400 kcal or more.'),
      ).toBeVisible();
      await shots(page, '6-nutrition-pregnant');
      await pick('A daily goal for calories and protein', 'I know my numbers');
      await page.getByLabel('Calories', { exact: true }).fill('2000');
      await page.getByLabel('Protein (g)').fill('100');
      await pick('How often you weigh in', 'Never');
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  // Settings › Your data: Given, and the page with the answers.
  await openSettings(page);
  const row = page.getByRole('button', { name: /^Health answers/ });
  await expect(row).toContainText('Given');
  await shots(page, '8-settings-row');
  await row.click();
  await expect(page.locator('#app .navbar h1', { hasText: 'Health answers' })).toBeVisible();
  await expect(chip(page, Q_BABY, 'Pregnant')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Changes apply from today. Days gone by keep what they had.')).toBeVisible();
  await shots(page, '9-settings-page');
  // Save, with Undo.
  await chip(page, Q_EAT, 'Yes, now').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Health answers saved')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(chip(page, Q_EAT, 'No')).toHaveAttribute('aria-pressed', 'true');
});

test('Eating, now: a stop on the Exercise step, protein only on Nutrition, locked rows in What you track', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'healthb@example.com');
  await firstRun(page, { areas: ['Exercise', 'Nutrition'], flow: 'stay', health: 'stay' });
  await chip(page, Q_EAT, 'Yes, now').click();
  await expect(page.getByText('Calories, weigh-ins, measurements and photos are off. Protein stays.')).toBeVisible();
  await expect(page.getByText('These stay off while this answer is given.')).toBeVisible();
  await shots(page, '5-eating-now');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // The Exercise step under a stop (Mockup 3): the stop line, then your own week only.
  const h = page.locator('#fl-h');
  await expect(h).toHaveText('Exercise');
  await expect(page.getByText(STOP)).toBeVisible();
  await expect(page.getByText('Your own week')).toBeVisible();
  await expect(page.getByRole('group', { name: 'What do you want to plan?' })).toHaveCount(0);
  await shots(page, '7-exercise-stop');
  // Back opens Your health again, with the answer.
  await page.getByRole('button', { name: 'Back to Your health' }).click();
  await expect(h).toHaveText('Your health');
  await expect(chip(page, Q_EAT, 'Yes, now')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(h).toHaveText('Exercise');
  await page.getByRole('button', { name: 'Don’t plan Exercise' }).click();
  // Nutrition: protein only, no weigh-ins, one line (Mockup 4).
  await expect(h).toHaveText('Nutrition');
  const pick = (g: string, n: string) =>
    page.getByRole('radiogroup', { name: g }).getByRole('radio', { name: n, exact: true }).click();
  await pick('What do you eat?', 'Everything');
  await pickTicks(page, 'Allergies', ['None']);
  await logFood(page, 'Track macros');
  await pick('A daily goal for protein', 'I know my number');
  await page.getByLabel('Protein (g)').fill('100');
  await expect(page.getByText('How often do you want to weigh in?')).toHaveCount(0);
  await expect(page.getByText('Calories, weigh-ins, measurements and photos are off: Health answers.')).toBeVisible();
  await shots(page, '6-nutrition-eating-now');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(h).not.toHaveText('Nutrition');
  await setupFlow(page);
  await expect(page.locator('#tabs')).toBeVisible();
  // What you track (Mockup 6): locked, each saying why, with the foot.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  for (const name of [/^Weigh-ins/, /^Body measurements and photos/, /^Show calories/]) {
    const sw = page.getByRole('switch', { name });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(sw).toHaveAttribute('aria-disabled', 'true');
    await expect(sw).toContainText('Off: Health answers');
    // Marked disabled, but still a button a finger can tap (Playwright needs force for that): it stays off.
    await sw.click({ force: true });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
  }
  await expect(page.getByText('Change these in Settings › Health answers.')).toBeVisible();
  await shots(page, '10-track-locked');
});

test('skipped: Not given, never asked again; Clear my answers', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'healthc@example.com');
  await firstRun(page, { areas: ['Exercise', 'Nutrition'] });
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await openSettings(page);
  const row = page.getByRole('button', { name: /^Health answers/ });
  await expect(row).toContainText('Not given');
  await row.click();
  await chip(page, Q_CHEST, 'No').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Health answers saved')).toBeVisible();
  await page.getByRole('button', { name: 'Clear my answers' }).click();
  await expect(page.getByText('Health answers cleared')).toBeVisible();
  await expect(chip(page, Q_CHEST, 'No')).toHaveAttribute('aria-pressed', 'false');
});
