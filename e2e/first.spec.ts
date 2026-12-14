// First impressions: one clear way in, study with an exam, a plan that runs until the exam, and changing its length.
// Phase L2: the first run is short, and each area's set-up is on its own tab.
import { test, expect } from '@playwright/test';
import { openSettings, goTab } from './shell.ts';
import { pickDate } from './pick.ts';

test('a new person builds a plan that runs until their exam, and can change its length later', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'first@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  // One main button; importing is a small link.
  const build = page.getByRole('button', { name: 'Build my plan' });
  await expect(build).toBeVisible();
  await expect(build).toHaveClass(/\bbtn\b/);
  await expect(page.getByRole('button', { name: 'Import a profile file' })).toBeVisible();
  // Who can see the data is said up front, not only behind "How your data is handled".
  await expect(page.locator('.welcome')).toContainText('admin access');
  await build.click();

  // Phase L2: the first run is a name and the areas; each area is then set up on its own tab.
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  // Study first: the exam, twelve weeks after the start of this week, less a day.
  await goTab(page, 'Study');
  const study = page.getByRole('region', { name: 'Set up Study' });
  await expect(study.getByRole('heading', { level: 2, name: 'Exams (optional)' })).toBeVisible();
  await expect(study.getByLabel('Hours a week')).toHaveValue('5');
  await study.getByLabel('Exam name').fill('Practice Exam');
  const start = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 83);
    return d.toISOString().slice(0, 10);
  });
  await pickDate(page, 'Exam date', start);
  await study.getByRole('button', { name: 'Done' }).click();
  await expect(study).toHaveCount(0);
  // Exercise then offers training until that exam.
  await goTab(page, 'Exercise');
  const ex = page.getByRole('region', { name: 'Set up Exercise' });
  await ex.getByRole('button', { name: /^How long training runs/ }).click();
  await page.locator('#sheet').getByRole('radio', { name: 'Until the exam (12 weeks)' }).click();
  await expect(ex.getByRole('button', { name: /^How long training runs/ })).toContainText('Until the exam (12 weeks)');
  await ex.getByRole('button', { name: 'Done' }).click();
  await expect(ex).toHaveCount(0);
  // Diet: food targets. No numbers are shown as chosen before anything is entered.
  await goTab(page, 'Nutrition');
  const diet = page.getByRole('region', { name: 'Set up Nutrition' });
  await expect(diet.getByRole('heading', { level: 2, name: 'Food targets' })).toBeVisible();
  await expect(page.getByText(/^Your targets:/)).toHaveCount(0);
  await expect(page.getByText(/^Starting targets:/)).toBeVisible();
  // The calculator: "Choose" looks empty and isn't an option; picking and three numbers give a suggestion.
  const sex = page.getByRole('button', { name: /^Sex/ });
  await expect(sex).toContainText('Choose');
  await expect(sex).toHaveClass(/\bunset\b/);
  await sex.click();
  const sexes = page.getByRole('radiogroup', { name: 'Sex' });
  await expect(sexes.getByRole('radio', { name: 'Choose' })).toHaveCount(0);
  await sexes.getByRole('radio', { name: 'Female' }).click();
  await expect(sex).toContainText('Female');
  await expect(sex).not.toHaveClass(/\bunset\b/);
  await page.getByLabel('Age').fill('30');
  await page.getByLabel('Height (cm)').fill('165');
  await page.getByLabel('Weight (kg)').fill('62');
  const week = page.getByRole('button', { name: /^A typical week/ });
  await week.click();
  await page.getByRole('radiogroup', { name: 'A typical week' }).getByRole('radio').last().click();
  await expect(page.getByText(/^Suggested: /)).toBeVisible();
  await expect(page.getByLabel('Calories a day')).toHaveCount(0);
  // Using the suggestion makes them your targets; the numbers are hidden until asked for.
  await page.getByRole('button', { name: 'Use these targets' }).click();
  await expect(page.getByText(/^Your targets:/)).toBeVisible();
  await expect(page.getByText(/^Starting targets:/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Set my own numbers' }).click();
  await expect(page.getByLabel('Calories a day')).toBeVisible();
  await expect(page.getByText(/^Your targets:/)).toBeVisible();
  await diet.getByRole('button', { name: 'Done' }).click();
  await expect(diet).toHaveCount(0);
  // Planner, on Plan week: the week as a grid, a row per day, each written out for screen readers.
  await goTab(page, 'Today');
  // The first-run card's row for the Planner (14 Dec): "Your week".
  await page
    .getByRole('region', { name: 'Set up your plan' })
    .getByRole('button', { name: /^Your week/ })
    .click();
  const days = page.locator('.wgrid-days li');
  await expect(days).toHaveCount(7);
  await expect(days.first().locator('.sr')).toContainText(/^Monday: .*Gym session.*Study/);
  await page.getByRole('region', { name: 'Set up Planner' }).getByRole('button', { name: 'Done' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#tabs')).toBeVisible();
  // The week grid's colours stay on the grid: Today's wake-up and work rows look as they always did.
  const marker = page.locator('li.row.info.k-note').first();
  await expect(marker).toHaveCSS('opacity', '1');
  await expect(marker).toHaveCSS('background-image', 'none');
  // The dated goal's week: Exercise's line in Phase L1; since the owner's navigation (11 Dec) the value of You's
  // Goals row (the line went).
  const over = page
    .locator('#app')
    .getByRole('button', { name: /^Goals/ })
    .locator('.val');
  await goTab(page, 'You');
  await expect(over).toHaveText(/ of 12( · |$)/);

  // Settings › Goals (Phase K: how long training runs is a goal): change the length, and You's Goals row follows.
  const sheet = page.locator('#sheet');
  const training = page.getByRole('radiogroup', { name: 'Training' });
  await openSettings(page);
  await page.getByRole('button', { name: /^Goals/ }).click();
  await training.getByRole('radio', { name: '16 weeks' }).click();
  await page.keyboard.press('Escape');
  await expect(over).toHaveText(/ of 16( · |$)/);
  await openSettings(page);
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  await expect(page.getByRole('button', { name: /^Exam, Practice Exam · / })).toBeVisible();
  // Moving the exam later: Goals says how far away it now is, and offers to run training until then.
  const later = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 139);
    return d.toISOString().slice(0, 10);
  });
  await page.getByRole('button', { name: /^Exam, Practice Exam/ }).click();
  await pickDate(page, 'Exam date', later);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.getByRole('button', { name: /^Goals/ }).click();
  await expect(page.getByText('Your exam is now 20 weeks away.')).toBeVisible();
  await training.getByRole('radio', { name: 'Until the exam (20 weeks)' }).click();
  await page.keyboard.press('Escape');
  await expect(over).toHaveText(/ of 20( · |$)/);
  await ctx.close();
});
