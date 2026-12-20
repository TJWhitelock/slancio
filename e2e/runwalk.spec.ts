// Running batch 2, part A in the browser, on a touch phone: adding a run to your own week asks once how long you can
// run; "A minute or two" starts stage 1; the cardio plan shows the stage with a move either way and the beeps switch
// (off); the day's session reads in words first, with a timer that says Walk or Run and the time left. Made-up data.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { lastWeek, toTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, at: Date) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('I was sent a profile file').tap();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile(lastWeek(0, 12)));
  await page.getByRole('button', { name: 'Import and start' }).tap();
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const app = (p: Page): Locator => p.locator('#app');
const sheet = (p: Page): Locator => p.locator('#sheet');
const Q = 'How long can you run without stopping, at a pace where you could chat?';

test('the run/walk start: asked once, stage 1, moves either way, the session in words and the timer', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Tuesday, 08:00.
  const page = await open(browser, baseURL, 'runwalk@example.com', lastWeek(1, 8));
  await toTab(page, 'Exercise');
  await page.locator('#app .topbar').getByRole('button', { name: 'Cardio plan' }).tap();
  await app(page).getByRole('button', { name: 'Start a cardio plan' }).tap();
  await app(page)
    .getByRole('button', { name: /^Make your own week/ })
    .tap();
  // C12: your own week starts with this week's sessions; Tuesday's goes, to add a run/walk there.
  await app(page)
    .getByRole('button', { name: /Tuesday/ })
    .first()
    .tap();
  await sheet(page).getByRole('button', { name: 'Remove this session' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await app(page).getByRole('button', { name: 'Add a session' }).tap();
  await sheet(page).getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }).tap();
  const q = sheet(page).getByRole('radiogroup', { name: Q });
  await expect(q.getByRole('radio')).toHaveCount(6);
  for (const r of await q.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await sheet(page).getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: 'Tuesday' }).tap();
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet(page).getByRole('alert')).toHaveText('Choose how long you can run without stopping.');
  await q.getByRole('radio', { name: 'A minute or two' }).tap();
  // On the ladder: nothing to measure or build.
  await expect(sheet(page).getByRole('radiogroup', { name: 'How it’s measured' })).toHaveCount(0);
  await sheet(page).screenshot({ path: 'test-results/rw-question.png' });
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet(page)).toHaveCount(0);
  const sect = app(page).getByRole('region', { name: 'Run/walk start' });
  await expect(sect).toContainText('Stage 1 of 12');
  await expect(sect).toContainText('Run 1 min, walk 2 min, 8 times · not done yet');
  await expect(sect.getByRole('switch', { name: 'Beeps at each change' })).toHaveAttribute('aria-checked', 'false');
  await expect(app(page).getByRole('button', { name: /^Run\/walk/ })).toContainText('Tuesday · your stage');
  await sect.getByRole('button', { name: 'Next stage' }).tap();
  await expect(sect).toContainText('Stage 2 of 12');
  await sect.getByRole('button', { name: 'Back a stage' }).tap();
  await expect(sect).toContainText('Stage 1 of 12');
  await page.screenshot({ path: 'test-results/rw-plan.png', fullPage: true });
  // Not asked again for another run.
  await app(page).getByRole('button', { name: 'Add a session' }).tap();
  await sheet(page).getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Running' }).tap();
  await expect(sheet(page).getByRole('radiogroup', { name: Q })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Cancel' }).tap();
  await expect(sheet(page)).toHaveCount(0);

  // Today's session: in words first, then the timer.
  await page.getByRole('button', { name: 'Back to Exercise' }).click();
  await app(page).getByRole('button', { name: 'Time and distance: Run/walk' }).tap();
  await expect(sheet(page)).toContainText('Walk 5 min to warm up.');
  await expect(sheet(page).getByRole('button', { name: 'Done as planned' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Start the timer' }).tap();
  await expect(sheet(page).locator('.rwnow')).toHaveText('Walk');
  await expect(sheet(page).locator('.rwleft')).toContainText('5:00');
  await expect(sheet(page)).toContainText('Then run 1 min');
  await sheet(page).screenshot({ path: 'test-results/rw-timer.png' });
  await sheet(page).getByRole('button', { name: 'Pause' }).tap();
  await expect(sheet(page).getByRole('button', { name: 'Carry on' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Stop the timer' }).tap();
  await sheet(page).getByRole('button', { name: 'Done as planned' }).tap();
  await expect(sheet(page)).toHaveCount(0);
  await page.context().close();
});
