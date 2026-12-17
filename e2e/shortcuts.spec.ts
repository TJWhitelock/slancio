// The top-right shortcuts are the one place for what they open (the owner, 13 Dec): the copies that were also on the
// page are gone (Today's Plan week by the schedule, Exercise's Cardio plan and History rows, Study's Log time by
// Today, Diet's Meal ideas and Shopping list rows, Settings' Plan week and Targets' Study plans rows). What has no
// shortcut keeps its row (Programme), the links that sit with their reason stay (Plan it, Plan next week, See meal
// ideas on an empty week), and Friends is on Home's Feed (layout D). Made-up data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { goTab, here } from './shell.ts';
import { fixtureBackup } from './fixture.ts';

async function open(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    const t = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureBackup(t));
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const tab = (p: Page, name: string) => p.locator('#tabs').getByRole('button', { name, exact: true });
const bar = (p: Page) => p.locator('#app .topbar');
/** The page below the top bar. */
const body = (p: Page) => p.locator('#app > :not(.topbar)');

test('each shortcut is the one way in: no copy of it on the page, and what has no shortcut keeps its row', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = await open(browser, baseURL, 'shortcuta@example.com');
  // Today: Plan week only in the bar.
  await goTab(p, 'Today');
  await expect(bar(p).getByRole('button', { name: 'Plan week', exact: true })).toBeVisible();
  await expect(p.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(body(p).getByRole('button', { name: 'Plan week', exact: true })).toHaveCount(0);
  await expect(bar(p).getByRole('button', { name: /^(Friends|Search people)/ })).toHaveCount(0);
  // Exercise: Programme stays in Your plan; Cardio plan and History only in the bar.
  await goTab(p, 'Exercise');
  await expect(body(p).getByRole('button', { name: /^Your programme/ })).toBeVisible();
  await expect(body(p).getByRole('button', { name: /^Cardio plan/ })).toHaveCount(0);
  await expect(body(p).getByRole('button', { name: /^History/ })).toHaveCount(0);
  // Study: Log time only in the bar.
  await goTab(p, 'Study');
  await expect(bar(p).getByRole('button', { name: 'Log time', exact: true })).toBeVisible();
  await expect(body(p).getByRole('button', { name: 'Log time', exact: true })).toHaveCount(0);
  // Diet: Meal ideas and Shopping list only in the bar.
  await goTab(p, 'Nutrition');
  await expect(bar(p).getByRole('button', { name: 'Meal ideas', exact: true })).toBeVisible();
  await expect(body(p).getByRole('button', { name: /^(Meal ideas|Shopping list)/ })).toHaveCount(0);
  // Settings: no Plan week row (Planner) and no Study plans row on Targets; Plans and exams stays under Study.
  await tab(p, 'You').click();
  await bar(p).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(p.locator('#app .navbar h1')).toHaveText('Settings');
  await expect(body(p).getByRole('button', { name: /^Plan week/ })).toHaveCount(0);
  // Study's row opens Plans and exams (one row per area, 14 Dec).
  await expect(body(p).getByRole('button', { name: /^Study, / })).toBeVisible();
  await expect(body(p).getByRole('button', { name: /^Study plans/ })).toHaveCount(0);
  await p.context().close();
});

test('Friends lives on Feed (layout D): its button, then the magnifying glass, open it; Back comes to Feed; You’s counts open it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = await open(browser, baseURL, 'shortcutb@example.com');
  await goTab(p, 'Feed');
  await bar(p).getByRole('button', { name: 'Friends', exact: true }).click();
  await expect(p).toHaveURL(/#friends$/);
  // The first time, the handle sheet: chosen, then Friends itself.
  // The plain fixture has no name, so one is typed here (a plan named in About you only shows it).
  await p.locator('#sheet').getByLabel('Display name').fill('Robin');
  await p.locator('#sheet').getByRole('textbox', { name: 'Handle' }).fill('sc_robin');
  await p.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  await expect(p.locator('#sheet')).toHaveCount(0);
  await expect(p.getByRole('button', { name: 'Back to Feed' })).toBeVisible();
  // Back goes to Feed. With a handle, the magnifying glass is the way to Friends (decision 6A, 14 Dec): no second
  // Friends button.
  await p.getByRole('button', { name: 'Back to Feed' }).click();
  await expect(p).toHaveURL(/#feed$/);
  await expect(here(p)).toHaveText('Feed');
  await expect(bar(p).getByRole('button', { name: 'Friends', exact: true })).toHaveCount(0);
  const find = bar(p).getByRole('button', { name: 'Search people' });
  await find.click();
  await expect(p).toHaveURL(/#friends$/);
  await expect(p.locator('#app').getByRole('searchbox', { name: 'Search by name or @handle' })).toBeFocused();
  await p.getByRole('button', { name: 'Back to Feed' }).click();
  await expect(find).toBeFocused();
  // A reload on Friends keeps it on Feed: its back chevron still goes to Feed.
  await find.click();
  await p.reload();
  await expect(p.getByRole('button', { name: 'Back to Feed' })).toBeVisible();
  await p.getByRole('button', { name: 'Back to Feed' }).click();
  await expect(p).toHaveURL(/#feed$/);
  // The follower and following counts on You still open Friends, each on its own tab (17 Dec).
  await goTab(p, 'You');
  await p.locator('#app .ycount').first().click();
  await expect(p).toHaveURL(/#friends\/followers$/);
  await p.context().close();
});
