// Social, stage 2, in a real browser with two made-up people side by side: nothing is shared until "What I share" is
// saved; Sam saves it (finished workouts on by default) and finishes a workout, and Alex, who follows Sam, sees it on
// Friends' line and on Sam's profile; Sam switches it off and it is gone from Alex's screen at once; Alex unfollows and
// sees nothing. Then the pages at 320px in dark with 44px targets and nothing wider than the screen. Made-up people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { said, openFriendsSettings, toWorkout } from './shell.ts';

async function open(
  browser: Browser,
  baseURL: string,
  user: string,
  name: string,
  o: { size?: { width: number; height: number }; dark?: boolean } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: o.size ?? { width: 390, height: 844 },
    colorScheme: o.dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  const p = JSON.parse(fixturePlan()) as { docs: { cfg: { data: { settings: { name: string } } } } };
  p.docs.cfg.data.settings.name = name;
  await seed(page, JSON.stringify(p));
  await page.goto('/');
  await expect(page.locator('#tabs')).toBeVisible({ timeout: 15000 });
  return page;
}
const app = (page: Page) => page.locator('#app');
const sheet = (page: Page) => page.locator('#sheet');
const bar = (page: Page) => page.locator('#app .topbar');

async function toFriends(page: Page): Promise<void> {
  // Layout D (13 Dec): Friends is Home's Feed's top-bar button.
  await page.goto('/#feed');
  await bar(page)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
  // Friends with a handle (its tabs), or the first time (choosing a handle).
  const tabs = app(page).getByRole('searchbox', { name: 'Search by name or username' });
  await expect(tabs.or(sheet(page).getByRole('heading', { name: 'Your profile' }))).toBeVisible();
  if (await tabs.isVisible()) await toPeople(page);
}
/** Friends shows the people (layout D: no Feed | People tabs; the feed is on Home). */
async function toPeople(page: Page): Promise<void> {
  await expect(app(page).getByRole('searchbox', { name: 'Search by name or username' })).toBeVisible();
}
async function chooseHandle(page: Page, handle: string): Promise<void> {
  await toFriends(page);
  await expect(sheet(page).getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await sheet(page).getByRole('textbox', { name: 'Username' }).fill(handle);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // Friends has no profile header since 17 Dec: its Following tab shows once the handle is saved.
  await expect(app(page).getByRole('tab', { name: 'Following', exact: true })).toBeVisible();
  await toPeople(page);
}
/** `a` asks to follow `b` (handle bHandle, name bName); `b` approves. */
async function follow(a: Page, b: Page, bHandle: string, bName: string, aName: string): Promise<void> {
  await toFriends(a);
  await app(a).getByRole('searchbox', { name: 'Search by name or username' }).click();
  await app(a).getByRole('searchbox', { name: 'Search by name or username' }).fill(bHandle);
  await app(a)
    .getByRole('button', { name: `Request to follow ${bName}` })
    .click();
  await expect(app(a).getByRole('button', { name: `Requested. Cancel your request to ${bName}` })).toBeVisible();
  await toFriends(b);
  // Requests are on the Followers tab (17 Dec).
  await app(b).getByRole('tab', { name: 'Followers', exact: true }).click();
  await app(b)
    .getByRole('button', { name: `Approve ${aName}` })
    .click();
  await expect(said(b)).toContainText(`${aName} now follows you`);
}
/** Friends settings → What I share. */
async function whatIShare(page: Page): Promise<void> {
  await openFriendsSettings(page);
  await sheet(page)
    .getByRole('button', { name: /^What I share/ })
    .click();
  await expect(sheet(page).getByRole('heading', { name: 'What I share' })).toBeVisible();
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
const NOTHING = (name: string) =>
  `${name} isn’t sharing anything yet. When ${name} turns sharing on, their week shows here.`;

test('nothing until saved; a finished workout reaches a follower; switched off it is gone at once; unfollowed, nothing', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'sharea@example.com', 'Alex');
  const b = await open(browser, baseURL, 'shareb@example.com', 'Sam');
  await chooseHandle(a, 'sh_alex');
  await chooseHandle(b, 'sh_sam');
  await follow(a, b, 'sh_sam', 'Sam', 'Alex');

  // Sam finishes a workout before saving "What I share": nothing is sent, so Alex sees that Sam shares nothing.
  const cards: string[] = [];
  b.on('request', (r) => {
    if (r.url().endsWith('/api/social/card')) cards.push(r.postData() ?? '');
  });
  await finishAWorkout(b);
  await b.waitForTimeout(4000);
  expect(cards).toEqual([]);
  await a.goto('/#friends/p/sh_sam');
  await expect(app(a).getByText('✓ Following')).toBeVisible();
  await expect(app(a).getByText(NOTHING('Sam'))).toBeVisible();
  await toFriends(a);
  // No weekly totals in the list (Tom, 28 Dec): just who.
  await expect(app(a).getByRole('button', { name: 'Sam, @sh_sam', exact: true })).toBeVisible();

  // Sam opens What I share: every switch off until chosen (ranked list 12, 17 Dec), weight never; turns on finished
  // workouts and saves.
  await whatIShare(b);
  const s = sheet(b);
  for (const n of ['Finished workouts', 'Top sets', 'Hit the week’s target'])
    await expect(s.getByRole('switch', { name: n })).toHaveAttribute('aria-checked', 'false');
  // Food is never shared (Tom, 28 Dec): no protein switch, whatever the food tracking.
  await expect(s.getByRole('switch', { name: 'Protein target hit' })).toHaveCount(0);
  // What followers see (Tom, 28 Dec): live, as a follower's "This week"; nothing until a switch is on.
  const see = s.getByRole('region', { name: 'What followers see' });
  await expect(see).toContainText('Nothing is shared.');
  await s.getByRole('switch', { name: 'Finished workouts' }).click();
  await expect(s.getByRole('switch', { name: 'Finished workouts' })).toHaveAttribute('aria-checked', 'true');
  await expect(see).toContainText('1 workout');
  await expect(see).not.toContainText('Nothing is shared.');
  await expect(s.getByText('A post is made when you finish a workout')).toBeVisible();
  await expect(s.getByText('Never shared: weight, measurements, meals, habits, physio.')).toBeVisible();
  await expect(s.getByRole('switch', { name: /Weight/ })).toHaveCount(0);
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(said(b)).toContainText('Saved');
  // The card goes at once, with the workout and nothing about weight or food.
  await expect.poll(() => cards.length, { timeout: 15000 }).toBeGreaterThan(0);
  const sent = JSON.parse(cards.at(-1) ?? '{}') as Record<string, unknown>;
  expect(Object.keys(sent).sort()).toEqual(['week', 'workouts']);

  // Alex: Friends lists Sam with no weekly totals (Tom, 28 Dec); Sam's profile has this week's card.
  await toFriends(a);
  await expect(app(a).getByRole('button', { name: 'Sam, @sh_sam', exact: true })).toBeVisible();
  await expect(app(a).getByText(/this week/)).toHaveCount(0);
  await app(a)
    .getByRole('button', { name: /^Sam, @sh_sam/ })
    .click();
  await expect(a).toHaveURL(/#friends\/p\/sh_sam$/);
  await expect(async () => {
    await a.reload();
    await expect(app(a).getByRole('heading', { name: 'This week' })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });
  await expect(app(a).getByText('1 workout', { exact: true })).toBeVisible();
  await expect(app(a).getByText(/^Last: .+, today$/)).toBeVisible();
  await expect(app(a).getByText('chooses what to share', { exact: false })).toHaveCount(0);
  expect(await app(a).innerText()).not.toContain('example.com');

  // Sam switches finished workouts off: gone from Alex's screen on the next look, at once.
  await whatIShare(b);
  await sheet(b).getByRole('switch', { name: 'Finished workouts' }).click();
  await sheet(b).getByRole('button', { name: 'Save' }).click();
  await expect(said(b)).toContainText('Saved');
  await a.reload();
  await expect(app(a).getByText(NOTHING('Sam'))).toBeVisible();
  await expect(app(a).getByText('1 workout', { exact: true })).toHaveCount(0);
  // On again: back.
  await whatIShare(b);
  await sheet(b).getByRole('switch', { name: 'Finished workouts' }).click();
  await sheet(b).getByRole('button', { name: 'Save' }).click();
  await expect(async () => {
    await a.reload();
    await expect(app(a).getByText('1 workout', { exact: true })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });

  // Alex unfollows: Sam's profile has no card, and the account gives none.
  await toFriends(a);
  await app(a).getByRole('button', { name: 'More for Sam' }).click();
  await sheet(a).getByRole('button', { name: 'Unfollow' }).click();
  await expect(said(a)).toContainText('You no longer follow Sam');
  await a.goto('/#friends/p/sh_sam');
  await expect(app(a).getByRole('button', { name: 'Request to follow' })).toBeVisible();
  await expect(app(a).getByRole('heading', { name: 'This week' })).toHaveCount(0);
  await expect(app(a).getByText('1 workout', { exact: true })).toHaveCount(0);
  const profile = await a.request.get('/api/social/p/sh_sam');
  expect(await profile.json()).toEqual({ profile: { handle: 'sh_sam', name: 'Sam', state: 'none' } });
  const list = await a.request.get('/api/social/cards');
  expect(await list.json()).toEqual({ cards: [] });
  for (const p of [a, b]) expect(await app(p).innerText()).not.toContain('example.com');
});

test('at 320px in dark: What I share, a profile with its week, and Friends’ lines fit, with 44px targets', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const size = { width: 320, height: 640 };
  const c = await open(browser, baseURL, 'sharec@example.com', 'Kim', { size, dark: true });
  const d = await open(browser, baseURL, 'shared@example.com', 'Jo', { size, dark: true });
  await chooseHandle(c, 'sh_kim');
  await chooseHandle(d, 'sh_jo');
  await follow(c, d, 'sh_jo', 'Jo', 'Kim');
  await whatIShare(d);
  // Every switch starts off (ranked list 12): finished workouts and the week's target are turned on here too.
  for (const n of ['Finished workouts', 'Hit the week’s target', 'Top sets', 'Finished a plan or an exam'])
    await sheet(d).getByRole('switch', { name: n }).click();
  const fits = async (p: Page, where: string, scope = app(p)): Promise<void> => {
    // Once the page has finished sliding in.
    await p.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
    expect(await p.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(320);
    const small = await scope
      .locator('button:visible')
      .evaluateAll((els) =>
        els
          .map((e) => ({ t: e.getAttribute('aria-label') ?? e.textContent ?? '', h: e.getBoundingClientRect().height }))
          .filter((x) => x.h < 44),
      );
    expect(small, where).toEqual([]);
  };
  await fits(d, 'What I share', sheet(d));
  await sheet(d).getByRole('button', { name: 'Save' }).click();
  await expect(said(d)).toContainText('Saved');
  await finishAWorkout(d);
  // Jo's card goes a moment after the workout is saved: Kim looks again until it is there.
  await c.goto('/#friends/p/sh_jo');
  await expect(async () => {
    await c.reload();
    await expect(app(c).getByRole('heading', { name: 'This week' })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });
  await expect(app(c).getByText('Top sets')).toBeVisible();
  await fits(c, 'profile');
  await toFriends(c);
  await expect(app(c).getByRole('button', { name: /^Jo, @sh_jo/ })).toBeVisible();
  await expect(app(c).getByText('1 workout this week')).toHaveCount(0);
  await fits(c, 'Friends');
});
