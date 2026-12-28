// Exercise set-up rework, chunk 3 (19 Dec; the approved mockups, screens 6 and 7), on Your week's pages (27 Dec). C8: a
// daily walk beside a run, and something else done hard (a match), on Set sessions and on Today as ordinary session
// rows. (C9's running question and C10's days and sessions are on the Cardio page now: yourweek.spec.ts.) On a touch
// phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { firstRun, setupFlow, toPage } from './shell.ts';
import { addSetSession } from './pick.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const SETQ = 'Matches, team training or classes on set days?';
/** About you with Exercise only, staying in the flow; Cardio (its defaults), to Set sessions, then Yes, add them. */
async function start(page: Page): Promise<void> {
  await firstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await toPage(page, 'ex-sets', { 'ex-plan': ['Cardio'], 'ex-cardio': ['Run'] });
  await page.getByRole('radiogroup', { name: SETQ }).getByRole('radio', { name: 'Yes, add them' }).click();
}
const sheet = (page: Page) => page.locator('#sheet');

test('C8: a walk every day beside three runs, set up at once, and on Today as a session row', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'dailywalk@example.com');
  // Walk left set-up's cardio choices (owner, 23 Dec: steps cover it); one can still be added as a set session.
  await start(page);
  await addSetSession(page, { act: 'Run', day: 'Monday', how: 'Easy', mins: 30, build: true });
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
  // Your week: one walk a day beside the cardio.
  await expect(page.locator('#fl-q')).toHaveText('Your week');
  for (const r of await page.locator('.ywrows > li').all()) await expect(r).toContainText('Walk');
  await page.getByRole('button', { name: 'Looks good' }).click();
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
  await start(page);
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
  await page.context().close();
});
