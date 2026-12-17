// The bell on every tab (owner, 16 Dec; reminders phase 2): one list of Friends, reminders already sent (2 days) and
// notices from Slancio (the Advent door, which left Today). The dot only for something a person did. Made-up data.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { backAgain, goTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, at: Date, width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await page.goto('/');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile(at));
  await page.getByRole('button', { name: 'Import and start' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const bell = (p: Page) => p.locator('#app .topbar').getByRole('button', { name: /^Notifications/ });

test('the bell is on Home only, the last button; it lists reminders sent with their words, and Back goes to the tab it came from', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // November: no Advent door.
  const at = new Date('2026-11-18T18:10:00');
  const page = await open(browser, baseURL, 'bellall@example.com', at);
  for (const tab of ['Today', 'Feed']) {
    await goTab(page, tab);
    await expect(bell(page), tab).toBeVisible();
    const b = await bell(page).boundingBox();
    expect([Math.round(b?.width ?? 0), Math.round(b?.height ?? 0)], tab).toEqual([44, 44]);
    // The right-most button on the bar (owner, 17 Dec).
    await expect(page.locator('#app .topbar button').last(), tab).toHaveAttribute('data-opener', 'tb-bell');
  }
  for (const tab of ['Exercise', 'Study', 'Nutrition', 'You']) {
    await goTab(page, tab);
    await expect(bell(page), tab).toHaveCount(0);
  }
  // No dot without anything from a person.
  await expect(page.locator('#app .topbar .tbdot')).toHaveCount(0);
  // Reminders sent, as the server lists them (kind, time and the words its notification had).
  const t = (h: number, m: number) => new Date(2026, 10, 18, h, m).getTime();
  await page.route('**/api/push/sent', (r) =>
    r.fulfill({
      json: {
        items: [
          { k: 'w', a: '18:00', at: t(17, 45), title: 'Workout at 18:00' },
          { k: 'm', a: null, at: t(7, 30) - 86_400_000, title: 'Good morning' },
        ],
      },
    }),
  );
  // The bell is on Home only (17 Dec): from Feed.
  await goTab(page, 'Feed');
  await bell(page).click();
  await expect(page.locator('#app .navbar h1')).toHaveText('Notifications');
  const rows = page.locator('.ntlist li.sent');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Workout at 18:00');
  await expect(rows.nth(0)).toContainText('Reminder sent at 17:45');
  await expect(rows.nth(1)).toContainText('Good morning');
  await expect(rows.nth(1)).toContainText('Reminder sent yesterday at 07:30');
  // Sent reminders open nothing and aren't shaded as new.
  await expect(rows.locator('button')).toHaveCount(0);
  await expect(page.locator('.ntlist li.new')).toHaveCount(0);
  // No Friends handle: no "choose a handle" here; the bell is still useful.
  await expect(page.getByText(/Choose your handle/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Feed' }).click();
  await expect(page.getByRole('tab', { name: 'Feed', selected: true })).toBeVisible();
  await page.context().close();
});

test('in Advent the door is in the bell, not on Today, with no dot; opened, it goes', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'bellnotice@example.com', new Date('2026-12-09T12:00:00'));
  await expect(page.locator('#app').getByRole('button', { name: /^Advent · door/ })).toHaveCount(0);
  await expect(page.locator('#app .topbar .tbdot')).toHaveCount(0);
  await bell(page).click();
  const notice = page.locator('.ntlist').getByRole('button', { name: /^Advent · door 9 is ready/ });
  await expect(notice).toContainText('From Slancio · today');
  await notice.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Advent calendar' })).toBeVisible();
  await page.getByRole('button', { name: 'Door 9, ready' }).click();
  await page.getByRole('button', { name: 'Skip the game' }).click();
  await page.getByRole('button', { name: 'Back to the calendar' }).click();
  // A Back straight after another is tapped until the app has gone (it ignores one tapped too soon, as a double tap).
  await backAgain(page, 'Back to Notifications', () =>
    expect(page).toHaveURL(/#friends\/notifications$/, { timeout: 1500 }),
  );
  await expect(page.locator('.ntlist').getByRole('button', { name: /^Advent · door/ })).toHaveCount(0);
  await page.context().close();
});
