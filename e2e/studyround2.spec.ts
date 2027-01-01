// Leftovers batch 4, "Study round two" (23 Dec), on a touch phone: timer presets, Add 5 minutes, Hide the clock and
// the quiet line at a block's end; hours needed, Plan with extra time and the pace sentence; a type on a logged
// session and a practice paper; a plan's topics and their reviews. Each test has its own user and a pinned clock.
// Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureLogs, seed } from './fixture.ts';
import { lastWeek, openSettings, toTab } from './shell.ts';

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function open(browser: Browser, baseURL: string, user: string, at: Date): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: at });
  await seed(page, fixtureLogs(iso(at)));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const sheet = (page: Page) => page.locator('#sheet');

test('timer: a 15-minute preset, Add 5 minutes, the line at a block’s end, and Hide the clock', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studypresets@example.com', lastWeek(2, 12, 0));
  await toTab(page, 'Study');
  const timer = page.getByRole('region', { name: 'Study timer' });
  await timer.getByRole('switch', { name: 'Breaks: 25 min study, 5 min rest' }).tap();
  const block = timer.getByRole('radiogroup', { name: 'Study block' });
  await block.getByRole('radio', { name: '15 min' }).tap();
  await expect(timer.getByRole('switch', { name: 'Breaks: 15 min study, 3 min rest' })).toBeVisible();
  await expect(timer.locator('.bigtime')).toContainText('15:00');
  const box = await block.getByRole('radio', { name: '45 min' }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(36);
  await timer.getByRole('button', { name: 'Start timer' }).tap();
  const run = page.getByRole('region', { name: /^Studying · / });
  await page.clock.fastForward('10:00');
  await run.getByRole('button', { name: 'Add 5 minutes' }).tap();
  await expect(run.getByRole('timer')).toContainText(/Time left in this part: (10:00|9:5\d)/);
  // 20 minutes in all: the break, with its one quiet line.
  await page.clock.fastForward('10:30');
  const brk = page.getByRole('region', { name: /^Break · / });
  await expect(brk).toContainText('Block done. Break until 12:23.');
  await expect(brk.getByRole('button', { name: 'Add 5 minutes' })).toHaveCount(0);
  await brk.getByRole('button', { name: 'Hide the clock' }).tap();
  await expect(brk.getByRole('timer')).toHaveCount(0);
  await expect(brk).not.toContainText('min studied');
  await brk.getByRole('button', { name: 'Show the clock' }).tap();
  await expect(brk.getByRole('timer')).toBeVisible();
  await brk.getByRole('button', { name: 'Stop and log' }).tap();
  await expect(page.locator('#toast')).toContainText('Logged 20 min of study');
  await page.screenshot({ path: 'test-results/studyround2-timer.png' });
  await page.context().close();
});

test('hours needed and Plan with extra time: the pace sentence, and three equal choices when it doesn’t fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studypace@example.com', lastWeek(2, 12, 0));
  await toTab(page, 'Study');
  const plans = page.getByRole('region', { name: 'Subjects', exact: true });
  await expect(plans).not.toContainText('At this pace');
  await expect(plans).not.toContainText('on pace for');
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).tap();
  await page
    .getByRole('button', { name: /^Exam / })
    .first()
    .tap();
  await expect(sheet(page).getByLabel('Hours needed')).toHaveAttribute('placeholder', 'Not sure');
  await expect(sheet(page)).not.toContainText('Plan with extra time');
  await sheet(page).getByLabel('Hours needed').fill('30');
  const extra = sheet(page).getByRole('radiogroup', { name: 'Plan with extra time' });
  await expect(extra.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await toTab(page, 'Study');
  // 5 h a week for 60 days, less 15% and a half week in every 7.
  await expect(plans).toContainText(/At this pace you’ll cover about 34 h by \d+ \w{3}\./);
  await expect(plans.getByRole('button', { name: 'More hours a week' })).toHaveCount(0);
  // 30 h with +25% doesn't fit.
  await openSettings(page);
  await page.getByRole('button', { name: /^Study, / }).tap();
  await page
    .getByRole('button', { name: /^Exam / })
    .first()
    .tap();
  await sheet(page)
    .getByRole('radiogroup', { name: 'Plan with extra time' })
    .getByRole('radio', { name: '+25%' })
    .tap();
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).tap();
  await toTab(page, 'Study');
  const opts = plans.getByRole('group', { name: /^Options for / });
  await expect(opts).toContainText(/38 h needed for /);
  // Equal: the same look and the same width, stacked.
  const widths: number[] = [];
  for (const n of ['More hours a week', 'Change hours needed', 'A later sitting']) {
    const b = opts.getByRole('button', { name: n });
    await expect(b).toHaveClass('btn sm tonal');
    widths.push(Math.round((await b.boundingBox())?.width ?? 0));
  }
  expect(new Set(widths).size).toBe(1);
  await opts.getByRole('button', { name: 'Change hours needed' }).tap();
  await expect(sheet(page).getByLabel('Hours needed')).toHaveValue('30');
  await sheet(page).getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  // A later sitting opens on the exam's date.
  await opts.getByRole('button', { name: 'A later sitting' }).tap();
  await expect(sheet(page).getByRole('group', { name: 'Exam date: choose a date' })).toBeVisible();
  await page.screenshot({ path: 'test-results/studyround2-pace.png' });
  await page.context().close();
});

