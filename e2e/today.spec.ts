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

test('Today opens first, with the ring, what is next, and the day as one timeline', { tag: '@smoke' }, async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // A fresh visit (not straight after set-up), at a set time: Monday 12:15, when the reading block is on.
  const n = new Date();
  await page.clock.setFixedTime(new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 12, 15));
  await page.goto('/');
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  // The page is titled Today; under it, the hero leads with "Start here" on day one, and after that with the next
  // thing to do (or a line saying the day is clear).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today');
  // Day one: "Start here" leads, with what is on now under it (and that row marked in the schedule).
  const hero = page.locator('.todayhero');
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Start here');
  await expect(hero.locator('.next .over')).toHaveText('Now · 12:00–12:30');
  await expect(page.locator('ul.timeline li.row.next')).toContainText('Fixtureblock Reading');
  // Day one's ring counts the getting-started steps the card lists (L1 r1a #9).
  await expect(hero.getByRole('img', { name: /^0 of \d+ steps done$/ })).toBeVisible();
  // Any other day has the day's ring: it says what it shows, in words, and its key opens on tap.
  await page.locator('.dayb').nth(1).click();
  const ringBtn = page.getByRole('button', { name: /^\d+ of \d+ done on this day/ });
  await expect(ringBtn).toBeVisible();
  await ringBtn.click();
  for (const part of ['Plan', 'Exercise', 'Diet', 'Move'])
    await expect(page.locator('.ringkey').getByText(part)).toBeVisible();
  // Monday of this week: meals sit among the blocks, and waking up is a marker, not a tick.
  await page.locator('.dayb').first().click();
  const tl = page.locator('ul.timeline').first();
  const labels = await tl.locator('li .what').allInnerTexts();
  const at = (t: string) => labels.findIndex((x) => x.includes(t));
  expect(at('Wake up')).toBeGreaterThanOrEqual(0);
  // Meals are ideas now (Phase I): each row says which meal it is, and that it isn't logged yet.
  expect(at('Breakfast')).toBeGreaterThan(at('Wake up'));
  expect(at('Dinner')).toBeGreaterThan(at('Breakfast'));
  const wake = tl.locator('li.row', { hasText: 'Wake up' });
  await expect(wake.locator('.tick')).toHaveCount(0);
  await expect(wake.locator('button[aria-pressed]')).toHaveCount(0);
  // No "···" on a note: the whole row opens its menu.
  await expect(wake.locator('button.dots')).toHaveCount(0);
  await wake.locator('button.rowbtn').click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Wake up' })).toBeVisible();
  await page.keyboard.press('Escape');
  // Ticking a row adds one to the day's count (there is no second count in a sticky bar any more). Read from the week
  // strip, which says it for the chosen day: on day one the hero's ring counts the getting-started steps (L1 r1a #9).
  const count = async () =>
    Number(
      ((await page.locator('.daynav .dayb[aria-current="true"] .sr').textContent()) ?? '').match(
        /(\d+) of \d+ done/,
      )?.[1],
    );
  const before = await count();
  const row = tl.locator('li.row:not(.done) > button.rowbtn[aria-pressed]').first();
  const what = (await row.locator('.what').innerText()).trim();
  await row.click();
  await expect.poll(count).toBe(before + 1);
  await expect(page.locator('.todaybar')).toHaveCount(0);
  // Put it back for the other tests on this account: the row is still where it was.
  await tl.locator('li.row.done', { hasText: what }).locator('button.rowbtn').click();
  await expect.poll(count).toBe(before);
  await page.context().close();
});

