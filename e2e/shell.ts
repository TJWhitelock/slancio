// Helpers for the app shell: Settings opens over the tabs and hides the tab bar until it is closed.
import { type CDPSession, expect, type Locator, type Page } from '@playwright/test';
import { addSubject, logFood, pickBorn, pickChoice, pickSplit, pickTicks, pickTime } from './pick.ts';

/** Closes Settings if it is open (on its hub or any of its pages) as Escape does, or minimises workout mode, and
 *  waits for the tab bar. */
export async function closeSettings(page: Page): Promise<void> {
  const settings = page.locator('#app.v-more'),
    workout = page.locator('#app.v-workout'),
    tabs = page.locator('#tabs');
  await expect(tabs.or(settings).or(workout)).toBeVisible({ timeout: 15000 });
  if (await settings.count()) await page.keyboard.press('Escape');
  // Workout mode covers the tabs too: minimised, it leaves them (and the workout) as they were.
  if (await workout.count()) await page.getByRole('button', { name: 'Minimise workout' }).click();
  await expect(tabs).toBeVisible();
}
/** Opens the You tab (the owner's navigation, 11 Dec; it was a layer behind the initial button in Phase L1) on its
 *  Progress view. Settings and the pages are drawn over the tabs, so any of them open is closed first. */
export async function openYou(page: Page): Promise<void> {
  await closeSettings(page);
  await page.locator('#tabs').getByRole('button', { name: 'You', exact: true }).click();
  await expect(page.locator('#app.v-you')).toBeVisible();
  const progress = page.getByRole('tab', { name: 'Progress' });
  if ((await progress.getAttribute('aria-selected')) !== 'true') await progress.click();
}
/** You's "this week" Study tile (the owner's navigation, 11 Dec: the week's study was the Study tab's top line). Opens
 *  the You tab. */
export async function youStudy(page: Page): Promise<Locator> {
  await openYou(page);
  return page.locator('#app dl.figs > div', { has: page.locator('dt', { hasText: /^Study$/ }) }).locator('dd');
}
/** Today's weigh-in from You, without changing the day on Today: Trends' "Log body" (on its charts, so once there is
 *  data), then Weigh-in. (You's own "Add a weigh-in" button went with the owner's navigation, 11 Dec: its Body section
 *  is a row to the Body log.) */
export async function weighFromYou(page: Page): Promise<void> {
  await toTrends(page);
  await page.getByRole('button', { name: 'Log body' }).first().click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Weigh-in/ })
    .click();
  await expect(page.locator('#sheet').getByLabel('Weight in kg')).toBeVisible();
}
/** Today's weigh-in from Today's add button, on today (for a new person, whose Trends has no charts yet). */
export async function weighToday(page: Page): Promise<void> {
  await toTab(page, 'Today');
  const back = page.getByRole('button', { name: 'Back to today' });
  if (await back.count()) await back.click();
  await page.getByRole('button', { name: 'Add to today' }).click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Weigh-in/ })
    .click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Morning weigh-in' })).toBeVisible();
}
/** Opens Settings: the You tab, then the gear in its top bar (You's Settings row in Phase L1). */
export async function openSettings(page: Page): Promise<void> {
  await openYou(page);
  await page.locator('#app').getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.locator('#app .navbar h1', { hasText: 'Settings' })).toBeVisible();
}
/** Friends settings (owner, 17 Dec): a row on Settings, no longer a gear on Friends. */
export async function openFriendsSettings(page: Page): Promise<void> {
  await openSettings(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Friends\b/ })
    .click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Friends settings' })).toBeVisible();
}
/** Trends (the charts that were Progress's), a page of You since Phase L1. */
export async function toTrends(page: Page): Promise<void> {
  await openYou(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Trends/ })
    .click();
  await expect(page.locator('#app .navbar h1', { hasText: 'Trends' })).toBeVisible();
}
/** Week review (the week view that was Progress's), a page of You since Phase L1. */
export async function toWeekReview(page: Page): Promise<void> {
  await openYou(page);
  await page
    .locator('#app')
    .getByRole('button', { name: /^Week review/ })
    .click();
  await expect(page.locator('#app .navbar h1', { hasText: 'Week review' })).toBeVisible();
  // On a Monday or Tuesday the row opens last week (combined review, 14 Dec): this helper is for this week's.
  const back = page.getByRole('button', { name: 'Back to this week' });
  if (await back.isVisible()) await back.click();
}
/** Goes to a tab from wherever the app is: Settings, which covers the tab bar, is closed first. */
export async function toTab(page: Page, name: string): Promise<void> {
  await closeSettings(page);
  await goTab(page, name);
}
/** Where you are: the segment chosen under the top bar, or You, or (no segments) the Health or Study tab. Its text is
 *  the old tab's name (Today, Feed, Exercise, Nutrition or You), or Health, or Study. */
