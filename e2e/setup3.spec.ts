// Exercise set-up rework, chunk 3 (19 Dec; the approved mockups, screens 6 and 7). C8: a daily walk beside three
// runs, and an Other done hard (a match), in set-up and on Today as ordinary session rows. On a touch phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { firstRun, setupFlow } from './shell.ts';
import { pickChoice } from './pick.ts';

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
/** Adds an easy 30-minute run on a day, from your own week's list. */
async function addRun(page: Page, day: string, first: boolean): Promise<void> {
  await page.getByRole('button', { name: /^\+ Add (a|another) session/ }).click();
  const ss = sheet(page);
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }).click();
  if (first)
    await ss
      .getByRole('radiogroup', { name: 'How long can you run without stopping, at a pace where you could chat?' })
      .getByRole('radio', { name: '30 minutes or more' })
      .click();
  if (first)
    await ss
      .getByRole('radiogroup', { name: 'Running regularly for' })
      .getByRole('radio', { name: 'A year or more' })
      .click();
  await ss.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: day }).click();
  await ss.getByRole('radiogroup', { name: 'How it’s measured' }).getByRole('radio', { name: 'Time' }).click();
  await ss.getByLabel('Minutes').fill('30');
  await ss.getByRole('radiogroup', { name: 'How it’s done' }).getByRole('radio', { name: 'Easy' }).click();
  await ss.getByRole('radiogroup', { name: 'Each week' }).getByRole('radio', { name: 'Build' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
}

test('C8: a walk every day beside three runs, set up at once, and on Today as a session row', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'dailywalk@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByRole('radiogroup', { name: 'How you’ll plan it' })
    .getByRole('radio', { name: 'My own week' })
    .click();
  await addRun(page, 'Monday', true);
  await addRun(page, 'Wednesday', false);
  await addRun(page, 'Saturday', false);
  // The walk: Every day in one tap, outside the one-a-day limit.
  await page.getByRole('button', { name: '+ Add another session' }).click();
  const ss = sheet(page);
  const acts = ss.getByRole('radiogroup', { name: 'Activity' });
  await expect(acts.getByRole('radio')).toHaveText([
    'Running',
    'Cycling',
    'Swimming',
    'Rowing',
    'A class',
    'Walk',
    'Other',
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
  await expect(ss.getByText('How it’s done')).toHaveCount(0);
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Walk/ })).toContainText('Every day');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await setupFlow(page);
  // Today: the walk is an ordinary session row, ticked like any other.
  const row = page
    .locator('#app')
    .getByRole('button', { name: /^(\d\d:\d\d )?Walk\b/ })
    .first();
  await expect(row).toBeVisible();
  await page.context().close();
});

test('C8: an Other done hard (a match) is named, Easy is the suggestion, and Hard is saved', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'otherhard@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByRole('radiogroup', { name: 'How you’ll plan it' })
    .getByRole('radio', { name: 'My own week' })
    .click();
  await page.getByRole('button', { name: '+ Add a session' }).click();
  const ss = sheet(page);
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Other' }).click();
  await ss.getByLabel('Name').fill('Football');
  await ss.getByRole('group', { name: 'Days' }).getByRole('button', { name: 'Sunday' }).click();
  const how = ss.getByRole('radiogroup', { name: 'How it’s done' });
  for (const r of await how.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await expect(how.getByRole('radio').nth(0)).toHaveAccessibleName(/^Easy\s*Suggested/);
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss.getByRole('alert')).toContainText('Choose how it’s done.');
  await how.getByRole('radio', { name: 'Hard (a match, a hard class)' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Football/ })).toContainText('Sunday · hard');
  // Opened again: as saved.
  await page.getByRole('button', { name: /^Football/ }).click();
  await expect(
    ss.getByRole('radiogroup', { name: 'How it’s done' }).getByRole('radio', { name: /^Hard/ }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio')).toHaveText(['Walk', 'Other']);
  await page.context().close();
});

