// The You tab, Strava-style (approved 12 Dec), in a real browser: the header shows "@handle · N workouts" and the
// follower counts, which open Friends; Progress | History (the Logbook went, 14 Dec) are tabs the arrow keys move
// between, each named in the address; History lists a workout just finished, and its row opens that day. Then each tab at 320px in dark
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
  const welcome = page.getByText('I was sent a profile file');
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

test('the header, the two tabs by keyboard and address, and History opening the day', { tag: '@smoke' }, async ({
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
  // The counts open Friends on their own tab (17 Dec, as Strava): the title says which, the tab under it is chosen,
  // the heading has the count, and there is no gear. Arrow keys move between the tabs; a reload keeps the tab.
  await app(p).getByRole('button', { name: '0 followers' }).click();
  await expect(p).toHaveURL(/#friends\/followers$/);
  const ftab = (n: string) => app(p).getByRole('tab', { name: n, exact: true });
  await expect(app(p).getByRole('heading', { level: 1, name: 'Followers' })).toBeVisible();
  await expect(ftab('Followers')).toHaveAttribute('aria-selected', 'true');
  await expect(app(p).getByRole('heading', { name: 'People following you 0', exact: true })).toBeVisible();
  await expect(app(p).getByRole('button', { name: 'Friends settings' })).toHaveCount(0);
  expect((await ftab('Followers').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await p.reload();
  await expect(ftab('Followers')).toHaveAttribute('aria-selected', 'true');
  await ftab('Followers').focus();
  await p.keyboard.press('ArrowLeft');
  await expect(ftab('Following')).toHaveAttribute('aria-selected', 'true');
  await expect(ftab('Following')).toBeFocused();
  await expect(p).toHaveURL(/#friends$/);
  await expect(app(p).getByRole('heading', { level: 1, name: 'Following' })).toBeVisible();
  await expect(app(p).getByRole('searchbox', { name: 'Search by name or @handle' })).toBeVisible();
  await expect(app(p).getByRole('heading', { name: 'People you follow 0', exact: true })).toBeVisible();
  // Back goes to You, not through the tabs.
  await p.goBack();
  await expect(p).toHaveURL(/#you$/);
  await app(p).getByRole('button', { name: '0 following' }).click();
  await expect(p).toHaveURL(/#friends$/);
  // Friends settings are a row on Settings now.
  await p.goto('/#you');
  await app(p).getByRole('button', { name: 'Settings', exact: true }).click();
  await app(p)
    .getByRole('button', { name: /^Friends\b/ })
    .click();
  await expect(p.locator('#sheet').getByRole('heading', { name: 'Friends settings' })).toBeVisible();
  await p.keyboard.press('Escape');

  await p.goto('/#you');
  const tab = (n: string) => app(p).getByRole('tab', { name: n });
  await expect(tab('Progress')).toHaveAttribute('aria-selected', 'true');
  await tab('Progress').focus();
  await p.keyboard.press('ArrowRight');
  await expect(tab('History')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('History')).toBeFocused();
  await expect(p).toHaveURL(/#you\/history$/);
  await p.keyboard.press('Home');
  await expect(tab('Progress')).toHaveAttribute('aria-selected', 'true');
  await p.keyboard.press('End');
  await expect(tab('History')).toHaveAttribute('aria-selected', 'true');
  // A reload keeps History.
  await p.reload();
  await expect(tab('History')).toHaveAttribute('aria-selected', 'true');
  // The filter (14 Dec): Workouts keeps the workout.
  await app(p).getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Workouts' }).click();

  // The workout just finished, under This week, opens Exercise on its day (around midnight, that is yesterday).
  await expect(
    app(p)
      .getByRole('heading', { name: /^(This|Last) week · 1 workout/ })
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
    ['/#you/history', 'History'],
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

test('scrolled down, the tabs stay right under the You bar, as one block with no line between (13 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  for (const [who, size, dark, big] of [
    ['yousticka', { width: 390, height: 844 }, false, false],
    ['youstickb', { width: 390, height: 844 }, true, false],
    ['youstickc', { width: 1280, height: 800 }, false, false],
    ['youstickd', { width: 320, height: 640 }, false, true],
  ] as const) {
    const p = await open(browser, baseURL, `${who}@example.com`, { size, dark });
    await p.goto('/#you/history');
    const bar = app(p).locator('.topbar'),
      tabs = app(p).getByRole('tablist', { name: 'You' });
    await expect(tabs).toBeVisible();
    // Large text (as the biggest accessibility sizes): the bar grows, and the tabs still touch it. (The page's
    // security policy refuses a style tag, so the rule goes in through the style sheet.)
    if (big) await p.evaluate(() => document.styleSheets[0]?.insertRule('html{font-size:40px !important}'));
    // No line under the You bar (the tabs' own line is the one under the whole block).
    await expect(bar).toHaveCSS('border-bottom-width', '0px');
    await expect(tabs).toHaveCSS('border-bottom-width', '1px');
    // Long enough to scroll well past the tabs.
    await p.evaluate(() => {
      const pad = document.createElement('div');
      pad.style.height = '3000px';
      document.getElementById('you-panel')?.append(pad);
    });
    await p.evaluate(() => window.scrollTo(0, 1500));
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await p.evaluate(() => window.scrollY), `${who} scrolled`).toBeGreaterThan(1000);
    const b = await bar.boundingBox(),
      t = await tabs.boundingBox();
    if (!b || !t) throw new Error('not drawn');
    expect(b.y, who).toBe(0);
    // The large-text case really made the bar grow (so it tests something).
    if (big) expect(b.height, who).toBeGreaterThan(60);
    // Touching: the tabs start where the bar ends, so nothing shows between them.
    expect(Math.abs(t.y - (b.y + b.height)), who).toBeLessThan(0.5);
    // The same background as the bar, so they read as one.
    const bg = (e: Element) => getComputedStyle(e).backgroundColor;
    expect(await tabs.evaluate(bg), who).toBe(await bar.evaluate(bg));
    // Chosen by keyboard while stuck: no nudge, and the new view opens at its start, just under the tabs.
    await app(p).getByRole('tab', { name: 'History' }).focus();
    await p.keyboard.press('ArrowLeft');
    await expect(app(p).getByRole('tab', { name: 'Progress' })).toHaveAttribute('aria-selected', 'true');
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const t2 = await tabs.boundingBox(),
      panel = await app(p).locator('#you-panel').boundingBox();
    if (!t2 || !panel) throw new Error('not drawn');
    expect(Math.abs(t2.y - t.y), `${who} tabs still stuck`).toBeLessThan(0.5);
    expect(panel.y, `${who} panel under the tabs`).toBeGreaterThanOrEqual(t2.y + t2.height - 0.5);
    expect(panel.y, `${who} panel at its start`).toBeLessThan(t2.y + t2.height + 40);
    await expect(app(p).getByRole('tab', { name: 'Progress' })).toBeFocused();
    // Something brought into view (as the focus moving to it does) stops below the tabs, large text included.
    const last = app(p).locator('#you-panel > div').last();
    await last.evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const shown = await last.boundingBox(),
      t3 = await tabs.boundingBox();
    if (!shown || !t3) throw new Error('not drawn');
    expect(shown.y, `${who} brought into view below the tabs`).toBeGreaterThanOrEqual(t3.y + t3.height - 0.5);
    // Home's bar and its Today | Feed segments are one block the same way (layout D): the line is under the segments.
    await p.goto('/#today');
    await expect(app(p).getByRole('tab', { name: 'Today', selected: true })).toBeVisible();
    await expect(bar).toHaveCSS('border-bottom-width', '0px');
    await expect(app(p).locator('.segtabs')).toHaveCSS('border-bottom-width', '1px');
    await p.context().close();
  }
});
