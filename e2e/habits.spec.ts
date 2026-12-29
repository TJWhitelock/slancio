// Your own habits from Settings, logging a counted one on Today, and downloading spreadsheets.
import { readFile } from 'node:fs/promises';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { toTab, openSettings } from './shell.ts';
import { pickDuration } from './pick.ts';

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  tweak?: Parameters<typeof fixturePlan>[1],
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, fixturePlan(undefined, tweak));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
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
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Add a habit' })).toBeVisible();
  // One of your own (habits set-up, 28 Dec: the ready-made starts are in one list above it).
  await sheet.getByRole('button', { name: '+ Your own', exact: true }).click();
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
  await expect(page.getByRole('button', { name: /^Edit Glasses of water/ })).toContainText('8 a day');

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
  await page.getByRole('button', { name: /^Edit Glasses of water/ }).click();
  await sheet.getByRole('radio', { name: 'Minutes' }).click();
  await pickDuration(page, 'Goal a day', 0, 20);
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Edit Glasses of water/ })).toContainText('20 minutes a day');
  await page.getByRole('button', { name: /^Edit Glasses of water/ }).click();
  await sheet.getByRole('button', { name: 'Remove habit' }).click();
  await expect(page.getByRole('button', { name: /^Edit Glasses of water/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Edit Glasses of water/ })).toBeVisible();
  // What was logged is still there.
  await toTab(page, 'Today');
  await expect(page.getByLabel(/^Glasses of water, minutes/)).toHaveValue('8');
  await page.context().close();
});

test('downloads what has been logged as spreadsheets', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'csv@example.com');
  await openSettings(page);
  await page.getByRole('button', { name: /^Export and delete/ }).click();
  const card = page.getByRole('region', { name: 'Download as spreadsheets' });
  await expect(card).toBeVisible();
  for (const [b, name, head] of [
    ['Lifts', 'lifts', 'date,workout,exercise,set,weight_kg,reps,seconds'],
    ['Weigh-ins', 'weigh-ins', 'date,weight_kg'],
    ['Study', 'study', 'date,planned_start,planned_end,what,minutes,subject'],
    ['Food', 'food', 'date,meal,food,protein_g,carbs_g,fat_g,fibre_g'],
    // Final review S5: habits and cardio too.
    ['Habits', 'habits', 'date,habit,done,amount'],
    ['Cardio', 'cardio', 'date,activity,minutes,distance,unit,instead_of'],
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

test('a ready-made habit: Read is daily with its sizes; Yoga a few times a week, and Today shows how the week is going', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'habitwhen@example.com');
  await habitsPage(page);
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  const sheet = page.locator('#sheet');
  // Read arrives as a tick with size chips, none selected (habits set-up, 28 Dec): no minutes assumed.
  await sheet.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(sheet.getByRole('heading', { name: 'Read' })).toBeVisible();
  await expect(sheet.getByLabel('Name')).toHaveCount(0);
  await expect(sheet.getByRole('group', { name: 'How long' }).getByRole('button', { pressed: true })).toHaveCount(0);
  // Daily (Tom's review, 28 Dec): no How often.
  await expect(sheet.getByRole('radiogroup', { name: 'How often' })).toHaveCount(0);
  // Steps: the plan has one already, so it opens that one (never two Steps), blank, with its helper line.
  await sheet.getByRole('button', { name: 'Steps', exact: true }).click();
  await expect(sheet.getByRole('button', { name: 'Remove habit' })).toBeVisible();
  await expect(sheet.getByLabel('Goal a day')).toHaveValue('');
  await expect(sheet.getByText('Your usual day plus 500 to 1,000 is a good start.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  await sheet.getByRole('button', { name: 'Yoga', exact: true }).click();
  // How often: none selected until picked.
  await expect(sheet.getByRole('radiogroup', { name: 'How often' }).getByRole('radio', { checked: true })).toHaveCount(
    0,
  );
  await sheet.getByRole('radio', { name: 'Times a week' }).click();
  await sheet.getByRole('radiogroup', { name: 'Times a week' }).getByRole('radio', { name: '3' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const row = page.getByRole('button', { name: /^Edit Yoga/ });
  await expect(row).toContainText('3 times a week');
  await expect(row).toContainText('0 of 3 this week');
  // Chosen days: a day picker of 44px buttons, Monday first, none picked for you.
  await row.click();
  await expect(sheet.getByRole('heading', { name: 'Body' })).toHaveCount(0);
  await sheet.getByRole('radio', { name: 'Chosen days' }).click();
  const mon = sheet.getByRole('button', { name: 'Monday' });
  await expect(mon).toHaveAttribute('aria-pressed', 'false');
  expect((await mon.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await sheet.getByRole('radio', { name: 'Times a week' }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await toTab(page, 'Today');
  // A tick on Today, with how the week is going.
  await expect(page.locator('li.row').filter({ hasText: /^Yoga/ }).filter({ hasText: '0 of 3 this week' })).toHaveCount(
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
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  const sheet = page.locator('#sheet');
  // One of your own, timed.
  await sheet.getByRole('button', { name: '+ Your own', exact: true }).click();
  await sheet.getByLabel('Name').fill('Read');
  await sheet.getByRole('radio', { name: 'Minutes', exact: true }).click();
  await pickDuration(page, 'Goal a day', 0, 20);
  await sheet.getByRole('radio', { name: 'Times a week' }).click();
  await sheet.getByRole('radiogroup', { name: 'Times a week' }).getByRole('radio', { name: '3' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const row = page.getByRole('button', { name: /^Edit Read/ });
  await expect(row).toContainText('0 of 3 this week');
  await expect(row).toContainText('20 minutes a day');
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
  await expect(row).not.toContainText('20 minutes');
  await toTab(page, 'Today');
  const today = page.locator('li.row', { has: page.getByLabel(/^Read, minutes/) });
  await expect(today).toBeVisible();
  await expect(today).not.toContainText('of 3');
  await expect(today).not.toContainText('Goal');
  await page.context().close();
});

test('the 50th habit added: the line in place of + Add a habit says so, and has the focus', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'habitsfull@example.com', (c) => {
    c.habits = Array.from({ length: 49 }, (_, i) => ({ k: `h${i}`, label: `Habit ${i + 1}` }));
  });
  await habitsPage(page);
  await page.getByRole('button', { name: '+ Add a habit' }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: '+ Your own', exact: true }).click();
  await sheet.getByLabel('Name').fill('The fiftieth');
  await sheet.getByRole('radio', { name: 'Tick', exact: true }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: '+ Add a habit' })).toHaveCount(0);
  await expect(page.getByText('50 habits is the most there’s room for.')).toBeFocused();
  await page.context().close();
});
