// The bell on every tab (owner, 16 Dec; reminders phase 2): one list of Friends and reminders already sent (2 days).
// The dot only for something a person did. Made-up data.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { goTab } from './shell.ts';

async function open(browser: Browser, baseURL: string, user: string, at: Date, width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  await seed(page, fixturePlan(at));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const bell = (p: Page) => p.locator('#app .topbar').getByRole('button', { name: /^Notifications/ });

test('the bell is on Home only, the last button; it lists reminders sent with their words, and Back goes to the tab it came from', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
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
  // People first (Tom, 28 Dec): reminders sent are folded into one row, "Sent to this phone", opened by a tap.
  const fold = page.getByRole('button', { name: /^Sent to this phone/ }),
    rows = page.locator('.ntlist li.sent');
  await expect(fold).toContainText('2 reminders in the last 2 days');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(rows).toHaveCount(0);
  expect((await fold.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Workout at 18:00');
  await expect(rows.nth(0)).toContainText('Today 17:45');
  await expect(rows.nth(1)).toContainText('Good morning');
  await expect(rows.nth(1)).toContainText('Yesterday 07:30');
  // Never shaded as new.
  await expect(page.locator('.ntlist li.new')).toHaveCount(0);
  // No Friends handle: no "choose a handle" here; the bell is still useful.
  await expect(page.getByText(/Choose your username/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Feed' }).click();
  await expect(page.getByRole('tab', { name: 'Feed', selected: true })).toBeVisible();
  // A reminder's row opens where it belongs: the workout's, Exercise; the morning's, Today.
  await bell(page).click();
  await page.getByRole('button', { name: /^Sent to this phone/ }).click();
  await rows.nth(0).getByRole('button').click();
  await expect(page).toHaveURL(/#exercise$/);
  await goTab(page, 'Feed');
  await bell(page).click();
  await page.getByRole('button', { name: /^Sent to this phone/ }).click();
  await rows.nth(1).getByRole('button').click();
  await expect(page).toHaveURL(/#today$/);
  // The gear opens Notification settings.
  await goTab(page, 'Feed');
  await bell(page).click();
  const gear = page.locator('#app .navbar').getByRole('button', { name: 'Notification settings' }),
    g = await gear.boundingBox();
  expect([Math.round(g?.width ?? 0), Math.round(g?.height ?? 0)]).toEqual([44, 44]);
  await gear.click();
  // Settings › Notifications (named so in batch D).
  await expect(page).toHaveURL(/#more\/notify$/);
  // Notification settings load this phone's state asynchronously: the CI dev container is slower than 5 s here.
  await expect(page.getByRole('switch', { name: 'Notifications on this phone' })).toBeVisible({ timeout: 15000 });
  await page.context().close();
});

// Honest empty states (Tom, 28 Dec): "No notifications.", and with nothing on for this phone one button to
// Notification settings.
test('nothing at all: "No notifications." and one button to Notification settings while none are on here', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'bellnone@example.com', new Date('2026-11-18T18:10:00'));
  await goTab(page, 'Feed');
  await bell(page).click();
  const card = page.locator('#app section.ntempty');
  await expect(card).toContainText('No notifications.');
  await expect(page.getByText('Nothing new yet.')).toHaveCount(0);
  const button = card.getByRole('button', { name: 'Notification settings' });
  expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await button.click();
  await expect(page).toHaveURL(/#more\/notify$/);
  // Notification settings load this phone's state asynchronously: the CI dev container is slower than 5 s here.
  await expect(page.getByRole('switch', { name: 'Notifications on this phone' })).toBeVisible({ timeout: 15000 });
  await page.context().close();
});
