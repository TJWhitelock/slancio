// One Today: Today opens first with the ring and the day as one timeline; finished things fold away; the tabs are
// Today, Study, Train, Eat and Progress; Settings is behind the initial button.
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

test('Today opens first, with the ring, what is next, and the day as one timeline', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.goto('/'); // a fresh visit, not straight after set-up
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  // Day one greets with "Start here"; after that, the time of day.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^(Start here|Good (morning|afternoon|evening))$/);
  // The ring says what it shows, in words, and its key opens on tap.
  const ringBtn = page.getByRole('button', { name: /^\d+ of \d+ done today/ });
  await expect(ringBtn).toBeVisible();
  await ringBtn.click();
  for (const part of ['Plan', 'Train', 'Eat', 'Move'])
    await expect(page.locator('.ringkey').getByText(part)).toBeVisible();
  // Monday of this week: meals sit among the blocks, and waking up is a marker, not a tick.
  await page.locator('.dayb').first().click();
  const tl = page.locator('ul.timeline').first();
  const labels = await tl.locator('li .what').allInnerTexts();
  const at = (t: string) => labels.findIndex((x) => x.includes(t));
  expect(at('Wake up')).toBeGreaterThanOrEqual(0);
  expect(at('Greek yoghurt')).toBeGreaterThan(at('Wake up'));
  expect(at('Stir-fry')).toBeGreaterThan(at('Greek yoghurt'));
  await expect(tl.locator('li.row', { hasText: 'Wake up' }).locator('button.rowbtn')).toHaveCount(0);
  // The sticky bar's count is the ring's count (once day one is over, the ring is the top card's button).
  await tl.locator('li.row:not(.done) > button.rowbtn[aria-pressed]').first().click();
  const ring = await page.locator('.todayhero .ringbtn').getAttribute('aria-label');
  const bar = await page.locator('.todaybar b').textContent();
  expect(ring?.match(/^(\d+ of \d+)/)?.[1]).toBe(bar?.match(/^(\d+ of \d+)/)?.[1]);
  // Put it back for the other tests on this account: done things fold away, so open the fold first.
  await page.getByRole('button', { name: /^Show done/ }).click();
  await page.locator('ul[aria-label="Done"] li.row > button.rowbtn').first().click();
  await expect(page.getByRole('button', { name: /^(Show|Hide) done/ })).toHaveCount(0);
  await page.context().close();
});

test('the tabs are Today, Study, Train, Eat and Progress, and Settings is behind the initial', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const names = await page.locator('#tabs button').allInnerTexts();
  expect(names.map((n) => n.trim())).toEqual(['Today', 'Study', 'Train', 'Eat', 'Progress']);
  // The tabs share the bar evenly, however many there are.
  const widths = await page
    .locator('#tabs button')
    .evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().width)));
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  // The initial of the signed-in email, as a real button with a name.
  const me = page.getByRole('button', { name: 'Settings' });
  await expect(me).toHaveText('H');
  const box = await me.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await me.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(me).toHaveAttribute('aria-current', 'page');
  expect(await page.locator('#tabs button[aria-current="page"]').count()).toBe(0);
  // Each tab opens its screen, and old links still work: Home now opens Today.
  await page.click('#tabs button:has-text("Train")');
  expect(page.url()).toMatch(/#gym$/);
  await page.click('#tabs button:has-text("Eat")');
  expect(page.url()).toMatch(/#food$/);
  await page.click('#tabs button:has-text("Study")');
  expect(page.url()).toMatch(/#study$/);
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await page.goto('/#home');
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  await page.context().close();
});

test('ticks are round, a sensible size and never crossed out, and done things fold away', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  const first = page.locator('ul.timeline').first().locator('li.row:not(.done) > button.rowbtn[aria-pressed]').first();
  const what = (await first.locator('.what').innerText()).trim();
  await first.click();
  // It leaves the list and is counted under "Show done", and the keyboard focus goes there rather than being lost.
  const show = page.getByRole('button', { name: /^Show done \(\d+\)$/ });
  await expect(show).toBeVisible();
  await expect(show).toBeFocused();
  await show.click();
  const done = page.getByRole('list', { name: 'Done' }).locator('li.row.done', { hasText: what });
  await expect(done).toBeVisible();
  const look = await done.evaluate((li) => {
    const tick = li.querySelector('.tick') as HTMLElement,
      w = li.querySelector('.what') as HTMLElement,
      cs = getComputedStyle(tick);
    return {
      w: tick.offsetWidth,
      h: tick.offsetHeight,
      radius: cs.borderRadius,
      strike: getComputedStyle(w).textDecorationLine,
    };
  });
  expect(look.w).toBeGreaterThanOrEqual(22);
  expect(look.w).toBeLessThanOrEqual(28);
  expect(look.h).toBe(look.w);
  expect(look.radius).toBe('50%');
  expect(look.strike).toBe('none');
  await done.locator('button.rowbtn').click(); // put it back for the other tests on this account
  // With nothing left done, the fold has nothing to show.
  await expect(page.getByRole('button', { name: /^(Show|Hide) done/ })).toHaveCount(0);
  await page.context().close();
});

test('the gym row starts the workout in one tap, and "not training" is in its menu', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  // Monday has a gym session in the test profile.
  await page.locator('.dayb').first().click();
  const gym = page.locator('ul.timeline li.row', { hasText: 'Gym session' });
  await expect(gym.getByRole('button', { name: 'Training today' })).toHaveCount(0);
  await gym.getByRole('button', { name: /^More for Gym session/ }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Not training today' }).click();
  await expect(page.locator('#sheet')).toBeHidden();
  await page.getByRole('button', { name: /^Show done/ }).click();
  await page.getByRole('list', { name: 'Done' }).getByRole('button', { name: 'Undo' }).click();
  await gym.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Train');
  await page.context().close();
});

test('the slim bar is fixed in place, so it never pushes the page about', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  const bar = page.locator('.todaybar');
  await expect(bar).toHaveCount(1);
  expect(await bar.evaluate((b) => getComputedStyle(b).position)).toBe('fixed');
  await expect(bar).toBeHidden();
  // The gap between whatever sits above the bar and the header: only the bar itself could change it.
  const gap = () =>
    bar.evaluate((b) => {
      const above = b.previousElementSibling?.getBoundingClientRect().bottom ?? 0,
        hero = (b.nextElementSibling as HTMLElement).getBoundingClientRect().top;
      return Math.round(hero - above);
    });
  const g0 = await gap();
  await page.mouse.wheel(0, 900);
  await expect(bar).toBeVisible();
  expect(await gap()).toBe(g0);
  await page.context().close();
});

test('Study always acts on today, even if Today was left on another day', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  await page.getByRole('button', { name: 'Next week' }).click();
  await page.click('#tabs button:has-text("Study")');
  await page.click('#tabs button:has-text("Today")');
  await expect(page.locator('.daynav .dayb.tdy')).toHaveAttribute('aria-current', 'date');
  await page.context().close();
});
