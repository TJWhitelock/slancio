// Social, stage 3, in a real browser (approved 13 Dec): Friends' Feed | People, a follower's kudos and comment on a
// finished workout, the owner seeing who and deleting a comment, and the feed and a post at 320px in dark. Made-up
// people only.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { again, fixturePlan, seed, who } from './fixture.ts';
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
const toast = (page: Page) => page.locator('#toast');

async function toFriends(page: Page): Promise<void> {
  // Layout D (13 Dec): Friends is Home's Feed's top-bar button.
  await page.goto('/#feed');
  await bar(page)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(page).toHaveURL(/#friends$/);
  // Friends with a handle (its tabs), or the first time (choosing a handle).
  const tabs = app(page).getByRole('searchbox', { name: 'Search by name or username' });
  await expect(tabs.or(sheet(page).getByRole('heading', { name: 'Choose your username' }))).toBeVisible();
  if (await tabs.isVisible()) await toPeople(page);
}
/** Friends shows the people (layout D: no Feed | People tabs; the feed is on Home). */
async function toPeople(page: Page): Promise<void> {
  await expect(app(page).getByRole('searchbox', { name: 'Search by name or username' })).toBeVisible();
}
async function chooseHandle(page: Page, handle: string): Promise<void> {
  await toFriends(page);
  await expect(sheet(page).getByRole('heading', { name: 'Choose your username' })).toBeVisible();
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

/** Home's Feed (layout D, 13 Dec; it was a tab of Friends), opened afresh from Today (as a person would, so it loads). */
async function toFeed(page: Page): Promise<void> {
  await page.goto('/#today');
  await app(page).getByRole('tab', { name: /^Feed/ }).click();
  await expect(app(page).getByRole('tab', { name: /^Feed/ })).toHaveAttribute('aria-selected', 'true');
}
/** Sam shares finished workouts and finishes one; Alex follows Sam. */
async function samWorkedOut(
  browser: Browser,
  baseURL: string,
  tag: string,
  o: { size?: { width: number; height: number }; dark?: boolean } = {},
) {
  // A fresh pair of people (and handles) on each run of the test.
  tag += again();
  const a = await open(browser, baseURL, `fd${tag}a@example.com`, 'Alex', o),
    b = await open(browser, baseURL, `fd${tag}b@example.com`, 'Sam', o);
  await chooseHandle(a, `al_${tag}`);
  await chooseHandle(b, `sa_${tag}`);
  await follow(a, b, `sa_${tag}`, 'Sam', 'Alex');
  await whatIShare(b);
  // Every switch starts off (ranked list 12, 17 Dec): finished workouts on, for the feed.
  await sheet(b).getByRole('switch', { name: 'Finished workouts' }).click();
  await sheet(b).getByRole('button', { name: 'Save' }).click();
  await expect(said(b)).toContainText('Saved');
  await finishAWorkout(b);
  return { a, b };
}

test('the feed: a follower sees a finished workout, gives kudos and comments; the owner sees who, and deletes a comment', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const { a, b } = await samWorkedOut(browser, baseURL, 'one');
  // Alex's feed: Sam's workout, after the card has gone.
  await expect(async () => {
    await toFeed(a);
    await expect(app(a).getByRole('article', { name: /^Sam: Finished / })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });
  const post = app(a).getByRole('article', { name: /^Sam: Finished / });
  await expect(post.getByText('Today')).toBeVisible();
  // Kudos: pressed, with a count.
  const heart = post.getByRole('button', { name: /^Kudos, / });
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await expect(heart).toHaveAccessibleName('Kudos, 1');
  // Comments: the post's page.
  await post.getByRole('button', { name: 'Comment, 0' }).click();
  await expect(a).toHaveURL(/#friends\/post\/[0-9a-f]{16}$/);
  const box = app(a).getByRole('textbox', { name: 'Add a comment' });
  await box.fill('see example.com');
  await app(a).getByRole('button', { name: 'Post', exact: true }).click();
  await expect(toast(a)).toContainText('Comments can’t have links or @');
  await box.fill('Strong session!');
  await box.press('Enter');
  await expect(app(a).getByRole('listitem').filter({ hasText: 'Strong session!' })).toBeVisible();
  await expect(box).toHaveValue('');
  // Back goes to the feed (Home's Feed, layout D).
  await a.goBack();
  await expect(a).toHaveURL(/#feed$/);
  await expect(
    app(a)
      .getByRole('article', { name: /^Sam: Finished / })
      .getByRole('button', { name: 'Comment, 1' }),
  ).toBeVisible();

  // Sam: their own post, with Alex's kudos and comment.
  // Opened afresh until they show: Sam's feed was loaded on the way to Friends, before the post was made, and Feed
  // looks again at most every 10 s (a reload stands for coming back later).
  const mine = app(b).getByRole('article', { name: /^You: Finished / });
  await expect(async () => {
    await b.reload();
    await toFeed(b);
    await expect(mine.getByRole('button', { name: 'Kudos, 1' })).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30000 });
  await mine.getByRole('button', { name: 'Comment, 1' }).click();
  await app(b)
    .getByRole('button', { name: /^Kudos from Alex$/ })
    .click();
  await expect(sheet(b).getByRole('heading', { name: 'Kudos · 1' })).toBeVisible();
  await expect(sheet(b).getByText(`@al_one${again()}`)).toBeVisible();
  await sheet(b).getByRole('button', { name: 'Done' }).click();
  await app(b).getByRole('button', { name: 'Options for Alex’s comment' }).click();
  await expect(sheet(b).getByRole('button', { name: /^Remove Alex as a follower/ })).toBeVisible();
  await sheet(b)
    .getByRole('button', { name: /^Delete comment/ })
    .click();
  await expect(said(b)).toContainText('Comment deleted');
  await expect(app(b).getByText('No comments yet.')).toBeVisible();
  await a.context().close();
  await b.context().close();
});

test('deleting your own post: “···” on it, Delete post, gone for you and your followers (13 Dec)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const { a, b } = await samWorkedOut(browser, baseURL, 'del');
  await expect(async () => {
    await toFeed(a);
    await expect(app(a).getByRole('article', { name: /^Sam: Finished / })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });
  // Only your own posts have the “···”.
  await expect(app(a).getByRole('button', { name: 'Options for your post' })).toHaveCount(0);
  // From the post's own page: deleted, and back to the feed (review r1: it stayed on the page). Opened again until the
  // post is there, as for Alex above: a feed loaded a moment before the post was made doesn't have it yet.
  await expect(async () => {
    await toFeed(b);
    await expect(app(b).getByRole('article', { name: /^You: Finished / })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });
  await app(b)
    .getByRole('article', { name: /^You: Finished / })
    .getByRole('button', { name: /^Comment, / })
    .click();
  await expect(b).toHaveURL(/#friends\/post\//);
  await app(b)
    .getByRole('button', { name: /^Options for your post/ })
    .click();
  await expect(sheet(b).getByRole('heading', { name: 'Your post' })).toBeVisible();
  await sheet(b)
    .getByRole('button', { name: /^Delete post/ })
    .click();
  await expect(said(b)).toContainText('Post deleted');
  await expect(b).toHaveURL(/#feed$/);
  await expect(app(b).getByRole('article', { name: /^You: Finished / })).toHaveCount(0);
  // Opening the app again sends the card again: the post doesn't come back.
  await b.reload();
  await toFeed(b);
  // An empty feed says so in one line (readiness R8).
  await expect(app(b).getByText('No posts yet.')).toBeVisible();
  await expect(app(b).getByText('Loading…')).toHaveCount(0);
  await expect(app(b).getByText('Can’t reach your account')).toHaveCount(0);
  await expect(app(b).getByRole('article')).toHaveCount(0);
  await expect(app(b).getByText(/Workouts, study targets and exams/)).toHaveCount(0);
  // (Opened afresh: Feed looks again at most every few seconds, so a reload stands for coming back later.)
  await a.reload();
  await toFeed(a);
  await expect(app(a).getByRole('article', { name: /^Sam: Finished / })).toHaveCount(0);
  await a.context().close();
  await b.context().close();
});

test('Home is Today | Feed: arrow keys move between them, and Friends is Feed’s top-bar button (layout D)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const a = await open(browser, baseURL, who('fdtabsa@example.com'), 'Alex');
  await chooseHandle(a, `al_tabs${again()}`);
  await toFeed(a);
  const feed = app(a).getByRole('tab', { name: 'Feed' }),
    todayTab = app(a).getByRole('tab', { name: 'Today' });
  await expect(feed).toHaveAttribute('aria-selected', 'true');
  await expect(app(a).getByText('Loading…')).toHaveCount(0);
  await expect(app(a).getByText('Can’t reach your account')).toHaveCount(0);
  await expect(app(a).getByText(/Workouts, study targets and exams/)).toHaveCount(0);
  await feed.focus();
  await a.keyboard.press('ArrowLeft');
  await expect(todayTab).toHaveAttribute('aria-selected', 'true');
  await expect(todayTab).toBeFocused();
  await expect(a).toHaveURL(/#today$/);
  await a.keyboard.press('End');
  await expect(feed).toHaveAttribute('aria-selected', 'true');
  await expect(feed).toBeFocused();
  await bar(a)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(app(a).getByRole('heading', { name: 'Following' })).toBeVisible();
  // Back from Friends goes to Feed.
  await a.goBack();
  await expect(feed).toHaveAttribute('aria-selected', 'true');
  await a.context().close();
});

test('at 320px in dark: the feed and a post fit, with 44px targets', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const size = { width: 320, height: 640 };
  const { a, b } = await samWorkedOut(browser, baseURL, 'narrow', { size, dark: true });
  await expect(async () => {
    await toFeed(a);
    await expect(app(a).getByRole('article', { name: /^Sam: Finished / })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30000 });
  const fits = async (where: string) => {
    await a.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
    expect(await a.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(320);
    const small = await app(a)
      .locator('button:visible, input:visible')
      .evaluateAll((els) =>
        els
          .map((e) => ({ t: e.getAttribute('aria-label') ?? e.textContent ?? '', h: e.getBoundingClientRect().height }))
          .filter((x) => x.h < 44),
      );
    expect(small, where).toEqual([]);
  };
  await fits('feed');
  await app(a)
    .getByRole('article', { name: /^Sam: Finished / })
    .getByRole('button', { name: /^Comment, / })
    .click();
  await app(a).getByRole('textbox', { name: 'Add a comment' }).fill('Nice one');
  await app(a).getByRole('button', { name: 'Post', exact: true }).click();
  await expect(app(a).getByRole('listitem').filter({ hasText: 'Nice one' })).toBeVisible();
  await fits('post');
  await a.context().close();
  await b.context().close();
});
