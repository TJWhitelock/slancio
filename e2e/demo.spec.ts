// Exercise demos: "How to do it" during a workout shows one rep as a moving figure (or start and end, with reduced
// motion), the key points, and a plain link to videos.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toWorkout, openSettings } from './shell.ts';

const USER = 'demo@example.com';

async function open(browser: Browser, baseURL: string, reduced = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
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
  // Into a lifting workout, full screen (one may already be under way from an earlier run).
  await toWorkout(page);
  return page;
}

test('How to do it shows a moving figure, the key points and a video link', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await page.getByRole('button', { name: `How to do it: ${name}` }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(name);
  const fig = sheet.getByRole('img', { name: `${name}: one rep, start to finish` });
  await expect(fig).toBeVisible();
  // It moves: the drawing is different a moment later. Pause holds it still; Play starts it again.
  const drawing = () => fig.innerHTML();
  const first = await drawing();
  await expect.poll(drawing, { timeout: 3000 }).not.toBe(first);
  await sheet.getByRole('button', { name: 'Pause' }).click();
  const paused = await drawing();
  await page.waitForTimeout(600);
  expect(await drawing()).toBe(paused);
  await sheet.getByRole('button', { name: 'Play' }).click();
  await expect.poll(drawing, { timeout: 3000 }).not.toBe(paused);
  // Play carries on from where it was paused rather than jumping back to the start: paused near the top of a rep,
  // a moment of play later the figure is still near the top, not back at the start.
  const nums = (h: string) => (h.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const gap = (x: string, y: string) => nums(x).reduce((s, n, i) => s + Math.abs(n - (nums(y)[i] ?? 0)), 0);
  await sheet.getByRole('button', { name: 'Pause' }).click();
  await sheet.getByRole('button', { name: 'Play' }).click();
  const start = await drawing();
  await page.waitForTimeout(1500);
  await sheet.getByRole('button', { name: 'Pause' }).click();
  const top = await drawing();
  await sheet.getByRole('button', { name: 'Play' }).click();
  await page.waitForTimeout(60);
  await sheet.getByRole('button', { name: 'Pause' }).click();
  const after = await drawing();
  expect(gap(after, top)).toBeLessThan(gap(after, start));
  await expect(sheet.getByText('Where you feel it')).toBeVisible();
  expect(await sheet.locator('ol.points li').count()).toBeGreaterThanOrEqual(2);
  const link = sheet.getByRole('link', { name: /Watch a video/ });
  expect(await link.getAttribute('href')).toMatch(/^https:\/\/www\.youtube\.com\/results\?search_query=/);
  expect(await link.getAttribute('rel')).toContain('noopener');
  expect(await link.getAttribute('target')).toBe('_blank');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
  await page.context().close();
});

test('from the exercise editor, the demo goes back to the editor, and is hidden while there are unsaved edits', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.getByRole('button', { name: 'Minimise workout' }).click();
  await openSettings(page);
  // Since 14 Dec: Settings → Exercise → Your programme, then a workout.
  await page.getByRole('button', { name: /^Exercise/ }).click();
  await page.getByRole('button', { name: /^Your programme/ }).click();
  await page.locator('#app section[aria-labelledby="pg-wk"]').getByRole('button').first().click();
  await page.locator('.rows button').first().click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Edit exercise' })).toBeVisible();
  const name = await sheet.getByLabel('Name').inputValue();
  await sheet.getByRole('button', { name: 'How to do it' }).click();
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(name);
  // The new sheet takes the focus, so a keyboard or screen-reader user lands in it.
  await expect(sheet.getByRole('dialog')).toBeFocused();
  await sheet.getByRole('button', { name: 'Back to the exercise' }).click();
  await expect(sheet.getByRole('heading', { name: 'Edit exercise' })).toBeVisible();
  await sheet.getByLabel('Name').fill(`${name} x`);
  await expect(sheet.getByRole('button', { name: 'How to do it' })).toHaveCount(0);
  await page.context().close();
});

test('every exercise has its own How to do it, named for it', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // Another exercise, from the list under the set table.
  await page.locator('.upnext').getByRole('button').first().click();
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await page.getByRole('button', { name: `How to do it: ${name}` }).click();
  await expect(page.locator('#sheet').getByRole('heading', { level: 2 })).toHaveText(name);
  await page.context().close();
});

test('with reduced motion, the start and end positions are shown side by side, still', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, true);
  await page.getByRole('button', { name: 'How to do it' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByText('Start', { exact: true })).toBeVisible();
  await expect(sheet.getByText('End', { exact: true })).toBeVisible();
  const heads = sheet.locator('circle.head');
  expect(await heads.count()).toBe(2);
  await expect(sheet.getByRole('button', { name: /^(Pause|Play)$/ })).toHaveCount(0);
  const before = await heads.first().getAttribute('cy');
  await page.waitForTimeout(800);
  expect(await heads.first().getAttribute('cy')).toBe(before);
  await page.context().close();
});
