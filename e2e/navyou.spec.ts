// The owner's navigation (11 Dec): five tabs with You last (the initial as its icon), a slim sticky top bar on every
// tab with the tab's name as its heading and one or two shortcuts, and You as a tab (Progress | Logbook). Old addresses
// still work, Back and Forward behave, the focus goes somewhere sensible, and it all fits at 320px with large text in
// dark. Made-up people and data only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureBackup } from './fixture.ts';
import { goTab, here } from './shell.ts';

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { w?: number; h?: number; dark?: boolean; still?: boolean; food?: 'mfp' | 'meals' } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: o.w ?? 390, height: o.h ?? 844 },
    colorScheme: o.dark ? 'dark' : 'light',
    reducedMotion: o.still ? 'reduce' : 'no-preference',
  });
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
    await page.fill('textarea[aria-label="Profile text"]', fixtureBackup(t, o.food));
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const tab = (p: Page, name: string) => p.locator('#tabs').getByRole('button', { name, exact: true });
const h1 = (p: Page, name: string) => p.getByRole('heading', { level: 1, name, exact: true });
const bar = (p: Page) => p.locator('#app .topbar');
const hash = (p: Page) => p.evaluate(() => location.hash);
const box = async (p: Page, sel: string) =>
  p.locator(sel).evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, h: r.height, w: r.width };
  });

test('three tabs (layout D), You last; a top bar on every tab with its name and each segment’s shortcuts', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  // Tick it's done (18 Dec): Nutrition's shortcuts, Shopping list and Meal ideas, are its own.
  const page = await open(browser, baseURL, 'navfive@example.com', { food: 'meals' });
  await expect(page.locator('#tabs button')).toHaveText(['Home', 'Health', 'Study', /You$/]);
  // The initial is the You tab's icon (hidden from screen readers: the tab says "You").
  await expect(tab(page, 'You').locator('.avt')).toHaveAttribute('aria-hidden', 'true');
  await expect(tab(page, 'You').locator('.avt')).toHaveText(/^\S$/);
  // No initial button at the top any more, and no one-line context.
  await expect(page.locator('#app .me, #app .pagehead, #app .ctx')).toHaveCount(0);
  const want: [string, string, string[]][] = [
    // Layout D: Friends moved from You to Feed; Today keeps Plan week.
    ['Today', 'Home', ['This day', 'Plan week']],
    ['Feed', 'Home', ['Friends']],
    ['Exercise', 'Health', ['Past workouts', 'Cardio plan']],
    ['Study', 'Study', ['Log time', 'Plans and exams']],
    ['Nutrition', 'Health', ['Shopping list', 'Meal ideas']],
    ['You', 'You', ['Settings']],
  ];
  for (const [name, title, labels] of want) {
    await goTab(page, name);
    await expect(here(page)).toContainText(name);
    // The bottom tab's name is the page's visible heading, in a bar about 52px tall at the top.
    // Today says its day (combined review, 14 Dec).
    await expect(bar(page).getByRole('heading', { level: 1 })).toHaveText(
      name === 'Today' ? /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/ : title,
    );
    await expect(name === 'Today' ? bar(page).getByRole('heading', { level: 1 }) : h1(page, title)).toBeVisible();
    const b = await box(page, '#app .topbar');
    expect(b.h, name).toBeGreaterThanOrEqual(50);
    expect(b.h, name).toBeLessThanOrEqual(54);
    const btns = bar(page).getByRole('button');
    // The segment's shortcuts, then the bell last on Home only (Today and Feed, 17 Dec).
    const all = name === 'Today' || name === 'Feed' ? [...labels, 'Notifications'] : [...labels];
    await expect(btns, name).toHaveCount(all.length);
    for (const [i, l] of all.entries()) {
      await expect(btns.nth(i)).toHaveAttribute('aria-label', l);
      const s = await btns.nth(i).boundingBox();
      expect(s?.width, l).toBeGreaterThanOrEqual(44);
      expect(s?.height, l).toBeGreaterThanOrEqual(44);
    }
  }
  // It stays at the top as the page scrolls.
  await goTab(page, 'Today');
  // As far as the day's page goes, up to 500px (how long Today is depends on the real date: PR 79's run was short).
  const to = await page.evaluate(() => Math.min(500, document.documentElement.scrollHeight - window.innerHeight));
  expect(to).toBeGreaterThan(150);
  await page.evaluate((y) => window.scrollTo(0, y), to);
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(to);
  expect((await box(page, '#app .topbar')).top).toBeCloseTo(0, 0);
  // Something brought into view (as the focus moving to it does) is not hidden under the bar.
  await page.locator('#yd-h').evaluate((e) => e.scrollIntoView());
  const under = (await box(page, '#app .topbar')).h,
    shown = await box(page, '#yd-h');
  expect(shown.top).toBeGreaterThanOrEqual(under);
  await page.context().close();
});

