// Phase 16a, the study loop: a study timer on the Study tab and on Today that logs the real time when stopped, and
// subjects (Phase L5: behind the timer's "···"; the plan is the hero's chip).
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { hadIdea, toTab, openSettings } from './shell.ts';

/** Monday of this week at a time: the test plan has study from 19:30 to 20:30 on weekdays. */
function monday(h: number, m: number): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), h, m);
}
async function open(browser: Browser, baseURL: string, user: string, at: [number, number]): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.install({ time: monday(at[0], at[1]) });
  await page.goto('/');
  const welcome = page.getByText('Import a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('the Study tab timer: a subject, keeps running after a reload, and logs the real time', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studyloop@example.com', [19, 25]);
  await toTab(page, 'Study');
  const timer = page.getByRole('region', { name: 'Study timer' }),
    sheet = page.locator('#sheet');
  // Phase L5: the hero's chip is the study plan; it is for the study block coming up.
  await expect(timer).toContainText(/For .+ at 19:30/);
  // The subject is behind the hero's "···" (Phase L5), where a new one can be added too.
  await timer.getByRole('button', { name: 'More for the study timer' }).click();
  await sheet.getByRole('button', { name: /^Add a subject/ }).click();
  await sheet.getByRole('textbox', { name: 'Subject' }).fill('Subject A');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await timer.getByRole('button', { name: 'More for the study timer' }).click();
  await sheet.getByRole('button', { name: /^Subject\b/ }).click();
  await sheet.getByRole('radio', { name: 'Subject A' }).click();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(timer).toContainText('Subject A');
  await timer.getByRole('button', { name: 'Start timer' }).click();
  const run = page.getByRole('region', { name: /^Studying/ });
  await expect(run).toContainText('Subject A');
  await expect(run.getByRole('button', { name: 'Stop and log' })).toBeFocused(); // focus follows the swap
  await expect(run.locator('.bigtime')).toContainText(/0:0\d/);
  await page.clock.fastForward('10:00');
  await page.reload();
  await toTab(page, 'Study');
  await expect(run.locator('.bigtime')).toContainText(/1\d:\d\d/); // still going after a reload
  await page.clock.fastForward('32:00');
  await run.getByRole('button', { name: 'Stop and log' }).click();
  await expect(page.locator('#toast')).toContainText('Logged 42 min of study');
  await expect(page.getByRole('button', { name: 'Start timer' })).toBeFocused();
  // The study block is ticked with the real time, and the hours count straight away.
  await expect(page.getByRole('region', { name: 'Study timer' })).toBeVisible();
  // The week's hours: the tab's top line (L1 r1a #6).
  const week = page.locator('#app .pagehead .ctx');
  await expect(week).toContainText('42 min');
  const subj = page.getByRole('region', { name: /By subject/ });
  await expect(subj).toContainText('Subject A');
  await expect(subj).toContainText('42 min');
  await expect(page.getByRole('region', { name: 'Today' }).locator('li.row.done')).toHaveCount(1);
  await page.context().close();
});

