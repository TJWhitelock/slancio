// Helpers for the app shell: Settings opens over the tabs and hides the tab bar until it is closed.
import { type CDPSession, expect, type Locator, type Page, test } from '@playwright/test';
import {
  addSubject,
  exerciseSessions,
  type FoodAnswer,
  logFood,
  pickBorn,
  pickChip,
  pickOption,
  pickTicks,
  pickTime,
} from './pick.ts';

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
/** What is read out only (toast plan, 22 Dec): a change that is there on screen shows no message, and its words go to
 *  this hidden live region for screen readers. */
export const said = (p: Page): Locator => p.locator('#said');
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
/** Adds food with no meal from the Nutrition tab's Add food (meal by meal): what it was and its protein. The "Anything
 *  else" section and its quick protein chips went (batch E, review #22). */
export async function addFoodNow(page: Page, name: string, protein: number): Promise<void> {
  await page.locator('#app').getByRole('button', { name: 'Add food', exact: true }).click();
  const sheet = page.locator('#sheet');
  await sheet.getByLabel('What was it').fill(name);
  await sheet.getByLabel('Protein (g)').fill(String(protein));
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toHaveCount(0);
}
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
 *  goal, the week's review) show. It stays open until closed. */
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

/** Today's week strip one week back (-1) or on (1), as a screen reader does it: the strip's Last week and Next week
 *  buttons are off the screen (owner, 28 Dec: the arrows went; a swipe or the arrow keys change week). */