test('each shortcut opens the page or sheet the app already has, and Back comes to the tab', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'navbar@example.com', { food: 'meals' });
  const pages: [string, string, string, string][] = [
    ['Today', 'Plan week', 'Plan week', '#today'],
    ['Exercise', 'Past workouts', 'Past workouts', '#exercise'],
    ['Exercise', 'Cardio plan', 'Cardio plan', '#exercise'],
    ['Study', 'Plans and exams', 'Plans and exams', '#study'],
    ['Nutrition', 'Shopping list', 'Shopping list', '#diet'],
    ['Nutrition', 'Meal ideas', 'Meal ideas', '#diet'],
    ['You', 'Settings', 'Settings', '#you'],
    // (Friends, on You since 13 Dec, opens its handle sheet the first time: e2e/shortcuts.spec.ts.)
  ];
  for (const [t, l, title, back] of pages) {
    await goTab(page, t);
    await bar(page).getByRole('button', { name: l, exact: true }).click();
    await expect(page.locator('#app .navbar h1'), l).toHaveText(title);
    await page.evaluate(() => history.back());
    await expect(here(page)).toContainText(t);
    await expect.poll(() => hash(page), l).toBe(back);
    // The focus goes back to the shortcut that opened it.
    await expect(bar(page).getByRole('button', { name: l, exact: true }), l).toBeFocused();
  }
  // Study's Log time opens its sheet.
  await goTab(page, 'Study');
  await bar(page).getByRole('button', { name: 'Log time', exact: true }).click();
  await expect(page.locator('#sheet')).toBeVisible();
  await expect(bar(page).getByRole('button', { name: 'Log time', exact: true })).toHaveAttribute(
    'aria-haspopup',
    'dialog',
  );
  await page.context().close();
});

test('You is a tab: Progress | History, its rows, addresses, Back and Forward, and focus', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'navyou@example.com');
  await tab(page, 'You').click();
  await expect.poll(() => hash(page)).toBe('#you');
  await expect(page.locator('#app.v-you')).toBeVisible();
  // The tab bar stays: You is a tab, not a layer.
  await expect(page.locator('#tabs')).toBeVisible();
  // Switching tab leaves the focus on the tab bar.
  await expect(tab(page, 'You')).toBeFocused();
  const tabs = page.getByRole('tablist', { name: 'You' });
  const progress = tabs.getByRole('tab', { name: 'Progress' }),
    historyTab = tabs.getByRole('tab', { name: 'History' });
  await expect(progress).toHaveAttribute('aria-selected', 'true');
  await expect(historyTab).toHaveAttribute('aria-selected', 'false');
  // The Logbook went (14 Dec).
  await expect(tabs.getByRole('tab')).toHaveCount(2);
  const panel = page.getByRole('tabpanel');
  await expect(panel).toHaveAttribute('aria-labelledby', (await progress.getAttribute('id')) ?? 'x');
  await expect(panel.getByText('Last 12 weeks')).toBeVisible();
  await expect(panel.getByRole('img', { name: /^Days done over the last 12 weeks/ })).toBeVisible();
  await expect(panel.locator('.heat .hd')).toHaveCount(84);
  for (const x of ['Workouts', 'Study', 'Protein'])
    await expect(panel.locator('dl.figs dt', { hasText: x })).toHaveCount(1);
  // Goals left You's rows on 14 Dec (each area's page says how long it runs).
  for (const x of ['Week review', 'Trends', 'Body'])
    await expect(panel.getByRole('button', { name: new RegExp(`^${x}`) })).toBeVisible();
  // No social counts until Social exists.
  await expect(page.locator('#app')).not.toContainText(/followers?|following/i);

  // Arrow keys move between the tabs (Progress | History since 14 Dec), and choosing one names it in the address
  // (replaced, not pushed).
  await progress.focus();
  await page.keyboard.press('ArrowRight');
  await expect(historyTab).toBeFocused();
  await expect(historyTab).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => hash(page)).toBe('#you/history');
  await page.reload();
  await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Progress' }).click();
  await expect.poll(() => hash(page)).toBe('#you');

  // A row opens its page; Back comes to You with the focus on the row.
  await page.getByRole('button', { name: /^Week review/ }).click();
  await expect(h1(page, 'Week review')).toBeVisible();
  await expect.poll(() => hash(page)).toBe('#you/week');
  await expect(page.locator('#tabs')).toHaveCount(0);
  await page.evaluate(() => history.back());
  await expect(page.locator('#app.v-you')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Week review/ })).toBeFocused();
  // Forward goes to it again, and its chevron back.
  await page.evaluate(() => history.forward());
  await expect(h1(page, 'Week review')).toBeVisible();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.locator('#app.v-you')).toBeVisible();
  await page.getByRole('button', { name: /^Body/ }).click();
  await expect(h1(page, 'Body log')).toBeVisible();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.locator('#app.v-you')).toBeVisible();

  // Settings from the gear: its back button (no Done since 15 Dec) and Escape come back to You, with the focus on
  // the gear.
  await bar(page).getByRole('button', { name: 'Settings' }).click();
  await expect(h1(page, 'Settings')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Done' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.locator('#app.v-you')).toBeVisible();
  await expect(bar(page).getByRole('button', { name: 'Settings' })).toBeFocused();

  // Every old address still opens You.
  for (const [old, now, seg] of [
    ['#progress', '#you', 'Progress'],
    ['#more/you', '#you', 'Progress'],
    // The Logbook went (14 Dec): its addresses open Progress; Activity's opens History.
    ['#progress/logbook', '#you', 'Progress'],
    ['#more/logbook', '#you', 'Progress'],
    ['#you/logbook', '#you', 'Progress'],
    ['#you/activity', '#you/history', 'History'],
  ] as const) {
    await page.goto(`/${old}`);
    await expect(page.locator('#app.v-you'), old).toBeVisible();
    await expect(page.getByRole('tab', { name: seg }), old).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => hash(page), old).toBe(now);
  }
  // A You page opened from a link goes up to the You tab. (A second "up" within 400ms is taken for a double tap.)
  await page.waitForTimeout(450);
  await page.goto('/#progress/trends');
  await expect(h1(page, 'Trends')).toBeVisible();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.locator('#app.v-you')).toBeVisible();
  // On the view last open in this visit (History, from #you/activity above).
  await expect.poll(() => hash(page)).toBe('#you/history');
  await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  // So does the Settings hub opened from a link.
  await page.waitForTimeout(450);
  await page.goto('/#more');
  await expect(h1(page, 'Settings')).toBeVisible();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.locator('#app.v-you')).toBeVisible();
  await page.context().close();
});

