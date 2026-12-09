// Helpers for the app shell: Settings opens over the tabs and hides the tab bar until it is closed.
import { type CDPSession, expect, type Locator, type Page } from '@playwright/test';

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
/** Progress's Trends (the charts): Progress opens on the week since Phase F, so this picks Trends. */
export async function toTrends(page: Page): Promise<void> {
  await toTab(page, 'Progress');
  await page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Trends' }).click();
}
/** Goes to a tab from wherever the app is: Settings, which covers the tab bar, is closed first. */
export async function toTab(page: Page, name: string): Promise<void> {
  await closeSettings(page);
  await page.click(`#tabs button:has-text("${name}")`);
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
 * ("Start workout", or the first workout in "Choose another" when the class is up next).
 */
export async function toWorkout(page: Page): Promise<void> {
  const mode = page.locator('#app.v-workout');
  if (await mode.count()) return;
  await toTab(page, 'Train');
  const app = page.locator('#app'),
    start = app.getByRole('button', { name: 'Start workout' }),
    resume = app.getByRole('button', { name: 'Resume workout' }),
    other = app.getByRole('button', { name: 'Choose another' });
  await expect(start.or(resume).or(other).first()).toBeVisible();
  if (await resume.count()) await resume.click();
  else if (await start.count()) await start.click();
  else {
    await other.click();
    await page.locator('#sheet').getByRole('radio').first().click();
  }
  await expect(mode).toBeVisible();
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