export async function stripWeek(page: Page, dir: -1 | 1): Promise<void> {
  await page
    .locator('.daynav')
    .getByRole('button', { name: dir < 0 ? 'Last week' : 'Next week' })
    .dispatchEvent('click');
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
 * the meal's row on Diet opens its sheet, and "Type what you had" logs it (food rework, 22 Dec: no ideas). With Tick
 * meals, today's meal opens its sheet on Today itself (fine comb 30 Dec, M2). Back on Today after. `slot` is the
 * meal's name ("Breakfast").
 */
export async function logMeal(page: Page, slot = 'Breakfast', what = 'Porridge'): Promise<void> {
  await page.locator('ul.timeline li.row.plan', { hasText: slot }).locator('button.rowbtn').click();
  const sheet = page.locator('#sheet'),
    meal = page.locator('#app li.row.meal', { hasText: slot }).locator('button.rowbtn').first();
  // One or the other: the sheet over Today, or Diet's own meal row.
  await expect(sheet.or(meal)).toBeVisible();
  if (!(await sheet.isVisible())) {
    await expect(here(page)).toHaveText(/Nutrition|Health/);
    await meal.click();
  }
  await sheet.getByRole('button', { name: 'Type what you had' }).click();
  await sheet.getByLabel('What you ate').fill(what);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await goTab(page, 'Today');
}

/** The username, in About you's sheet for Friends (onboarding redesign, 20 Dec): the row's Change, the field, Done. */
export async function setHandle(page: Page, handle: string): Promise<void> {
  await page.getByRole('button', { name: /And a photo, for Friends/ }).click();
  const sheet = page.locator('#sheet');
  await sheet.locator('#fr-handle').fill(handle);
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** About you (14 Dec; two pages from 20 Dec; slimmed 23 Dec): Get started; names, sex and born, Next; the areas (all
 *  three unless given; "Your week" is no longer one, it is always planned), and Next. The username is set on Friends.
 *  `quick`: the slim first run's pages follow; otherwise the phone's slim marker is taken away and the page reloaded,
 *  so the full pages follow (as an account part-way through the full first run sees them, and as Fine-tune does). */
export async function aboutYou(
  page: Page,
  o: {
    first?: string;
    last?: string;
    handle?: string;
    areas?: string[];
    quick?: boolean;
    /** Your day, asked first for Exercise, Study or Habits (set-up audit C2): answered here (up at 07:00, to bed at
     *  22:30, no set work hours) unless false, so a spec carries on at the page it is about. */
    day?: boolean;
  } = {},
): Promise<void> {
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('First name').fill(o.first ?? 'Robin');
  await page.getByLabel('Last name (optional)').fill(o.last ?? 'Kerr');
  await page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Female' }).click();
  // Month and year of birth (17 Dec).
  await pickBorn(page, 'March', 1996);
  if (await page.getByRole('button', { name: /And a photo, for Friends/ }).isVisible())
    await setHandle(page, o.handle ?? `u${Math.random().toString(36).slice(2, 12)}`);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('What should Slancio plan?');
  const areas = o.areas ?? ['Exercise', 'Nutrition', 'Study', 'Your week'];
  for (const a of areas.filter((x) => x !== 'Your week'))
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  if (o.day !== false) await answerDay(page);
  if (o.quick) return;
  // The full pages: the slim marker taken away, and the app opened again where the flow is.
  const h = page.locator('#fl-h');
  await expect(h).not.toHaveText('What should Slancio plan?', { timeout: 15000 });
  await page.evaluate(() => localStorage.removeItem('plantracker:setupquick'));
  // Your week picked, as a first run started before could (no longer a choice, 23 Dec): the plan made with it on and
  // still to set up, as such a first run left it.
  // Exercise, Study or Habits bring Your day anyway (set-up audit C2), asked first.
  if (areas.includes('Your week') && !areas.some((a) => ['Exercise', 'Study', 'Habits'].includes(a)))
    await plannerToSetUp(page);
  await page.reload();
  await expect(page.locator('section.flowstep')).toBeVisible({ timeout: 15000 });
}

/** Your day, when set-up shows it (first, set-up audit C2): up at 07:00, to bed at 22:30, no set work hours; Next. */
export async function answerDay(page: Page): Promise<void> {
  const h = page.locator('#fl-h');
  await expect(h).not.toHaveText('What should Slancio plan?', { timeout: 15000 });
  const week = page.locator('section.flowstep[data-page="week"]');
  if (!(await week.count())) return;
  await DEFAULTS.week?.(page, {});
  await week.locator(':scope > button.btn:not(.tonal):not(.text)').click();
  await expect(week).toHaveCount(0);
}
/** A new plan's Your week switched on and still to set up, on the account (as a first run started before 23 Dec, with
 *  Your week picked, left it), through the server as the app saves. The phone takes it at its next load. */
export async function plannerToSetUp(page: Page): Promise<void> {
  // The plan has reached the account.
  let doc: { t: number; data: { settings: { setup?: { todo?: string[]; planner?: boolean } } } } | undefined,
    user = '';
  await expect(async () => {
    const got = await page.request.get('/api/docs', { headers: { Accept: 'application/json' } });
    const j = (await got.json()) as { user: string; docs: Record<string, typeof doc> };
    user = j.user;
    doc = j.docs.cfg;
    expect(doc).toBeTruthy();
  }).toPass({ timeout: 15000 });
  if (!doc) throw new Error('no plan');
  const setup = doc.data.settings.setup ?? {};
  doc.data.settings.setup = {
    ...setup,
    planner: true,
    todo: [...new Set([...(setup.todo ?? []), 'planner'])],
  };
  const r = await page.request.put('/api/docs/cfg', {
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', 'X-Slancio-Account': user },
    data: { base: doc.t, data: doc.data },
  });
  if (!r.ok()) throw new Error(`plannerToSetUp: PUT cfg ${r.status()} ${await r.text()}`);
  // This phone's copy of the plan goes, so the next load takes the account's (as a second phone would).
  await page.evaluate(() => {
    localStorage.removeItem('plantracker:cfg');
    const sv = JSON.parse(localStorage.getItem('plantracker:sv') ?? '{}') as Record<string, unknown>;
    delete sv.cfg;
    localStorage.setItem('plantracker:sv', JSON.stringify(sv));
  });
}
/** The first run (14 Dec): About you, then the set-up flow, landing on Today. */
export async function firstRun(
  page: Page,
  o: {
    first?: string;
    last?: string;
    handle?: string;
    areas?: string[];
    flow?: 'finish' | 'stay';
    quick?: boolean;
    /** false: Your day is left for the spec to answer (set-up audit C2: it comes first). */
    day?: boolean;
  } = {},
): Promise<void> {
  // Only Your week (no longer a choice, 23 Dec: it is in every plan): Study is picked, then "Don't plan Study" on its
  // first page, so the plan has Your week alone with Study still to set up if it is switched on later, as before.
  const plannerOnly = !!o.areas?.length && o.areas.every((a) => a === 'Your week');
  await aboutYou(page, plannerOnly ? { ...o, areas: ['Study', 'Your week'] } : o);
  if (plannerOnly) {
    // Your day was answered first (set-up audit C2): Study dropped, set-up goes on to Your first week.
    await page.getByRole('button', { name: /^Don’t plan Study/ }).click();
    await expect(page.locator('section.flowstep[data-page="study"]')).toHaveCount(0);
  }
  if (o.flow === 'stay') {
    const h = page.locator('#fl-h');
    await expect(h).toBeVisible();
    // About you's second page has the same heading id: wait until Create my plan has moved on.
    await expect(h).not.toHaveText('What should Slancio plan?', { timeout: 15000 });
    return;
  }
  await setupFlow(page);
  await expect(page.locator('#tabs')).toBeVisible();
}

/** An answer to one page of the set-up flow, by its key (data-page): a page's default takes it from here. */
export type FlowAnswers = Record<string, string | readonly string[]>;
type PageDo = (page: Page, a: FlowAnswers) => Promise<void>;
const radio = (page: Page, group: string, name: string | RegExp) =>
  page
    .getByRole('radiogroup', { name: group })
    .getByRole('radio', { name, exact: typeof name === 'string' })
    .click();
/** Design B (Tom, 1 Jan): one activity's experience on the Cardio page (or a sheet): the history stop, "At the moment?"
 *  and "When did you stop?" where asked, then how long (a swim: how far) you can keep going today. */
export interface ExpAnswer {
  hist: string;
  now?: 'Yes, most weeks' | 'Had a break';
  brk?: string;
  today: string;
}
const ING: Record<string, string> = { run: 'Running', cycle: 'Cycling', swim: 'Swimming', row: 'Rowing' };
const VERB: Record<string, string> = { run: 'run', cycle: 'ride', row: 'row' };
export const todayQ = (act: string): string =>
  act === 'swim'
    ? 'How far can you swim today without stopping, at an easy pace?'
    : `How long can you ${VERB[act]} today, at a pace where you could chat?`;
export async function answerExp(page: Page, act: string, a: ExpAnswer): Promise<void> {
  // The first radiogroup of that name: the scale (the list under it is the same steps, hidden unless the text is large).
  const scale = page.getByRole('radiogroup', { name: `${ING[act]} experience`, exact: true }).first();
  await scale
    .getByRole('radio', { name: new RegExp(`^${a.hist}:`) })
    .first()
    .check();
  if (a.now)
    await page
      .getByRole('radiogroup', { name: `${ING[act]} at the moment?`, exact: true })
      .getByRole('radio', { name: a.now, exact: true })
      .click();
  if (a.brk) await pickChip(page.getByRole('group', { name: 'When did you stop?', exact: true }), a.brk);
  await pickChip(page.getByRole('group', { name: todayQ(act as never), exact: true }), a.today);
}
/** Your cardio goal in set-up (1 Jan): one of its three rows (General fitness, Go further, Get quicker). */
export async function pickGoal(page: Page, aim: string): Promise<void> {
  await page
    .getByRole('radiogroup', { name: 'What’s your goal?', exact: true })
    .getByRole('radio', { name: new RegExp(`^${aim}`) })
    .click();
}
/** From the Cardio page on to Your cardio week, with General fitness (or `aim`) on the goal page between them. */
export async function toCardioWeek(page: Page, aim = 'General fitness'): Promise<void> {
  const next = page.locator('section.flowstep > button.btn:not(.tonal):not(.text)');
  await next.click();
  await expect(page.locator('#fl-q')).toHaveText('Your cardio goal');
  await pickGoal(page, aim);
  await next.click();
  await expect(page.locator('#fl-q')).toHaveText('Your cardio week');
}
/** Train for something's gym questions (set-up audit C20, 1 Jan: answered before a new plan saves): the Recommended
 *  row of "Gym days during this plan" and "Yes (Recommended)" to lining up the easier weeks, where asked. */
export async function answerGym(where: Locator): Promise<void> {
  const rows = where.getByRole('radiogroup', { name: 'Gym days during this plan' }).getByRole('radio');
  if ((await rows.count()) && !(await rows.and(where.locator('[aria-checked="true"]')).count())) {
    const rec = rows.filter({ hasText: '(Recommended)' });
    await ((await rec.count()) ? rec.first() : rows.first()).click();
  }
  const line = where.getByRole('radiogroup', { name: 'Line up your gym easier weeks with the plan’s?' });
  if ((await line.count()) && !(await line.getByRole('radio', { checked: true }).count()))
    await line.getByRole('radio', { name: 'Yes (Recommended)' }).click();
}
/** Train for something (1 Jan): "Your goal", Go further or Get quicker, in the sheet (or any box holding it). */
export async function pickAim(where: Locator, aim: 'Go further' | 'Get quicker'): Promise<void> {
  await where
    .getByRole('radiogroup', { name: 'Your goal', exact: true })
    .getByRole('radio', { name: aim, exact: true })
    .click();
}
/** The old run question's answers, as design B asks them: a run/walk answer is a beginner's; 30 minutes or more with
 *  how long you've run regularly: a new runner, a regular or an experienced runner, running now. */
export async function runAnswer(page: Page, ans = '30 minutes or more', rf = '3–12 months'): Promise<void> {
  const today =
    (
      {
        'I’d rather start with walking': 'Walk first',
        'About 5 minutes': '5 to 10 minutes',
        'About 10 minutes': '5 to 10 minutes',
      } as Record<string, string>
    )[ans] ?? ans;
  if (today !== '30 minutes or more') return answerExp(page, 'run', { hist: 'Beginner', today });
  if (rf === 'Under 3 months') return answerExp(page, 'run', { hist: 'New runner', today });
  return answerExp(page, 'run', {
    hist: rf === 'A year or more' ? 'Experienced' : 'Regular',
    now: 'Yes, most weeks',
    today,
  });
}
/** A stepper (L3, F2: "Not set" to start with) taken to `n` with its plus, or its minus when past it. */
export async function stepTo(page: Page, label: string, n: string): Promise<void> {
  const g = page.getByRole('group', { name: label, exact: true }),
    out = g.locator('output');
  for (let i = 0; i < 8 && (await out.textContent()) !== n; i++) {
    const now = Number(await out.textContent());
    await g
      .getByRole('button', {
        name: `${Number.isNaN(now) || now < Number(n) ? 'More' : 'Fewer'}, ${label.toLowerCase()}`,
      })
      .click();
  }
  await expect(out).toHaveText(n);
}
/** "Sessions a week" with several activities (L3, F2: each Not set to start with): 1 for each not set yet. */
export async function perEach(page: Page): Promise<void> {
  const g = page.getByRole('group', { name: 'Sessions a week', exact: true });
  if (!(await g.count())) return;
  for (const row of await g.locator('.peract').all())
    if ((await row.locator('output').textContent()) === 'Not set')
      await row.getByRole('button', { name: /^More / }).click();
  await expect(g.locator('output', { hasText: 'Not set' })).toHaveCount(0);
}
/** The ride, swim and row experience on the Cardio page, as runs are answered by default: Regular, at it now, 30
 *  minutes (400 m) or more (`cardio-cycle` and so on: "Beginner" for a new one under 30 minutes). Only those asked. */
export async function answerAbility(page: Page, a: FlowAnswers = {}): Promise<void> {
  for (const k of ['cycle', 'swim', 'row']) {
    const g = page.getByRole('radiogroup', { name: `${ING[k]} experience`, exact: true });
    if (!(await g.count())) continue;
    const over = k === 'swim' ? '400 m or more' : '30 minutes or more',
      under = k === 'swim' ? 'Under 400 m' : 'Under 30 minutes';
    if (a[`cardio-${k}`] === 'Beginner') await answerExp(page, k, { hist: 'Beginner', today: under });
    else await answerExp(page, k, { hist: 'Regular', now: 'Yes, most weeks', today: over });
  }
}
/** "Days you could lift" or "Days you could do cardio" (G5): taps each day named (Monday…), on a page where none is on
 *  yet. */
export async function tapDays(page: Page, group: string, days: readonly string[]): Promise<void> {
  const g = page.getByRole('group', { name: group, exact: true });
  for (const d of days) await g.getByRole('button', { name: new RegExp(`^${d}`) }).click();
}
/** The line under "Days you could do cardio" with weight training planned too (G5). */
const WITH_WEIGHTS = 'Cardio only goes on these days, on a weights day only when the others are taken.';
/**
 * Each page's answer as a plan from before had it (onboarding redesign, 20 Dec: a page a question): the gym, 3 of your
 * own workouts on the split's days at 18:00; no diet restriction, 2,000 kcal and 100 g protein; 5 h of study a week; up
 * at 07:00 and to bed at 22:30, no set work hours. `answers` changes a simple page's answer by its key.
 */
export const DEFAULTS: Record<string, PageDo> = {
  // Exercise › Your week (27 Dec, Option A): Weight training; the gym, Some, General fitness; Monday, Wednesday and
  // Friday, 3 sessions of about 45 minutes; no set sessions; the week as suggested (Next).
  'ex-plan': async (page, a) => {
    const what = page.getByRole('group', { name: 'What do you want to plan?' });
    for (const w of [a['ex-plan'] ?? ['Weight training']].flat()) await pickChip(what, w);
  },
  'ex-lift-week': async (page, a) => {
    await tapDays(page, 'Days you could lift', [a['ex-days'] ?? ['Monday', 'Wednesday', 'Friday']].flat());
    // Not set to start with (L3, F2): 3 unless given.
    await stepTo(page, 'Weight training sessions a week', String(a['ex-lifts'] ?? '3'));
    await pickChip(page.getByRole('group', { name: 'How long', exact: true }), String(a['ex-mins'] ?? '45 min'));
    // The Start time is always asked (31 Dec) and optional: set where given, else 18:00 only for a plan with Your day
    // on already (Your week picked, as a first run started before the slim one could); otherwise left blank.
    const dayOn = await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem('plantracker:cfg') ?? '{}') as {
        data?: { settings?: { setup?: { planner?: boolean } } };
      };
      return c.data?.settings?.setup?.planner === true;
    });
    if (a['gym-time'] || dayOn) await pickTime(page, 'Start time (optional)', String(a['gym-time'] ?? '18:00'));
  },
  'ex-cardio': async (page, a) => {
    const likes = page.getByRole('group', { name: 'Cardio you like', exact: true });
    for (const c of [a['ex-cardio'] ?? ['Cycle']].flat()) await pickChip(likes, c);
    if (await page.getByRole('radiogroup', { name: 'Running experience', exact: true }).count())
      await runAnswer(
        page,
        String(a['cardio-run'] ?? '30 minutes or more'),
        String(a['cardio-run-for'] ?? '3–12 months'),
      );
    await answerAbility(page, a);
  },
  // Your cardio goal (Tom, 1 Jan, decision 4): General fitness unless `ex-goal` says Go further or Get quicker.
  'ex-goal': async (page, a) => {
    await pickGoal(page, String(a['ex-goal'] ?? 'General fitness'));
  },
  'ex-cardio-week': async (page, a) => {
    // "Days you could do cardio" (G5), with a run, ride, swim or row: `ex-cardio-days`, else the days the one shared
    // list gave before it (`ex-days`, or Monday, Wednesday and Friday with weights; Tuesday, Thursday and Saturday
    // without), so a spec keeps its week.
    const cardioDays = page.locator('[data-q="cardio-avail"]');
    if (await cardioDays.count()) {
      const weights = (await cardioDays.locator('.fhint').textContent()) === WITH_WEIGHTS;
      await tapDays(
        page,
        (await cardioDays.locator('.flab').textContent()) ?? 'Days you could do cardio',
        [
          a['ex-cardio-days'] ??
            a['ex-days'] ??
            (weights ? ['Monday', 'Wednesday', 'Friday'] : ['Tuesday', 'Thursday', 'Saturday']),
        ].flat(),
      );
    }
    // One count for all, not set to start with (L3, F2): 2 unless given; with several activities, 1 each.
    if (await page.getByRole('group', { name: 'Cardio sessions a week', exact: true }).count())
      await stepTo(page, 'Cardio sessions a week', String(a['cardio-per'] ?? '2'));
    await perEach(page);
    const mins = page.getByRole('group', { name: 'Each one lasts about', exact: true });
    if (await mins.count()) await pickChip(mins, String(a['cardio-mins'] ?? '30 min'));
    const long = page.getByRole('radiogroup', { name: /^(A longer one on|Long (run|ride|swim|row) on)$/ });
    // The days you could train (M3, F2): Sunday when it is one of them, else the last day offered. The round letters
    // (walkthrough F6 leftover): a day it can't go on is shown but not pickable.
    if (await long.count()) {
      const want = String(a['cardio-long'] ?? 'Sun'),
        name =
          {
            Mon: 'Monday',
            Tue: 'Tuesday',
            Wed: 'Wednesday',
            Thu: 'Thursday',
            Fri: 'Friday',
            Sat: 'Saturday',
            Sun: 'Sunday',
          }[want] ?? want,
        mine = long.getByRole('radio', { name, exact: true });
      if (a['cardio-long'] || ((await mine.count()) && !(await mine.getAttribute('aria-disabled')))) await mine.click();
      else await long.locator('[role="radio"][aria-label]:not([aria-disabled="true"])').last().click();
    }
  },
  'ex-preview': async () => {},
  // Nutrition (20 Dec): the main page, then the calculator's pages when it is asked for.
  'diet-main': async (page) => {
    await radio(page, 'What do you eat?', 'No limits');
    await pickTicks(page, 'Allergies', ['None']);
    await logFood(page, 'Enter the day’s totals');
    await radio(page, 'A daily goal for calories and protein', 'I know my numbers');
    await page.getByLabel('Calories', { exact: true }).fill('2000');
    await page.getByLabel('Protein (g)').fill('100');
  },
  'calc-body': async (page) => {
    await page.getByLabel('Height (cm)').fill('170');
    await page.getByLabel('Weight (kg)').fill('70');
  },
  'calc-day': async (page) => {
    await radio(page, 'Your day, mostly', 'On my feet');
    await exerciseSessions(page, '1–2');
  },
  'calc-aim': async (page) => radio(page, 'Your weight', 'Keep steady'),
  'calc-result': async (page) => {
    await radio(page, 'Keep your height and weight so Slancio can update your targets as your weight changes?', 'No');
    const how = page.getByRole('radiogroup', { name: 'How often you weigh in' });
    if (await how.count()) await how.getByRole('radio', { name: 'Never', exact: true }).click();
  },
  study: async (page) => addSubject(page, 'Study', 'Week', 5, 0),
  // The slim first run (23 Dec): the gym, Some, General fitness; Monday, Wednesday and Friday, 3 at most, no cardio;
  // no diet restriction or allergies; 170 cm, 70 kg, on my feet, keep steady.
  'ex-training': async (page, a) => {
    await radio(page, 'Where', String(a['ex-where'] ?? 'Gym'));
    // Home: what you have there (H5, F2), Nothing unless given.
    const kit = page.getByRole('group', { name: 'What you have at home', exact: true });
    if (await kit.count())
      for (const k of [a['ex-kit'] ?? ['Nothing']].flat())
        await kit.getByRole('button', { name: k, exact: true }).click();
    await pickOption(page, 'Lifting so far', String(a['ex-level'] ?? 'Some'));
    await pickOption(page, 'Main aim', String(a['ex-aim'] ?? 'General fitness'));
  },
  'food-what': async (page, a) => {
    await radio(page, 'Diet', 'No limits');
    await pickTicks(page, 'Allergies', ['None']);
    await logFood(page, (a['food-log'] as FoodAnswer | undefined) ?? 'Enter the day’s totals');
    // Meals a day (set-up audit M15): asked, nothing picked; 4 unless given.
    await radio(page, 'Meals a day', String(a['eats'] ?? '4'));
  },
  'food-targets': async (page) => {
    // Tick meals (set-up audit C9): Your weight asks the aim alone; Keep steady asks nothing more.
    if ((await page.locator('#fl-q').textContent()) === 'Your weight') {
      await radio(page, 'Your weight', 'Keep steady');
      return;
    }
    await page.getByLabel('Height (cm)').fill('170');
    await page.getByLabel('Weight (kg)').fill('70');
    await radio(page, 'Day to day', 'On my feet');
    const ask = page.getByRole('radiogroup', { name: 'Exercise sessions a week' });
    if (await ask.isVisible()) await ask.getByRole('radio', { name: '1–2', exact: true }).click();
    await radio(page, 'Your weight', 'Keep steady');
  },
  // Your habits (set-up audit C17): each habit picked is set up before Next moves on. A size start takes its middle
  // length; a goal start its first choice.
  'habits-list': async (page) => {
    const sec = page.locator('section.flowstep'),
      sheet = page.locator('#sheet');
    for (let i = 0; i < 8; i++) {
      const b = sec.getByRole('button', { name: /^Set up / }).first();
      if (!(await b.count())) break;
      await b.click();
      const size = sheet.getByRole('group', { name: 'How long' });
      if (await size.count()) await size.getByRole('button').nth(1).click();
      await sheet.getByRole('button', { name: 'Done', exact: true }).click();
      await expect(sheet).toHaveCount(0);
    }
  },
  week: async (page) => {
    await pickTime(page, 'Wake up', '07:00');
    await pickTime(page, 'Go to bed', '22:30');
    await radio(page, 'Do you work set hours?', 'No');
  },
};
/** The old area names hooks were given by (one page each before 20 Dec): they run on the area's first page. */
const LEGACY: Record<string, string> = {
  exercise: 'ex-plan',
  nutrition: 'diet-main',
  study: 'study',
  week: 'week',
};
export interface FlowOptions {
  /** A page's own steps, by its key, in place of its default; the page is then moved on with its main button unless
   *  the steps moved it on (a one-question page). */
  on?: Record<string, (page: Page) => Promise<void>>;
  answers?: FlowAnswers;
  /** Stop when this page shows, before answering it. */
  until?: string;
}
/** The page of the set-up flow on screen (its data-page), or the heading's text for Habits and Your plan. */
async function pageNow(page: Page): Promise<string> {
  const h = page.locator('#fl-h');
  await expect(h).toBeVisible();
  // About you's second page has the same heading id: wait until Create my plan has moved on.
  await expect(h).not.toHaveText('What should Slancio plan?', { timeout: 15000 });
  const key = await page
    .locator('section.flowstep[data-page]')
    .getAttribute('data-page', { timeout: 500 })
    .catch(() => null);
  return key ?? (await h.textContent()) ?? '';
}
/** FLOW_SHOTS=<folder> (the merge of the set-up audit batches, 1 Jan): each set-up page as it opens, light then dark
 *  at the page's size, numbered in order under a folder named from the test, for a walk-through of the whole set-up. */
