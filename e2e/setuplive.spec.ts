// Set-up only sets things up (Tom, 30 Dec: from set-up he could get all the way to starting a stretch). A habit's sheet
// in set-up has no Routines or Techniques row, so nothing there ticks a habit for today or starts a routine or a
// practice. After set-up, Settings › Habits keeps them. Each test signs in as its own made-up person.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { who } from './fixture.ts';
import { aboutYou, openSettings, setupFlow } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}

test('set-up’s Stretch and Meditate sheets: no Routines or Techniques, so nothing can be ticked or started', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'setuplivea@example.com');
  await aboutYou(page, { areas: ['Habits'], quick: true });
  const q = page.locator('#fl-q'),
    flow = page.locator('section.flowstep'),
    sheet = page.locator('#sheet');
  await expect(q).toHaveText('Which habits?');
  for (const n of ['Stretch', 'Meditate']) await flow.getByRole('button', { name: n, exact: true }).click();
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
  await expect(q).toHaveText('Your habits');

  // Stretch, as Tom had it: its size, and nothing that leads to a routine or a tick.
  await page.getByRole('button', { name: /^Set up Stretch/ }).click();
  await expect(sheet.getByRole('group', { name: 'How long' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Routines' })).toHaveCount(0);
  await expect(sheet.getByText(/for today/)).toHaveCount(0);
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '5 min' }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  // Set up, it is still only its settings.
  await page.getByRole('button', { name: /^Edit Stretch/ }).click();
  await expect(sheet.getByRole('button', { name: 'Routines' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);

  // Meditate: no Techniques (its practice player and "Not for me right now" are behind it).
  await page.getByRole('button', { name: /^Set up Meditate/ }).click();
  await expect(sheet.getByRole('group', { name: 'How long' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Techniques' })).toHaveCount(0);
  await expect(sheet.getByText(/for today/)).toHaveCount(0);
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '5 min' }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your day came first (set-up audit C2), so Your first week follows, as for any timed plan.
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();

  // After set-up, Settings › Habits keeps Routines and Techniques as they were.
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await openSettings(page);
  await page.getByRole('button', { name: /^Habits/ }).click();
  await page.getByRole('button', { name: /^Edit Stretch/ }).click();
  await sheet.getByRole('button', { name: 'Routines' }).click();
  await expect(sheet.getByRole('button', { name: 'Tick Stretch for today' })).toBeVisible();
  await sheet.getByRole('button', { name: /^Standing/ }).click();
  await expect(sheet.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: /^Edit Meditate/ }).click();
  await sheet.getByRole('button', { name: 'Techniques' }).click();
  await expect(sheet.getByRole('button', { name: 'Tick Meditate for today' })).toBeVisible();
  await page.context().close();
});

test('Your first week’s Habits Change: the Stretch sheet is still only its settings', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'setupliveb@example.com');
  await aboutYou(page, { areas: ['Study', 'Habits'], quick: true });
  await setupFlow(page, {
    until: 'Your first week',
    on: {
      'habits-pick': async (p) => {
        await p.locator('section.flowstep').getByRole('button', { name: 'Stretch', exact: true }).click();
      },
    },
  });
  await expect(page.locator('#fl-h')).toHaveText('Your first week');
  await page.getByRole('button', { name: /^Change habits/ }).click();
  await expect(page.locator('#fl-q')).toHaveText('Your habits');
  const sheet = page.locator('#sheet');
  // Set up already in the flow (set-up audit C17: Next waits for every picked habit); Edit opens the same sheet.
  await page.getByRole('button', { name: /^Edit Stretch/ }).click();
  await expect(sheet.getByRole('group', { name: 'How long' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Routines' })).toHaveCount(0);
  await expect(sheet.getByText(/for today/)).toHaveCount(0);
  // Saved from inside the flow: no toast and nothing read out (no toasts inside set-up).
  // 5 min from the flow already: 10 min now.
  await sheet.getByRole('group', { name: 'How long' }).getByRole('button', { name: '10 min' }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit Stretch/ })).toContainText('10 min');
  // Read once, at once: what is read out clears after 4 s, so a retrying check would wait for that.
  expect(await page.locator('#said').textContent()).not.toContain('Habit saved');
  expect(await page.locator('#toast').textContent()).not.toContain('Habit saved');
  await page.context().close();
});
