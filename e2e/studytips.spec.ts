// Study tips (batch I, 28 Dec), on a touch phone in dark: the row at the end of the Study tab opens the page; the page
// is the title and two headings, every target 44 px; Back returns to the row; "Plan with extra time" opens the exam
// sheet with Hours needed focused (with no plan, it says to add one first), in each state; at 320 px with the largest
// type and 200% text nothing runs off the screen. Each test has its own made-up person and a pinned clock. Made-up
// data only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addD, iso } from '../src/shared/model/dates.ts';
import { type StudyPlan, withStudyPlans } from '../src/shared/model/studyplans.ts';
import { fixtureLogs, seed, who } from './fixture.ts';
import { toTab } from './shell.ts';

/** Tuesday 15 Dec 2026, 12:00. */
const AT = new Date(2026, 11, 15, 12, 0);

type Settings = Parameters<typeof withStudyPlans>[0] & Record<string, unknown>;
/** The month of logs (a study plan with an exam, two subjects), in dark; `plans` changes its study plans. */
function docs(plans?: (s: Settings) => Settings): string {
  const o = JSON.parse(fixtureLogs(iso(AT))) as { docs: { cfg: { data: { settings: Settings } } } };
  o.docs.cfg.data.settings.look = 'night';
  if (plans) o.docs.cfg.data.settings = plans(o.docs.cfg.data.settings);
  return JSON.stringify(o);
}
/** A made-up weekly plan, with or without an exam in 60 days. */
const plan = (exam: boolean): StudyPlan => ({
  id: 'p1',
  name: 'Practice Exam',
  shade: 0,
  target: 'weekly',
  week: 300,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: exam ? [{ id: 'ea', name: 'Part A', date: addD(iso(AT), 60) }] : [],
});
async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  w = 390,
  plans?: (s: Settings) => Settings,
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: w, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: AT });
  await seed(page, docs(plans));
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

/** Opens Study tips and taps "Plan with extra time": the exam sheet (or what it needs first), as a sheet. */
async function tapExtra(
  page: Page,
): Promise<{ link: ReturnType<Page['locator']>; sheet: ReturnType<Page['locator']> }> {
  await page.evaluate(() => {
    location.hash = '#study/tips';
  });
  // The tip says where the setting is, so nobody has to find it.
  await expect(app(page)).toContainText('On an exam, add the hours you need, then pick +25%, +50% or +100%.');
  const link = app(page).getByRole('button', { name: 'Plan with extra time' });
  await link.scrollIntoViewIfNeeded();
  expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await link.tap();
  return { link, sheet: page.locator('#sheet') };
}

test('"Plan with extra time" with no study plan: the sheet says to add a plan first', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tipsnoplan@example.com', 390, (s) => withStudyPlans(s, [], iso(AT)));
  const { link, sheet } = await tapExtra(page);
  await expect(sheet).toContainText('Add a study plan first');
  await expect(sheet.getByRole('button', { name: 'Add a study plan' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(link).toBeFocused();
  await page.context().close();
});

test('"Plan with extra time" with a plan and no exam: Add an exam, with Hours needed focused', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tipsnoexam@example.com', 390, (s) =>
    withStudyPlans(s, [plan(false)], iso(AT)),
  );
  const { link, sheet } = await tapExtra(page);
  await expect(sheet.getByRole('heading', { name: 'Add an exam', exact: true })).toBeVisible();
  await expect(sheet.getByLabel('Hours needed')).toBeFocused();
  // The choices come once the hours are in, as the tip says.
  await expect(sheet.getByRole('radiogroup', { name: 'Plan with extra time' })).toHaveCount(0);
  await sheet.getByLabel('Hours needed').fill('30');
  await expect(sheet.getByRole('radiogroup', { name: 'Plan with extra time' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(link).toBeFocused();
  await page.context().close();
});

test('"Plan with extra time" with an exam and no hours: that exam, with Hours needed focused', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tipsextra@example.com', 390, (s) =>
    withStudyPlans(s, [plan(true)], iso(AT)),
  );
  const { link, sheet } = await tapExtra(page);
  await expect(sheet.getByRole('heading', { name: 'Exam', exact: true })).toBeVisible();
  await expect(sheet.getByLabel('Exam name')).toHaveValue('Part A');
  const hours = sheet.getByLabel('Hours needed');
  await expect(hours).toBeFocused();
  await expect(hours).toHaveValue('');
  await expect(sheet.getByRole('radiogroup', { name: 'Plan with extra time' })).toHaveCount(0);
  await hours.fill('30');
  const extra = sheet.getByRole('radiogroup', { name: 'Plan with extra time' });
  await extra.getByRole('radio', { name: '+25%' }).tap();
  await expect(extra.getByRole('radio', { name: '+25%' })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(app(page).getByRole('heading', { level: 1 })).toHaveText('Study tips');
  await expect(link).toBeFocused();
  await page.context().close();
});

test('"Plan with extra time" with an exam and its hours: the extra-time choices are there at once', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'tipshours@example.com', 390, (s) => ({
    ...withStudyPlans(s, [plan(true)], iso(AT)),
    examPace: { p1: { ea: { h: 30 } } },
  }));
  const { sheet } = await tapExtra(page);
  await expect(sheet.getByRole('heading', { name: 'Exam', exact: true })).toBeVisible();
  await expect(sheet.getByLabel('Hours needed')).toBeFocused();
  await expect(sheet.getByLabel('Hours needed')).toHaveValue('30');
  const extra = sheet.getByRole('radiogroup', { name: 'Plan with extra time' });
  await expect(extra.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
  await extra.getByRole('radio', { name: '+50%' }).tap();
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  // Saved on the exam: opened again from here, +50% is chosen.
  await app(page).getByRole('button', { name: 'Plan with extra time' }).tap();
  await expect(
    sheet.getByRole('radiogroup', { name: 'Plan with extra time' }).getByRole('radio', { name: '+50%' }),
  ).toHaveAttribute('aria-checked', 'true');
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
