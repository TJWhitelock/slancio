// Study: correcting how long a ticked study block took, adding study with your own minutes, and the Study tab.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { goTab, here } from './shell.ts';
import { fixtureProfile } from './fixture.ts';

const USER = 'study@example.com';

async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('correct the time of a ticked study block', { tag: '@smoke' }, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await goTab(page, 'Today');
  // Monday of this week always has a study block in the plan.
  await page.locator('.daynav .dayb').first().click();
  let row = page.locator('li.row', { has: page.locator('.what', { hasText: /^Study$/ }) }).first();
  // Today's study is ticked on the Study tab (option A, 16 Dec: Today is a day plan); another day's on Today.
  if ((await row.locator('button.rowbtn[aria-pressed]').count()) === 0) {
    await goTab(page, 'Study');
    row = page.locator('#app li.row', { has: page.locator('.what', { hasText: /^Study$/ }) }).first();
  }
  const tickBtn = row.locator('button.rowbtn');
  // Done rows stay where they are, so the block is in view whether or not it was already ticked.
  if ((await tickBtn.getAttribute('aria-pressed')) !== 'true') await tickBtn.click();
  await expect(tickBtn).toHaveAttribute('aria-pressed', 'true');
  await row.locator('button.dots').click();
  const sheet = page.locator('#sheet');
  // The row's menu shows the time logged, and opens it as a step.
  await sheet.getByRole('button', { name: /^Time studied/ }).click();
  await expect(sheet.getByRole('heading', { name: 'How long did you study?' })).toBeVisible();
  // Type a time, then nudge it.
  await sheet.getByLabel('Or type the minutes').fill('45');
  await sheet.getByRole('button', { name: 'Save the time' }).click();
  await expect(sheet).toContainText('Logged: 45 min');
  await sheet.getByRole('button', { name: '+15 min' }).click();
  await expect(sheet).toContainText('Logged: 1 h');
  // Nonsense is refused, with a message beside the form.
  await sheet.getByLabel('Or type the minutes').fill('0');
  await sheet.getByRole('button', { name: 'Save the time' }).click();
  await expect(sheet.getByText('Enter between 1 minute and 24 hours')).toHaveCount(1); // shown once, not twice
  await expect(sheet).toContainText('Logged: 1 h');
  await sheet.getByRole('button', { name: '−15 min' }).click();
  await expect(sheet).toContainText('Logged: 45 min');
  // Escape goes back from the step to the menu, which shows the new time; again, and the menu closes.
  await page.keyboard.press('Escape');
  await expect(sheet.getByRole('button', { name: /^Time studied/ })).toContainText('45 min');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  // Today shows the corrected time, not the block's planned hour.
  await expect(row).toContainText('45 min');
  await tickBtn.click(); // untick, for the next run
  await page.context().close();
});

// Phase L5 (design), deliberately changed: the figure tiles (this month, the exam) gave way to each study plan's card,
// in its own unit, with its exams. The tab's top line went with the owner's navigation (11 Dec): the plan's card has
// the week.
test('the Study tab shows this week and each plan', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await goTab(page, 'Study');
  await expect(page.locator('#app .topbar h1')).toHaveText('Study');
  await expect(here(page)).toHaveText('Study');
  const card = page.getByRole('region', { name: 'Plans', exact: true }).locator('.plancard');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(/ of \d+ h( \d+)? this week/);
  await expect(page.getByRole('heading', { name: 'Hours by week' })).toBeVisible();
  await page.context().close();
});

test('log study time for a day, and it counts straight away', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await goTab(page, 'Study');
  // Phase L5: Log time takes when it started (now less the minutes), so it lands at its real time.
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('Log study time');
  await sheet.getByLabel('Minutes', { exact: true }).fill('1');
  await sheet.getByRole('button', { name: 'Log', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Logged 1 min of study');
  // Undo takes it away again, for the next run.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await page.context().close();
});
