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

test('C8 in set-up (batch D): Run picked comes first, Walk isn’t offered, and each How hard says what it does', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'dailywalk@example.com');
  // Walk left set-up's cardio choices (owner, 23 Dec: steps cover it), and Add a session too (Tom's review, 28 Dec,
  // item 11): a walking group is Something else.
  await start(page);
  const ss = page.locator('#sheet'),
    acts = ss.getByRole('radiogroup', { name: 'Activity' });
  // "Yes, add them" may open it a moment after the tap (as addSetSession waits for).
  if (
    !(await acts
      .waitFor({ timeout: 1500 })
      .then(() => true)
      .catch(() => false))
  )
    await page.getByRole('button', { name: /^\+ Add (a session|another)$/ }).click();
  await expect(acts).toBeVisible();
  // The cardio picked on the Cardio page first, under "Your cardio", then the rest under "Others"; nothing picked.
  await expect(acts.getByRole('radio')).toHaveText(['Run', 'Cycle', 'Swim', 'Row', 'A class', 'Something else']);
  await expect(acts.locator('.rghead')).toHaveText(['Your cardio', 'Others']);
  await expect(acts.getByRole('radio', { checked: true })).toHaveCount(0);
  await acts.getByRole('radio', { name: 'Run', exact: true }).click();
  const how = ss.getByRole('radiogroup', { name: 'How hard' });
  await expect(how.getByRole('radio')).toHaveCount(3);
  await expect(how.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(how.getByRole('radio', { name: /^Easy/ })).toContainText(
    'Only its day is kept free of weights and other cardio.',
  );
  await expect(how.getByRole('radio', { name: /^Long/ })).toContainText('The week’s long session.');
  await expect(how.getByRole('radio', { name: /^Hard/ })).toContainText('One of the week’s hard sessions.');
  for (const b of await how.getByRole('radio').all())
    expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(ss.getByText(/Left closed/)).toHaveCount(0);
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
