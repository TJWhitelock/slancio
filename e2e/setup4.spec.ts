// Exercise set-up rework, chunk 4 (19 Dec; the approved mockups, screens 6, 8, 9, 11 and 13). On a touch phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { firstRun, lastWeek, setupFlow, toTab } from './shell.ts';
import { pickChoice, pickSplit } from './pick.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
/** About you with Exercise only, staying in the flow. */
async function start(page: Page): Promise<void> {
  await firstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
}
const sheet = (page: Page) => page.locator('#sheet');
const plan = (page: Page, way: 'My own week' | 'Suggest a week for me') =>
  page.getByRole('radiogroup', { name: 'How you’ll plan it' }).getByRole('radio', { name: way });
/** Gym: Push, pull, legs, three days at the gym, at a level. */
async function gym(page: Page, level = 'Some'): Promise<void> {
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await pickChoice(page, 'Workouts a week', '3');
  await pickChoice(page, 'Where', 'Gym');
  await pickChoice(page, 'Experience', level);
  await pickChoice(page, 'Aim', 'General fitness');
  await pickSplit(page, /^Push, pull, legs/);
}
/** A fixed 10 km long run on Saturday, from the list (My own week or Suggest a week's fixed sessions). */
async function longRun(page: Page, own: boolean): Promise<void> {
  await page.getByRole('button', { name: /^\+ Add (a|another) session/ }).click();
  const ss = sheet(page);
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }).click();
  if (own) {
    await ss
      .getByRole('radiogroup', { name: 'How long can you run without stopping, at a pace where you could chat?' })
      .getByRole('radio', { name: '30 minutes or more' })
      .click();
    await ss
      .getByRole('radiogroup', { name: 'Running regularly for' })
      .getByRole('radio', { name: '3–12 months' })
      .click();
  }
  await ss.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Saturday' }).click();
  await ss.getByRole('radiogroup', { name: 'How it’s measured' }).getByRole('radio', { name: 'Distance' }).click();
  await ss.getByLabel('Distance in km').fill('10');
  await ss.getByRole('radiogroup', { name: 'How it’s done' }).getByRole('radio', { name: 'Long' }).click();
  if (own)
    await ss.getByRole('radiogroup', { name: 'Each week' }).getByRole('radio', { name: 'Keep the same' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
}
/** Suggest a week: runs, 30 minutes or more for 3–12 months, a fixed Saturday long run, 3 a week, usually 5 km. */
async function suggestRuns(page: Page): Promise<void> {
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await plan(page, 'Suggest a week for me').click();
  await page.getByRole('group', { name: 'Which? (pick any)' }).getByRole('button', { name: 'Run' }).click();
  await pickChoice(page, 'How long can you run without stopping?', '30 minutes or more');
  await pickChoice(page, 'Running regularly for', '3–12 months');
  await longRun(page, false);
  await pickChoice(page, 'Sessions a week', '3');
  await pickChoice(page, 'A run, usually', '5 km');
}

test('C12: the suggested week, read-only under the questions, then Edit as my own week', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'preview@example.com');
  await start(page);
  await gym(page);
  await suggestRuns(page);
  const week = page.getByRole('list').filter({ hasText: 'Mon' }).last();
  await expect(page.getByRole('heading', { name: 'Suggested week' })).toBeVisible();
  // Legs moved to Monday round the Saturday long run; the long run and the easy runs on their days.
  await expect(week.getByRole('listitem').first()).toHaveText(/^Mon\s*Legs/);
  await expect(week.getByRole('listitem').filter({ hasText: 'Sat' })).toContainText('Long run 10 km');
  await expect(week).toContainText('Run 5 km · easy');
  // Read-only: changed by changing the answers above it.
  await expect(week.getByRole('button')).toHaveCount(0);
  const three = await week.innerText();
  await pickChoice(page, 'Sessions a week', '2');
  await expect(week).not.toHaveText(three);
  await pickChoice(page, 'Sessions a week', '3');
  const edit = page.getByRole('button', { name: 'Edit as my own week' });
  expect((await edit.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(sheet(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  await week.screenshot({ path: 'test-results/c12-preview.png' });
  await edit.click();
  await expect(plan(page, 'My own week')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('heading', { name: 'Suggested week' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Run 10 km/ })).toContainText('Saturday');
  await expect(page.getByRole('button', { name: /^Run 5 km/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Intervals/ })).toContainText('hard effort');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).not.toHaveText('Exercise');
  await page.context().close();
});

test('C12: switching My own week to Suggest says what goes first; Keep my own week changes nothing', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'switchnote@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await plan(page, 'My own week').click();
  await longRun(page, true);
  await plan(page, 'Suggest a week for me').click();
  const note = page.getByRole('group', { name: 'Switch to a suggested week' });
  await expect(note).toContainText('Any-day sessions and ‘keep the same’ go when you switch.');
  await expect(plan(page, 'My own week')).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: 'test-results/c12-switch.png', fullPage: true });
  for (const b of await note.getByRole('button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await note.getByRole('button', { name: 'Keep my own week' }).click();
  await expect(note).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Run 10 km/ })).toContainText('keep the same');
  await plan(page, 'Suggest a week for me').click();
  await note.getByRole('button', { name: 'Switch' }).click();
  await expect(plan(page, 'Suggest a week for me')).toHaveAttribute('aria-checked', 'true');
  // The set-day long run stays, as a fixed session.
  await expect(page.getByRole('button', { name: /^Run 10 km/ })).toContainText('Saturday');
  await page.context().close();
});

