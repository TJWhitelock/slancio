// Phase 16a, the study loop: a study timer on the Study tab and on Today that logs the real time when stopped,
// subjects, and hours banked towards the exam.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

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
  await page.click('#tabs button:has-text("Study")');
  const timer = page.getByRole('region', { name: 'Study timer' });
  await expect(timer).toContainText('Counts towards Study at 19:30');
  await timer.getByRole('button', { name: 'Add a subject' }).click();
  await timer.getByLabel('New subject').fill('Contract law');
  await timer.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(timer.getByRole('button', { name: /^Subject\b/ })).toContainText('Contract law');
  await timer.getByRole('button', { name: 'Start the study timer' }).click();
  const run = page.getByRole('region', { name: /^Studying/ });
  await expect(run).toContainText('Contract law');
  await expect(run.getByRole('button', { name: 'Stop and log' })).toBeFocused(); // focus follows the swap
  await expect(run.locator('.bigtime')).toContainText(/0:0\d/);
  await page.clock.fastForward('10:00');
  await page.reload();
  await page.click('#tabs button:has-text("Study")');
  await expect(run.locator('.bigtime')).toContainText(/1\d:\d\d/); // still going after a reload
  await page.clock.fastForward('32:00');
  await run.getByRole('button', { name: 'Stop and log' }).click();
  await expect(page.locator('#toast')).toContainText('Logged 42 min of study');
  await expect(page.getByRole('button', { name: 'Start the study timer' })).toBeFocused();
  // The study block is ticked with the real time, and the hours count straight away.
  await expect(page.getByRole('region', { name: 'Study timer' })).toBeVisible();
  const week = page.getByRole('region', { name: 'This week' });
  await expect(week).toContainText('42 min');
  const subj = page.getByRole('region', { name: /By subject/ });
  await expect(subj).toContainText('Contract law');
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
  await page.locator('ul.timeline li.row:not(.done) > button.rowbtn[aria-pressed]').first().click(); // past day one
  const hero = page.locator('.todayhero');
  await hero.getByRole('button', { name: 'Start the study timer' }).click();
  await expect(hero.locator('.studying')).toContainText('Studying');
  await page.clock.fastForward('25:00');
  await expect(hero.locator('.studying')).toContainText(/2\d:\d\d/);
  // The study block is on now, but while the timer runs it has no "Mark as done" of its own (the one left is for the
  // reading block still open from midday).
  await expect(hero.getByRole('button', { name: 'Mark as done' })).toHaveCount(1);
  await hero.getByRole('button', { name: 'Stop and log' }).click();
  await expect(page.locator('#toast')).toContainText('Logged 25 min of study');
  await expect(hero.locator('.studying')).toHaveCount(0);
  // It ticked the study block itself with the real time, and added nothing else.
  await page.click('#tabs button:has-text("Study")');
  const today = page.getByRole('region', { name: 'Today' });
  await expect(today.locator('li.row.done')).toHaveCount(1);
  await expect(today.locator('li.row')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'This week' })).toContainText('25 min');
  await page.click('#tabs button:has-text("Today")');
  // Undo puts the timer back, still running.
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(hero.locator('.studying')).toBeVisible();
  // Stopping without logging logs nothing.
  await page.click('#tabs button:has-text("Study")');
  await page
    .getByRole('region', { name: /^Studying/ })
    .getByRole('button', { name: 'Stop without logging' })
    .click();
  await expect(page.locator('#toast')).toContainText('nothing logged');
  await expect(page.getByRole('region', { name: 'This week' })).toContainText(/^This week\s*0 min/);
  await page.context().close();
});

test('subjects are kept in Settings, and the exam card shows hours banked', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'subjects@example.com', [12, 0]);
  await page.click('#top button[aria-label="Settings"]');
  await page.getByRole('button', { name: /^Targets and dates/ }).click();
  const card = page.getByRole('region', { name: 'Study subjects' });
  for (const n of ['Contract law', 'Tort']) {
    await card.getByLabel('Add a subject').fill(n);
    await card.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await card.getByLabel('Add a subject').fill('tort');
  await card.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(card.getByRole('alert')).toContainText('already have that subject');
  await card.getByRole('button', { name: 'Remove Tort' }).click();
  await expect(card.getByRole('listitem').filter({ hasText: 'Tort' })).toHaveCount(0);
  await expect(card.getByRole('listitem')).toHaveCount(1);
  await page.click('#tabs button:has-text("Study")');
  await expect(page.getByRole('button', { name: /^Subject\b/ })).toBeVisible();
  // No exam: the whole plan's hours sit in This week.
  await expect(page.getByRole('region', { name: 'This week' })).toContainText(/Whole plan\s*0 min/);
  await page.context().close();
});

test('a timer forgotten earlier in the week shows, says when it started, and can be logged or thrown away', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Monday evening: a timer started and forgotten.
  const mon = await open(browser, baseURL, 'studystray@example.com', [19, 0]);
  await mon.click('#tabs button:has-text("Study")');
  await mon.getByRole('button', { name: 'Start the study timer' }).click();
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
  await page.click('#tabs button:has-text("Study")');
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
