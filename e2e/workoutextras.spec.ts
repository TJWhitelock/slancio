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
    // The hit area the button's ::after adds above and below, as drawn (L1 review: read, not assumed from the class).
    const pad = await b.evaluate((e) => {
      const a = getComputedStyle(e, '::after');
      return a.content !== 'none' && a.display !== 'none' && a.position === 'absolute'
        ? Math.max(0, -(Number.parseFloat(a.top) || 0) - (Number.parseFloat(a.bottom) || 0))
        : 0;
    });
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height + pad), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
/** Last week's Monday at 10:00 (never ahead of the server), the phone's clock running from there. */
const AT = (): Date => lastWeek(0, 10);
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  w = 390,
  dark = false,
  tweak: (c: Parameters<NonNullable<Parameters<typeof fixturePlan>[1]>>[0]) => void = () => {},
): Promise<Page> {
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
      tweak(c);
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

/** The page and an open sheet held to the screen's width, and every choice's words inside its button. */
async function fits(page: Page, k: string): Promise<void> {
  const s = await page.evaluate(() => ({
    w: document.documentElement.scrollWidth - window.innerWidth,
    sheet: (() => {
      const e = document.querySelector('#sheet .spage');
      return e ? e.scrollWidth - e.clientWidth : 0;
    })(),
    // A choice's words broken across lines (more lines than words), or wider than its button.
    cut: [
      ...document.querySelectorAll<HTMLElement>(
        document.querySelector('#sheet .spage') ? '#sheet [role="radio"]' : '#app [role="radio"]',
      ),
    ]
      .filter((b) => {
        if (!b.offsetParent) return false;
        const r = document.createRange();
        r.selectNodeContents(b);
        const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size,
          words = (b.textContent ?? '').trim().split(/\s+/).length;
        return lines > words || b.scrollWidth > b.clientWidth + 1;
      })
      .map((b) => b.textContent),
  }));
  expect.soft(s.w, `${k} sideways`).toBeLessThanOrEqual(0);
  expect.soft(s.sheet, `${k} sheet sideways`).toBeLessThanOrEqual(0);
  expect.soft(s.cut, `${k} choices cut`).toEqual([]);
}

test('at 320px with 200% text in dark: the editor’s choices fit, and a timed set says which set', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'wxbiga@example.com', 320, true, (c) => {
    c.workouts.lowerA?.items.unshift({
      id: 'wallsit',
      n: 'Wall sit',
      sets: 2,
      lo: 20,
      hi: 30,
      w: null,
      step: 0,
      u: 'sec',
    });
  });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
  });
  await toWorkout(page);
  await expect(page.locator('#wex-h')).toHaveText('Wall sit');
  // The set's timer: no sides, so it names the set.
  await page.getByRole('button', { name: 'Start timer: Wall sit, set 1' }).click();
  await expect(sheet(page).locator('.pxwho')).toHaveText('Set 1');
  await big(sheet(page));
  await fits(page, 'timer');
  await shot(page, 'timer-320-200');
  await page.clock.runFor(3000 + 20000 + 1000);
  await expect(sheet(page).locator('.pxwho')).toHaveText('Logged');
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  // The editor, for a typed exercise: Counted in, Hold each rep and Each side.
  await page.locator('.wex').getByRole('button', { name: 'More for this workout' }).click();
  await sheet(page).getByRole('button', { name: 'Edit exercises' }).click();
  await page.locator('#app .rows button.rowbtn', { hasText: 'Wall sit' }).first().click();
  await expect(sheet(page).locator('#sheet-title')).toHaveText('Edit exercise');
  // Logged in seconds: Reps can't be chosen now.
  await expect(sheet(page).getByRole('radio', { name: 'Reps', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await sheet(page).getByRole('button', { name: 'Cancel' }).click();
  await page.locator('#app .rows button.rowbtn').nth(1).click();
  await expect(sheet(page).getByRole('radiogroup', { name: 'Hold each rep' })).toBeVisible();
  await big(sheet(page));
  await fits(page, 'editor');
  await sheet(page).getByRole('radiogroup', { name: 'Hold each rep' }).scrollIntoViewIfNeeded();
  await shot(page, 'editor-320-200');
  await page.context().close();
});