export const here = (p: Page): Locator =>
  p.locator(
    '#app .segtabs [role="tab"][aria-selected="true"], #tabs button.t-you[aria-current="page"], #app:not(:has(.segtabs)) ~ #tabs button.t-health[aria-current="page"], #tabs button.t-study[aria-current="page"]',
  );
/**
 * The tab bar (13 Dec) is Home, Health, Study and You; Today and Feed are Home's segments, Exercise and Nutrition
 * Health's (with no segment bar when only one is on). Goes to any of them by its old tab name, as a person would: the
 * bottom tab, then the segment.
 */
export async function goTab(page: Page, name: string): Promise<void> {
  const group =
    name === 'Today' || name === 'Feed' ? 'Home' : name === 'You' ? 'You' : name === 'Study' ? 'Study' : 'Health';
  const bottom = page.locator('#tabs button', { hasText: group });
  await bottom.click();
  // Drawn before the segments are counted (review r2).
  await expect(bottom).toHaveAttribute('aria-current', 'page');
  if (group === 'You' || group === 'Study') return;
  // Feed's name says when something is new ("Feed, 1 new notification").
  const seg = page.getByRole('tablist', { name: group }).getByRole('tab', { name: new RegExp(`^${name}(,|$)`) });
  // Health with one area on has no segments: the tab is that area already.
  if (group === 'Health' && !(await page.getByRole('tablist', { name: 'Health' }).count())) return;
  if ((await seg.getAttribute('aria-selected')) !== 'true') await seg.click();
  await expect(seg).toHaveAttribute('aria-selected', 'true');
}
/** Opens Today's notices row (combined review, 14 Dec), so the cards it stacks (the end-date question, a finished
 *  goal, the week's review, Advent) show. It stays open until closed. */
export async function openNotices(page: Page): Promise<void> {
  const row = page.locator('button.noticerow');
  await expect(row).toBeVisible();
  if ((await row.getAttribute('aria-expanded')) === 'false') await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
}
/**
 * Opens the day's Day off sheet as a person would (combined review, 14 Dec): "This day" in Today's top bar, then its
 * Day off row. The day on screen is the one it is for.
 */
export async function dayOff(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'This day', exact: true }).click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^Day off/ })
    .click();
}
/**
 * Opens "add something to today" as a person would: the add button at the foot of Today, then its first row ("To-do",
 * the form for a block or a reminder on this day).
 */
export async function addToToday(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add to today' }).click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^To-do/ })
    .click();
  await expect(page.locator('#sheet').getByLabel('What is it')).toBeVisible();
}

/**
 * Opens today's workout full screen: the one under way (Train's "Resume workout"), or a new one started from Train
 * ("Start workout", or the first workout in "···", "Choose another" when the class is up next).
 */
export async function toWorkout(page: Page): Promise<void> {
  const mode = page.locator('#app.v-workout');
  if (await mode.count()) return;
  await toTab(page, 'Exercise');
  const app = page.locator('#app'),
    start = app.getByRole('button', { name: 'Start workout' }),
    resume = app.getByRole('button', { name: 'Resume workout' }),
    more = app.locator('.traincard').getByRole('button', { name: 'More for this workout' });
  await expect(start.or(resume).or(more).first()).toBeVisible();
  if (await resume.count()) await resume.click();
  else if (await start.count()) await start.click();
  else await chooseAnother(page, 0);
  await expect(mode).toBeVisible();
}
/** Exercise's "···" (Phase L1: it was a button of its own), then "Choose another", and (with `pick`) its workout at that
 *  position. */
export async function chooseAnother(page: Page, pick?: number): Promise<void> {
  await page.locator('#app .traincard').getByRole('button', { name: 'More for this workout' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Choose another' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Choose another workout' })).toBeVisible();
  if (pick != null) await page.locator('#sheet').getByRole('radio').nth(pick).click();
}
/** Workout mode's Finish with sets still to do: it asks first, and this answers Finish. */
export async function finishWorkout(page: Page): Promise<void> {
  await page.locator('.wbar').getByRole('button', { name: 'Finish', exact: true }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: /^Finish with \d+ of \d+ sets\?$/ })).toBeVisible();
  await sheet.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.locator('#app.v-workout')).toHaveCount(0);
}
/** Workout mode's "···", then "Swap workout": the sheet to change or cancel the day's session. */
export async function swapWorkout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'More for this workout' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Swap workout' }).click();
  await expect(page.locator('#sheet').getByRole('heading', { name: 'Choose another workout' })).toBeVisible();
}

