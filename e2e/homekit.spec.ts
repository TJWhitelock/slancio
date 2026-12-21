// The home kit batch end to end (21 Dec; home-kit plan and the health review's exercise parts, every Recommended
// answer and mockup): 44px chips on set-up's first Exercise page and on Your health. Made-up people only.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { aboutYou, toPage } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string, w = 390, h = 844): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
/** Every button in a group at least 44 × 44. */
async function all44(g: Locator): Promise<void> {
  await expect(g).toBeVisible();
  const sizes = await g
    .getByRole('button')
    .evaluateAll((bs) =>
      bs.map((b) => ({ t: b.textContent, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height })),
    );
  expect(sizes.length).toBeGreaterThan(1);
  for (const x of sizes) expect([x.t, x.w >= 44 && x.h >= 44]).toEqual([x.t, true]);
}

test('set-up’s Gym and Cardio chips and Your health’s chips are 44px', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'chipsizes@example.com');
  await aboutYou(page, { areas: ['Exercise'] });
  await expect(page.locator('#fl-h')).toHaveText('Your health');
  for (const g of await page.locator('.hq .chips').all()) await all44(g);
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await toPage(page, 'ex-what');
  await all44(page.getByRole('group', { name: 'What do you want to plan?' }));
});