test('a type on a logged session, and a practice paper in a plain list', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studypapers@example.com', lastWeek(2, 12, 0));
  await toTab(page, 'Study');
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).tap();
  await sheet(page)
    .getByRole('radiogroup', { name: 'Minutes studied' })
    .getByRole('radio', { name: '30 min', exact: true })
    .tap();
  await sheet(page).getByRole('button', { name: /^Type/ }).tap();
  await sheet(page).getByRole('radio', { name: 'Questions' }).tap();
  await sheet(page).getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Practice papers' })).toHaveCount(0);
  const timer = page.getByRole('region', { name: 'Study timer' });
  await timer.getByRole('button', { name: 'More for the study timer' }).tap();
  await sheet(page).getByRole('button', { name: 'Log a practice paper' }).tap();
  await sheet(page).getByRole('textbox', { name: 'Paper', exact: true }).fill('2024 Paper 1');
  await sheet(page).getByLabel('Score').fill('54/80');
  await sheet(page).getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(page.locator('#toast')).toContainText('Paper logged');
  const list = page.getByRole('region', { name: 'Practice papers' });
  await expect(list).toContainText('2024 Paper 1');
  await expect(list).toContainText('54/80');
  await list.getByRole('button', { name: /^2024 Paper 1/ }).tap();
  await sheet(page).getByRole('button', { name: 'Remove this paper' }).tap();
  await expect(page.locator('#toast')).toContainText('Paper removed');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).tap();
  await expect(list).toContainText('2024 Paper 1');
  await page.screenshot({ path: 'test-results/studyround2-papers.png' });
  await page.context().close();
});

test('a plan’s topics: added on its sheet, named on a session, and its review on the plan card', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studytopics@example.com', lastWeek(2, 12, 0));
  await toTab(page, 'Study');
  const plans = page.getByRole('region', { name: 'Subjects', exact: true });
  await plans
    .getByRole('button', { name: /edit subject$/ })
    .first()
    .tap();
  await sheet(page).getByLabel('New topic').fill('Topic A');
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(sheet(page).getByRole('button', { name: 'Remove Topic A' })).toBeVisible();
  const rm = await sheet(page).getByRole('button', { name: 'Remove Topic A' }).boundingBox();
  expect(rm?.height ?? 0).toBeGreaterThanOrEqual(44);
  // Typed and not added: Save adds it too (review).
  await sheet(page).getByLabel('New topic').fill('Topic B');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await plans
    .getByRole('button', { name: /edit subject$/ })
    .first()
    .tap();
  await expect(sheet(page).getByRole('button', { name: 'Remove Topic B' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).tap();
  await page.locator('#app .topbar').getByRole('button', { name: 'Log time' }).tap();
  await sheet(page)
    .getByRole('button', { name: /^Topic/ })
    .tap();
  await sheet(page).getByRole('radio', { name: 'Topic A' }).tap();
  // No minutes are chosen to start with (fine comb 31 Dec, L4).
  await sheet(page)
    .getByRole('radiogroup', { name: 'Minutes studied' })
    .getByRole('radio', { name: '30 min', exact: true })
    .tap();
  await sheet(page).getByRole('button', { name: 'Log', exact: true }).tap();
  await expect(plans.getByRole('list', { name: /^Reviews for / })).toContainText('Topic A · Review tomorrow');
  await page.screenshot({ path: 'test-results/studyround2-topics.png' });
  await page.context().close();
});