/** One CDP session per page, so a touch begun in one call can be moved and ended in the next. */
const touchSessions = new WeakMap<Page, CDPSession>();
async function touchAt(page: Page, type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0): Promise<void> {
  let cdp = touchSessions.get(page);
  if (!cdp) {
    cdp = await page.context().newCDPSession(page);
    touchSessions.set(page, cdp);
  }
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
}
/**
 * A finger on the middle of `target`, moved by (dx, dy) in small steps and lifted, as on a phone (the page needs a
 * context with hasTouch). With `hold`, the finger stays down until the returned function lifts it.
 */
export async function swipe(
  page: Page,
  target: Locator,
  dx: number,
  dy = 0,
  hold = false,
): Promise<() => Promise<void>> {
  await target.scrollIntoViewIfNeeded();
  const b = await target.boundingBox();
  if (!b) throw new Error('nothing to swipe');
  // Start a little left of the middle, so a long swipe right stays on the screen.
  const x0 = b.x + Math.min(b.width / 2, 140),
    y0 = b.y + b.height / 2,
    steps = 12;
  await touchAt(page, 'touchStart', x0, y0);
  for (let i = 1; i <= steps; i++) {
    await touchAt(page, 'touchMove', x0 + (dx * i) / steps, y0 + (dy * i) / steps);
    await page.waitForTimeout(16);
  }
  const lift = async (): Promise<void> => {
    await touchAt(page, 'touchEnd');
    // Let the row settle (200ms) before the next step looks at it.
    await page.waitForTimeout(300);
  };
  if (!hold) await lift();
  return lift;
}

/**
 * A time last week for the phone's clock: Monday of last week plus `plus` days, at h:m on the runner's clock.
 * - Tuesday to Sunday (`plus` 1 to 6) has earlier days in its week on whatever day the tests run. This week has none
 *   on a real Monday.
 * - Every time last week is before the server's now, so the page is never ahead of it. A save stamped more than a day
 *   ahead of the server's clock is refused (src/worker/api.ts, isSave).
 * - Other values of `plus` give the days around that week, for a test's other days and labels.
 * Each call reads the runner's clock, so a value worked out once keeps its week if the run crosses midnight on Sunday.
 */
export function lastWeek(plus: number, h = 12, m = 0): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7) - 7 + plus, h, m);
}

/**
 * Logs a meal the way a person does now: Today is a day plan (option A, 16 Dec), so the meal's row there opens Diet;
 * the meal's row on Diet opens its sheet (Phase I: a meal row is an idea, never ticked by a tap), and "I had the idea"
 * logs it. Back on Today after. `slot` is the meal's name ("Breakfast").
 */
export async function hadIdea(page: Page, slot = 'Breakfast'): Promise<void> {
  await page.locator('ul.timeline li.row.plan', { hasText: slot }).locator('button.rowbtn').click();
  await expect(here(page)).toHaveText(/Nutrition|Health/);
  await page.locator('#app li.row.meal', { hasText: slot }).locator('button.rowbtn').first().click();
  await page
    .locator('#sheet')
    .getByRole('button', { name: /^I had the idea/ })
    .click();
  await expect(page.locator('#sheet')).toBeHidden();
  await goTab(page, 'Today');
}

/** The first run (14 Dec): Get started, About you (names and a username), the areas (all four unless given), and
 *  Create my plan, landing on Today. */
