// Train: a whole workout from start to the finished screen, with the timer, exercise chips and "How did it feel?".
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const USER = 'train@example.com';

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

test('a workout from start to finish', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Train")');
  // Start a lifting workout (the suggestion may be the class, so pick a workout chip if needed).
  const start = page.getByRole('button', { name: 'Start workout' });
  await expect(start.or(page.locator('.chips button')).first()).toBeVisible();
  if (await start.isVisible()) await start.click();
  else await page.locator('.chips button').first().click();

  // While training: a running clock, and the exercises as named chips.
  await expect(page.locator('.wclock')).toContainText(/Workout time: \d+:\d\d/);
  const chips = page.getByRole('group', { name: 'Exercises' }).getByRole('button');
  expect(await chips.count()).toBeGreaterThan(1);
  await expect(chips.first()).toHaveAttribute('aria-current', 'step');
  expect((await chips.nth(1).innerText()).trim().length).toBeGreaterThan(3); // a name, not just a number

  // Log a set: its round tick turns on, and the rest timer says what comes next.
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.restdock')).toContainText('Next:');
  await expect(chips.first()).toHaveAttribute('aria-current', 'step');

  // Finish: the finished screen shows what was done.
  await page.click('text=Show whole workout');
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
  for (const l of ['Time', 'Lifted', 'Sets']) await expect(page.locator('.donestats').getByText(l)).toBeVisible();
  await expect(page.locator('.donestats')).toContainText('1 of');
  await expect(page.locator('.donestats')).toContainText(/\d+ min/); // started and finished on this phone

  // How did it feel: one answer at a time, and it is saved.
  const feel = page.getByRole('radiogroup', { name: 'How did it feel?' });
  await feel.getByRole('radio', { name: 'Just right' }).click();
  await expect(feel.getByRole('radio', { name: 'Just right' })).toHaveAttribute('aria-checked', 'true');
  const saved = async (): Promise<number> =>
    ((await (await page.request.get('/__db')).json()) as { user: string; name: string; t: number }[])
      .filter((r) => r.user === USER && r.name.startsWith('m-'))
      .reduce((m, r) => Math.max(m, r.t), 0);
  const before = await saved();
  await feel.getByRole('radio', { name: 'Hard' }).click();
  await expect(feel.getByRole('radio', { name: 'Just right' })).toHaveAttribute('aria-checked', 'false');
  await expect.poll(saved, { timeout: 10000 }).toBeGreaterThan(before); // saved to the account
  // Keyboard: in this row of three, Up and Down step one at a time, like any radio group.
  await feel.getByRole('radio', { name: 'Hard' }).focus();
  await page.keyboard.press('ArrowUp');
  await expect(feel.getByRole('radio', { name: 'Just right' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(feel.getByRole('radio', { name: 'Hard' })).toHaveAttribute('aria-checked', 'true');
  // An answer can be taken back.
  await page.getByRole('button', { name: 'Clear answer' }).click();
  await expect(feel.getByRole('radio', { checked: true })).toHaveCount(0);
  await feel.getByRole('radio', { name: 'Hard' }).click();
  await page.reload();
  await expect(
    page.getByRole('radiogroup', { name: 'How did it feel?' }).getByRole('radio', { name: 'Hard' }),
  ).toHaveAttribute('aria-checked', 'true');

  // Not finished after all: back to the workout.
  await page.getByRole('button', { name: 'Not finished? Carry on' }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toHaveCount(0);
  await page.context().close();
});
