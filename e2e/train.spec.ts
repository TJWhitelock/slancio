// Train: a whole workout from start to the finished screen, with the timer, the list of exercises and "How did it feel?".
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { finishWorkout, toWorkout } from './shell.ts';

const USER = 'train@example.com';

async function open(browser: Browser, baseURL: string, user = USER): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await seed(page, fixturePlan());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}

test('a workout from start to finish', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await toWorkout(page);

  // While training: a running clock in the workout's own bar, which exercise this is, and the rest named in a list.
  await expect(page.locator('.wbar .wclock')).toContainText(/Workout time: \d+:\d\d/);
  await expect(page.locator('.pips')).toHaveAttribute('aria-label', /^Exercise 1 of \d+, \d+ done$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\S{3,}/); // a name, not just a number
  const next = page.locator('.upnext').getByRole('button');
  expect(await next.count()).toBeGreaterThan(1);
  expect((await next.first().innerText()).trim().length).toBeGreaterThan(3);

  // Log a set: its tick turns on, and the rest timer in the dock says what comes next.
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.wdock .rest')).toContainText('then set 2 of');
  await expect(page.locator('.pips')).toHaveAttribute('aria-label', /^Exercise 1 of /);

  // Another exercise from the list, and back.
  const second = (await next.first().innerText()).split('\n')[0]?.trim() ?? '';
  await next.first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(second);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  // Finish: the finished screen shows what was done.
  // Sets are still to do, so it asks first.
  await finishWorkout(page);
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
  for (const l of ['Sets', 'New bests', 'Volume']) await expect(page.locator('.donestats').getByText(l)).toBeVisible();
  await expect(page.locator('.donestats div', { hasText: 'Sets' }).locator('dd')).toHaveText('1');
  await expect(page.locator('.donecard')).toContainText(/\d+ min/); // started and finished on this phone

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

  // Not finished after all: back to the workout, full screen.
  await page.getByRole('button', { name: 'Not finished? Carry on' }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toHaveCount(0);
  await expect(page.locator('#app.v-workout')).toBeVisible();
  await page.context().close();
});

test('"Workout saved" never covers Back to Today, wherever the page is scrolled (final walkthrough N1)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Its own account: the workout left open by the test above can't change what Exercise offers here.
  const page = await open(browser, baseURL, 'trainsaved@example.com');
  await toWorkout(page);
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await finishWorkout(page);
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
  const toast = page.locator('#toast');
  await expect(toast).toContainText('Workout saved');
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  // How far the toast overlaps the button, in px (0: apart).
  const overlap = (): Promise<number> =>
    page.evaluate(() => {
      const t = document.querySelector('#toast')?.getBoundingClientRect(),
        b = [...document.querySelectorAll('#app .btn.wide')]
          .find((e) => e.textContent?.trim() === 'Back to Today')
          ?.getBoundingClientRect();
      if (!t || !b) return -1;
      return Math.max(0, Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top));
    });
  // A shorter phone, so the page scrolls; then the button where the toast sits (the walkthrough's view), then the top
  // and the foot of the page.
  await page.setViewportSize({ width: 390, height: 580 });
  await page.evaluate(() => {
    const t = document.querySelector('#toast')?.getBoundingClientRect(),
      b = [...document.querySelectorAll('#app .btn.wide')]
        .find((e) => e.textContent?.trim() === 'Back to Today')
        ?.getBoundingClientRect();
    if (t && b) window.scrollBy(0, b.bottom - t.bottom);
  });
  await expect.poll(overlap, { timeout: 2000 }).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(overlap, { timeout: 2000 }).toBe(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(overlap, { timeout: 2000 }).toBe(0);
  await expect(toast).toContainText('Workout saved');
});
