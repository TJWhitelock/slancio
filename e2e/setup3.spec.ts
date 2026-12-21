// Exercise set-up rework, chunk 3 (19 Dec; the approved mockups, screens 6 and 7), with Cardio as short pages
// (onboarding redesign, 20 Dec). C8: a daily walk beside three runs, and something else done hard (a match), in set-up
// and on Today as ordinary session rows; C9 the running question on its page; C10 days and sessions a week. On a touch
// phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { firstRun, pastStretch, setupFlow } from './shell.ts';
import { addSetSession, pickChip, pickOption } from './pick.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const RUN_Q = 'How long can you run without stopping, at a pace where you could chat?';
/** About you with Exercise only, staying in the flow; Cardio picked, then what cardio (Next). */
async function start(page: Page, ...acts: string[]): Promise<void> {
  await firstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const what = page.getByRole('group', { name: 'What cardio do you do, or want to do?' });
  for (const a of acts) await pickChip(what, a);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
}
const sheet = (page: Page) => page.locator('#sheet');
const q = (page: Page) => page.locator('#fl-q');

test('C8: a walk every day beside three runs, set up at once, and on Today as a session row', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'dailywalk@example.com');
  await start(page, 'Run', 'Walk');
  // The running question on its own page, then the set sessions: a walk picked is one to add, so no Yes or No.
  await pickOption(page, RUN_Q, '30 minutes or more');
  await pickOption(page, 'Running regularly for', 'A year or more');
  await expect(q(page)).toHaveText('Do you have sessions on set days?');
  await expect(page.getByRole('group', { name: 'Do you have sessions on set days?' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Add your walk');
  for (const day of ['Monday', 'Wednesday', 'Saturday'])
    await addSetSession(page, { act: 'Run', day, how: 'Easy', mins: 30, build: true });
  // The walk: Every day in one tap, outside the one-a-day limit.
  await page.getByRole('button', { name: '+ Add another' }).click();
  const ss = sheet(page);
  const acts = ss.getByRole('radiogroup', { name: 'Activity' });
  await expect(acts.getByRole('radio')).toHaveText([
    'Run',
    'Cycle',
    'Swim',
    'Row',
    'A class',
    'Walk',
    'Something else',
  ]);
  await acts.getByRole('radio', { name: 'Walk' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss.getByRole('alert')).toContainText('Choose the days.');
  const days = ss.getByRole('group', { name: 'Days' });
  await days.getByRole('button', { name: 'Every day' }).click();
  await expect(days.getByRole('button', { pressed: true })).toHaveCount(8);
  for (const b of await days.getByRole('button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(ss.getByRole('button', { name: /^Time \(optional\)/ })).toContainText('Not set');
  await expect(ss.getByText('How hard')).toHaveCount(0);
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Walk/ })).toContainText('Every day');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your own week: Just my own, then the week, one walk a day beside the runs.
  await expect(q(page)).toHaveText('Shall Slancio suggest the rest of your week?');
  await expect(page.getByText('You have 3 set sessions:')).toBeVisible();
  await pickOption(page, 'Shall Slancio suggest the rest of your week?', 'Just my own');
  await expect(q(page)).toHaveText('Your week');
  const week = page.getByRole('list').filter({ hasText: 'Mon' }).last();
  for (const r of await week.getByRole('listitem').all()) await expect(r).toContainText('Walk');
  await page.getByRole('button', { name: 'Looks right' }).click();
  await setupFlow(page);
  // Today: the walk is an ordinary session row, ticked like any other.
  const row = page
    .locator('#app')
    .getByRole('button', { name: /^(\d\d:\d\d )?Walk\b/ })
    .first();
  await expect(row).toBeVisible();
  await page.context().close();
});

test('C8: something else done hard (a match) is named, Easy or Hard asked, and Hard is saved', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'otherhard@example.com');
  await start(page, 'Something else');
  await page.getByRole('button', { name: '+ Add a session' }).click();
  const ss = sheet(page);
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Something else' }).click();
  await ss.getByLabel('Name').fill('Football');
  await ss.getByRole('group', { name: 'Days' }).getByRole('button', { name: 'Sunday' }).click();
  const how = ss.getByRole('radiogroup', { name: 'How hard' });
  for (const r of await how.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await expect(how.getByRole('radio')).toHaveText(['Easy', 'Hard']);
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss.getByRole('alert')).toContainText('Choose how hard.');
  await how.getByRole('radio', { name: 'Hard' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Football/ })).toContainText('Sunday · hard');
  // Opened again: as saved.
  await page.getByRole('button', { name: /^Football/ }).click();
  await expect(ss.getByRole('radiogroup', { name: 'How hard' }).getByRole('radio', { name: 'Hard' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio')).toHaveText([
    'Walk',
    'Something else',
  ]);
  await page.context().close();
});

