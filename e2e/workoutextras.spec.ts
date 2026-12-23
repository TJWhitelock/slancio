// Workout extras (leftovers batch 3, 23 Dec): a hold on each rep and "each side" set in Settings › Workouts, then the
// set's timer in workout mode (get ready, the countdown, Left side then Right side, the set ticked at the end);
// "Lighter today" from the workout's "···" (half the sets, said once, Undo); and the effort tap, off until switched on
// in Settings › Exercise, after an exercise's last set. Every control at least 44px, at 320px in dark with large text.
// Made-up people only.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixturePlan, seed, who } from './fixture.ts';
import { lastWeek, openSettings, toWorkout } from './shell.ts';

/** Every control on show is at least 44px tall and wide, counting a segmented choice's taller hit area. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="switch"]:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    const pad = (await b.evaluate((e) => e.classList.contains('chip') || !!e.closest('.seg.thumb:not(.tap)'))) ? 8 : 0;
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height + pad), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
/** Last week's Monday at 10:00 (never ahead of the server), the phone's clock running from there. */
const AT = (): Date => lastWeek(0, 10);
async function open(browser: Browser, baseURL: string, user: string, w = 390, dark = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await seed(
    page,
    fixturePlan(AT(), (c) => {
      if (dark) c.settings.look = 'night';
    }),
  );
  await page.clock.install({ time: AT() });
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (p: Page): Locator => p.locator('#sheet');
const shot = (p: Page, name: string) => p.screenshot({ path: `test-results/workoutextras-${name}.png` });

test('a hold on each rep and each side, then the set’s timer', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'wxholda@example.com');
  await toWorkout(page);
  const name = await page.locator('#wex-h').innerText();
  // Settings › Workouts, from the workout's "···".
  await page.locator('.wex').getByRole('button', { name: 'More for this workout' }).click();
  await sheet(page).getByRole('button', { name: 'Edit exercises' }).click();
  await page.locator('#app .rows button.rowbtn', { hasText: name }).first().click();
  await expect(sheet(page).locator('#sheet-title')).toHaveText('Edit exercise');
  await expect(sheet(page).getByRole('radio', { name: 'Reps', exact: true })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('radio', { name: '3 s' }).click();
  await sheet(page).getByRole('switch', { name: 'Each side' }).click();
  await big(sheet(page));
  await shot(page, 'editor');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await toWorkout(page);
  await expect(page.locator('.wsub').first()).toContainText('reps each side · 3 s hold');
  // The set's timer: get ready, then each rep held on the left, then on the right; the set ticked at the end.
  await page.getByRole('button', { name: `Start timer: ${name}, set 1` }).click();
  await expect(sheet(page).getByText('Get ready')).toBeVisible();
  await expect(sheet(page).locator('.pxwho')).toContainText('Left side · Rep 1 of');
  await expect(sheet(page).getByRole('switch', { name: 'Sound' })).toHaveAttribute('aria-checked', 'false');
  await page.clock.runFor(3000);
  await expect(sheet(page).locator('.pxring .of')).toHaveText('of 0:03');
  await big(sheet(page));
  await shot(page, 'timer');
  // Each rep: 3 s to get ready and 3 s held, both sides, up to 12 reps.
  await page.clock.runFor(12 * 6000 + 3000);
  await expect(sheet(page).locator('.pxwho')).toContainText('Right side');
  await page.clock.runFor(12 * 6000 + 3000);
  await expect(sheet(page).locator('.pxwho')).toHaveText('Logged');
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.setr').first()).toHaveClass(/done/);
  await expect(page.getByRole('button', { name: `Start timer: ${name}, set 2` })).toBeVisible();
  await page.context().close();
});

test('Lighter today: half the sets, said once, with Undo', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'wxlitea@example.com');
  await toWorkout(page);
  const rows = page.locator('.sets .setr'),
    all = await rows.count();
  await page.locator('.wex').getByRole('button', { name: 'More for this workout' }).click();
  await expect(sheet(page).getByRole('button', { name: /^Lighter today/ })).toContainText('Today only');
  await sheet(page)
    .getByRole('button', { name: /^Lighter today/ })
    .click();
  await expect(page.locator('#toast')).toContainText('Half the sets today, same weights');
  await expect(rows).toHaveCount(Math.max(1, Math.ceil(all / 2)));
  await shot(page, 'lighter');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(rows).toHaveCount(all);
  // On again, and back from the same menu.
  await page.locator('.wex').getByRole('button', { name: 'More for this workout' }).click();
  await sheet(page)
    .getByRole('button', { name: /^Lighter today/ })
    .click();
  await expect(rows).toHaveCount(Math.max(1, Math.ceil(all / 2)));
  await page.locator('.wex').getByRole('button', { name: 'More for this workout' }).click();
  await sheet(page).getByRole('button', { name: 'Back to all sets' }).click();
  await expect(rows).toHaveCount(all);
  await page.context().close();
});

test('the effort tap: off until switched on, then after the last set; at 320px in dark', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'wxeffa@example.com', 320, true);
  // Large text, as the physio list's check has it.
  await page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
  await toWorkout(page);
  const ticks = page.locator('.sets .setr button.tick'),
    effort = page.getByRole('radiogroup', { name: /^Effort: / });
  for (let i = 0; i < (await ticks.count()); i++) await ticks.nth(i).click();
  // Off by default: nothing asked.
  await expect(effort).toHaveCount(0);
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await openSettings(page);
  await page.getByRole('button', { name: /^Exercise/ }).click();
  const sw = page.getByRole('switch', { name: 'Effort tap' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await toWorkout(page);
  await expect(effort).toBeVisible();
  await expect(effort.getByRole('radio')).toHaveText(['Easy', 'About right', 'All out', 'Couldn’t finish']);
  await effort.getByRole('radio', { name: 'All out' }).click();
  await expect(effort.getByRole('radio', { name: 'All out' })).toHaveAttribute('aria-checked', 'true');
  await big(page.locator('.wex'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await effort.scrollIntoViewIfNeeded();
  await shot(page, 'effort-320-dark');
  // The same tap again clears it.
  await effort.getByRole('radio', { name: 'All out' }).click();
  await expect(effort.getByRole('radio', { checked: true })).toHaveCount(0);
  await page.context().close();
});