// The owner's navigation (11 Dec), deliberately changed: You is the fifth tab (the initial its icon), not a layer behind
// an initial button; Settings is its top bar's gear.
test('the tabs are Today, Exercise, Study, Diet and You, with the initial as You’s icon and Settings behind its gear', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const names = await page.locator('#tabs button').allInnerTexts();
  expect(names.map((n) => n.replace(/\s+/g, ' ').trim())).toEqual(['Today', 'Exercise', 'Study', 'Diet', 'H You']);
  // The tabs share the bar evenly, however many there are.
  const widths = await page
    .locator('#tabs button')
    .evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().width)));
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  // The initial of the signed-in email is the You tab's icon; the tab is named You.
  const me = page.locator('#tabs').getByRole('button', { name: 'You', exact: true });
  await expect(me.locator('.avt')).toHaveText('H');
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const box = await me.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await me.focus();
  await page.keyboard.press('Enter');
  // A tab: the focus stays on the tab bar, which stays.
  await expect(me).toBeFocused();
  await expect(me).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'You', level: 1 })).toBeVisible();
  expect(page.url()).toMatch(/#you$/);
  // Settings is the gear, with a way back to You; Done gives the focus back to the gear.
  await page.locator('#app .topbar').getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.locator('#tabs')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.getByRole('heading', { name: 'You', level: 1 })).toBeVisible();
  await page.locator('#app .topbar').getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Settings', exact: true })).toBeFocused();
  // Each tab opens its screen, and old links still work: Home now opens Today.
  await page.click('#tabs button:has-text("Exercise")');
  expect(page.url()).toMatch(/#exercise$/);
  await page.click('#tabs button:has-text("Diet")');
  expect(page.url()).toMatch(/#diet$/);
  await page.click('#tabs button:has-text("Study")');
  expect(page.url()).toMatch(/#study$/);
  await expect(page.getByRole('region', { name: 'Study timer' })).toBeVisible();
  await page.goto('/#home');
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  // Phase L1: the old tab addresses open the renamed tabs, and Progress's opens You (a tab now).
  for (const [h, t] of [
    ['#gym', 'Exercise'],
    ['#train', 'Exercise'],
    ['#food', 'Diet'],
    ['#eat', 'Diet'],
  ] as const) {
    await page.goto(`/${h}`);
    await expect(page.locator('#tabs button[aria-current="page"]'), h).toHaveText(t);
  }
  await page.goto('/#progress');
  await expect(page.getByRole('heading', { name: 'You', level: 1 })).toBeVisible();
  await expect(page.locator('#tabs button[aria-current="page"]')).toContainText('You');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#you');
  await page.context().close();
});

// The owner's navigation (11 Dec), deliberately reversed: each tab's name is its visible title (Phase L1 had it for
// screen readers only), in a top bar with its shortcuts; the one line and the initial button went.
test('a visible title on each tab, in a top bar with no line and no initial; no date line', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  const head = page.locator('#app .topbar');
  for (const t of ['Today', 'Exercise', 'Study', 'Diet']) {
    await page.click(`#tabs button:has-text("${t}")`);
    const h1 = head.getByRole('heading', { level: 1, name: t });
    await expect(h1).toBeVisible();
    expect(await h1.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(20);
    await expect(head.locator('.ctx, .me, .over')).toHaveCount(0);
    // The week strip is on Today only.
    await expect(page.locator('.daynav')).toHaveCount(t === 'Today' ? 1 : 0);
  }
  await page.context().close();
});

test('ticks are round, a sensible size and never crossed out, and done rows stay where they are, dimmed', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  const tl = page.locator('ul.timeline').first();
  const order = () => tl.locator('li .what').allInnerTexts();
  const first = tl.locator('li.row:not(.done) > button.rowbtn[aria-pressed]').first();
  const what = (await first.locator('.what').innerText()).trim();
  const was = await order();
  await first.click();
  // It stays in its place in the day, ticked, its title dimmed; the focus stays on it; nothing folds away.
  const done = tl.locator('li.row.done', { hasText: what });
  await expect(done).toBeVisible();
  expect(await order()).toEqual(was);
  await expect(done.locator('button.rowbtn')).toBeFocused();
  await expect(done.locator('button.rowbtn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^(Show|Hide) done/ })).toHaveCount(0);
  const look = await done.evaluate((li) => {
    const tick = li.querySelector('.tick') as HTMLElement,
      w = li.querySelector('.what') as HTMLElement,
      cs = getComputedStyle(tick);
    return {
      w: tick.offsetWidth,
      h: tick.offsetHeight,
      radius: cs.borderRadius,
      on: tick.classList.contains('on'),
      strike: getComputedStyle(w).textDecorationLine,
    };
  });
  expect(look.w).toBeGreaterThanOrEqual(22);
  expect(look.w).toBeLessThanOrEqual(28);
  expect(look.h).toBe(look.w);
  expect(look.radius).toBe('50%');
  expect(look.on).toBe(true);
  expect(look.strike).toBe('none');
  // The title dims to ink-2 (it fades over 200ms, so wait for it).
  await expect
    .poll(() =>
      done.evaluate((li) => {
        const probe = document.createElement('i');
        probe.style.color = 'var(--ink2)';
        document.body.append(probe);
        const ink2 = getComputedStyle(probe).color;
        probe.remove();
        return getComputedStyle(li.querySelector('.what') as Element).color === ink2;
      }),
    )
    .toBe(true);
  await done.locator('button.rowbtn').click(); // put it back for the other tests on this account
  await expect(tl.locator('li.row', { hasText: what }).first()).not.toHaveClass(/\bdone\b/);
  expect(await order()).toEqual(was);
  await page.context().close();
});

test('the gym row opens Train in one tap, and "not training" is in its menu and undone in place', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  // On a Monday, which has a gym session in the test profile: a workout starts only on its own day (day.spec.ts).
  const n = new Date();
  await page.clock.setFixedTime(new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7), 10, 0));
  await page.reload();
  await page.click('#tabs button:has-text("Today")');
  const gym = page.locator('ul.timeline li.row.gym');
  await expect(gym.getByRole('button', { name: 'Training today' })).toHaveCount(0);
  // A chevron and no "···": pressing and holding the row opens its menu, and Today stays on screen.
  await expect(gym.locator('button.dots')).toHaveCount(0);
  await expect(gym.locator('button.rowbtn svg.ic')).toHaveCount(1);
  await gym.locator('button.rowbtn').hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Gym session' })).toBeVisible();
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Today');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toHaveCount(0);
  // The hold is over: from the keyboard, the row is a plain button again (Enter opens Train).
  await expect(gym.locator('button.rowbtn')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Exercise');
  await page.click('#tabs button:has-text("Today")');
  // A right click (the context-menu key does the same) opens it too.
  await gym.locator('button.rowbtn').click({ button: 'right' });
  await page.locator('#sheet').getByRole('button', { name: 'Not training today' }).click();
  await expect(page.locator('#sheet')).toBeHidden();
  // The row stays in the day, done, with its own Undo.
  await expect(gym).toHaveClass(/\bdone\b/);
  await expect(gym).toContainText('Not training today');
  await gym.getByRole('button', { name: 'Undo' }).click();
  await expect(gym).not.toHaveClass(/\bdone\b/);
  await gym.locator('button.rowbtn').click();
  await expect(page.locator('#tabs button[aria-current="page"]')).toHaveText('Exercise');
  // Exercise says "not training" too, behind its hero's "···" (Phase L1; a hold or a right click is not for everyone).
  await page.locator('#app .traincard').getByRole('button', { name: 'More for this workout' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Not training today' }).click();
  await expect(page.locator('#sheet')).toBeHidden();
  await expect(page.locator('#app')).toContainText(/Rest day/);
  await page.locator('#app .traincard').getByRole('button', { name: 'More for this workout' }).click();
  await expect(page.locator('#sheet').getByRole('button', { name: 'Not training today' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.click('#tabs button:has-text("Today")');
  await expect(gym).toHaveClass(/\bdone\b/);
  await expect(gym).toContainText('Not training today');
  await page.context().close();
});

test('Study always acts on today, even if Today was left on another day', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL);
  await page.click('#tabs button:has-text("Today")');
  // Exact: from 17:00 on a Sunday, Today's week card has a "Plan next week" button too.
  await page.getByRole('button', { name: 'Next week', exact: true }).click();
  await page.click('#tabs button:has-text("Study")');
  await page.click('#tabs button:has-text("Today")');
  await expect(page.locator('.daynav .dayb.tdy')).toHaveAttribute('aria-current', 'true');
  await page.context().close();
});
