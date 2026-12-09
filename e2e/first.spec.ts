// First impressions: one clear way in, study with an exam, a plan that runs until the exam, and changing its length.
import { test, expect } from '@playwright/test';
import { pickDate } from './pick.ts';

test('a new person builds a plan that runs until their exam, and can change its length later', async ({
  browser,
  baseURL,
}) => {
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

  const next = page.getByRole('button', { name: 'Next' });
  // Six steps with everything tracked: what to track, your day, training, study, the goal and targets, and a check
  // (Phase G split the old "Your week" into three; e2e/setup.spec.ts covers the steps left out).
  await expect(page.locator('.stepbar span')).toHaveCount(6);
  await next.click(); // what to track: everything
  for (const h of ['Your day', 'Training', 'Your study']) {
    await expect(page.getByRole('heading', { level: 1, name: h })).toBeVisible();
    if (h !== 'Your study') await next.click();
  }
  await expect(page.getByRole('heading', { level: 3, name: 'Your exam' })).toBeVisible();
  await expect(page.getByLabel('Study hours a week')).toHaveValue('5');
  await page.getByLabel('Exam name').fill('Practice Exam');
  // Twelve weeks after the start of this week, less a day.
  const start = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 83);
    return d.toISOString().slice(0, 10);
  });
  await pickDate(page, 'Exam date', start);
  await next.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Goal and targets' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Your goal' })).toBeVisible();
  await page.getByRole('button', { name: /^Plan length/ }).click();
  await page.locator('#sheet').getByRole('radio', { name: 'Until the exam (12 weeks)' }).click();
  await expect(page.getByRole('button', { name: /^Plan length/ })).toContainText('Until the exam (12 weeks)');
  // Food targets are on the same screen. No numbers are shown as chosen before anything is entered.
  await expect(page.getByRole('heading', { level: 2, name: 'Food targets' })).toBeVisible();
  await expect(page.getByText(/^Your targets:/)).toHaveCount(0);
  await expect(page.getByText(/^Starting targets:/)).toBeVisible();
  // The formula waits for a choice; the numbers are hidden until asked for.
  await expect(page.getByRole('button', { name: /^Sex/ })).toContainText('Choose');
  // The calculator: "Choose" looks empty and isn't an option; picking and three numbers give a suggestion.
  const sex = page.getByRole('button', { name: /^Sex/ });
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
  // Using the suggestion makes them your targets, and they still say so after going on and coming back.
  await page.getByRole('button', { name: 'Use these targets' }).click();
  await expect(page.getByText(/^Your targets:/)).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { name: 'Check your plan' })).toBeFocused();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { name: 'Goal and targets' })).toBeFocused();
  await expect(page.getByText(/^Your targets:/)).toBeVisible();
  await expect(page.getByText(/^Starting targets:/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Set my own numbers' }).click();
  await expect(page.getByLabel('Calories a day')).toBeVisible();
  await expect(page.getByText(/^Your targets:/)).toBeVisible();
  await expect(page.getByText(/^Starting targets:/)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Daily habits' })).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { name: 'Check your plan' })).toBeVisible();
  // The week as a grid: a row per day, each written out for screen readers.
  const days = page.locator('.wgrid-days li');
  await expect(days).toHaveCount(7);
  await expect(days.first().locator('.sr')).toContainText(/^Monday: .*Gym session.*Study/);
  await expect(page.getByText(/12 weeks, ending .*, Practice Exam on/)).toBeVisible();
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  // The week grid's colours stay on the grid: Today's wake-up and work rows look as they always did.
  const marker = page.locator('li.row.info.k-note').first();
  await expect(marker).toHaveCSS('opacity', '1');
  await expect(marker).toHaveCSS('background-image', 'none');
  const over = page.locator('.pagehead .over');
  await expect(over).toHaveText(/ of 12$/);

  // Settings › Targets: change the length in the Plan sheet, and Today's overline follows.
  const sheet = page.locator('#sheet');
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  await expect(page.getByRole('button', { name: /^Exam, Practice Exam · / })).toBeVisible();
  await page.getByRole('button', { name: /^Plan, From/ }).click();
  await sheet.getByRole('radio', { name: '16 weeks' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await page.keyboard.press('Escape');
  await expect(over).toHaveText(/ of 16$/);
  await page.click('button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  // Moving the exam later says how far away it now is, and offers to run the plan until then.
  const later = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 139);
    return d.toISOString().slice(0, 10);
  });
  await page.getByRole('button', { name: /^Exam, Practice Exam/ }).click();
  await pickDate(page, 'Exam date', later);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: /^Plan, From/ }).click();
  await expect(sheet.getByText('Your exam is now 20 weeks away.')).toBeVisible();
  await sheet.getByRole('radio', { name: 'Until the exam (20 weeks)' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await page.keyboard.press('Escape');
  await expect(over).toHaveText(/ of 20$/);
  await ctx.close();
});
