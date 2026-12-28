// Study tips (batch I, 28 Dec), on a touch phone in dark: the row at the end of the Study tab opens the page; the page
// is the title and two headings, every target 44 px; Back returns to the row; "Plan with extra time" opens the exam
// sheet where that is set; at 320 px with the largest type and 200% text nothing runs off the screen. Each test has its
// own made-up person and a pinned clock. Made-up data only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { iso } from '../src/shared/model/dates.ts';
import { fixtureLogs, seed, who } from './fixture.ts';
import { toTab } from './shell.ts';

/** Tuesday 15 Dec 2026, 12:00. */
const AT = new Date(2026, 11, 15, 12, 0);

/** The month of logs (a study plan with an exam, two subjects), in dark. */
function docs(): string {
  const o = JSON.parse(fixtureLogs(iso(AT))) as { docs: { cfg: { data: { settings: Record<string, unknown> } } } };
  o.docs.cfg.data.settings.look = 'night';
  return JSON.stringify(o);
}
async function open(browser: Browser, baseURL: string, user: string, w = 390): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: AT });
  await seed(page, docs());
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (page: Page) => page.locator('#app');
const row = (page: Page) => app(page).getByRole('button', { name: 'Study tips Revising, breaks, reading and writing' });
/** Waits until the page's way in has finished, for a screenshot. */
const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
/** The heights and widths of the buttons on screen that are under 44 px. */
async function small(page: Page): Promise<string[]> {
  return page.locator('#app button').evaluateAll((els) =>
    els
      .map((e) => ({ n: (e.textContent ?? e.getAttribute('aria-label') ?? '').trim(), r: e.getBoundingClientRect() }))
      .filter((x) => x.r.width && (x.r.height < 43.5 || x.r.width < 43.5))
      .map((x) => `${x.n}: ${Math.round(x.r.width)}×${Math.round(x.r.height)}`),
  );
}

test('the row at the end of Study opens the page: a title, two headings, 44 px targets, and Back to the row', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tipsrow@example.com');
  await toTab(page, 'Study');
  // Last on the page, under By subject.
  await expect(app(page).getByRole('heading', { name: 'By subject' })).toBeVisible();
  const last = await app(page)
    .locator('button')
    .evaluateAll((els) => els.at(-1)?.textContent ?? '');
  expect(last).toBe('Study tipsRevising, breaks, reading and writing');
  await row(page).scrollIntoViewIfNeeded();
  expect((await row(page).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await still(page);
  await page.screenshot({ path: 'test-results/studytips-row.png' });
  await row(page).tap();
  await expect(app(page).getByRole('heading', { level: 1 })).toHaveText('Study tips');
  await expect(page).toHaveURL(/#study\/tips$/);
  await expect(app(page).getByRole('heading', { level: 2 })).toHaveText(['For everyone', 'Dyslexia and study']);
  await expect(app(page).getByRole('heading', { level: 3 })).toHaveCount(9);
  for (const name of ['For everyone', 'Dyslexia and study'])
    await expect(app(page).getByRole('region', { name })).toBeVisible();
  // Nothing to answer or switch on.
  await expect(app(page).locator('input, [role="switch"], [role="radio"], select, textarea')).toHaveCount(0);
  expect(await small(page)).toEqual([]);
  await still(page);
  await page.screenshot({ path: 'test-results/studytips-page.png', fullPage: true });
  await app(page).getByRole('button', { name: 'Back to Study' }).tap();
  await expect(row(page)).toBeFocused();
  await expect(page).toHaveURL(/#study$/);
  await page.context().close();
});

test('"Plan with extra time" opens the exam sheet, where extra time is set', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tipsextra@example.com');
  await page.evaluate(() => {
    location.hash = '#study/tips';
  });
  const link = app(page).getByRole('button', { name: 'Plan with extra time' });
  await link.scrollIntoViewIfNeeded();
  expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await link.tap();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Exam', exact: true })).toBeVisible();
  // The exam that matters today: the plan's one exam, its name and date kept.
  await expect(sheet.getByLabel('Hours needed')).toBeVisible();
  await sheet.getByLabel('Hours needed').fill('30');
  const extra = sheet.getByRole('radiogroup', { name: 'Plan with extra time' });
  await extra.getByRole('radio', { name: '+25%' }).tap();
  await expect(extra.getByRole('radio', { name: '+25%' })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  // Back on the tips page.
  await expect(app(page).getByRole('heading', { level: 1 })).toHaveText('Study tips');
  await page.context().close();
});

test('at 320 px with the largest type and 200% text, the page fits the screen', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tipsbig@example.com', 320);
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs', '1.35');
    document.documentElement.style.fontSize = '200%';
    location.hash = '#study/tips';
  });
  await expect(app(page).getByRole('heading', { level: 1 })).toHaveText('Study tips');
  const past = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(past).toBeLessThanOrEqual(0);
  expect(await small(page)).toEqual([]);
  await still(page);
  await page.screenshot({ path: 'test-results/studytips-320-200.png', fullPage: true });
  await page.context().close();
});
