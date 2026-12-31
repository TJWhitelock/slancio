// "My physio's exercises" end to end (owner, 21 Dec, simplified; approved mockups 1 to 3): an entry typed and one from
// the library, each read back above Save; a tick for each go; the entry's sheet with "Make a habit for this"; the
// timer for a hold (get ready, the countdown, Left side then Right side, Pause and Carry on, logged at the end); the
// gym-session entry in workout mode; still there after a reload; removed with Undo. Then the list at 320px in dark
// with large text. Every control at least 44px. Made-up people only.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { said, toTab, toWorkout } from './shell.ts';

/** Every control on show is at least 44px tall and wide (the agreed rule), counting a hit area drawn wider. */
async function big(where: Locator): Promise<void> {
  for (const b of await where.locator('button:visible, [role="switch"]:visible').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    // The hit area the button's ::after adds above and below, as drawn (L1 review: read, not assumed from the class).
    const pad = await b.evaluate((e) => {
      const a = getComputedStyle(e, '::after');
      return a.content !== 'none' && a.display !== 'none' && a.position === 'absolute'
        ? Math.max(0, -(Number.parseFloat(a.top) || 0) - (Number.parseFloat(a.bottom) || 0))
        : 0;
    });
    const name = (await b.getAttribute('aria-label')) ?? (await b.innerText());
    expect.soft(Math.round(r.height + pad), `${name} height`).toBeGreaterThanOrEqual(44);
    expect.soft(Math.round(r.width), `${name} width`).toBeGreaterThanOrEqual(44);
  }
}
async function open(browser: Browser, baseURL: string, user: string, text: string, w = 390, h = 844): Promise<Page> {
  // Reduced motion: the ring's one-second sweep is drawn at once, so a picture shows the time it says.
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  // The test account's plan (and any day docs) straight to the test server, as the other specs do.
  await seed(page, text);
  // The hold timer runs the clock on by several minutes, so a run started just before midnight would log its go on the
  // next day (failed on CI at 23:53). Start half an hour earlier then; never ahead of the server's own time.
  const now = new Date();
  const late = now.getHours() === 23 && now.getMinutes() >= 40;
  await page.clock.install({ time: late ? new Date(now.getTime() - 30 * 60_000) : now });
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const shot = (p: Page | Locator, name: string) => p.screenshot({ path: `test-results/physio-${name}.png` });
/** Lets a message go before a picture. */
const settle = (page: Page): Promise<void> => page.clock.runFor(6000);
/** Stops the phone's clock (a minute on), so the timer moves only as the test runs it. */
const stopClock = (page: Page): Promise<void> => page.clock.pauseAt(new Date(Date.now() + 60_000));
/** The page goes out of view (the phone locked) or comes back, as the phone says it. */
const seen = (page: Page, v: 'hidden' | 'visible'): Promise<void> =>
  page.evaluate((x) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x });
    document.dispatchEvent(new Event('visibilitychange'));
  }, v);
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('add, tick, the entry’s sheet, the hold timer, workout mode, a reload and Undo', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'physiolist@example.com', fixturePlan()),
    sheet = page.locator('#sheet'),
    list = page.locator('#app section[aria-labelledby="px-h"]');
  await toTab(page, 'Exercise');
  // None yet: the heading and its add row only.
  await expect(list.getByRole('heading', { name: 'My physio’s exercises' })).toBeVisible();
  await expect(list.locator('li')).toHaveCount(0);

  // A typed one, timed (mockup 2, right).
  await list.getByRole('button', { name: 'Add an exercise' }).tap();
  await expect(sheet.getByRole('heading', { name: 'Add an exercise' })).toBeVisible();
  await sheet.getByRole('radio', { name: 'Type a name' }).tap();
  await sheet.getByLabel('Name').fill('Single-leg stand');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('Choose what it’s counted in');
  await sheet.getByRole('radio', { name: 'Seconds', exact: true }).tap();
  // Nothing filled in to start with (31 Dec): Save asks for the sets, then the seconds.
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('Choose the sets');
  await sheet.getByRole('button', { name: 'Sets Choose' }).tap();
  await sheet.getByRole('radio', { name: '3', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('Enter the seconds');
  await sheet.getByLabel('Seconds', { exact: true }).fill('30');
  await sheet.getByRole('switch', { name: 'Each side' }).tap();
  // How often and its number start unset too (31 Dec): Save asks for each.
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('Choose how often');
  await sheet.getByRole('radiogroup', { name: 'How often' }).getByRole('radio', { name: 'Times a day' }).tap();
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('Choose the times a day');
  await sheet.getByRole('button', { name: 'Times a day Choose' }).tap();
  await sheet.getByRole('radio', { name: '2', exact: true }).tap();
  await sheet.getByLabel('Note (optional)').fill('Eyes open, beside the kitchen worktop.');
  const read = sheet.locator('.pxread');
  await expect(read).toHaveText('Single-leg stand: 3 × 30 seconds each side, twice a day.');
  // Read back above Save.
  const save = sheet.getByRole('button', { name: 'Save', exact: true });
  expect((await read.boundingBox())?.y ?? 0).toBeLessThan((await save.boundingBox())?.y ?? 0);
  await big(sheet);
  await settle(page);
  await shot(sheet, 'add-typed');
  await save.tap();
  await expect(said(page)).toContainText('Added');

  // One from the library, with gym sessions (mockup 2, left).
  await list.getByRole('button', { name: 'Add an exercise' }).tap();
  await sheet.getByRole('button', { name: /^Exercise/ }).tap();
  await sheet.getByLabel('Search').fill('calf');
  await sheet.getByRole('radio', { name: 'Standing calf raise' }).tap();
  await expect(sheet.getByText('Your physio may teach this differently. Go with their version.')).toBeVisible();
  await sheet.getByRole('radiogroup', { name: 'Counted in' }).getByRole('radio', { name: 'Reps' }).tap();
  await sheet.getByRole('button', { name: 'Sets Choose' }).tap();
  await sheet.getByRole('radio', { name: '3', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Reps Choose' }).tap();
  await sheet.getByRole('radio', { name: '15', exact: true }).tap();
  await sheet.getByRole('switch', { name: 'Each side' }).tap();
  await sheet.getByRole('radio', { name: 'With gym' }).tap();
  await expect(read).toHaveText('Standing calf raise: 3 × 15 each side, with gym sessions.');
  await settle(page);
  await shot(sheet, 'add-library');
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet).toHaveCount(0);

  // The list (mockup 1): two ticks for twice a day, "In workouts" for the gym one; a tick for one go.
  await expect(list.locator('li')).toHaveCount(2);
  await expect(list).toContainText('3 × 30 s each side · twice a day');
  await expect(list).toContainText('3 × 15 each side · with gym sessions');
  await expect(list).toContainText('In workouts');
  const go1 = list.getByRole('button', { name: 'Single-leg stand, go 1 of 2' }),
    go2 = list.getByRole('button', { name: 'Single-leg stand, go 2 of 2' });
  await go1.tap();
  await expect(go1).toHaveAttribute('aria-pressed', 'true');
  await expect(go2).toHaveAttribute('aria-pressed', 'false');
  await big(list);
  await list.scrollIntoViewIfNeeded();
  await settle(page);
  await shot(page, 'list');

  // The entry's sheet: the instruction read back, the note, and its rows; "Make a habit for this" fills the name.
  await list.getByRole('button', { name: /^Single-leg stand 3 × 30 s/ }).tap();
  await expect(sheet.locator('.pxread')).toHaveText('Single-leg stand: 3 × 30 seconds each side, twice a day.');
  await expect(sheet).toContainText('Your note: “Eyes open, beside the kitchen worktop.”');
  await big(sheet);
  await shot(sheet, 'entry');
  await sheet.getByRole('button', { name: 'Make a habit for this' }).tap();
  await expect(sheet.getByRole('heading', { name: 'Add a habit' })).toBeVisible();
  await expect(sheet.getByLabel('Name')).toHaveValue('Single-leg stand');
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).tap();

  // The timer (mockup 3): get ready 3, the countdown, the side change, Pause and Carry on, logged at the end.
  await list.getByRole('button', { name: /^Single-leg stand 3 × 30 s/ }).tap();
  await stopClock(page);
  await sheet.getByRole('button', { name: 'Start timer' }).tap();
  const who = sheet.locator('.pxwho'),
    ring = sheet.locator('.pxring');
  await expect(who).toHaveText('Left side');
  await expect(ring).toContainText('Get ready');
  await expect(sheet.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(sheet.getByRole('switch', { name: 'Sound' })).toHaveAttribute('aria-checked', 'false');
  await big(sheet);
  await shot(sheet, 'hold-ready');
  await page.clock.runFor(3000 + 12000);
  await expect(ring).toContainText('0:18');
  await expect(ring).toContainText('of 0:30');
  await shot(sheet, 'hold-left');
  await page.clock.runFor(18000 + 3000 + 6000);
  await expect(who).toHaveText('Right side');
  await expect(ring).toContainText('0:24');
  await expect(sheet).toContainText('30 s logged');
  await shot(sheet, 'hold-right');
  await sheet.getByRole('button', { name: 'Pause', exact: true }).tap();
  await page.clock.runFor(10000);
  await expect(ring).toContainText('0:24');
  await expect(ring).toContainText('Paused');
  await expect(sheet.getByRole('button', { name: 'Carry on' })).toBeVisible();
  await shot(sheet, 'hold-paused');
  await sheet.getByRole('button', { name: 'Carry on' }).tap();
  // The phone locked mid-hold (review, 21 Dec): paused, the time as it was, Carry on on return.
  await page.clock.runFor(4000);
  await expect(ring).toContainText('0:20');
  await seen(page, 'hidden');
  await page.clock.runFor(5 * 60_000);
  await seen(page, 'visible');
  await expect(ring).toContainText('0:20');
  await expect(ring).toContainText('Paused');
  await expect(who).toHaveText('Right side');
  await sheet.getByRole('button', { name: 'Carry on' }).tap();
  // Three sets each side: the rest of set 1's right side, then sets 2 and 3.
  await page.clock.runFor(20000 + 4 * 33000 + 2000);
  await expect(who).toHaveText('Logged');
  await expect(sheet.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0);
  await shot(sheet, 'hold-end');
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap();
  // The timer's go is the second tick.
  await expect(go2).toHaveAttribute('aria-pressed', 'true');

  // Workout mode: the gym-session entry after the workout, with its tick, outside the sets.
  await toWorkout(page);
  const pw = page.locator('#app section[aria-labelledby="pxw-h"]');
  await expect(pw.getByRole('heading', { name: 'From your physio' })).toBeVisible();
  const calf = pw.getByRole('button', { name: 'Standing calf raise, go 1 of 1' });
  await calf.tap();
  await expect(calf).toHaveAttribute('aria-pressed', 'true');
  await pw.scrollIntoViewIfNeeded();
  await big(pw);
  await settle(page);
  await shot(page, 'workout');
  await page.locator('.wbar').getByRole('button', { name: 'Minimise workout' }).tap();

  // Saved on the account: still there after a reload, ticks and all.
  await settle(page);
  await page.reload();
  await toTab(page, 'Exercise');
  await expect(list.locator('li')).toHaveCount(2);
  await expect(go2).toHaveAttribute('aria-pressed', 'true');

  // Remove from the list, with Undo.
  await list.getByRole('button', { name: /^Standing calf raise/ }).tap();
  await sheet.getByRole('button', { name: 'Remove from the list' }).tap();
  await expect(list.locator('li')).toHaveCount(1);
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).tap();
  await expect(list.locator('li')).toHaveCount(2);
  // Nothing new on Today.
  await toTab(page, 'Today');
  await expect(page.locator('#app')).not.toContainText('Single-leg stand');
});