test('Today offers the timer for the study block coming up, shows it running, and can stop it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'studytoday@example.com', [19, 22]);
  await hadIdea(page); // past day one
  const hero = page.locator('.todayhero');
  // One main button (L1 r1a #3): "Start timer", with "Mark as done" behind "···".
  await expect(hero.getByRole('button', { name: 'Mark as done' })).toHaveCount(0);
  await hero.getByRole('button', { name: 'Start timer' }).click();
  await expect(hero.locator('.studying')).toContainText('Studying');
  await page.clock.fastForward('25:00');
  await expect(hero.locator('.studying')).toContainText(/2\d:\d\d/);
  // The study block is on now, but while the timer runs the card is the timer alone: no "Mark as done" for the block
  // (the reading block still open from midday is named, with its buttons on the card once the timer stops).
  await expect(hero.getByRole('button', { name: 'Mark as done' })).toHaveCount(0);
  await expect(hero.locator('.also')).toContainText('Fixtureblock Reading');
  await hero.getByRole('button', { name: 'Stop and log' }).click();
  await expect(page.locator('#toast')).toContainText('Logged 25 min of study');
  // Stopped: the card is about what is still open again, with its own button.
  await expect(hero.getByRole('button', { name: 'Mark as done' })).toHaveCount(1);
  await expect(hero.locator('.studying')).toHaveCount(0);
  // It ticked the study block itself with the real time, and added nothing else.
  await toTab(page, 'Study');
  const today = page.getByRole('region', { name: 'Today' });
  await expect(today.locator('li.row.done')).toHaveCount(1);
  await expect(today.locator('li.row')).toHaveCount(1);
  await expect(page.locator('#app .pagehead .ctx')).toContainText('25 min');
  await toTab(page, 'Today');
  // Undo puts the timer back, still running.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(hero.locator('.studying')).toBeVisible();
  // Stopping without logging logs nothing.
  await toTab(page, 'Study');
  await page
    .getByRole('region', { name: /^Studying/ })
    .getByRole('button', { name: 'Stop without logging' })
    .click();
  await expect(page.locator('#toast')).toContainText('nothing logged');
  await expect(page.locator('#app .pagehead .ctx')).toHaveText(/(^| · )0 min\b/);
  await page.context().close();
});

test('subjects are kept in Settings, and a plan with no exam says so', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'subjects@example.com', [12, 0]);
  await openSettings(page);
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  const card = page.getByRole('region', { name: 'Study subjects' }),
    sheet = page.locator('#sheet');
  // A subject is added in its own sheet.
  const add = async (n: string): Promise<void> => {
    await card.getByRole('button', { name: 'Add a subject' }).click();
    await sheet.getByRole('textbox', { name: 'Subject' }).fill(n);
    await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  };
  for (const n of ['Subject A', 'Subject B']) {
    await add(n);
    await expect(sheet).toHaveCount(0);
  }
  await add('subject b');
  await expect(sheet.getByRole('alert')).toContainText('already have that subject');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await card.getByRole('button', { name: 'Remove Subject B' }).click();
  await expect(card.getByText('Subject B', { exact: true })).toHaveCount(0);
  await expect(card.getByRole('button', { name: /^Remove / })).toHaveCount(1);
  await toTab(page, 'Study');
  // The subject is chosen behind the timer's "···" (Phase L5).
  await page.getByRole('button', { name: 'More for the study timer' }).click();
  await expect(sheet.getByRole('button', { name: /^Subject\b/ })).toBeVisible();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  // No exam: the plan's card says so (Phase L5: the plan cards replaced the figure tiles).
  await expect(page.getByRole('region', { name: 'Plans', exact: true }).locator('.plancard')).toContainText('no exam');
  await page.context().close();
});

test('a timer forgotten earlier in the week shows, says when it started, and can be logged or thrown away', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Monday evening: a timer started and forgotten.
  const mon = await open(browser, baseURL, 'studystray@example.com', [19, 0]);
  await toTab(mon, 'Study');
  await mon.getByRole('button', { name: 'Start timer' }).click();
  await expect(mon.getByRole('region', { name: /^Studying/ })).toBeVisible();
  await mon.waitForTimeout(2500); // saved to the account
  await mon.context().close();
  // Wednesday: Today shows it with when it started, and a new one can be started on the Study tab later.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'studystray@example.com', url: baseURL }]);
  const page = await ctx.newPage();
  const m = (() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) + 2, 19, 0);
  })();
  await page.clock.install({ time: m });
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  const hero = page.locator('.todayhero .studying');
  await expect(hero).toContainText(/Started Mon .* at 19:00\. Stopping logs 12 hours/);
  await toTab(page, 'Study');
  const card = page.getByRole('region', { name: /^Studying/ });
  await expect(card).toContainText(/Started Mon .* at 19:00\. A session logs 12 hours at most/);
  await card.getByRole('button', { name: 'Stop without logging' }).click();
  // Undo brings it back; this time log it: 12 hours, the most a session counts for.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await page
    .getByRole('region', { name: /^Studying/ })
    .getByRole('button', { name: 'Stop and log' })
    .click();
  await expect(page.locator('#toast')).toContainText('Logged 12 h of study');
  await ctx.close();
});
