// Social, stage 1, in a real browser with two made-up people side by side: choosing handles (the first time Friends
// opens, the name filled in from Slancio), finding each other (two characters at least), asking, cancelling and asking
// again, the dot on Today for a request, approving, unfollowing, removing a follower, blocking and unblocking,
// switching off being found in search, a profile before approval, and the screens at 320px in dark with 44px targets.
// Made-up people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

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
  const welcome = page.getByText('Import a profile');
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

/** Today's Friends button, then the first-time sheet: the handle (the name is already filled in). */
async function chooseHandle(page: Page, handle: string, name: string): Promise<void> {
  await bar(page)
    .getByRole('button', { name: /^Friends/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
  await expect(sheet(page).getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await expect(sheet(page).getByLabel('Display name')).toHaveValue(name);
  await sheet(page).getByRole('textbox', { name: 'Handle' }).fill(handle);
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(app(page).getByText(`@${handle}`, { exact: true })).toBeVisible();
  await toPeople(page);
}
/** Today, then Friends from its top bar (loading the lists afresh, as opening it does). */
async function toFriends(page: Page): Promise<void> {
  await page.goto('/#today');
  await bar(page)
    .getByRole('button', { name: /^Friends/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
  // Friends with a handle (its tabs), or the first time (choosing a handle).
  const tabs = app(page).getByRole('tab', { name: 'People' });
  await expect(tabs.or(sheet(page).getByRole('heading', { name: 'Choose your handle' }))).toBeVisible();
  if (await tabs.isVisible()) await toPeople(page);
}
/** Friends' People tab (stage 3 put Feed first): the lists. Kept for the visit once chosen. */
async function toPeople(page: Page): Promise<void> {
  await app(page).getByRole('tab', { name: 'People' }).click();
  await expect(app(page).getByRole('tab', { name: 'People' })).toHaveAttribute('aria-selected', 'true');
}
/** Friends → Find people, and a search. */
async function search(page: Page, q: string): Promise<void> {
  if (!/#friends\/find$/.test(page.url())) {
    await toFriends(page);
    await app(page).getByRole('button', { name: 'Search by name or @handle' }).click();
  }
  await expect(page).toHaveURL(/#friends\/find$/);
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
  // Today has Friends (no dot yet) beside Plan week.
  await expect(bar(a).getByRole('button', { name: 'Friends', exact: true })).toBeVisible();
  await expect(bar(a).locator('.tbdot')).toHaveCount(0);
  await chooseHandle(a, 'sa_alex', 'Alex');
  await expect(app(a).getByText('0 following · 0 followers')).toBeVisible();
  await expect(
    app(a).getByText('People find you by your name or @handle and ask to follow; you approve each one.', {
      exact: false,
    }),
  ).toBeVisible();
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
  expect(searched.length).toBeGreaterThan(0);
  for (const u of searched) expect(u).not.toMatch(/%40|@/);
  await expect(app(a).getByText('@sa_sam')).toBeVisible();
  await expect(
    app(a).getByText(
      'Results show a name, @handle and initial only. Nothing else about anyone until they approve you.',
    ),
  ).toBeVisible();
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
  await expect(
    app(a).getByText('Approved followers only. Once Sam approves you, you’ll see what they share.'),
  ).toBeVisible();
  await expect(app(a).getByRole('button', { name: 'Requested. Cancel your request to Sam' })).toBeVisible();
  // Back: Find people, Friends, Today.
  await app(a).getByRole('button', { name: 'Back to Find people' }).click();
  await expect(a).toHaveURL(/#friends\/find$/);
  await app(a).getByRole('button', { name: 'Back to Friends' }).click();
  await expect(a).toHaveURL(/#friends$/);
  await app(a).getByRole('button', { name: 'Back to Today' }).click();
  await expect(a).toHaveURL(/#today$/);

  // Sam opens the app: the dot on Today, and the request.
  await b.goto('/#today');
  await b.reload();
  const friends = bar(b).getByRole('button', { name: 'Friends, 1 new request' });
  await expect(friends).toBeVisible();
  await expect(friends.locator('.tbdot')).toHaveCount(1);
  await friends.click();
  await expect(app(b).getByRole('heading', { name: 'Requests' })).toBeVisible();
  await app(b).getByRole('button', { name: 'Approve Alex' }).click();
  await expect(toast(b)).toContainText('Alex now follows you');
  await expect(app(b).getByText('0 following · 1 follower')).toBeVisible();
  await expect(app(b).getByRole('heading', { name: 'Requests' })).toHaveCount(0);
  await app(b).getByRole('button', { name: 'Back to Today' }).click();
  await expect(bar(b).getByRole('button', { name: 'Friends', exact: true })).toBeVisible();

  // Alex follows Sam now; then unfollows from the ··· menu.
  await toFriends(a);
  await expect(app(a).getByText('1 following · 0 followers')).toBeVisible();
  await app(a).getByRole('button', { name: 'More for Sam' }).click();
  await sheet(a).getByRole('button', { name: 'Unfollow' }).click();
  await expect(toast(a)).toContainText('You no longer follow Sam');
  await expect(app(a).getByText('0 following · 0 followers')).toBeVisible();
  await expect(app(a).getByText('You don’t follow anyone yet.', { exact: false })).toBeVisible();
  // No email address anywhere on either screen.
  for (const p of [a, b]) {
    await toFriends(p);
    await expect(app(p).getByText('@sa_', { exact: false }).first()).toBeVisible();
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
    await app(c).getByRole('button', { name: 'Approve Jo' }).click();
    await expect(app(c).getByText('0 following · 1 follower')).toBeVisible();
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
  await expect(app(c).getByText('0 following · 0 followers')).toBeVisible();
  await toFriends(d);
  await expect(app(d).getByText('0 following · 0 followers')).toBeVisible();

  await askKim();
  await app(c).getByRole('button', { name: 'More for Jo' }).click();
  const blocking = sent('block');
  await sheet(c)
    .getByRole('button', { name: /^Block/ })
    .click();
  expect((await blocking).postDataJSON()).toEqual({ handle: 'sc_jo', since: expect.any(Number) });
  await expect(toast(c)).toContainText('Blocked Jo');
  await expect(app(c).getByText('0 following · 0 followers')).toBeVisible();
  // Jo isn't told: Kim simply can't be found any more.
  await toFriends(d);
  await expect(app(d).getByText('0 following · 0 followers')).toBeVisible();
  await search(d, 'sc_k');
  await expect(app(d).getByText('No one found. Check the spelling', { exact: false })).toBeVisible();
  await search(c, 'sc_j');
  await expect(app(c).getByText('No one found. Check the spelling', { exact: false })).toBeVisible();
  // Kim unblocks from Friends settings; they can find each other again.
  await toFriends(c);
  await app(c).getByRole('button', { name: 'Friends settings' }).click();
  await expect(sheet(c).getByRole('heading', { name: 'Blocked' })).toBeVisible();
  await sheet(c).getByRole('button', { name: 'Unblock Jo' }).click();
  await expect(toast(c)).toContainText('Unblocked Jo');
  await expect(sheet(c).getByRole('heading', { name: 'Blocked' })).toHaveCount(0);
  await search(d, 'sc_k');
  await expect(d.getByRole('button', { name: 'Request to follow Kim' })).toBeVisible();
});

test('switching off "Let people find me in search" (on What I share) hides you; switching it on finds you again', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const e = await open(browser, baseURL, 'sociale@example.com', 'Alex');
  const f = await open(browser, baseURL, 'socialf@example.com', 'Sam');
  await chooseHandle(e, 'se_alex', 'Alex');
  await chooseHandle(f, 'se_sam', 'Sam');
  // Saving only the search switch shares nothing: no switches saved, no card sent.
  const shared: string[] = [];
  f.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() === 'PUT' && (path === '/api/social/share' || path === '/api/social/card')) shared.push(path);
  });
  // Stage 2: the switch is on "What I share", from Friends settings, and changes when saved.
  const whatIShare = async (): Promise<void> => {
    await app(f).getByRole('button', { name: 'Friends settings' }).click();
    await sheet(f)
      .getByRole('button', { name: /^What I share/ })
      .click();
    await expect(sheet(f).getByRole('heading', { name: 'What I share' })).toBeVisible();
  };
  await whatIShare();
  const sw = sheet(f).getByRole('switch', { name: 'Let people find me in search' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  // A sharing switch flipped and flipped back is no change either.
  const workouts = sheet(f).getByRole('switch', { name: 'Finished workouts' });
  await workouts.click();
  await workouts.click();
  await expect(workouts).toHaveAttribute('aria-checked', 'true');
  await sheet(f).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(f)).toHaveCount(0);
  await search(e, 'se_s');
  await expect(app(e).getByText('No one found. Check the spelling', { exact: false })).toBeVisible();
  await whatIShare();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sheet(f).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(f)).toHaveCount(0);
  await app(e).getByRole('searchbox', { name: 'Search by name or @handle' }).fill('se_sa');
  await expect(app(e).getByRole('button', { name: 'Request to follow Sam' })).toBeVisible();
  expect(shared).toEqual([]);
  // The handle can be changed from Friends settings.
  await app(f).getByRole('button', { name: 'Friends settings' }).click();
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
  await bar(g).getByRole('button', { name: 'Friends', exact: true }).click();
  const s = sheet(g);
  await expect(s.getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await expect(s.getByLabel('Display name')).toHaveValue('Practice Exam');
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
    // Nothing wider than the screen, and every button at least 44px tall.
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