test('at 320px with large text in dark: every tab fits, targets are 44px, and the switch keeps still', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'navnarrow@example.com', { w: 320, h: 640, dark: true, still: true });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '125%';
  });
  for (const [name, title] of [
    ['Today', 'Home'],
    ['Feed', 'Home'],
    ['Exercise', 'Health'],
    ['Study', 'Study'],
    ['Nutrition', 'Health'],
    ['You', 'You'],
  ] as const) {
    await goTab(page, name);
    await expect(
      name === 'Today'
        ? page.getByRole('heading', { level: 1, name: /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/ })
        : h1(page, title),
    ).toBeVisible();
    // The segments fit too, each a 44px target.
    for (const b of await page.locator('#app .segtabs [role="tab"]').all()) {
      const s = await b.boundingBox();
      expect(s?.height, name).toBeGreaterThanOrEqual(44);
      expect((s?.x ?? 0) + (s?.width ?? 0), name).toBeLessThanOrEqual(320.5);
    }
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, name).toBeLessThanOrEqual(0);
    for (const b of await page.locator('#tabs button').all()) {
      const s = await b.boundingBox();
      expect(s?.height, name).toBeGreaterThanOrEqual(44);
    }
    const t = await bar(page).boundingBox();
    expect(t?.width, name).toBeLessThanOrEqual(320);
  }
  // The open tab's initial is filled with the accent.
  const avt = tab(page, 'You').locator('.avt');
  const [bg, accent] = await avt.evaluate((e) => {
    const i = document.createElement('i');
    i.style.color = 'var(--accent)';
    document.body.append(i);
    const a = getComputedStyle(i).color;
    i.remove();
    return [getComputedStyle(e).backgroundColor, a];
  });
  expect(bg).toBe(accent);
  // The two tabs (Progress | History since 14 Dec) are 44px or more (an underline marks the open one: nothing slides).
  for (const t of await page.getByRole('tab').all()) expect((await t.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole('tab')).toHaveCount(2);
  // The grid fits its card.
  const grid = await box(page, '.heat');
  expect(grid.w).toBeLessThanOrEqual(320 - 2 * 16);
  await page.context().close();
});
