// Home and the new navigation: Home opens first, the five tabs, and Settings behind the initial button.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const USER = 'home@example.com';

async function open(browser: Browser, baseURL: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: USER, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
    await expect
      .poll(async () =>
        ((await (await page.request.get('/__db')).json()) as { user: string; name: string }[]).some(
          (r) => r.user === USER && r.name === 'cfg',
        ),
      )
      .toBe(true);
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

test('Home opens first, with the day ring and this week', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.goto('/'); // a fresh visit, not straight after set-up
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/);
  // The ring says what it shows, in words.
  await expect(page.getByRole('img', { name: /^\d+ of \d+ done today/ })).toBeVisible();
  for (const part of ['Plan', 'Train', 'Eat', 'Move'])
    await expect(page.locator('.ringkey').getByText(part)).toBeVisible();
  await expect(page.getByText(/^On plan \d+ of \d+ days? so far$|^Nothing to count yet this week$/)).toBeVisible();
  await page.context().close();
});

test('the tabs are Home, Today, Train, Eat and Progress, and Settings is behind the initial', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const names = await page.locator('#tabs button').allInnerTexts();
  expect(names.map((n) => n.trim())).toEqual(['Home', 'Today', 'Train', 'Eat', 'Progress']);
  // The initial of the signed-in email, as a real button with a name.
  const me = page.getByRole('button', { name: 'Settings' });
  await expect(me).toHaveText('H');
  // A full-size touch target, like every other button.
  const box = await me.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  // Reachable by keyboard.
  await me.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(me).toHaveAttribute('aria-current', 'page');
  // No tab claims to be the current page while Settings is open.
  expect(await page.locator('#tabs button[aria-current="page"]').count()).toBe(0);
  // Each tab opens its screen, and old links still work.
  await page.click('#tabs button:has-text("Train")');
  expect(page.url()).toMatch(/#gym$/);
  await page.click('#tabs button:has-text("Eat")');
  expect(page.url()).toMatch(/#food$/);
  await page.goto('/#today');
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  await page.context().close();
});

test('ticks on Today are round, a sensible size, and never crossed out', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  const row = page.locator('section.acc.open ul.rows li.row > button.rowbtn').first();
  await row.click();
  const done = page.locator('li.row.done').first();
  await expect(done).toBeVisible();
  const look = await done.evaluate((li) => {
    const tick = li.querySelector('.tick') as HTMLElement,
      what = li.querySelector('.what') as HTMLElement,
      cs = getComputedStyle(tick);
    // offsetWidth is the laid-out size; the short "pop" when ticked scales it for a moment but doesn't change this.
    return {
      w: tick.offsetWidth,
      h: tick.offsetHeight,
      radius: cs.borderRadius,
      strike: getComputedStyle(what).textDecorationLine,
    };
  });
  expect(look.w).toBeGreaterThanOrEqual(22);
  expect(look.w).toBeLessThanOrEqual(28);
  expect(look.h).toBe(look.w);
  expect(look.radius).toBe('50%');
  expect(look.strike).toBe('none');
  await row.click(); // put it back for the other tests on this account
  await page.context().close();
});

test("Home's buttons open today, even after moving to another day", async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator('.dline')).not.toContainText('Today ·');
  await page.click('#tabs button:has-text("Home")');
  await page.locator('.card.hero .btn').click();
  await expect(page.locator('.dline')).toContainText('Today ·');
  await page.context().close();
});