test('C9: Suggest a week with Run asks how long you can run; 30 or more asks how long you have run regularly', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'suggestrun@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByRole('radiogroup', { name: 'How you’ll plan it' })
    .getByRole('radio', { name: 'Suggest a week for me' })
    .click();
  const q = page.getByRole('button', { name: /^How long can you run without stopping\? / });
  await expect(q).toHaveCount(0);
  await page.getByRole('group', { name: 'Which? (pick any)' }).getByRole('button', { name: 'Run' }).click();
  await expect(q).toContainText('Choose');
  // Next says what's missing (never disabled), and moves to it: pressed from the keyboard, as a person can.
  await page.getByRole('button', { name: 'Next', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Choose how long you can run without stopping');
  await expect(q).toBeFocused();
  await q.click();
  await expect(page.locator('#sheet').getByText('At a pace where you could chat.')).toBeVisible();
  const list = page.getByRole('radiogroup', { name: 'How long can you run without stopping?', exact: true });
  for (const r of await list.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await list.getByRole('radio', { name: '30 minutes or more' }).click();
  const more = page.getByRole('button', { name: /^Running regularly for / });
  await expect(more).toContainText('Choose');
  await more.click();
  await expect(
    page.getByRole('radiogroup', { name: 'Running regularly for', exact: true }).getByRole('radio'),
  ).toHaveText(['Under 3 months', '3–12 months', 'A year or more']);
  await page
    .getByRole('radiogroup', { name: 'Running regularly for', exact: true })
    .getByRole('radio', { name: 'Under 3 months' })
    .click();
  await expect(more).toContainText('Under 3 months');
  await page.context().close();
});

test('C10: days you can train, a fixed long run on a day turned off, and the count from your fixed sessions', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'suggestdays@example.com');
  await start(page);
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByRole('radiogroup', { name: 'How you’ll plan it' })
    .getByRole('radio', { name: 'Suggest a week for me' })
    .click();
  await page.getByRole('group', { name: 'Which? (pick any)' }).getByRole('button', { name: 'Run' }).click();
  await pickChoice(page, 'How long can you run without stopping?', '30 minutes or more');
  await pickChoice(page, 'Running regularly for', '3–12 months');
  // Days you can train: seven chips, all on, each 44px or more.
  const days = page.getByRole('group', { name: 'Days you can train' });
  await expect(days.getByRole('button', { pressed: true })).toHaveCount(7);
  for (const b of await days.getByRole('button').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await days.getByRole('button', { name: 'Saturday' }).click();
  await days.getByRole('button', { name: 'Sunday' }).click();
  await expect(days.getByRole('button', { pressed: true })).toHaveCount(5);
  // A fixed long run on Saturday (no Any day, nothing to keep or build here): Saturday turns back on, with why.
  await page.getByRole('button', { name: '+ Add a session' }).click();
  const ss = sheet(page);
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }).click();
  await expect(ss.getByRole('radio', { name: 'Any day' })).toHaveCount(0);
  await expect(ss.getByRole('radiogroup', { name: 'Each week' })).toHaveCount(0);
  await expect(ss.getByRole('radiogroup', { name: /^How long can you run/ })).toHaveCount(0);
  await ss.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Saturday' }).click();
  await ss.getByRole('radiogroup', { name: 'How it’s measured' }).getByRole('radio', { name: 'Distance' }).click();
  await ss.getByLabel('Distance in km').fill('10');
  await ss.getByRole('radiogroup', { name: 'How it’s done' }).getByRole('radio', { name: 'Long' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  await expect(days.getByRole('button', { name: 'Saturday' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Saturday is on for your fixed long run.')).toBeVisible();
  // Sessions a week: 1 to 6, the runs line as text; picking fewer than fixed shows the fixed count.
  await page.getByRole('button', { name: /^Sessions a week / }).click();
  await expect(page.getByRole('radiogroup', { name: 'Sessions a week', exact: true }).getByRole('radio')).toHaveText([
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
  ]);
  await page
    .getByRole('radiogroup', { name: 'Sessions a week', exact: true })
    .getByRole('radio', { name: '1' })
    .click();
  const row = page.getByRole('button', { name: /^Sessions a week / });
  await expect(row).toHaveAccessibleDescription('Suggested: 3 a week');
  // A second fixed session: two fixed with one picked shows 2, from your fixed sessions.
  await page.getByRole('button', { name: '+ Add another session' }).click();
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Cycling' }).click();
  await ss.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Tuesday' }).click();
  await ss.getByRole('radiogroup', { name: 'How it’s measured' }).getByRole('radio', { name: 'Just a tick' }).click();
  await ss.getByRole('radiogroup', { name: 'How it’s done' }).getByRole('radio', { name: 'Easy' }).click();
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
  await expect(row).toHaveAccessibleDescription('From your fixed sessions');
  await expect(row).toContainText('2');
  // C11: the usual run in place of a session length, and the week's totals, one line per activity.
  await expect(page.getByRole('button', { name: /^Session length/ })).toHaveCount(0);
  await pickChoice(page, 'A run, usually', '5 km');
  await expect(page.getByRole('button', { name: /^A run, usually/ })).toContainText('5 km');
  await expect(page.getByText(/^Run · \d+(\.\d+)? km$/)).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).not.toHaveText('Exercise');
  await page.context().close();
});