test('C13: a note on the row it concerns, with one fix; Next still works', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'rownote@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await plan(page, 'My own week').click();
  await longRun(page, true);
  // Hard effort on Sunday, the day after the long run.
  await page.getByRole('button', { name: '+ Add another session' }).click();
  const ss = sheet(page);
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }).click();
  await ss.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Sunday' }).click();
  await ss.getByRole('radiogroup', { name: 'How it’s measured' }).getByRole('radio', { name: 'Time' }).click();
  await ss.getByLabel('Minutes').fill('40');
  await ss.getByRole('radiogroup', { name: 'How it’s done' }).getByRole('radio', { name: 'Hard effort' }).click();
  await ss.getByRole('radiogroup', { name: 'Each week' }).getByRole('radio', { name: 'Build' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  const note = page.getByText('Tempo run the day after your long run.');
  await expect(note).toBeVisible();
  const fix = page.getByRole('button', { name: 'Move to Wednesday' });
  expect((await fix.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/c13-note.png', fullPage: true });
  await fix.click();
  await expect(note).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Run 40 min/ })).toContainText('Wednesday');
  // Notes never block Next.
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).not.toHaveText('Exercise');
  await page.context().close();
});

test('C14: an easier week asks before shortening the fixed long run; Make it 7.5 km and Keep 10 km equal', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: 'easierweek@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  // Set up four weeks before last week, so last week is the fifth: the easier one (4 + 1).
  await page.clock.setFixedTime(lastWeek(-27, 9));
  await page.goto('/');
  await start(page);
  await suggestRuns(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await setupFlow(page);
  await page.clock.setFixedTime(lastWeek(1, 9));
  await page.reload();
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).click();
  const card = page.getByRole('article', { name: 'Easier week: make Saturday’s long run 7.5 km?' });
  await expect(card).toContainText('Every fifth week is lighter.');
  const make = card.getByRole('button', { name: /^Make it 7\.5 km/ }),
    keep = card.getByRole('button', { name: /^Keep 10 km/ });
  const [a, b] = [await make.boundingBox(), await keep.boundingBox()];
  expect(a?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(Math.round(a?.width ?? 0)).toBe(Math.round(b?.width ?? 1));
  await expect(make).toHaveClass(/tonal/);
  await expect(keep).toHaveClass(/tonal/);
  await card.screenshot({ path: 'test-results/c14-card.png' });
  const week = page.getByRole('region', { name: 'This week' });
  await expect(week).toContainText('Saturday: 10 km long run');
  await make.click();
  await expect(card).toHaveCount(0);
  await expect(week).toContainText('Saturday: 7.5 km long run');
  await ctx.close();
});

test('C15: the last look: the cardio in the summary, new to both with two equal choices, then Training for an event?', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'lastlook@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await pickChoice(page, 'Workouts a week', '2');
  await pickChoice(page, 'Where', 'Gym');
  await pickChoice(page, 'Experience', 'New');
  await pickChoice(page, 'Aim', 'General fitness');
  await pickSplit(page, /^Full body, 2 days/);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await plan(page, 'Suggest a week for me').click();
  await page.getByRole('group', { name: 'Which? (pick any)' }).getByRole('button', { name: 'Run' }).click();
  await pickChoice(page, 'How long can you run without stopping?', 'A minute or two');
  await pickChoice(page, 'Sessions a week', '2');
  await pickChoice(page, 'A run, usually', '20 min');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('Habits');
  await page.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('Your plan');
  await expect(page.getByRole('button', { name: /^Exercise/ })).toContainText(
    'Full body, 2 days · Cardio: 2 sessions a week',
  );
  const both = page.getByRole('group', { name: 'New to running and lifting' });
  await expect(both).toContainText('New to running and lifting: start lifting first and running two weeks later?');
  const later = both.getByRole('button', { name: 'Start running in two weeks' }),
    now = both.getByRole('button', { name: 'Start both now' });
  const [a, b] = [await later.boundingBox(), await now.boundingBox()];
  expect(a?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(Math.abs((a?.height ?? 0) - (b?.height ?? 0))).toBeLessThan(1);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/c15-last.png', fullPage: true });
  await later.click();
  await expect(both).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Exercise/ })).toContainText(', runs from ');
  // One link: Train for something, opened once on Today.
  await page.getByRole('button', { name: 'Training for an event?' }).click();
  await expect(page.locator('#sheet')).toBeVisible();
  await expect(page.locator('#fl-h')).toHaveCount(0);
  await page.context().close();
});

test('Review of C8–C11: a day chip a fixed session holds says why; the last day on stays on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'daychips@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await plan(page, 'Suggest a week for me').click();
  await page.getByRole('group', { name: 'Which? (pick any)' }).getByRole('button', { name: 'Cycle' }).click();
  const days = page.getByRole('group', { name: 'Days you can train' });
  for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])
    await days.getByRole('button', { name: d }).click();
  await days.getByRole('button', { name: 'Sunday' }).click();
  await expect(page.getByText('At least one day stays on.')).toBeVisible();
  await expect(days.getByRole('button', { name: 'Sunday' })).toHaveAttribute('aria-pressed', 'true');
  await days.getByRole('button', { name: 'Saturday' }).click();
  await longRun(page, false);
  await days.getByRole('button', { name: 'Saturday' }).click();
  await expect(page.getByText('Saturday stays on: your long run.')).toBeVisible();
  await expect(days.getByRole('button', { name: 'Saturday' })).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});
