// Social, stage 1, in a real browser with two made-up people side by side: choosing handles (the first time Friends
// opens, the name filled in from Slancio), finding each other (two characters at least), asking, cancelling and asking
// again, the dot on You for a request, approving, unfollowing, removing a follower, blocking and unblocking,
// everyone being findable (no search switch since 13 Dec), a profile before approval, and the screens at 320px in dark with 44px targets.
// Made-up people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { openFriendsSettings } from './shell.ts';

/** Signs in as `user` (letters only, @example.com) on a phone with the test plan, its Slancio name set to `name`. */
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
  await page.goto('/');
  const welcome = page.getByText('I was sent a profile file');
  await expect(page.locator('#tabs').or(welcome)).toBeVisible({ timeout: 15000 });
  if (await welcome.isVisible()) {
    await welcome.click();
    const p = JSON.parse(fixtureProfile()) as { docs: { cfg: { data: { settings: { name: string } } } } };
    p.docs.cfg.data.settings.name = name;
    await page.fill('textarea[aria-label="Profile text"]', JSON.stringify(p));
    await page.getByRole('button', { name: 'Import and start' }).click();
  }
  await expect(page.locator('#tabs')).toBeVisible();
  return page;
}
const app = (page: Page) => page.locator('#app');
const sheet = (page: Page) => page.locator('#sheet');
const bar = (page: Page) => page.locator('#app .topbar');

