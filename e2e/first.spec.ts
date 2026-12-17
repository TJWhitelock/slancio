// First impressions: one clear way in, study with an exam, a plan that runs until the exam, and changing its length.
// First run phase 1 (15 Dec): About you, then one set-up flow through the areas.
import { test, expect } from '@playwright/test';
import { firstRun, openSettings, setupFlow } from './shell.ts';
import { pickDate } from './pick.ts';

test('a new person builds a plan that runs until their exam, and can change its length later', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'first@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  // One main button; importing is a small link; who can see what is one tap away (first-run review, 14 Dec).
  const build = page.getByRole('button', { name: 'Get started' });
  await expect(build).toBeVisible();
  await expect(build).toHaveClass(/\bbtn\b/);
  await expect(page.getByRole('button', { name: 'I was sent a profile file' })).toBeVisible();
  // Who can see what: a sheet from the line at the foot (17 Dec), the page filling the screen with Get started at the foot.
  await page.getByRole('button', { name: 'How your data is handled' }).click();
  await expect(page.locator('#sheet')).toContainText('admin access');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  const vh = page.viewportSize()?.height ?? 0,
    at = await build.boundingBox();
  expect((at?.y ?? 0) + (at?.height ?? 0)).toBeGreaterThan(vh * 0.7);
  for (const name of ['Get started', 'I was sent a profile file', 'How your data is handled'])
    expect((await page.getByRole('button', { name }).boundingBox())?.height ?? 0, name).toBeGreaterThanOrEqual(44);
  // The areas, in their tabs' colours.
  await expect(page.locator('.wareas li')).toHaveText([/^Workouts/, /^Meals/, /^Study/]);

  // The first run is About you and the areas, then one set-up flow through them (first run phase 1, 15 Dec).
  await firstRun(page, { flow: 'stay' });
  // The exam, twelve weeks after the start of this week, less a day.
  const start = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 83);
    return d.toISOString().slice(0, 10);
  });
  await setupFlow(page, {
    // Nutrition: the calculator doesn't ask Sex again (About you has, 15 Dec) and shows its result.
    nutrition: async () => {
      await page
        .getByRole('radiogroup', { name: 'What do you eat?' })
        .getByRole('radio', { name: 'Everything' })
        .click();
      await page.getByRole('button', { name: 'None', exact: true }).click();
      await page.getByRole('radiogroup', { name: 'How do you log food?' }).getByRole('radio').first().click();
      await page
        .getByRole('radiogroup', { name: 'Daily targets' })
        .getByRole('radio', { name: 'Work them out' })
        .click();
      await expect(page.getByRole('radiogroup', { name: 'Sex' })).toHaveCount(0);
      // Born comes from About you (17 Dec): the calculator asks neither it nor an age.
      await expect(page.getByLabel('Age')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Born / })).toHaveCount(0);
      await page.getByLabel('Height (cm)').fill('165');
      await page.getByLabel('Weight (kg)').fill('62');
      // 17 Dec: the day and sessions asked apart, a pace once an aim is chosen, and the answer explained.
      await page
        .getByRole('radiogroup', { name: 'Your day, mostly' })
        .getByRole('radio', { name: 'On my feet' })
        .click();
      await page
        .getByRole('radiogroup', { name: 'Exercise sessions a week' })
        .getByRole('radio', { name: '3–4' })
        .click();
      await page.getByRole('radiogroup', { name: 'Your aim' }).getByRole('radio', { name: 'Lose fat' }).click();
      await expect(page.getByRole('radiogroup', { name: 'How fast?' })).toBeVisible();
      await page.getByRole('radiogroup', { name: 'How fast?' }).getByRole('radio', { name: 'Gentle' }).click();
      const card = page.getByRole('region', { name: 'Your targets' });
      await expect(card).toContainText(/About [\d,]+ kcal a day/);
      await expect(card).toContainText(/Somewhere between [\d,]+ and [\d,]+/);
      await expect(card).toContainText(/Likely about [\d.]+ kg a week down\./);
      await expect(card).toContainText(/g per kg/);
      // Kept unless switched off (owner, 17 Dec).
      const keep = page.getByRole('switch', { name: /^Keep these answers/ });
      await expect(keep).toHaveAttribute('aria-checked', 'true');
      expect((await keep.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await page
        .getByRole('radiogroup', { name: 'How often you weigh in' })
        .getByRole('radio', { name: 'Never' })
        .click();
    },
    // Study: an exam (its date a calendar in a sheet).
    study: async () => {
      await page.getByLabel('What are you studying for?').fill('Course A');
      await page.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Weekly' }).click();
      await page.getByLabel('Hours a week').fill('5');
      await page.getByLabel('Exam name').fill('Practice Exam');
      await pickDate(page, 'Exam date', start);
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  // The answers were kept: Settings → Nutrition works the targets out again from them (17 Dec).
  await openSettings(page);
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  await page.getByRole('button', { name: 'Work my targets out again' }).click();
  const again = page.locator('#sheet');
  await expect(again.getByRole('heading', { name: 'Work my targets out again' })).toBeVisible();
  await expect(again.getByRole('region', { name: 'Your targets' })).toContainText(/About [\d,]+ kcal a day/);
  await again.getByRole('button', { name: 'Use these targets' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Targets updated' })).toBeVisible();
  await page.goto('/#today');
  await expect(page.locator('#tabs')).toBeVisible();
  // The week grid's colours stay on the grid: Today's wake-up and work rows look as they always did.
  const marker = page.locator('li.row.info.k-note').first();
  await expect(marker).toHaveCSS('opacity', '1');
  await expect(marker).toHaveCSS('background-image', 'none');
  // How long training runs, with the dated goal's week, is on Your programme since 14 Dec (Goals went): its
  // "Today: Week n of N" line.
  const over = page.locator('#app section[aria-labelledby="gl-train"] small.num');
  const sheet = page.locator('#sheet');
  const training = page.getByRole('radiogroup', { name: 'How long it runs' });
  const toProgramme = async (): Promise<void> => {
    await openSettings(page);
    await page.getByRole('button', { name: /^Exercise/ }).click();
    await page.getByRole('button', { name: /^Your programme/ }).click();
  };
  // Training is ongoing until a length is chosen; until the exam is one of them.
  await toProgramme();
  await training.getByRole('radio', { name: 'Until the exam (12 weeks)' }).click();
  await expect(over).toHaveText(/ of 12\b/);
  await training.getByRole('radio', { name: '16 weeks' }).click();
  await expect(over).toHaveText(/ of 16\b/);
  await page.keyboard.press('Escape');
  await openSettings(page);
  // The exam is on Study's Plans and exams (Targets and dates went on 14 Dec).
  await page.getByRole('button', { name: /^Study/ }).click();
  await expect(page.getByRole('button', { name: /^Exam Practice Exam, / })).toBeVisible();
  // Moving the exam later: Your programme says how far away it now is, and offers to run training until then.
  const later = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 139);
    return d.toISOString().slice(0, 10);
  });
  await page.getByRole('button', { name: /^Exam Practice Exam, / }).click();
  await pickDate(page, 'Exam date', later);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await page.keyboard.press('Escape');
  await toProgramme();
  await expect(page.getByText('Your exam is now 20 weeks away.')).toBeVisible();
  await training.getByRole('radio', { name: 'Until the exam (20 weeks)' }).click();
  await expect(over).toHaveText(/ of 20\b/);
  await ctx.close();
});
