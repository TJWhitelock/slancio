// Phase J on a phone: the Advent calendar opens by date (today's door, a missed one; never one still to come), each
// door is a short game with no way to fail (Play again at once) and then its reward, an opened door stays opened after
// a reload, festive mode off hides Today's card, and the Logbook (from You) shows the stamps, Advent's included.
// A door's game and reward have their own history entry: Back (the phone's, the chevron, "Back to the calendar") goes
// to the doors, with the focus on the door played (J-int r1a #1, #2). The date is fixed in December, London time.
// Made-up accounts only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { toTab } from './shell.ts';
import { doorContent } from '../src/app/lib/seasons.ts';

/** 9 December 2026, midday in London: door 9 (Hunt, a stamp) is today's; doors 1 to 8 were missed; 10 is to come. */
const DEC9 = new Date('2026-12-09T12:00:00Z');

async function open(browser: Browser, baseURL: string, user: string, reduced = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(DEC9);
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
    await page.click('text=Import and start');
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}

const stampOf = (n: number): string => {
  const r = doorContent(n, 2026).reward;
  if (r.kind !== 'stamp') throw new Error(`door ${n} is not a stamp`);
  return `${r.label} stamp`;
};

/** Looks in every hiding place, in turn, until the round is over. */
async function huntAll(page: Page): Promise<void> {
  const spots = page.getByRole('group', { name: 'Hiding places' }).getByRole('button');
  await expect(spots).toHaveCount(20);
  for (let i = 0; i < 20; i++) {
    if (await page.getByText('All found!').isVisible()) break;
    await spots.nth(i).tap();
  }
  await expect(page.getByText('All found!')).toBeVisible();
}

/** Today's Advent card, inside the notices row (combined review, 14 Dec): the row opened first if it is closed. */
/** The Advent door's notice, in the bell (owner, 16 Dec: it left Today's notices for the bell, on every tab). */
async function adventCard(page: Page, n: number) {
  await page
    .locator('#app .topbar')
    .getByRole('button', { name: /^Notifications/ })
    .tap();
  await expect(page.locator('#app .navbar h1')).toHaveText('Notifications');
  return page.locator('.ntlist').getByRole('button', { name: new RegExp(`^Advent · door ${n} is ready`) });
}

/** Settings, from You: the You tab, and Settings is the gear in its top bar (the owner's navigation, 11 Dec). */
async function toSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'You', exact: true }).tap();
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
}

