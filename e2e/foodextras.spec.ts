// Food extras (backlog batch 2, 23 Dec): "Also leave out" ticks under Diet in Settings › Nutrition once the recipes
// carry their tags (a stand-in for the status call says so); last week's food as plain figures on the Nutrition tab on
// a Monday, never on Today; and the calculator's figures with today's weight, offered (Use it · Keep mine) and never
// applied by itself. The clock is pinned to Monday 21 Dec 2026, 12:30. Made-up people and figures only.
import { test, expect, type Browser, type Locator, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { goTab, openSettings } from './shell.ts';

/** Monday 21 Dec 2026, 12:30. */
const AT = new Date(2026, 11, 21, 12, 30);
type Cfg = Parameters<NonNullable<Parameters<typeof fixturePlan>[1]>>[0];

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  o: { days?: Record<string, unknown>; tweak?: (c: Cfg) => void; tags?: boolean; width?: number },
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: o.width ?? 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  if (o.tags)
    await page.route('**/api/recipes/status', (r) =>
      r.fulfill({ json: { live: true, import_id: 'made-up', tags: true } }),
    );
  const file = JSON.parse(
    fixturePlan(AT, (c) => {
      c.settings.kcal = 2000;
      c.settings.protein = 120;
      c.settings.track.kcal = true;
      c.settings.track.food = 'mfp';
      o.tweak?.(c);
    }),
  ) as { docs: Record<string, { t: number; data: Record<string, unknown> }> };
  for (const [d, rec] of Object.entries(o.days ?? {}))
    (file.docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = rec;
  await seed(page, JSON.stringify(file));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (p: Page) => p.locator('#app');
/** Every control in `within` (the page, or the new part on it) is 44 px or more each way, and nothing scrolls
 *  sideways. */
async function tapsAndWidth(page: Page, within: Locator = app(page)): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const small = await within.evaluate((root) =>
    [...root.querySelectorAll('button, [role="radio"], [role="switch"]')]
      .map((b) => ({ t: (b.textContent ?? '').trim().slice(0, 24), r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5))
      .map(({ t, r }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`),
  );
  expect(small, 'small targets').toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
}

test('Also leave out: four ticks under Diet once the recipes have tags, none ticked; a tap is kept', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'leaveouta@example.com', { tags: true, width: 320 });
  await openSettings(page);
  await app(page)
    .getByRole('button', { name: /^Nutrition/ })
    .click();
  const group = app(page).getByRole('group', { name: 'Also leave out' });
  await expect(group).toBeVisible();
  const heads = await app(page).locator('h2').allTextContents();
  expect(heads.slice(0, 3)).toEqual(['Diet', 'Also leave out', 'Allergies']);
  for (const n of ['Pork', 'Beef', 'Alcohol in cooking', 'Onion and garlic'])
    await expect(group.getByRole('button', { name: n, exact: true })).toHaveAttribute('aria-pressed', 'false');
  await tapsAndWidth(page);
  await group.getByRole('button', { name: 'Onion and garlic', exact: true }).click();
  await expect(group.getByRole('button', { name: 'Onion and garlic', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // No message for a tick that is there to see.
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await page.reload();
  await expect(
    app(page).getByRole('group', { name: 'Also leave out' }).getByRole('button', { name: 'Onion and garlic' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('last week on the Nutrition tab on a Monday, as plain figures; nothing of it on Today', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const days: Record<string, unknown> = {};
  // Thursday: nothing logged, so not counted.
  [130, 90, 125, null, 140, 60, 121].forEach((p, i) => {
    if (p !== null) days[`2026-12-${14 + i}`] = { mfp: { kcal: 1800 + i * 50, p, c: null, f: null, fi: null } };
  });
  days['2026-12-06'] = { w: 71 };
  days['2026-12-20'] = { ...(days['2026-12-20'] as object), w: 70.4 };
  const page = await open(browser, baseURL, 'foodweeka@example.com', { days, width: 320 });
  await goTab(page, 'Nutrition');
  const card = page.getByRole('region', { name: 'Last week' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Protein target4 of 6 days');
  await expect(card).toContainText('Calories1,950 a day on average');
  await expect(card).toContainText('Weight−0.6 kg in 2 weeks');
  await tapsAndWidth(page, card);
  await goTab(page, 'Today');
  // (Today's strip names its Last week button for screen readers, so the card itself is what must be absent.)
  await expect(page.getByRole('region', { name: 'Last week' })).toHaveCount(0);
  await expect(app(page)).not.toContainText('Protein target');
});

test('today’s weight 2 kg from the calculator’s: offered, never applied; Use it with Undo; Keep mine hides it', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await open(browser, baseURL, 'recalca@example.com', {
    width: 320,
    days: { '2026-12-19': { w: 71 }, '2026-12-20': { w: 71.2 } },
    tweak: (c) => {
      c.settings.sex = 'female';
      c.settings.born = '1990-05';
      c.settings.calc = { born: 1990, height: 168, weight: 74, day: 'sit', sessions: 1, aim: 'keep' };
    },
  });
  await goTab(page, 'Nutrition');
  const offer = app(page).getByRole('group', { name: /^With today’s weight the calculator gives about/ });
  await expect(offer).toContainText(/about [\d,]+ kcal and \d+ g protein\./);
  await expect(page.locator('#eh-o')).toBeVisible();
  // Nothing changed by itself: the targets are still 2,000 kcal and 120 g.
  await expect(page.locator('.eathero')).toContainText('of 120 g');
  await expect(page.locator('.eathero')).toContainText('of 2,000 kcal');
  await tapsAndWidth(page, offer);
  // Use it: the calories and protein it named, with Undo, which puts them back.
  await offer.getByRole('button', { name: 'Use it' }).click();
  await expect(offer).toHaveCount(0);
  await expect(page.locator('#toast.on')).toContainText('Targets updated');
  await expect(page.locator('.eathero')).not.toContainText('of 120 g');
  await page.locator('#toast.on').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.eathero')).toContainText('of 120 g');
  await expect(offer).toBeVisible();
  // Keep mine: the offer goes, read out only, with no message on screen.
  await expect(page.locator('#toast.on')).toHaveCount(0, { timeout: 15_000 });
  await offer.getByRole('button', { name: 'Keep mine' }).click();
  await expect(offer).toHaveCount(0);
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.eathero')).toContainText('of 120 g');
  await expect(offer).toHaveCount(0);
});
