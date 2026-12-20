// Finishing set-up puts you at the top of the new page, not where the button was (reported 12 Dec 2026).
import { type Browser, expect, type Page, test } from '@playwright/test';
import { goTab, firstRun, setHandle, skipHealth, switchOn } from './shell.ts';
import { fixtureProfile } from './fixture.ts';
import { pickBorn, pickOption } from './pick.ts';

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
  await page.getByLabel('Last name (optional)').fill('Kerr');
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  await pickBorn(page, 'March', 1996);
  await setHandle(page, 'scroll_robin');
  // About you's second page (onboarding redesign, 20 Dec), from its top.
  await scrolledDown(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await atTop(page);
  for (const a of ['Exercise', 'Nutrition', 'Study'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  // The second page may fit the screen now (no room is kept under set-up's pages): as far down as it goes.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.getByRole('button', { name: 'Create my plan' }).click();
  // The set-up flow (15 Dec): each screen from its top, with the focus on its heading.
  // Your health (20 Dec): skipped here (e2e/health.spec.ts answers it).
  await skipHealth(page);
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await atTop(page);
  // A page a question (onboarding redesign, 20 Dec): the focus on the page's question.
  await expect(page.locator('#fl-q')).toBeFocused();
  // Gym chosen: each page of the area from its top too, the long one (Your workouts with the others) included.
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Where do you train?', 'Gym');
  await pickOption(page, 'What does your gym have?', 'Mix');
  await pickOption(page, 'How much lifting have you done?', 'Some');
  await pickOption(page, 'What’s your aim?', 'General fitness');
  await pickOption(page, 'How many workouts a week?', '3');
  await page.getByRole('button', { name: 'See others' }).click();
  await scrolledDown(page);
  await page
    .getByRole('group', { name: 'Others' })
    .getByRole('button', { name: /^I’ll build my own/ })
    .click();
  await expect(page.locator('#fl-q')).toHaveText('Which days?');
  await atTop(page);
  await expect(page.locator('#fl-q')).toBeFocused();
  // Back to the first page, then Don't plan Exercise.
  for (let i = 0; i < 7; i++) {
    if (await page.getByRole('button', { name: 'Don’t plan Exercise' }).isVisible()) break;
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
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
