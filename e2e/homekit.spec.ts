// The home kit batch end to end (21 Dec; home-kit plan, every Recommended answer and mockup): 44px chips on set-up's
// first Exercise page and on Your health; set-up with Nothing at home; the kit changed in Settings with what changes
// listed; one Move up accepted; Home workout today asked once. Made-up people only.
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { said, aboutYou, goTab, lastWeek, setupFlow, toPage } from './shell.ts';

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

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// biome-ignore lint/suspicious/noExplicitAny: a test plan edited freely before it goes through the app's own checks
type Loose = Record<string, any>;
const ONGOING = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
/** The test plan as the account's documents, with `tweak` and days. */
function backup(tweak: (c: Loose) => void, days: Record<string, Loose> = {}): string {
  const p = JSON.parse(fixturePlan()) as { docs: { cfg: { data: Loose } } };
  const c = p.docs.cfg.data;
  c.settings.start = iso(lastWeek(-14));
  c.goals = ONGOING;
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Loose> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  return JSON.stringify({ app: 'plan-tracker', v: 1, exported: iso(new Date()), docs: { cfg: p.docs.cfg, ...months } });
}
async function imported(browser: Browser, baseURL: string, user: string, text: string): Promise<Page> {
  const page = await phone(browser, baseURL, user);
  await seed(page, text);
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const toast = (p: Page) => p.locator('#toast');
/** A home plan on Full body 3 from the kit given, its workouts as given. */
const homePlan = (kit: string[], items: Loose[]) => (c: Loose) => {
  const mon = iso(lastWeek(0));
  c.exercise = {
    v: 1,
    split: {
      id: 'fb3',
      aim: 'general',
      level: 'some',
      place: 'home',
      kit,
      weekdays: [1, 3, 5],
      from: mon,
      cadence: '4+1',
    },
  };
  c.trainer = { days: 3, length: 45, level: 'some', aim: 'general', place: 'home', kit, avoid: [] };
  c.settings.progPlace = 'home';
  c.settings.homeKit = kit;
  c.settings.lifts = 3;
  c.workouts = { fba: { name: 'Full body A', lower: false, mins: 45, items } };
  c.order = ['fba'];
};

test('set-up with Nothing at home builds a bodyweight plan with gap lines', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'homenothing@example.com');
  await aboutYou(page, { areas: ['Exercise'] });
  await setupFlow(page, {
    answers: { 'ex-what': ['Gym'], 'gym-where': 'Home', 'gym-kit': ['Nothing'] },
    on: {
      'gym-split': async (p) => {
        await p.getByRole('button', { name: 'See the workouts' }).click();
        const sheet = p.locator('#sheet');
        await expect(
          sheet.getByText('Nothing to pull on here, so the pull is a towel row hold and a floor raise.', {
            exact: false,
          }),
        ).toBeVisible();
        await expect(sheet.getByText('Left out at home: side shoulders and biceps.')).toBeVisible();
        await sheet.getByRole('button', { name: 'Done' }).click();
        await p.getByRole('button', { name: /^Use / }).click();
      },
    },
  });
  await goTab(page, 'Exercise');
  await page.goto('/#exercise/programme');
  await page.getByRole('button', { name: /^Full body A / }).click();
  await expect(page.locator('#app').getByRole('button', { name: /^Push-up 3 × 8–20/ })).toBeVisible();
  await expect(page.locator('#app').getByRole('button', { name: /^Towel row hold / })).toBeVisible();
});

test('Settings: changing what you have at home lists what changes, then Save rebuilds with Undo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const items = [
    { id: 'dbbench', n: 'Dumbbell bench press', sets: 3, lo: 8, hi: 12, w: null, step: 2 },
    { id: 'gobletsquat', n: 'Goblet squat', sets: 3, lo: 8, hi: 12, w: null, step: 2 },
  ];
  const page = await imported(
    browser,
    baseURL,
    'kitsettings@example.com',
    backup(homePlan(['dumbbells', 'bench'], items)),
  );
  await page.goto('/#exercise/split');
  const row = page.getByRole('button', { name: /^What you have at home/ });
  await expect(row).toContainText('Dumbbells, Bench');
  await row.click();
  const sheet = page.locator('#sheet');
  const list = sheet.getByRole('group', { name: 'What you have at home' });
  await expect(list.getByRole('button', { name: 'Dumbbells', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: 'Bench', exact: true }).click();
  await expect(sheet.getByRole('status')).toContainText(
    /exercises? change: .*Dumbbell floor press.* Your own swaps go\./,
  );
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(toast(page)).toContainText('Saved. Workouts rebuilt');
  await expect(row).toContainText('Dumbbells');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(row).toContainText('Dumbbells, Bench');
});

test('a Move up card: two sessions at the top, then Move up to the next version, with Undo', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const s = (r: number) => ({ w: null, r });
  const days = Object.fromEntries(
    [lastWeek(3), lastWeek(5)].map((d) => [
      iso(d),
      { gym: { choice: 'fba', done: true, sets: { kneepush: [s(20), s(20), s(20)] } } },
    ]),
  );
  const items = [{ id: 'kneepush', n: 'Knee push-up', sets: 3, lo: 8, hi: 20, w: null, step: 0, rest: 120 }];
  const page = await imported(browser, baseURL, 'kitmoveup@example.com', backup(homePlan([], items), days));
  await goTab(page, 'Exercise');
  const card = page.locator('article.coachcard', { hasText: 'Ready for the next version of Knee push-up' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('button')).toHaveText(['Move up to Push-up', 'Stay here']);
  await card.getByRole('button', { name: /^Move up to Push-up/ }).click();
  await expect(toast(page)).toContainText('Push-up from now on');
  await expect(card).toHaveCount(0);
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(card).toBeVisible();
});

test('Home workout today asks what you have the first time, then shows the home versions', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'hometodaykit@example.com');
  await aboutYou(page, { areas: ['Exercise'] });
  await setupFlow(page, { answers: { 'ex-what': ['Gym'] } });
  await goTab(page, 'Exercise');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.locator('.wex button.dots').click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: /^Home workout today/ }).click();
  await expect(sheet.getByText('What do you have at home? Pick all that apply. Kept for next time.')).toBeVisible();
  await sheet
    .getByRole('group', { name: /What do you have at home/ })
    .getByRole('button', { name: 'Nothing' })
    .click();
  await sheet.getByRole('button', { name: 'Start at home' }).click();
  // The same row puts it back, so no Undo bar (toast plan Q3); the sheet closes, so it is read out.
  await expect(said(page)).toContainText('Home version today');
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await expect(page.locator('#app, .wex, body').first()).toContainText(/push-up|squat|lunge|towel row hold/i);
});
