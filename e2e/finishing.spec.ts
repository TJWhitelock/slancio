// Redesign H, finishing touches in a workout: the Finish summary's figures count up quickly (at once with reduced
// motion, and screen readers only ever get the final values), a finished set's row turns green from left to right,
// and the dock pulses once when a rest runs out.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { finishWorkout } from './shell.ts';

/** This week's Monday plus `plus` days, at a time. */
function day(plus: number, h: number, m = 0): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + plus, h, m);
}
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  at: Date,
  reducedMotion: 'reduce' | 'no-preference' = 'no-preference',
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('Import a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
/** Starts today's workout from Train and logs two sets of 40 kg × 9 (720 kg in all). */
async function twoSets(page: Page): Promise<void> {
  await page.click('#tabs button:has-text("Exercise")');
  await page.locator('#app').getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('#app.v-workout')).toBeVisible();
  for (const i of [1, 2]) {
    const kg = page.getByLabel(new RegExp(` set ${i} weight in kg$`)),
      reps = page.getByLabel(new RegExp(` set ${i} reps$`));
    await kg.fill('40');
    await kg.press('Enter');
    await reps.fill('9');
    await reps.press('Enter');
    await page.getByRole('button', { name: `Set ${i} done`, exact: true }).click();
  }
}
type Seen = { label: string; shown: string; sr: string | null }[];
/** Notes every state of the summary's figures from now on: what is on screen, and what a screen reader gets. */
async function watchFigures(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __seen: Seen };
    w.__seen = [];
    const note = (): void => {
      for (const div of document.querySelectorAll('.donestats > div')) {
        const dd = div.querySelector('dd');
        if (!dd) continue;
        const hidden = dd.querySelector('[aria-hidden="true"]'),
          sr = dd.querySelector('.sr');
        const s = {
          label: div.querySelector('dt')?.textContent ?? '',
          shown: (hidden ?? dd).textContent ?? '',
          sr: hidden ? (sr?.textContent ?? '') : null,
        };
        const last = w.__seen.filter((x) => x.label === s.label).at(-1);
        if (!last || last.shown !== s.shown || last.sr !== s.sr) w.__seen.push(s);
      }
    };
    new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}
const seen = (page: Page): Promise<Seen> => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
const volume = (page: Page) => page.locator('.donestats > div', { hasText: 'Volume' }).locator('dd');

test('finishing a workout counts the figures up quickly; screen readers get only the final values', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'countup@example.com', day(0, 18, 10));
  await twoSets(page);
  await watchFigures(page);
  await finishWorkout(page);
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
  await expect(volume(page)).toHaveText('720 kg');
  const vol = (await seen(page)).filter((x) => x.label === 'Volume');
  // It counted: figures under 720 were on screen before 720 itself...
  const figures = vol.map((x) => Number(x.shown.replace(/[^\d]/g, '')));
  expect(figures.length).toBeGreaterThan(2);
  expect(figures[0]).toBeLessThan(720);
  expect(figures.at(-1)).toBe(720);
  for (let i = 1; i < figures.length; i++) expect(figures[i]).toBeGreaterThanOrEqual(figures[i - 1] ?? 0);
  // ...while a screen reader only ever had the final value.
  for (const x of vol) if (x.sr != null) expect(x.sr).toBe('720 kg');
  for (const x of await seen(page)) if (x.shown !== '' && x.sr == null) expect(['2', '0', '720 kg']).toContain(x.shown);
  // Seen again later, the summary just shows its figures.
  await page.click('#tabs button:has-text("Today")');
  await watchFigures(page);
  await page.click('#tabs button:has-text("Exercise")');
  await expect(volume(page)).toHaveText('720 kg');
  await page.waitForTimeout(700);
  expect((await seen(page)).filter((x) => x.sr != null)).toEqual([]);
  await page.context().close();
});

test('with reduced motion the figures appear at once', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'countstill@example.com', day(0, 18, 10), 'reduce');
  await twoSets(page);
  await watchFigures(page);
  await finishWorkout(page);
  await expect(volume(page)).toHaveText('720 kg');
  await page.waitForTimeout(700);
  const all = await seen(page);
  expect(all.filter((x) => x.label === 'Volume').map((x) => x.shown)).toEqual(['720 kg']);
  expect(all.filter((x) => x.sr != null)).toEqual([]);
  await page.context().close();
});

test('the dock pulses once when a rest runs out, not when it is skipped', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'restpulse@example.com', day(0, 18, 0));
  // Every animation started from script, by the element's class.
  await page.evaluate(() => {
    const w = window as unknown as { __anims: string[] };
    w.__anims = [];
    const was = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...a: Parameters<Element['animate']>) {
      w.__anims.push(this.className);
      return was.apply(this, a);
    };
  });
  const anims = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __anims: string[] }).__anims);
  await page.click('#tabs button:has-text("Exercise")');
  await page.locator('#app').getByRole('button', { name: 'Start workout' }).click();
  const timer = page.locator('.wdock').getByRole('timer', { name: 'Rest timer' });
  await page.getByRole('button', { name: 'Set 1 done', exact: true }).click();
  await expect(timer).toBeVisible();
  // Skipped: no pulse.
  await page.locator('.wdock').getByRole('button', { name: 'Skip' }).click();
  await expect(timer).toHaveCount(0);
  expect((await anims()).filter((c) => c.includes('wdock'))).toEqual([]);
  // Run out: one pulse.
  await page.getByRole('button', { name: 'Set 2 done', exact: true }).click();
  await expect(timer).toBeVisible();
  await page.clock.setFixedTime(day(0, 18, 4));
  await expect(page.locator('#toast')).toContainText('Rest over');
  await expect.poll(async () => (await anims()).filter((c) => c.includes('wdock')).length).toBe(1);
  await page.context().close();
});

test('with reduced motion the dock does not pulse when a rest runs out (the buzz and the message say it)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'restpulsestill@example.com', day(0, 18, 0), 'reduce');
  await page.evaluate(() => {
    const w = window as unknown as { __anims: string[] };
    w.__anims = [];
    const was = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...a: Parameters<Element['animate']>) {
      w.__anims.push(this.className);
      return was.apply(this, a);
    };
  });
  await page.click('#tabs button:has-text("Exercise")');
  await page.locator('#app').getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('button', { name: 'Set 1 done', exact: true }).click();
  await expect(page.locator('.wdock').getByRole('timer', { name: 'Rest timer' })).toBeVisible();
  await page.clock.setFixedTime(day(0, 18, 4));
  await expect(page.locator('#toast')).toContainText('Rest over');
  await page.waitForTimeout(500);
  const anims = await page.evaluate(() => (window as unknown as { __anims: string[] }).__anims);
  expect(anims.filter((c) => c.includes('wdock'))).toEqual([]);
  await page.context().close();
});
