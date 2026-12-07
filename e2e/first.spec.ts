// First impressions: one clear way in, study with an exam, a plan that runs until the exam, and changing its length.
import { test, expect } from '@playwright/test';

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
  await next.click(); // what to track: everything
  await next.click(); // your day
  await next.click(); // training
  await expect(page.getByRole('heading', { name: 'Your study' })).toBeVisible();
  await expect(page.getByLabel('Study hours a week')).toHaveValue('5');
  await page.getByLabel('Exam name').fill('SQE1');
  // Twelve weeks after the start of this week, less a day.
  const start = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 83);
    return d.toISOString().slice(0, 10);
  });
  await page.getByLabel('Exam date').fill(start);
  await next.click();
  await expect(page.getByRole('heading', { name: 'Your goal' })).toBeVisible();
  await page.getByRole('button', { name: 'Until the exam (12 weeks)' }).click();
  await expect(page.getByRole('button', { name: 'Until the exam (12 weeks)' })).toHaveAttribute('aria-pressed', 'true');
  await next.click();
  await expect(page.getByRole('heading', { name: 'Food targets' })).toBeVisible();
  // The formula waits for a choice; the numbers are hidden until asked for.
  await expect(page.getByLabel('Sex (for the formula)')).toHaveValue('');
  await expect(page.getByLabel('Calories a day')).toHaveCount(0);
  await page.getByRole('button', { name: 'Set my own numbers' }).click();
  await expect(page.getByLabel('Calories a day')).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { name: 'Daily habits' })).toBeVisible();
  await next.click();
  await expect(page.getByRole('heading', { name: 'Check your plan' })).toBeVisible();
  await expect(page.getByText(/12 weeks, ending .*, SQE1 on/)).toBeVisible();
  await page.getByRole('button', { name: 'Create my plan' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(page.locator('#top')).toContainText('of 12');

  // Settings › Targets: change the length, and the header follows.
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  await expect(page.getByLabel('Exam name')).toHaveValue('SQE1');
  await page.getByRole('button', { name: '16 weeks' }).click();
  await expect(page.locator('#top')).toContainText('of 16');
  // Moving the exam later says how far away it now is, and offers to run the plan until then.
  const later = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 139);
    return d.toISOString().slice(0, 10);
  });
  await page.getByLabel('Exam date').fill(later);
  await page.getByLabel('Exam date').blur();
  await expect(page.getByText('Your exam is now 20 weeks away.')).toBeVisible();
  await page.getByRole('button', { name: 'Until the exam (20 weeks)' }).click();
  await expect(page.locator('#top')).toContainText('of 20');
  await ctx.close();
});
