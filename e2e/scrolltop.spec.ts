// Finishing set-up puts you at the top of the new page, not where the button was (reported 12 Dec 2026).
import { type Browser, expect, type Page, test } from '@playwright/test';
import { goTab, firstRun, skipHealth, switchOn } from './shell.ts';
import { fixtureProfile } from './fixture.ts';
import { pickBorn } from './pick.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
const scrolledDown = async (page: Page): Promise<void> => {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
};
const atTop = (page: Page) => expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

test('Create my plan opens the set-up flow at the top, however far down the button was', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'scrolltopa@example.com');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('First name').fill('Robin');
  await page.getByLabel('Last name').fill('Kerr');
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  await pickBorn(page, 'March', 1996);
  await page.locator('#fr-handle').fill('scroll_robin');
  for (const a of ['Exercise', 'Nutrition', 'Study'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await scrolledDown(page);
  await page.getByRole('button', { name: 'Create my plan' }).click();
  // The set-up flow (15 Dec): each screen from its top, with the focus on its heading.
  // Your health (20 Dec): skipped here (e2e/health.spec.ts answers it).
  await skipHealth(page);
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await atTop(page);
  await expect(page.locator('#fl-h')).toBeFocused();
  // Gym chosen, so the screen is long enough to scroll.
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await scrolledDown(page);
  await page.getByRole('button', { name: 'Don’t plan Exercise' }).click();
  await expect(page.locator('#fl-h')).toHaveText('Nutrition');
  await atTop(page);
  await expect(page.locator('#fl-h')).toBeFocused();
});

test('importing a profile on first run opens Today at the top', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'scrolltopc@example.com');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await scrolledDown(page);
  await page.getByRole('button', { name: 'Import and start' }).click();
  await expect(page.locator('#tabs')).toBeVisible();
  await atTop(page);
  await expect(page.locator('#app h1')).toBeFocused();
});

test("Done on an area's set-up card shows that tab from its top", async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'scrolltopb@example.com');
  // Study switched on after a first run (whose flow sets up the areas chosen at the start, 15 Dec): it has its card.
  await firstRun(page, { areas: ['Your week'] });
  await switchOn(page, ['Study']);
  await goTab(page, 'Study');
  const card = page.getByRole('region', { name: 'Set up Study' });
  await expect(card).toBeVisible();
  await scrolledDown(page);
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(card).toBeHidden();
  await atTop(page);
  // The screen reader focus still lands on the page title, as before.
  await expect(page.locator('#app h1')).toBeFocused();
});
