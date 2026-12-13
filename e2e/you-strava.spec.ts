// The You tab, Strava-style (approved 12 Dec), in a real browser: the header shows "@handle · N workouts" and the
// follower counts, which open Friends; Progress | Activity | Logbook are tabs the arrow keys move between, each named
// in the address; Activity lists a workout just finished, and its row opens that day. Then each tab at 320px in dark
// with 44px targets and nothing wider than the screen. Made-up people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toWorkout } from './shell.ts';

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { size?: { width: number; height: number }; dark?: boolean } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: o.size ?? { width: 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  const welcome = page.getByText('Import a profile');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    const p = JSON.parse(fixtureProfile()) as { docs: { cfg: { data: { settings: { name: string } } } } };
    p.docs.cfg.data.settings.name = 'Robin';
    await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(p));
    await page.getByRole('button', { name: 'Import and start' }).click();
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const app = (page: Page) => page.locator('#app');
const sheet = (page: Page) => page.locator('#sheet');

async function chooseHandle(page: Page, handle: string): Promise<void> {
  await page.goto('/#friends');
  await expect(sheet(page).getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await sheet(page).getByRole('textbox', { name: 'Handle' }).fill(handle);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
}
/** Today's workout, one set, then Finish (it asks, with sets still to do). */
async function finishAWorkout(page: Page): Promise<void> {
  await page.goto('/#today');
  await toWorkout(page);
  await page.getByLabel(/ set 1 weight in kg$/).fill('40');
  await page.getByLabel(/ set 1 weight in kg$/).press('Enter');
  await page.getByRole('button', { name: 'Set 1 done', exact: true }).click();
  await page.locator('.wbar').getByRole('button', { name: 'Finish', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workout done' })).toBeVisible();
}

test('the header, the three tabs by keyboard and address, and Activity opening the day', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = await open(browser, baseURL, 'youa@example.com');
  await chooseHandle(p, 'yo_robin');
  await finishAWorkout(p);
  await p.goto('/#you');
  await expect(app(p).getByText('Robin', { exact: true })).toBeVisible();
  await expect(app(p).getByText(/^@yo_robin · \d+ workouts?$/)).toBeVisible();
  // The counts open Friends.
  await app(p).getByRole('button', { name: '0 followers' }).click();
  await expect(p).toHaveURL(/#friends$/);

  await p.goto('/#you');
  const tab = (n: string) => app(p).getByRole('tab', { name: n });
  await expect(tab('Progress')).toHaveAttribute('aria-selected', 'true');
  await tab('Progress').focus();
  await p.keyboard.press('ArrowRight');
  await expect(tab('Activity')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('Activity')).toBeFocused();
  await expect(p).toHaveURL(/#you\/activity$/);
  await p.keyboard.press('End');
  await expect(tab('Logbook')).toHaveAttribute('aria-selected', 'true');
  await expect(p).toHaveURL(/#you\/logbook$/);
  await p.keyboard.press('ArrowLeft');
  await expect(tab('Activity')).toHaveAttribute('aria-selected', 'true');
  // A reload keeps Activity.
  await p.reload();
  await expect(tab('Activity')).toHaveAttribute('aria-selected', 'true');

  // The workout just finished, under This week, opens Exercise on its day (around midnight, that is yesterday).
  await expect(
    app(p)
      .getByRole('heading', { name: /^(This|Last) week$/ })
      .first(),
  ).toBeVisible();
  const row = app(p)
    .getByRole('button', { name: /, (Today|Yesterday), / })
    .first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(p).toHaveURL(/#exercise(\/day\/\d{4}-\d{2}-\d{2})?$/);
});

test('at 320px in dark: each of You’s tabs fits, with 44px targets', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const size = { width: 320, height: 640 };
  const p = await open(browser, baseURL, 'youb@example.com', { size, dark: true });
  await chooseHandle(p, 'yo_kim');
  await finishAWorkout(p);
  for (const [hash, where] of [
    ['/#you', 'Progress'],
    ['/#you/activity', 'Activity'],
    ['/#you/logbook', 'Logbook'],
  ] as const) {
    await p.goto(hash);
    await expect(app(p).getByRole('tab', { name: where })).toHaveAttribute('aria-selected', 'true');
    await p.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
    expect(await p.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(320);
    const small = await app(p)
      .locator('button:visible')
      .evaluateAll((els) =>
        els
          .map((e) => ({ t: e.getAttribute('aria-label') ?? e.textContent ?? '', h: e.getBoundingClientRect().height }))
          .filter((x) => x.h < 44),
      );
    expect(small, where).toEqual([]);
  }
});
