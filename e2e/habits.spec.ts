// Your own habits from Settings, logging a counted one on Today, and downloading spreadsheets.
import { readFile } from 'node:fs/promises';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toTab, openSettings } from './shell.ts';
import { pickDuration } from './pick.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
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
async function habitsPage(page: Page): Promise<void> {
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
}

test('add a counted habit, log it on Today, change it, and remove it with Undo', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'habits@example.com');
  await habitsPage(page);
  await page.getByRole('button', { name: 'Add a habit' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Add a habit' })).toBeVisible();
  // A goal is asked for only when it is counted or timed, and a missing one is explained.
  await expect(sheet.getByLabel('Goal a day')).toHaveCount(0);
  await sheet.getByLabel('Name').fill('Glasses of water');
  await sheet.getByRole('radio', { name: 'Count' }).click();
  // Nothing is filled in (ranked list 8, 17 Dec: nothing assumed); a blank goal is explained.
  await expect(sheet.getByLabel('Goal a day')).toHaveValue('');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Set a goal between 1 and 10,000');
  await sheet.getByLabel('Goal a day').fill('8');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Change Glasses of water/ })).toContainText('Goal 8 a day');

  // On Today: a number box, done once it reaches 8.
  await toTab(page, 'Today');
  const box = page.getByLabel(/^Glasses of water, how many\. Goal 8 a day/);
  await box.fill('5');
  await box.press('Enter');
  const row = page.locator('li.row', { has: box });
  await expect(row).not.toHaveClass(/\bdone\b/);
  await box.fill('8');
  await box.press('Enter');
  await expect(row).toHaveClass(/\bdone\b/);

  // Change it to minutes, then remove it and bring it back.
  await habitsPage(page);
  await page.getByRole('button', { name: /^Change Glasses of water/ }).click();
  await sheet.getByRole('radio', { name: 'Minutes' }).click();
  await pickDuration(page, 'Goal a day', 0, 20);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /^Change Glasses of water/ })).toContainText('Goal 20 minutes a day');
  await page.getByRole('button', { name: /^Change Glasses of water/ }).click();
  await sheet.getByRole('button', { name: 'Remove habit' }).click();
  await expect(page.getByRole('button', { name: /^Change Glasses of water/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Change Glasses of water/ })).toBeVisible();
  // What was logged is still there.
  await toTab(page, 'Today');
  await expect(page.getByLabel(/^Glasses of water, minutes/)).toHaveValue('8');
  await page.context().close();
});

test('downloads what has been logged as spreadsheets', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'csv@example.com');
  await openSettings(page);
  await page.getByRole('button', { name: /^Backup, export and delete/ }).click();
  const card = page.getByRole('region', { name: 'Download as spreadsheets' });
  await expect(card).toBeVisible();
  for (const [b, name, head] of [
    ['Lifts', 'lifts', 'date,workout,exercise,set,weight_kg,reps,seconds'],
    ['Weigh-ins', 'weigh-ins', 'date,weight_kg'],
    ['Study', 'study', 'date,planned_start,planned_end,what,minutes,subject'],
    ['Food', 'food', 'date,meal,food,protein_g,carbs_g,fat_g,fibre_g'],
  ] as const) {
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      card.getByRole('button', { name: `Download ${b.toLowerCase()} as a spreadsheet`, exact: true }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(new RegExp(`^slancio-${name}-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
    expect((await readFile(await dl.path(), 'utf8')).split('\r\n')[0]).toContain(head);
  }
  await page.context().close();
});

test('a ready-made habit, a few times a week: Today shows how the week is going', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'habitwhen@example.com');
  await habitsPage(page);
  await page.getByRole('button', { name: 'Add a habit' }).click();
  const sheet = page.locator('#sheet');
  // Starting from Read fills the name and arrives as a tick, with no minutes assumed (ranked list 8, 17 Dec).
  await sheet.getByRole('radio', { name: 'Read' }).click();
  await expect(sheet.getByLabel('Name')).toHaveValue('Read');
  await expect(sheet.getByRole('radio', { name: 'Tick' })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByLabel('Goal a day (minutes)')).toHaveCount(0);
  // Steps opens blank, with a helper line.
  await sheet.getByRole('radio', { name: 'Steps' }).click();
  await expect(sheet.getByLabel('Goal a day')).toHaveValue('');
  await expect(sheet.getByText('Your usual day plus 500 to 1,000 is a good start.')).toBeVisible();
  await sheet.getByRole('radio', { name: 'Read' }).click();
  await sheet.getByRole('radio', { name: 'Times a week' }).click();
  await sheet.getByRole('radiogroup', { name: 'Times a week' }).getByRole('radio', { name: '3' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const row = page.getByRole('button', { name: /^Change Read/ });
  await expect(row).toContainText('3 times a week');
  await expect(row).toContainText('0 of 3 this week');
  // Chosen days: a day picker of 44px buttons, Monday first.
  await row.click();
  await expect(sheet.getByText('Start from')).toHaveCount(0);
  await sheet.getByRole('radio', { name: 'Chosen days' }).click();
  const mon = sheet.getByRole('button', { name: 'Monday' });
  await expect(mon).toHaveAttribute('aria-pressed', 'true');
  expect((await mon.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await sheet.getByRole('radio', { name: 'Times a week' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await toTab(page, 'Today');
  // A tick on Today, with how the week is going.
  await expect(page.locator('li.row').filter({ hasText: /^Read/ }).filter({ hasText: '0 of 3 this week' })).toHaveCount(
    1,
  );
  await page.context().close();
});

test('Hide numbers takes habit counts and goals off the Habits page and Today (ranked list 10)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'hidenum@example.com');
  await habitsPage(page);
  await page.getByRole('button', { name: 'Add a habit' }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('radio', { name: 'Read' }).click();
  // Read arrives as a tick (ranked list 8): minutes and a goal are set here.
  await sheet.getByRole('radio', { name: 'Minutes', exact: true }).click();
  await pickDuration(page, 'Goal a day', 0, 20);
  await sheet.getByRole('radio', { name: 'Times a week' }).click();
  await sheet.getByRole('radiogroup', { name: 'Times a week' }).getByRole('radio', { name: '3' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const row = page.getByRole('button', { name: /^Change Read/ });
  await expect(row).toContainText('0 of 3 this week');
  await expect(row).toContainText('Goal 20 minutes a day');
  // Settings → Appearance → Numbers.
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.getByRole('button', { name: /^Appearance/ }).click();
  const sw = page.getByRole('switch', { name: /^Hide numbers/ });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await page.getByRole('button', { name: /^Habits/ }).click();
  await expect(row).toContainText('3 times a week');
  await expect(row).not.toContainText('of 3');
  await expect(row).not.toContainText('Goal');
  await toTab(page, 'Today');
  const today = page.locator('li.row', { has: page.getByLabel(/^Read, minutes/) });
  await expect(today).toBeVisible();
  await expect(today).not.toContainText('of 3');
  await expect(today).not.toContainText('Goal');
  await page.context().close();
});