test('C9: the running question on its page; 30 or more asks how long you have run regularly, on the same page', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'suggestrun@example.com');
  await start(page, 'Run');
  await expect(q(page)).toHaveText(RUN_Q);
  await expect(page.locator('#fl-prog')).toHaveText('Cardio · 2 of 5');
  const list = page.getByRole('group', { name: RUN_Q, exact: true });
  await expect(list.getByRole('button')).toHaveCount(6);
  for (const r of await list.getByRole('button').all()) await expect(r).toHaveAttribute('aria-pressed', 'false');
  // A tap moves on, so no Next until it holds an answer.
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
  await pickOption(page, RUN_Q, '30 minutes or more');
  const more = page.getByRole('group', { name: 'Running regularly for', exact: true });
  await expect(more.getByRole('button')).toHaveText(['Under 3 months', '3–12 months', 'A year or more']);
  await expect(page.locator('#fl-left')).toHaveText('1 left: Running regularly for');
  // Next says what's missing (never disabled), and moves to it: pressed from the keyboard, as a person can.
  await page.getByRole('button', { name: 'Next', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Choose how long you’ve been running regularly');
  await expect(more.getByRole('button').first()).toBeFocused();
  await pickOption(page, 'Running regularly for', 'Under 3 months');
  await expect(q(page)).toHaveText('Do you have sessions on set days?');
  // Back keeps both answers.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(more.getByRole('button', { name: 'Under 3 months' })).toHaveAttribute('aria-pressed', 'true');
  await page.context().close();
});

test('C10: days you can train, a set long run on a day turned off, and the count from your set sessions', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'suggestdays@example.com');
  await start(page, 'Run');
  await pickOption(page, RUN_Q, '30 minutes or more');
  await pickOption(page, 'Running regularly for', '3–12 months');
  // Set sessions: Yes opens the lighter sheet (no Any day, nothing to keep or build until More, no running question
  // again).
  await pickOption(page, 'Do you have sessions on set days?', 'Yes, add them');
  const ss = sheet(page);
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Run' }).click();
  await expect(ss.getByRole('radio', { name: 'Any day' })).toHaveCount(0);
  await expect(ss.getByRole('radiogroup', { name: 'Each week' })).toHaveCount(0);
  await expect(ss.getByRole('radiogroup', { name: /^How long can you run/ })).toHaveCount(0);
  await expect(ss.getByText('Left closed: a tick when it’s done, kept the same each week.')).toBeVisible();
  await addSetSession(page, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
  await expect(page.getByRole('button', { name: /^Run 10 km/ })).toContainText('Saturday · long');
  await addSetSession(page, { act: 'Cycle', day: 'Tuesday', how: 'Easy' });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Shall Slancio suggest the rest of your week?', 'Suggest sessions');
  // Days you can train: seven chips, all on, each 44px or more.
  await expect(q(page)).toHaveText('Your days and sessions');
  const days = page.getByRole('group', { name: 'Days you can train' });
  await expect(days.getByRole('button', { pressed: true })).toHaveCount(7);
  for (const b of await days.getByRole('button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await days.getByRole('button', { name: 'Sunday' }).click();
  await expect(days.getByRole('button', { pressed: true })).toHaveCount(6);
  // Saturday holds the long run: it stays on, and says why.
  await days.getByRole('button', { name: 'Saturday' }).click();
  await expect(page.getByText('Saturday stays on: your long run.')).toBeVisible();
  await expect(days.getByRole('button', { name: 'Saturday' })).toHaveAttribute('aria-pressed', 'true');
  // Sessions a week: 1 to 6, nothing picked; fewer than the set sessions shows their count.
  const per = page.getByRole('group', { name: 'Sessions a week', exact: true });
  await expect(per.getByRole('button')).toHaveText(['1', '2', '3', '4', '5', '6']);
  await expect(per.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(page.getByText('Suggested: 3 a week')).toBeVisible();
  await pickChip(per, '1');
  await expect(page.getByText('From your fixed sessions')).toBeVisible();
  await expect(per.getByRole('button', { pressed: true })).toHaveText('2');
  // C11: the usual run, no suggested length (owner, 20 Dec); the week's totals on the week, one line per activity.
  await expect(page.getByText(/^Suggested: \d+ min/)).toHaveCount(0);
  await pickChip(page.getByRole('group', { name: 'A run, usually' }), '5 km');
  await page.getByRole('button', { name: 'See my week', exact: true }).click();
  await expect(q(page)).toHaveText('Your week');
  await expect(page.getByText(/Each week: .*Run · \d+(\.\d+)? km/)).toBeVisible();
  await page.getByRole('button', { name: 'Looks right' }).click();
  await pastStretch(page);
  await expect(page.locator('#fl-h')).not.toHaveText('Exercise');
  await page.context().close();
});
