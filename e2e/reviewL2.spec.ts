// Phase L2, review round 1: Today hides the Planner's waking, work and bedtime while Planner is off (and shows them
// again when it is on); Undo after a set-up's Done puts the focus on the card that came back; the set-up's new
// controls are big enough to tap. On a touch phone. Made-up accounts only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { firstRun as shellFirstRun, switchOn } from './shell.ts';
import { fixtureProfile } from './fixture.ts';
import { closeSettings, openSettings, toTab } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string, width = 390, height = 844): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
async function setSwitch(page: Page, name: string, on: boolean): Promise<void> {
  const sw = page.getByRole('switch', { name: new RegExp(`^${name}`) });
  if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(on));
}
const card = (page: Page, area: string) => page.getByRole('region', { name: `Set up ${area}` });
/** A first run with Your week alone (set up in its flow, 15 Dec), then the other areas switched on: each has its card. */
async function firstRun(page: Page): Promise<void> {
  await shellFirstRun(page, { areas: ['Your week'] });
  await switchOn(page, ['Exercise', 'Nutrition', 'Study']);
}

test('Planner off: Today hides Wake up, Work and Go to bed, and shows them again once it is on', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'plannerhide@example.com');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  const day = page.locator('#app');
  await expect(day.getByText('Wake up', { exact: true })).toBeVisible();
  await expect(day.getByText('Go to bed', { exact: true })).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await setSwitch(page, 'Planner', false);
  await closeSettings(page);
  await toTab(page, 'Today');
  for (const x of ['Wake up', 'Work', 'Go to bed']) await expect(day.getByText(x, { exact: true }), x).toHaveCount(0);
  // The rest of the day is still there.
  await expect(day.getByRole('button', { name: '12:00 Fixtureblock Reading' })).toBeVisible();
  // Switched on again: back as they were.
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  await setSwitch(page, 'Planner', true);
  await closeSettings(page);
  await toTab(page, 'Today');
  // Back on, Your week is to set up again (its card starts from the times kept), and nothing made up shows until then
  // (first-run review, 14 Dec).
  await expect(day.getByText('Wake up', { exact: true })).toHaveCount(0);
  await page
    .getByRole('region', { name: /fill in your day|New in your plan/ })
    .getByRole('button', { name: 'Set up Your week' })
    .click();
  await page.getByRole('region', { name: 'Set up Planner' }).getByRole('button', { name: 'Done' }).click();
  await page.keyboard.press('Escape');
  await toTab(page, 'Today');
  await expect(day.getByText('Wake up', { exact: true })).toBeVisible();
  await expect(day.getByText('Go to bed', { exact: true })).toBeVisible();
  await page.context().close();
});

test('Undo after a set-up’s Done brings the card back with the focus on its heading', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'setupundo@example.com');
  await firstRun(page);
  await toTab(page, 'Nutrition');
  await card(page, 'Nutrition').getByRole('button', { name: 'Done' }).click();
  await expect(card(page, 'Nutrition')).toHaveCount(0);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, 'Nutrition')).toBeVisible();
  await expect(page.locator('#su-diet')).toBeFocused();
  await page.context().close();
});

for (const [w, h] of [
  [320, 640],
  [390, 844],
] as const)
  test(`the set-up's new controls are at least 44px to tap (${w}px)`, async ({ browser, baseURL }) => {
    if (!baseURL) throw new Error('no baseURL');
    const page = await phone(browser, baseURL, `setuptaps${w < 390 ? 'narrow' : 'wide'}@example.com`, w, h);
    await firstRun(page);
    const tall = async (where: string, l: import('@playwright/test').Locator): Promise<void> => {
      const n = await l.count();
      expect(n, where).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const b = await l.nth(i).boundingBox();
        expect(b?.height ?? 0, `${where} ${i}`).toBeGreaterThanOrEqual(44);
      }
    };
    const noSideways = async (): Promise<void> =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await toTab(page, 'Exercise');
    const ex = card(page, 'Exercise');
    await tall('Help me choose', ex.getByRole('button', { name: 'Help me choose' }));
    const sessions = ex.getByRole('radiogroup', { name: 'Cardio sessions a week' });
    await tall('Cardio sessions', sessions.getByRole('radio'));
    await sessions.getByRole('radio', { name: '2' }).click();
    await tall('Activity', ex.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio'));
    await noSideways();
    await toTab(page, 'Study');
    await tall('Target', card(page, 'Study').getByRole('radiogroup', { name: 'Target' }).getByRole('radio'));
    await noSideways();
    // Settings → Exercise → Cardio and classes has the same controls.
    await openSettings(page);
    await page.getByRole('button', { name: /^Exercise/ }).click();
    await page.getByRole('button', { name: /^Cardio and classes/ }).click();
    const set = page.getByRole('radiogroup', { name: 'Cardio sessions a week' });
    await tall('Settings sessions', set.getByRole('radio'));
    await set.getByRole('radio', { name: '2' }).click();
    await tall('Settings activity', page.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio'));
    await noSideways();
    await page.context().close();
  });
