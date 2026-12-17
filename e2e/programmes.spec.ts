// Phase 17, programmes: answer five questions, pick a programme, and Train uses its sessions; Undo puts the old
// workouts back. Since Phase F, Pick a programme opens from the Programme row on Train; since Phase K, through the
// personal trainer's "All programmes" row.
import { test, expect } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toTab, openSettings } from './shell.ts';

test('pick a programme for two home days with a glute focus, use it, and undo it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'prog@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  const n = new Date();
  await page.clock.setFixedTime(new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 9, 0));
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  // A workout started under the old plan, with nothing logged yet.
  await toTab(page, 'Exercise');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  // Phase L4: the Programme row opens the split picker; every programme is one row further on.
  await page.getByRole('button', { name: 'Your programme, Your own · 3 days' }).click();
  // Your programme first, then Change programme (14 Dec).
  await page.getByRole('button', { name: 'Change programme' }).click();
  await expect(page.getByRole('heading', { name: 'Change programme', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Ready-made programmes' }).click();
  await expect(page.getByRole('heading', { name: 'Ready-made programmes', level: 1 })).toBeVisible();
  const q = (name: string) => page.getByRole('radiogroup', { name });
  await q('Days a week you can train').getByRole('radio', { name: '2', exact: true }).click();
  await q('What you want from training').getByRole('radio', { name: 'Glute focus' }).click();
  await q('Your experience').getByRole('radio', { name: 'New to lifting' }).click();
  // New lifters start at 45 minutes or less.
  await expect(q('How long a session').getByRole('radio', { name: '60 min' })).toHaveAttribute('aria-disabled', 'true');
  await q('How long a session').getByRole('radio', { name: '30 min' }).click();
  await q('Where you train')
    .getByRole('radio', { name: /At home/ })
    .click();
  const first = page.locator('.card.prog').first();
  await expect(first.getByRole('heading')).toHaveText('Glute focus, two days');
  await expect(first).toContainText('2 sessions a week · about 30 min');
  await expect(first).toContainText('Glutes A, Glutes B');
  // Facts, never a ranking (16 Dec).
  await expect(first).toContainText('Two days meets the NHS strength guidance.');
  // New lifters with five days are offered three days and a walking day first, and nothing too demanding.
  await q('Days a week you can train').getByRole('radio', { name: '5', exact: true }).click();
  await expect(page.locator('.card.prog').first()).toContainText('Plus two days of brisk walking or cardio.');
  await expect(page.locator('.card.prog', { hasText: 'Upper, lower, push, pull, legs' })).toHaveCount(0);
  await q('Days a week you can train').getByRole('radio', { name: '2', exact: true }).click();
  await first.getByRole('button', { name: 'Use this programme' }).click();
  await expect(page.locator('#toast')).toContainText('Programme set up');
  // Train now suggests the programme's first session (not the empty old one), two a week, with home exercises; the
  // focus is on its name.
  await expect(page.locator('h2.exn')).toHaveText('Glutes A');
  await expect(page.locator('h2.exn')).toBeFocused();
  await expect(page.locator('#app')).toContainText(/Lifts\s*0 of 2/);
  // Today agrees: the gym row offers the programme's session, not the old empty one.
  await toTab(page, 'Today');
  await expect(page.locator('ul.timeline')).toContainText('Glutes A');
  await toTab(page, 'Exercise');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('#app')).toContainText('Dumbbell hip thrust');
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  // The same programme with different answers can be used again.
  await page.getByRole('button', { name: 'Your programme, Glute focus, two days · 2 days' }).click();
  // Your programme first, then Change programme (14 Dec).
  await page.getByRole('button', { name: 'Change programme' }).click();
  await page.getByRole('button', { name: 'Ready-made programmes' }).click();
  await q('Days a week you can train').getByRole('radio', { name: '2', exact: true }).click();
  await q('What you want from training').getByRole('radio', { name: 'Glute focus' }).click();
  await expect(page.locator('.card.prog').first()).toContainText('This is your programme now.');
  await q('How long a session').getByRole('radio', { name: '45 min' }).click();
  await page.locator('.card.prog').first().getByRole('button', { name: 'Use with these answers' }).click();
  await expect(page.locator('#toast')).toContainText('Programme set up');
  await ctx.close();
});

test('Undo straight after puts the old workouts back', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'prog@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await openSettings(page);
  // Since 14 Dec: Settings → Exercise → Your programme, then a workout.
  await page.getByRole('button', { name: /^Exercise/ }).click();
  await page.getByRole('button', { name: /^Your programme/ }).click();
  await page.locator('#app section[aria-labelledby="pg-wk"]').getByRole('button').first().click();
  const before = await page.getByRole('radiogroup', { name: 'Workout' }).innerText();
  await toTab(page, 'Exercise');
  const row = page.getByRole('button', { name: /^Your programme/ }),
    was = (await row.innerText()).trim();
  await row.click();
  await page.getByRole('button', { name: 'Change programme' }).click();
  await page.getByRole('button', { name: 'Ready-made programmes' }).click();
  await page.locator('.card.prog').first().getByRole('button', { name: 'Use this programme' }).click();
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await openSettings(page);
  // Since 14 Dec: Settings → Exercise → Your programme, then a workout.
  await page.getByRole('button', { name: /^Exercise/ }).click();
  await page.getByRole('button', { name: /^Your programme/ }).click();
  await page.locator('#app section[aria-labelledby="pg-wk"]').getByRole('button').first().click();
  await expect.poll(() => page.getByRole('radiogroup', { name: 'Workout' }).innerText()).toBe(before);
  // Train's row names the programme from before, too.
  await toTab(page, 'Exercise');
  await expect.poll(async () => (await row.innerText()).trim()).toBe(was);
  await ctx.close();
});