test('at 320px in dark with large text: the list, an entry, the add sheet and the timer fit', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const p = JSON.parse(
    fixturePlan(undefined, (c) => {
      c.settings.look = 'night';
    }),
  ) as { docs: { cfg: { data: Record<string, unknown> } } };
  p.docs.cfg.data.physio = {
    v: 1,
    items: [
      {
        id: 'p1',
        n: 'Single-leg stand',
        sets: 3,
        u: 'sec',
        hold: 30,
        side: true,
        often: { day: 2 },
        note: 'Eyes open, beside the kitchen worktop.',
      },
      { id: 'p2', n: 'Band ankle turns', sets: 2, u: 'reps', reps: 15, side: true, often: { day: 1 }, kit: 'Band' },
      { id: 'p3', n: 'Single-leg calf raise', lib: 'calf', sets: 3, u: 'reps', reps: 15, side: true, often: 'gym' },
      { id: 'p4', n: 'Bridge with a hold', sets: 2, u: 'both', reps: 10, hold: 5, often: { week: 3 } },
    ],
  };
  const today = iso(new Date());
  (p.docs as Record<string, unknown>)[`m-${today.slice(0, 7)}`] = { t: 1, data: { [today]: { px: { p1: 1 } } } };
  const page = await open(browser, baseURL, 'physiodark@example.com', JSON.stringify(p), 320, 640),
    sheet = page.locator('#sheet'),
    list = page.locator('#app section[aria-labelledby="px-h"]');
  const large = () => page.evaluate(() => document.documentElement.style.setProperty('--fs', '1.35'));
  const fits = async (k: string) => {
    const s = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      sheet: (() => {
        const e = document.querySelector('#sheet .spage');
        return e ? e.scrollWidth - e.clientWidth : 0;
      })(),
    }));
    expect.soft(s.w, `${k} sideways`).toBeLessThanOrEqual(s.vw);
    expect.soft(s.sheet, `${k} sheet sideways`).toBeLessThanOrEqual(0);
  };
  await toTab(page, 'Exercise');
  await large();
  await settle(page);
  await expect(list.locator('li')).toHaveCount(4);
  await expect(list.getByRole('button', { name: 'Single-leg stand, go 1 of 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await list.scrollIntoViewIfNeeded();
  await fits('list');
  await big(list);
  await shot(page, 'dark-list');
  await list.getByRole('button', { name: /^Bridge with a hold 2/ }).tap();
  await large();
  await expect(sheet.locator('.pxread')).toHaveText('Bridge with a hold: 2 × 10 with a 5-second hold, 3 days a week.');
  await fits('entry');
  await big(sheet);
  await sheet.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
  await shot(page, 'dark-entry');
  await sheet.getByRole('button', { name: 'Edit', exact: true }).tap();
  await large();
  await expect(sheet.getByRole('heading', { name: 'Change exercise' })).toBeVisible();
  await fits('edit');
  await big(sheet);
  await sheet.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
  await shot(page, 'dark-edit');
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await list.getByRole('button', { name: /^Single-leg stand 3/ }).tap();
  await stopClock(page);
  await sheet.getByRole('button', { name: 'Start timer' }).tap();
  await large();
  await page.clock.runFor(3000 + 9000);
  await expect(sheet.locator('.pxring')).toContainText('0:21');
  await fits('timer');
  await big(sheet);
  await sheet.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished)));
  await shot(page, 'dark-timer');
});

// The re-check of G3b (31 Dec): picking a held exercise from the library chose Seconds, though a physio may set Both.
// Counted in stays unset; the library's usual way is said as text only.
test('a held exercise from the library chooses nothing for Counted in, and says it is usually timed', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'physioheld@example.com', fixturePlan()),
    sheet = page.locator('#sheet'),
    list = page.locator('#app section[aria-labelledby="px-h"]');
  await toTab(page, 'Exercise');
  await list.getByRole('button', { name: 'Add an exercise' }).tap();
  await sheet.getByRole('button', { name: /^Exercise/ }).tap();
  await sheet.getByLabel('Search').fill('plank');
  await sheet.getByRole('radio', { name: 'Plank', exact: true }).tap();
  const counted = sheet.getByRole('radiogroup', { name: 'Counted in' });
  await expect(counted.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(sheet.getByText('Usually timed in seconds.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('Choose what it’s counted in');
  await counted.getByRole('radio', { name: 'Both' }).tap();
  await expect(counted.getByRole('radio', { name: 'Both' })).toBeChecked();
  await page.context().close();
});