/** Feed's Friends button (layout D; it was on You), then the first-time sheet: the handle (the name is already filled in). */
async function chooseHandle(page: Page, handle: string, name: string): Promise<void> {
  // Layout D (13 Dec): Friends is Home's Feed's top-bar button.
  await page.goto('/#feed');
  await bar(page)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
  await expect(sheet(page).getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await expect(sheet(page)).toContainText(`Shown as ${name}`);
  await sheet(page).getByRole('textbox', { name: 'Handle' }).fill(handle);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // Friends has no profile header since 17 Dec: its Following tab shows once the handle is saved.
  await expect(app(page).getByRole('tab', { name: 'Following', exact: true })).toBeVisible();
  await toPeople(page);
}
/** Feed, then Friends from its top bar (loading the lists afresh, as opening it does): Friends before a handle, the
 *  magnifying glass after (decision 6A, 14 Dec). */
/** The heading of the tab that is open, with its count (owner, 17 Dec: Following | Followers, as Strava). */
const following = (p: Page, n: number) => app(p).getByRole('heading', { name: `People you follow ${n}`, exact: true });
const followers = (p: Page, n: number) =>
  app(p).getByRole('heading', { name: `People following you ${n}`, exact: true });
const toFollowers = async (p: Page): Promise<void> => {
  await app(p).getByRole('tab', { name: 'Followers' }).click();
  await expect(app(p).getByRole('tab', { name: 'Followers' })).toHaveAttribute('aria-selected', 'true');
};
async function toFriends(page: Page): Promise<void> {
  await page.goto('/#feed');
  await bar(page)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
  // Friends with a handle (its search), or the first time (choosing a handle).
  const tabs = app(page).getByRole('searchbox', { name: 'Search by name or @handle' });
  await expect(tabs.or(sheet(page).getByRole('heading', { name: 'Choose your handle' }))).toBeVisible();
  if (await tabs.isVisible()) await toPeople(page);
}
/** Friends shows the people (layout D: no Feed | People tabs; the feed is on Home). */
async function toPeople(page: Page): Promise<void> {
  await expect(app(page).getByRole('searchbox', { name: 'Search by name or @handle' })).toBeVisible();
}
/** Friends' search box (Find people's page went, 14 Dec), and a search. */
async function search(page: Page, q: string): Promise<void> {
  if (!/#friends$/.test(page.url())) await toFriends(page);
  await expect(page).toHaveURL(/#friends$/);
  // Cleared first, so the same search again looks again.
  const box = app(page).getByRole('searchbox', { name: 'Search by name or @handle' });
  await box.fill('');
  await box.fill(q);
}
const toast = (page: Page) => page.locator('#toast');

test('choose handles, find each other, ask, cancel, ask again, the dot, approve, a profile, unfollow', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, 'sociala@example.com', 'Alex');
  const b = await open(browser, baseURL, 'socialb@example.com', 'Sam');
  // Before a handle, Feed has Friends (no dot yet) in its top bar (layout D: it was on You).
  await a.goto('/#feed');
  await expect(bar(a).getByRole('button', { name: 'Friends', exact: true })).toBeVisible();
  await expect(bar(a).locator('.tbdot')).toHaveCount(0);
  await chooseHandle(a, 'sa_alex', 'Alex');
  await expect(following(a, 0)).toBeVisible();
  // No note under the lists (13 Dec: helper text that says the obvious went).
  await expect(app(a).getByText('People find you', { exact: false })).toHaveCount(0);
  await chooseHandle(b, 'sa_sam', 'Sam');

  // Alex finds Sam: nothing before two characters. An email address is never searched for: it would go in the URL.
  const searched: string[] = [];
  a.on('request', (r) => {
    if (r.url().includes('/api/social/search')) searched.push(r.url());
  });
  await search(a, 's');
  await expect(app(a).getByText('Type at least two characters')).toBeVisible();
  await search(a, 'sam@example.com');
  await expect(app(a).getByText('Search by name or @handle, not email')).toBeVisible();
  await a.waitForTimeout(600);
  expect(searched).toEqual([]);
  await search(a, '@SA_S');
  const ask = app(a).getByRole('button', { name: 'Request to follow Sam' });
  await expect(ask).toBeVisible();
  // What was found sits clear of the box (owner, 17 Dec: they touched).
  const boxAt = await app(a).locator('.frfind').boundingBox(),
    foundAt = await app(a).locator('.frresults').boundingBox();
  expect((foundAt?.y ?? 0) - ((boxAt?.y ?? 0) + (boxAt?.height ?? 0))).toBeGreaterThanOrEqual(8);
  expect(searched.length).toBeGreaterThan(0);
  for (const u of searched) expect(u).not.toMatch(/%40|@/);
  await expect(app(a).getByText('@sa_sam')).toBeVisible();
  await expect(app(a).getByText('Results show', { exact: false })).toHaveCount(0);
  // Alex isn't in her own results.
  await search(a, 'sa_');
  await expect(app(a).getByRole('button', { name: /^Alex, @sa_alex/ })).toHaveCount(0);
  await search(a, 'sa_s');
  await ask.click();
  const asked = app(a).getByRole('button', { name: 'Requested. Cancel your request to Sam' });
  await expect(asked).toHaveText('Requested');
  await asked.click();
  await expect(ask).toBeVisible();
  await ask.click();
  await expect(asked).toBeVisible();

  // The profile before approval.
  await app(a).getByRole('button', { name: 'Sam, @sa_sam' }).click();
  await expect(a).toHaveURL(/#friends\/p\/sa_sam$/);
  await expect(app(a).getByText('Once Sam approves you, you’ll see what they share.')).toBeVisible();
  await expect(app(a).getByRole('button', { name: 'Requested. Cancel your request to Sam' })).toBeVisible();
  // Back: Friends (where the search is), Feed.
  await app(a).getByRole('button', { name: 'Back to Following' }).click();
  await expect(a).toHaveURL(/#friends$/);
  await app(a).getByRole('button', { name: 'Back to Feed' }).click();
  await expect(a).toHaveURL(/#feed$/);

  // Sam opens the app: a dot on the Home tab (whichever tab is open), then on Feed and its bell (stage 4); the request
  // is in the bell and on Friends. Opened on Study (not a tab with Friends on it): the dot still loads.
  await b.goto('/#study');
  await b.reload();
  await expect(b.locator('#tabs .tabdot')).toHaveCount(1);
  await expect(b.locator('#tabs button.t-home')).toHaveAccessibleName('Home, 1 new notification');
  await b.locator('#tabs button.t-home').click();
  await expect(app(b).getByRole('tab', { name: 'Feed, 1 new notification' })).toBeVisible();
  await app(b).getByRole('tab', { name: 'Feed, 1 new notification' }).click();
  await expect(bar(b).getByRole('button', { name: 'Notifications, 1 new notification' })).toBeVisible();
  // The request is at the top of Feed too (14 Dec); the magnifying glass (the way to Friends) has no dot.
  await expect(app(b).getByRole('button', { name: 'Approve Alex' })).toBeVisible();
  const friends = bar(b).getByRole('button', { name: 'Search people' });
  await expect(friends).toBeVisible();
  await expect(friends.locator('.tbdot')).toHaveCount(0);
  await friends.click();
  // Requests are on the Followers tab (17 Dec).
  await expect(app(b).getByRole('heading', { name: 'Requests' })).toHaveCount(0);
  await toFollowers(b);
  await expect(app(b).getByRole('heading', { name: 'Requests' })).toBeVisible();
  await app(b).getByRole('button', { name: 'Approve Alex' }).click();
  await expect(toast(b)).toContainText('Alex now follows you');
  await expect(followers(b, 1)).toBeVisible();
  await expect(app(b).getByRole('heading', { name: 'Requests' })).toHaveCount(0);
  await app(b).getByRole('button', { name: 'Back to Feed' }).click();
  await expect(bar(b).getByRole('button', { name: 'Search people' })).toBeVisible();
  await expect(app(b).getByRole('button', { name: 'Approve Alex' })).toHaveCount(0);
  await expect(b.locator('#tabs .tabdot')).toHaveCount(0);

  // Alex follows Sam now; then unfollows from the ··· menu.
  await toFriends(a);
  await expect(following(a, 1)).toBeVisible();
  await app(a).getByRole('button', { name: 'More for Sam' }).click();
  await sheet(a).getByRole('button', { name: 'Unfollow' }).click();
  await expect(toast(a)).toContainText('You no longer follow Sam');
  await expect(following(a, 0)).toBeVisible();
  await expect(app(a).getByText('You don’t follow anyone yet.', { exact: false })).toBeVisible();
  // No email address anywhere on either screen.
  for (const p of [a, b]) {
    await toFriends(p);
    expect(await app(p).innerText()).not.toContain('example.com');
    await toFollowers(p);
    expect(await app(p).innerText()).not.toContain('example.com');
  }
});

test('remove a follower, block (they aren’t told and can’t find you), and unblock from Friends settings', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const c = await open(browser, baseURL, 'socialc@example.com', 'Kim');
  const d = await open(browser, baseURL, 'sociald@example.com', 'Jo');
  await chooseHandle(c, 'sc_kim', 'Kim');
  await chooseHandle(d, 'sc_jo', 'Jo');
  const askKim = async (): Promise<void> => {
    await search(d, 'sc_k');
    await d.getByRole('button', { name: 'Request to follow Kim' }).click();
    await expect(d.getByRole('button', { name: 'Requested. Cancel your request to Kim' })).toBeVisible();
    await toFriends(c);
    await toFollowers(c);
    await app(c).getByRole('button', { name: 'Approve Jo' }).click();
    await expect(followers(c, 1)).toBeVisible();
  };
  await askKim();
  // Remove and Block name the follow the list showed, not just the handle (a handle can change hands).
  const sent = (what: string) => c.waitForRequest((r) => r.url().endsWith(`/api/social/${what}`));
  await app(c).getByRole('button', { name: 'More for Jo' }).click();
  const removing = sent('remove');
  await sheet(c)
    .getByRole('button', { name: /^Remove follower/ })
    .click();
  expect((await removing).postDataJSON()).toEqual({ handle: 'sc_jo', since: expect.any(Number) });
  await expect(toast(c)).toContainText('Jo no longer follows you');
  await expect(followers(c, 0)).toBeVisible();
  await toFriends(d);
  await expect(following(d, 0)).toBeVisible();

  await askKim();
  await app(c).getByRole('button', { name: 'More for Jo' }).click();
  const blocking = sent('block');
  await sheet(c)
    .getByRole('button', { name: /^Block/ })
    .click();
  expect((await blocking).postDataJSON()).toEqual({ handle: 'sc_jo', since: expect.any(Number) });
  await expect(toast(c)).toContainText('Blocked Jo');
  await expect(followers(c, 0)).toBeVisible();
  // Jo isn't told: Kim simply can't be found any more.
  await toFriends(d);
  await expect(following(d, 0)).toBeVisible();
  await search(d, 'sc_k');
  await expect(app(d).getByText('No one found. Check the spelling', { exact: false })).toBeVisible();
  await search(c, 'sc_j');
  await expect(app(c).getByText('No one found. Check the spelling', { exact: false })).toBeVisible();
  // Kim unblocks from Friends settings; they can find each other again.
  await openFriendsSettings(c);
  await expect(sheet(c).getByRole('heading', { name: 'Blocked' })).toBeVisible();
  await sheet(c).getByRole('button', { name: 'Unblock Jo' }).click();
  await expect(toast(c)).toContainText('Unblocked Jo');
  await expect(sheet(c).getByRole('heading', { name: 'Blocked' })).toHaveCount(0);
  await search(d, 'sc_k');
  await expect(d.getByRole('button', { name: 'Request to follow Kim' })).toBeVisible();
});

test('everyone can be found: What I share has no search switch, and a new person shows in search at once', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const e = await open(browser, baseURL, 'sociale@example.com', 'Alex');
  const f = await open(browser, baseURL, 'socialf@example.com', 'Sam');
  await chooseHandle(e, 'se_alex', 'Alex');
  await chooseHandle(f, 'se_sam', 'Sam');
  await openFriendsSettings(f);
  await sheet(f)
    .getByRole('button', { name: /^What I share/ })
    .click();
  await expect(sheet(f).getByRole('heading', { name: 'What I share' })).toBeVisible();
  await expect(sheet(f).getByRole('switch', { name: 'Finished workouts' })).toBeVisible();
  await expect(sheet(f).getByRole('switch', { name: /search/i })).toHaveCount(0);
  await sheet(f).getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet(f)).toHaveCount(0);
  await search(e, 'se_sa');
  await expect(app(e).getByRole('button', { name: 'Request to follow Sam' })).toBeVisible();
  // The handle can be changed from Friends settings.
  await openFriendsSettings(f);
  await sheet(f)
    .getByRole('button', { name: /^Handle and name/ })
    .click();
  await expect(sheet(f).getByRole('heading', { name: 'Your handle' })).toBeVisible();
  await sheet(f).getByRole('textbox', { name: 'Handle' }).fill('se_samuel');
  await sheet(f).getByRole('button', { name: 'Save' }).click();
  await expect(app(f).getByText('@se_samuel', { exact: true })).toBeVisible();
});

test('at 320px in dark: the handle sheet says what is wrong inline, everything fits, every control is 44px', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const size = { width: 320, height: 640 };
  const h = await open(browser, baseURL, 'socialh@example.com', 'Kim', { size, dark: true });
  await chooseHandle(h, 'sg_taken', 'Kim');
  const g = await open(browser, baseURL, 'socialg@example.com', 'Practice Exam', { size, dark: true });
  await g.goto('/#feed');
  await bar(g).getByRole('button', { name: 'Friends', exact: true }).click();
  const s = sheet(g);
  await expect(s.getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await expect(s).toContainText('Shown as Practice Exam');
  for (const [typed, said] of [
    ['ab', 'Use at least three characters'],
    ['9lives', 'Start with a letter'],
    ['admin', 'That handle is reserved'],
    ['sg_taken', 'That handle is taken'],
  ] as const) {
    await s.getByRole('textbox', { name: 'Handle' }).fill(typed);
    await s.getByRole('button', { name: 'Save' }).click();
    await expect(s.getByRole('alert')).toHaveText(said);
    await expect(s.getByRole('textbox', { name: 'Handle' })).toHaveAttribute('aria-invalid', 'true');
  }
  // Capitals and a leading @ are put right as typed.
  await s.getByRole('textbox', { name: 'Handle' }).fill('@SG_Exam');
  await expect(s.getByRole('textbox', { name: 'Handle' })).toHaveValue('sg_exam');
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(s).toHaveCount(0);
  await search(g, 'sg_t');
  await expect(app(g).getByRole('button', { name: 'Request to follow Kim' })).toBeVisible();
  for (const where of ['/#friends', '/#friends/find', '/#friends/p/sg_taken', '/#today']) {
    await g.goto(where);
    await expect(app(g).locator('h1')).toBeVisible();
    if (where === '/#friends/find') await app(g).getByRole('searchbox').fill('sg_t');
    if (where !== '/#today') await expect(app(g).getByRole('button').nth(1)).toBeVisible();
    // Once any slide has settled (a profile slides in over Friends since Find people went, 14 Dec): nothing wider
    // than the screen, and every button at least 44px tall.
    await g.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
    expect(await g.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const small = await app(g)
      .locator('button:visible')
      .evaluateAll((els) =>
        els
          .map((e) => ({ t: e.getAttribute('aria-label') ?? e.textContent ?? '', h: e.getBoundingClientRect().height }))
          .filter((x) => x.h < 44),
      );
    expect(small, where).toEqual([]);
  }
});