const shotCount = new WeakMap<Page, number>();
async function flowShot(page: Page, key: string): Promise<void> {
  const dir = process.env.FLOW_SHOTS;
  if (!dir) return;
  const n = (shotCount.get(page) ?? 0) + 1,
    who =
      test
        .info()
        .title.split(/[:,]/)[0]
        ?.trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-') ?? 'walk',
    name = `${dir}/${who}/${String(n).padStart(2, '0')}-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  shotCount.set(page, n);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${name}-light.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${name}-dark.png`, fullPage: true });
  await page.emulateMedia({ colorScheme: 'light' });
}
/**
 * The set-up flow (first run phase 1, 15 Dec; a page a question, 20 Dec): answers each page by its key with
 * `on[key]`, else its default (DEFAULTS, with `answers`), and moves on, to Go to Today. Habits: Read. The old form
 * (hooks by area: exercise, nutrition, study, week) still works: each runs on the area's first page.
 */
export async function setupFlow(
  page: Page,
  given: FlowOptions | Record<string, () => Promise<void>> = {},
): Promise<void> {
  const o: FlowOptions =
    'on' in given || 'answers' in given || 'until' in given
      ? (given as FlowOptions)
      : {
          on: Object.fromEntries(
            Object.entries(given as Record<string, () => Promise<void>>).map(([k, f]) => [LEGACY[k] ?? k, f]),
          ),
        };
  const on = o.on ?? {},
    answers = o.answers ?? {};
  for (let i = 0; i < 60; i++) {
    const key = await pageNow(page);
    await flowShot(page, key);
    if (key === o.until) return;
    if (key === 'Your first week') break;
    const mine = on[key],
      dflt = DEFAULTS[key];
    // Habits ticked (28 Dec): Read on "Which habits?" unless the spec picks its own, and "Your habits" as it comes.
    if (key === 'habits-pick' && !mine)
      await page.locator('section.flowstep').getByRole('button', { name: 'Read', exact: true }).click();
    if (mine) await mine(page);
    else if (dflt) await dflt(page, answers);
    else if (!key.startsWith('habits-')) throw new Error(`setupFlow: no answer for the page "${key}"`);
    // Next on every page (23 Dec): nothing moves on by itself, but an answer helper (pickOption, pickSplit) presses
    // Next as a person does; otherwise it is pressed here.
    const here = page.locator(`section.flowstep[data-page="${key}"]`);
    const moved = await here
      .waitFor({ state: 'detached', timeout: 300 })
      .then(() => true)
      .catch(() => false);
    if (moved) continue;
    await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
    await expect(here, `the page "${key}" didn't move on`).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Start', exact: true }).click();
}
/** Exercise set up in place on its tab (switched on later, Your week D9): set-up's pages, each by its key with
 *  `on[key]` or its default, until the pages go and the tab shows. */
export async function tabSetup(page: Page, o: Omit<FlowOptions, 'until'> = {}): Promise<void> {
  const on = o.on ?? {},
    answers = o.answers ?? {};
  for (let i = 0; i < 20; i++) {
    const here = page.locator('section.flowstep[data-page]');
    if (!(await here.count())) return;
    const key = (await here.getAttribute('data-page')) ?? '',
      mine = on[key],
      dflt = DEFAULTS[key];
    if (mine) await mine(page);
    else if (dflt) await dflt(page, answers);
    else throw new Error(`tabSetup: no answer for the page "${key}"`);
    const it = page.locator(`section.flowstep[data-page="${key}"]`);
    await it.locator(':scope > button.btn:not(.tonal):not(.text)').click();
    await expect(it, `the page "${key}" didn't move on`).toHaveCount(0);
  }
}
/** The set-up flow up to a page (its default answers, or `answers`), stopping on it. */
export async function toPage(page: Page, key: string, answers: FlowAnswers = {}): Promise<void> {
  await setupFlow(page, { answers, until: key });
  await expect(page.locator(`section.flowstep[data-page="${key}"]`)).toBeVisible();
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
