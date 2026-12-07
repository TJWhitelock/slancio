// Study: correcting how long a ticked study block took, adding study with your own minutes, and the Study card.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const USER = 'study@example.com';

async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('correct the time of a ticked study block', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  // Monday of this week always has a study block in the plan.
  await page.locator('.daynav .dayb').first().click();
  const row = page.locator('li.row', { has: page.locator('.what', { hasText: /^Study$/ }) }).first();
  const tickBtn = row.locator('button.rowbtn');
  if ((await tickBtn.getAttribute('aria-pressed')) !== 'true') await tickBtn.click();
  await expect(tickBtn).toHaveAttribute('aria-pressed', 'true');
  await row.locator('button.dots').click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'How long did you study?' })).toBeVisible();
  // Type a time, then nudge it.
  await sheet.getByLabel('Or type the minutes').fill('45');
  await sheet.getByRole('button', { name: 'Save the time' }).click();
  await expect(sheet).toContainText('Logged: 45 min');
  await sheet.getByRole('button', { name: '+15 min' }).click();
  await expect(sheet).toContainText('Logged: 60 min');
  // Nonsense is refused, with a message beside the form.
  await sheet.getByLabel('Or type the minutes').fill('0');
  await sheet.getByRole('button', { name: 'Save the time' }).click();
  await expect(sheet.getByText('Enter between 1 minute and 24 hours')).toHaveCount(1); // shown once, not twice
  await expect(sheet).toContainText('Logged: 60 min');
  await sheet.getByRole('button', { name: '−15 min' }).click();
  await expect(sheet).toContainText('Logged: 45 min');
  await page.keyboard.press('Escape');
  // Today shows the corrected time, not the block's planned hour.
  await expect(row).toContainText('0.8 h');
  await tickBtn.click(); // untick, for the next run
  await page.context().close();
});

test('the Study card shows this week and this month', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Progress")');
  // With nothing logged yet, Progress shows its first-week card: log a weigh-in so the charts show.
  await expect(page.getByRole('heading', { name: 'Your progress starts here' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a weigh-in' }).click();
  const w = page.getByLabel(/^Weight on .* in kg$/).first();
  await w.fill('70');
  await w.blur();
  await page.click('.seg button:has-text("Charts")');
  const card = page.getByRole('region', { name: 'Study' });
  await expect(card).toContainText('This week');
  await expect(card).toContainText('This month');
  await expect(card).toContainText(/\d+(\.\d)? of \d+(\.\d)? h/);
  await page.context().close();
});

test('log study time for a day, and it counts straight away', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  await page.locator('.daynav .dayb').first().click(); // Monday of this week
  await page.getByRole('button', { name: 'Log study time' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { level: 2 })).toContainText('Log study for');
  await sheet.getByLabel('Or type the minutes').fill('25');
  await sheet.getByRole('button', { name: 'Log 25 min' }).click();
  const row = page.locator('li.row', { has: page.locator('.what', { hasText: 'Extra study' }) }).last();
  await expect(row.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'true');
  // Tidy up for the next run.
  await row.locator('button.dots').click();
  await page.locator('#sheet').getByRole('button', { name: 'Remove from today' }).click();
  await page.context().close();
});