test('today’s door: a game played to its end (and again), its reward, and the door stays opened', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'advent@example.com');
  const card = await adventCard(page, 9);
  await expect(card).toBeVisible();
  await card.tap();
  await expect(page.getByRole('heading', { level: 1, name: 'Advent calendar' })).toBeVisible();
  // Doors open by date: today's and the missed ones are ready, one still to come is not.
  await expect(page.getByRole('button', { name: 'Door 1, ready' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Door 10, opens on 10 December' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Door 25, opens on 25 December' })).toBeDisabled();

  await page.getByRole('button', { name: 'Door 9, ready' }).tap();
  await expect(page.getByRole('heading', { name: 'Door 9 · Hunt' })).toBeFocused();
  // No clock unless asked for (reduced motion is off here, so the switch starts off). It says switching restarts.
  const calm = page.getByRole('switch', { name: 'Play without a clock' });
  await expect(calm).toHaveAttribute('aria-checked', 'false');
  await expect(calm).toHaveAccessibleDescription('Switching starts a new round');
  await huntAll(page);
  // The round's end takes the focus (the cell tapped has gone with the board).
  await expect(page.getByRole('heading', { name: 'All found!' })).toBeFocused();
  // No fail screen and no lives: Play again deals a new round at once.
  await page.getByRole('button', { name: 'Play again' }).tap();
  await expect(page.getByText('0 of 5 presents found')).toBeVisible();
  await huntAll(page);
  await page.getByRole('button', { name: 'Open door 9' }).tap();
  await expect(page.getByText(stampOf(9))).toBeVisible();
  // The Logbook went (14 Dec): nothing points to it.
  await expect(page.getByText(/Logbook/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to the calendar' }).tap();
  // Back at the doors, the focus is on the door played; its name says what is behind it.
  await expect(page.getByRole('button', { name: `Door 9, opened: ${stampOf(9)}` })).toBeFocused();

  // Kept: after a reload the door is still opened, and Today's card has gone (today's door is open).
  await page.reload();
  await expect(page.getByRole('button', { name: 'Door 9, opened' })).toBeVisible();
  // Opened from the bell: Back goes to Notifications, where the notice has gone (today's door is open).
  await page.getByRole('button', { name: 'Back to Notifications' }).tap();
  await expect(page.locator('#app .navbar h1')).toHaveText('Notifications');
  await expect(page.getByRole('button', { name: /^Advent · door/ })).toHaveCount(0);
  await expect(page).toHaveURL(/#friends\/notifications$/);
  await page.getByRole('button', { name: 'Back to Today' }).tap();
  await expect(page.locator('#tabs')).toBeVisible();

  // A missed door still opens: door 1 is Catch. A tap on the board moves the basket to that lane.
  await page.goto('/#today/advent');
  await page.getByRole('button', { name: 'Door 1, ready' }).tap();
  await expect(page.getByRole('heading', { name: 'Door 1 · Catch' })).toBeVisible();
  const board = page.getByRole('slider', { name: 'Basket' });
  // Nothing scrolls while playing at 390×844 (a drag on the board must never move the page).
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
  await expect(board).toHaveAttribute('aria-valuenow', '3');
  await board.tap({ position: { x: 8, y: 40 } });
  await expect(board).toHaveAttribute('aria-valuenow', '1');
  await page.getByRole('button', { name: 'Right' }).tap();
  await expect(board).toHaveAttribute('aria-valuenow', '2');
  // Without a clock it is turn-based: Wait drops things a row at a time until the round ends.
  await page.getByRole('switch', { name: 'Play without a clock' }).tap();
  await expect(page.getByText(/^10 to go/)).toBeVisible();
  for (let i = 0; i < 60 && !(await page.getByRole('button', { name: 'Open door 1' }).isVisible()); i++)
    await page.getByRole('button', { name: 'Wait' }).tap();
  await page.getByRole('button', { name: 'Open door 1' }).tap();
  await expect(page.getByText(stampOf(1))).toBeVisible();
  await page.getByRole('button', { name: 'Back to the calendar' }).tap();
  await expect(page.getByRole('button', { name: 'Door 1, opened' })).toBeVisible();
  await page.context().close();
});

test('Pairs turns a card at a tap; reduced motion starts without a clock; the calendar fits 320px', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'adventpairs@example.com', true);
  await page.goto('/#today/advent');
  await page.getByRole('button', { name: 'Door 2, ready' }).tap();
  await expect(page.getByRole('heading', { name: 'Door 2 · Pairs' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Play without a clock' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('0 of 6 pairs')).toBeVisible();
  const first = page.getByRole('group', { name: 'Cards' }).getByRole('button').first();
  await expect(first).toHaveAccessibleName('Card 1, face down');
  await first.tap();
  await expect(first).not.toHaveAccessibleName('Card 1, face down');
  // Every card is a 44px target or more.
  for (const b of await page.getByRole('group', { name: 'Cards' }).getByRole('button').all()) {
    const box = await b.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  // Skipping the game is fine: the reward never depends on it. Door 2 is a festive meal idea.
  await page.getByRole('button', { name: 'Skip the game' }).tap();
  await expect(page.getByText('A festive meal idea')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the calendar' }).tap();
  // At 320px the 25 doors still fit, each 44px or more, with nothing off the side.
  await page.setViewportSize({ width: 320, height: 640 });
  for (const n of [1, 5, 25]) {
    const box = await page.getByRole('button', { name: new RegExp(`^Door ${n},`) }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // Catch at 320×640: the score and Skip are in view without scrolling.
  await page.getByRole('button', { name: /^Door 1,/ }).tap();
  await expect(page.getByRole('heading', { name: 'Door 1 · Catch' })).toBeVisible();
  await expect(page.locator('.gstat')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Skip the game' })).toBeInViewport({ ratio: 1 });
  await page.context().close();
});

test('Back from a game or a reward goes to the doors, with the focus on the door played', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'adventback@example.com');
  await (await adventCard(page, 9)).tap();
  await expect(page).toHaveURL(/#today\/advent$/);
  // A door's game has its own address; one way back, the same as the phone's.
  await page.getByRole('button', { name: 'Door 3, ready' }).tap();
  await expect(page).toHaveURL(/#today\/advent\/3$/);
  await expect(page.getByRole('heading', { name: 'Door 3 · Hunt' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Back to Advent calendar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'All doors' })).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/#today\/advent$/);
  await expect(page.getByRole('button', { name: 'Door 3, ready' })).toBeFocused();

  // From the reward: the phone's Back and the chevron both go to the doors.
  await page.getByRole('button', { name: 'Door 3, ready' }).tap();
  await page.getByRole('button', { name: 'Skip the game' }).tap();
  await expect(page.getByRole('heading', { name: 'Door 3', exact: true })).toBeFocused();
  await page.goBack();
  const opened = page.getByRole('button', { name: /^Door 3, opened: / });
  await expect(opened).toBeFocused();
  await opened.tap();
  await page.getByRole('button', { name: 'Skip the game' }).tap();
  await page.getByRole('button', { name: 'Back to Advent calendar' }).tap();
  await expect(opened).toBeFocused();

  // An opened door played again: the Hunt's hint is said in words, and the way on is "See door 3".
  await opened.tap();
  const spots = page.getByRole('group', { name: 'Hiding places' }).getByRole('button');
  let hinted = false;
  for (let i = 0; i < 20 && !(await page.getByText('All found!').isVisible()); i++) {
    await spots.nth(i).tap();
    if (await page.getByText('All found!').isVisible()) break;
    if ((await page.locator('.gcell.hint').count()) > 0) {
      hinted = true;
      await expect(page.locator('.gstat')).toContainText(/Try row [1-5]/);
    } else await expect(page.locator('.gstat')).not.toContainText('Try row');
  }
  expect(hinted).toBe(true);
  await page.getByRole('button', { name: 'See door 3' }).tap();

  // A reload keeps the door on screen; Back still goes to the doors, then to Today.
  await page.getByRole('button', { name: 'Back to the calendar' }).tap();
  await page.getByRole('button', { name: 'Door 5, ready' }).tap();
  await expect(page).toHaveURL(/#today\/advent\/5$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Door 5 · Pairs' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Door 5, ready' })).toBeVisible();
  // The calendar was opened from the bell: Notifications, then Today.
  await page.goBack();
  await expect(page.locator('#app .navbar h1')).toHaveText('Notifications');
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Today', selected: true })).toBeVisible();
  await page.context().close();
});

test('Festive mode off hides the bell’s Advent notice and You’s Advent row; on again, the stamp is still behind its door', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'adventoff@example.com');
  await (await adventCard(page, 9)).tap();
  await page.getByRole('button', { name: 'Door 9, ready' }).tap();
  await page.getByRole('button', { name: 'Skip the game' }).tap();
  await expect(page.getByText(stampOf(9))).toBeVisible();

  // Tomorrow's card would be back, but festive mode off hides it (and the calendar). Its switch is in Appearance.
  await page.getByRole('button', { name: 'Back to the calendar' }).tap();
  // The calendar was opened from the bell: Back goes to Notifications, then to Today. Each Back waits for the browser
  // to have moved (the address changes then): the app ignores a Back tapped before that, as a double tap (PR 77 CI).
  await expect(page).toHaveURL(/#today\/advent$/);
  await page.getByRole('button', { name: 'Back to Notifications' }).tap();
  await expect(page).toHaveURL(/#friends\/notifications$/);
  await page.getByRole('button', { name: 'Back to Today' }).tap();
  // TEMPORARY diagnostic for PR 77 CI (to be removed before merge).
  await page.waitForTimeout(1500);
  console.log(
    'DIAG',
    JSON.stringify(
      await page.evaluate(() => ({
        href: location.href,
        len: history.length,
        state: history.state,
        app: document.querySelector('#app')?.className,
        h1: document.querySelector('h1')?.textContent,
        tabs: !!document.querySelector('#tabs'),
        body: document.body.innerText.slice(0, 300),
      })),
    ),
  );
  await expect(page.locator('#tabs')).toBeVisible();
  await toSettings(page);
  await expect(page.getByText('Seasonal fun')).toHaveCount(0);
  await page.getByRole('button', { name: /^Appearance/ }).tap();
  const sw = page.getByRole('switch', { name: 'Festive mode' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.tap();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  await page.reload();
  await toTab(page, 'Today');
  await expect(page.getByRole('tab', { name: 'Today', selected: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Advent · door/ })).toHaveCount(0);
  await page
    .locator('#app .topbar')
    .getByRole('button', { name: /^Notifications/ })
    .tap();
  await expect(page.locator('#app .navbar h1')).toHaveText('Notifications');
  await expect(page.getByRole('button', { name: /^Advent · door/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to Today' }).tap();

  // With it off, You's Progress has no Advent row.
  await page.getByRole('button', { name: 'You', exact: true }).tap();
  await expect(page.getByRole('button', { name: /^Advent calendar/ })).toHaveCount(0);

  // Back on: You's Advent row, and the stamp earned is still behind door 9. (Settings is You's gear.)
  await page.getByRole('button', { name: 'Settings', exact: true }).tap();
  await page.getByRole('button', { name: /^Appearance/ }).tap();
  const on = page.getByRole('switch', { name: 'Festive mode' });
  await expect(on).toHaveAttribute('aria-checked', 'false');
  await on.tap();
  // Saved before leaving (a slower phone, or the CI runner, can be a moment behind the tap).
  await expect(on).toHaveAttribute('aria-checked', 'true');
  // Straight to You by its address (the Back buttons are nav.spec's; on the CI runner the second Back could land
  // before Settings had come back).
  await page.goto('/#you');
  await expect(page.locator('#app.v-you')).toBeVisible();
  await page.getByRole('button', { name: /^Advent calendar/ }).tap();
  await expect(page.getByRole('button', { name: `Door 9, opened: ${stampOf(9)}` })).toBeVisible();
  await toTab(page, 'Today');
  await expect(await adventCard(page, 10)).toBeVisible();
  await page.context().close();
});

test('door 24 is a reindeer stamp; festive mode is pine, with hats and the countdown, under the real CSP', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'adventgold@example.com');
  const blocked: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to load/i.test(m.text())) blocked.push(m.text());
  });
  const pics = new Map<string, number>();
  page.on('response', (r) => {
    if (/\.svg(\?|$)/.test(r.url())) pics.set(r.url().split('/').pop() ?? '', r.status());
  });
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  // On by default in December: the attribute, Sage's pine buttons, the page pattern and the countdown.
  await expect(page.locator('html')).toHaveAttribute('data-season', 'festive');
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
  );
  expect(accent.toLowerCase()).toBe('#2f6b4f');
  await expect(page.getByText('16 days to Christmas')).toBeVisible();
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
  expect(bg).toMatch(/snow-light.*\.svg/);
  // The hat on You's picture (the tab bar's).
  const hat = await page.evaluate(
    () => getComputedStyle(document.querySelector('#tabs .avt') as Element, '::after').backgroundImage,
  );
  expect(hat).toMatch(/hat.*\.svg/);
  await expect
    .poll(() => [...pics.entries()].filter(([n]) => /snow-light|hat/.test(n)).every(([, s]) => s === 200))
    .toBe(true);
  // Door 24: a stamp of its own (the festive colour went into the mode).
  await page.clock.setFixedTime(new Date('2026-12-24T12:00:00Z'));
  await page.goto('/#today/advent');
  await page.getByRole('button', { name: 'Door 24, ready' }).tap();
  await page.getByRole('button', { name: 'Skip the game' }).tap();
  await expect(page.getByText('Reindeer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use it now' })).toHaveCount(0);
  // Appearance: no Festive colour; the switch says until when.
  await page.getByRole('button', { name: 'Back to the calendar' }).tap();
  await expect(page).toHaveURL(/#today\/advent$/);
  await page.getByRole('button', { name: 'Back to Today' }).tap();
  // The app moves to the new day on a reload (the clock was moved, the page was not).
  await page.reload();
  await expect(page.getByText('Christmas Eve', { exact: true })).toBeVisible();
  await toSettings(page);
  await page.getByRole('button', { name: /^Appearance/ }).tap();
  await expect(page.getByRole('radio', { name: 'Festive' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Festive mode' })).toHaveAccessibleDescription('Until 31 Dec');
  // 1 January: gone by itself, no switch, Berry again.
  await page.clock.setFixedTime(new Date('2027-01-01T12:00:00Z'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-season', 'festive');
  await expect(page.getByRole('switch', { name: 'Festive mode' })).toHaveCount(0);
  expect(blocked).toEqual([]);
  await page.context().close();
});

test('a door that can’t be played shows the doors, and the first Back leaves the calendar (J-int r2 nit 1)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'adventlink@example.com');
  // A door still to come, from an address: the doors show, and the address and the way back say so.
  await page.goto('/#today/advent/20');
  await expect(page.getByRole('button', { name: 'Door 20, opens on 20 December' })).toBeDisabled();
  await expect(page).toHaveURL(/#today\/advent$/);
  await page.getByRole('button', { name: 'Back to Today' }).tap();
  await expect(page.getByRole('tab', { name: 'Today', selected: true })).toBeVisible();
  // A door opened in December and reloaded in January: the phone's first Back leaves the calendar.
  await page.goto('/#today/advent');
  await page.getByRole('button', { name: 'Door 3, ready' }).tap();
  await expect(page).toHaveURL(/#today\/advent\/3$/);
  await page.clock.setFixedTime(new Date('2027-01-02T12:00:00Z'));
  await page.reload();
  await expect(page.getByText('The calendar opens on 1 December.')).toBeVisible();
  await expect(page).toHaveURL(/#today\/advent$/);
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Today', selected: true })).toBeVisible();
  await page.context().close();
});

test('a round’s end: its heading isn’t a status, the result is still said, and Play again starts the new board (J-int r2 nit 3)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'adventsay@example.com');
  await page.goto('/#today/advent');
  await page.getByRole('button', { name: 'Door 3, ready' }).tap();
  await expect(page.getByRole('heading', { name: 'Door 3 · Hunt' })).toBeFocused();
  // The game's live region, marked so the test can tell the end is said by the same one.
  const live = page.locator('.game [aria-live="polite"]');
  await expect(live).toHaveCount(1);
  await live.evaluate((e) => {
    e.setAttribute('data-mark', 'same');
  });
  await huntAll(page);
  const head = page.getByRole('heading', { name: 'All found!' });
  await expect(head).toBeFocused();
  // Focus reads the heading; it is not inside a status (which would say it all again).
  expect(await head.evaluate((e) => !!e.closest('[role="status"], [aria-live]'))).toBe(false);
  await expect(page.locator('.gresult [role="status"]')).toHaveCount(0);
  // The result's line is said by the live region that spoke during the game.
  await expect(page.locator('.game [aria-live="polite"][data-mark="same"]')).toContainText('You found all 5');
  // Play again: the focus goes to the start of the new round, its first hiding place.
  await page.getByRole('button', { name: 'Play again' }).tap();
  await expect(page.getByText('0 of 5 presents found')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Hiding places' }).getByRole('button').first()).toBeFocused();
  // Catch (door 1), without a clock: Play again puts the focus on the basket.
  await page.getByRole('button', { name: 'Skip the game' }).tap();
  await page.getByRole('button', { name: 'Back to the calendar' }).tap();
  await page.getByRole('button', { name: 'Door 1, ready' }).tap();
  await page.getByRole('switch', { name: 'Play without a clock' }).tap();
  for (let i = 0; i < 60 && !(await page.getByRole('button', { name: 'Play again' }).isVisible()); i++)
    await page.getByRole('button', { name: 'Wait' }).tap();
  await page.getByRole('button', { name: 'Play again' }).tap();
  await expect(page.getByRole('slider', { name: /^Basket/ })).toBeFocused();
  await page.context().close();
});