export async function firstRun(
  page: Page,
  o: {
    first?: string;
    last?: string;
    handle?: string;
    areas?: string[];
    flow?: 'finish' | 'stay';
    /** 'stay': stop on Your health (with flow 'stay'); otherwise it is skipped. */
    health?: 'stay';
  } = {},
): Promise<void> {
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('First name').fill(o.first ?? 'Robin');
  await page.getByLabel('Last name').fill(o.last ?? 'Kerr');
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  // Month and year of birth (17 Dec).
  await pickBorn(page, 'March', 1996);
  const h = page.locator('#fr-handle');
  if (await h.isVisible()) await h.fill(o.handle ?? `u${Math.random().toString(36).slice(2, 12)}`);
  for (const a of o.areas ?? ['Exercise', 'Nutrition', 'Study', 'Your week'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await page.getByRole('button', { name: 'Create my plan' }).click();
  if (o.flow === 'stay') {
    if (o.health !== 'stay') await skipHealth(page);
    return;
  }
  await setupFlow(page);
  await expect(page.locator('#tabs')).toBeVisible();
}

/** Your health (20 Dec), when the first run shows it (Exercise or Nutrition chosen): Skip. */
export async function skipHealth(page: Page): Promise<void> {
  const h = page.locator('#fl-h');
  await expect(h).toBeVisible();
  if ((await h.textContent()) !== 'Your health') return;
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(h).not.toHaveText('Your health');
}

/** First run phase 1 (15 Dec): answers each set-up screen as a plan from before had it (3 workouts of your own, no
 *  diet restriction, 2,000 kcal and 100 g protein, 5 h of study a week, up at 07:00 and to bed at 22:30, the gym on
 *  Mondays, Wednesdays and Fridays, the split's days, at 18:00 for an hour), then Go to Today. `own` answers a screen another way
 *  (health, exercise, nutrition, study or week). Your health is skipped unless `own.health` answers it. */
export async function setupFlow(page: Page, own: Record<string, () => Promise<void>> = {}): Promise<void> {
  const h = page.locator('#fl-h'),
    pick = (group: string, name: string | RegExp) =>
      page
        .getByRole('radiogroup', { name: group })
        .getByRole('radio', { name, exact: typeof name === 'string' })
        .click();
  for (let i = 0; i < 7; i++) {
    await expect(h).toBeVisible();
    const t = (await h.textContent()) ?? '';
    if (t === 'Your plan') break;
    // Your health (20 Dec): straight after About you with Exercise or Nutrition; skipped unless a test answers it.
    if (t === 'Your health' && !own.health) {
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      await expect(h).not.toHaveText(t);
      continue;
    }
    // Habits (17 Dec): the step before the last look; none picked here.
    if (t === 'Habits') {
      await page.getByRole('button', { name: 'Not now', exact: true }).click();
      await expect(h).not.toHaveText(t);
      continue;
    }
    const mine = own[t === 'Your week' ? 'week' : t === 'Your health' ? 'health' : t.toLowerCase()];
    if (mine) await mine();
    else if (t === 'Exercise') {
      // What do you want to plan? (18 Dec), then the Gym rows, each a list.
      await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
      await pickChoice(page, 'Workouts a week', '3');
      await pickChoice(page, 'Where', 'Gym');
      await pickChoice(page, 'Experience', 'Some');
      await pickChoice(page, 'Aim', 'General fitness');
      await pickSplit(page, /^I’ll build my own/);
    } else if (t === 'Nutrition') {
      await pick('What do you eat?', 'Everything');
      await pickTicks(page, 'Allergies', ['None']);
      await logFood(page, 'Track macros');
      await pick('A daily goal for calories and protein', 'I know my numbers');
      await page.getByLabel('Calories', { exact: true }).fill('2000');
      await page.getByLabel('Protein (g)').fill('100');
      await pick('How often you weigh in', 'Never');
    } else if (t === 'Study') {
      await addSubject(page, 'Study', 'Week', 5, 0);
    } else if (t === 'Your week') {
      await pickTime(page, 'Wake up', '07:00');
      await pickTime(page, 'Go to bed', '22:30');
      await pick('Do you work set hours?', 'No');
      // C5: with a split the gym days are its days (Mon, Wed, Fri), filled in; without one, picked here.
      const gym = page.getByRole('group', { name: 'Days you could go to the gym' }),
        split = page.getByRole('group', { name: 'Gym days' });
      if (await gym.isVisible())
        for (const d of ['Mon', 'Wed', 'Fri', 'Sat'])
          await gym.getByRole('button', { name: new RegExp(`^${d}`) }).click();
      if ((await gym.isVisible()) || (await split.isVisible())) {
        await pickTime(page, 'Gym time', '18:00');
        await pick('Session length', '60 min');
      }
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(h).not.toHaveText(t);
  }
  await page.getByRole('button', { name: 'Go to Today' }).click();
}

/** Switches areas on in Settings → What you track (each then has its set-up card), and goes back to Today. */
export async function switchOn(page: Page, areas: string[]): Promise<void> {
  await openSettings(page);
  await page.getByRole('button', { name: /^What you track/ }).click();
  for (const a of areas) {
    const sw = page.getByRole('switch', { name: new RegExp(`^${a}`) });
    if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
  }
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  await closeSettings(page);
  await toTab(page, 'Today');
}

/** Taps a Back that comes straight after another Back, again until `arrived` passes. The app ignores a Back tapped
 *  before the browser has finished the last one (a double tap), and on CI's Chrome that lasts past the address change
 *  (PR 77: the page stayed on Notifications). Each page's Back has its own name, so a tap that did work is never
 *  repeated on the next page: there the button isn't found, and only `arrived` is tried again. */
export async function backAgain(page: Page, name: string, arrived: () => Promise<void>): Promise<void> {
  await expect(async () => {
    const b = page.getByRole('button', { name, exact: true });
    if (await b.isVisible()) await b.click({ timeout: 2000 });
    await arrived();
  }).toPass({ timeout: 15000, intervals: [300, 600, 1000] });
}
