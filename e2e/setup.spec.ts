// Set-up (Phase L2; one screen since 14 Dec): the first run is short (About you and the areas wanted), and each area chosen is set up in place on
// its own tab the first time it is opened (Planner's on Plan week), with Today quietly listing what is left. Areas not
// chosen are hidden, and switching one on later brings its set-up back. A plan from before has nothing to set up.
// Pickers on a set-up card still open in sheets. On a touch phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { pickDate, pickTime } from './pick.ts';
import { closeSettings, firstRun as shellFirstRun, openSettings, openYou, toTab } from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  return page;
}
async function setSwitch(page: Page, name: string, on: boolean): Promise<void> {
  const sw = page.getByRole('switch', { name: new RegExp(`^${name}`) });
  if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', String(on));
}
const h1 = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const card = (page: Page, area: string) => page.getByRole('region', { name: `Set up ${area}` });
/** The first run (14 Dec): About you, and every area but those in `off`, then Create my plan. */
async function firstRun(page: Page, name: string, off: string[] = []): Promise<void> {
  await shellFirstRun(page, {
    first: name || 'Robin',
    areas: ['Exercise', 'Nutrition', 'Study', 'Your week'].filter((a) => !off.includes(a)),
  });
}
const isoIn = (page: Page, days: number): Promise<string> =>
  page.evaluate((n) => {
    const d = new Date();
    d.setHours(12);
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }, days);

test('first run for a new person: About you and the areas, then each tab’s own set-up, in place', {
  tag: '@smoke',
}, async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'firstrun@example.com');
  await page.getByRole('button', { name: 'Get started' }).click();
  // One screen (14 Dec): About you, then the areas, none ticked; the heading takes the focus.
  await expect(h1(page, 'About you')).toBeFocused();
  for (const a of ['Exercise', 'Nutrition', 'Study', 'Your week'])
    await expect(page.getByRole('checkbox', { name: new RegExp(`^${a}`) })).toHaveAttribute('aria-checked', 'false');
  // Not ready yet: a tap says what is missing and goes there.
  const create = page.getByRole('button', { name: 'Create my plan' });
  await expect(create).toHaveAttribute('aria-disabled', 'true');
  // (Marked not ready, but still a button a finger can tap: Playwright needs force for that.)
  await create.click({ force: true });
  await expect(page.getByLabel('First name')).toBeFocused();
  await expect(page.getByText('Add your first name')).toBeVisible();
  // The username follows the names until it is typed in, and is checked as you go.
  await page.getByLabel('First name').fill('Sam');
  await page.getByLabel('Last name').fill('Kerr');
  await expect(page.locator('#fr-handle')).toHaveValue('sam_kerr');
  await expect(page.locator('#fr-handle-s')).toHaveText('Available');
  // Sex is required (15 Dec): a tap says so and goes there; one tap answers it.
  await create.click({ force: true });
  const sex = page.getByRole('radiogroup', { name: 'Sex' });
  // The group's first choice takes the focus, with the error read with the group.
  await expect(sex.getByRole('radio', { name: 'Female' })).toBeFocused();
  await expect(sex).toHaveAttribute('aria-describedby', 'fr-sex-e');
  await expect(page.getByText('Choose one')).toBeVisible();
  for (const n of ['Female', 'Male', 'Prefer not to say'])
    await expect(sex.getByRole('radio', { name: n, exact: true })).toBeVisible();
  await sex.getByRole('radio', { name: 'Male', exact: true }).click();
  await expect(page.getByText('Choose one')).toHaveCount(0);
  for (const a of ['Exercise', 'Nutrition', 'Study', 'Your week'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  // Back keeps what was typed.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByLabel('First name')).toHaveValue('Sam');
  await expect(page.getByRole('checkbox', { name: /^Study/ })).toHaveAttribute('aria-checked', 'true');
  await expect(
    page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Male', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(create).toHaveAttribute('aria-disabled', 'false');
  await create.click();
  await expect(page.locator('#tabs')).toBeVisible();

  // Today: one card, a greeting with the first area to set up as its main button and the others as rows; the first
  // name's initial on the You tab.
  const nudge = page.getByRole('region', { name: /fill in your day|New in your plan/ });
  await expect(nudge.getByRole('heading', { name: 'Hi Sam. Let’s fill in your day.' })).toBeVisible();
  await expect(nudge.getByRole('button', { name: 'Set up Exercise' })).toBeVisible();
  for (const a of ['Study', 'Nutrition', 'Your week'])
    await expect(nudge.getByRole('button', { name: new RegExp(`^${a}$`) })).toBeVisible();
  await expect(page.locator('#tabs .avt')).toHaveText('S');
  // Friends is ready: the profile was made with the full name and the username.
  await page.goto('/#friends');
  await expect(page.locator('#app')).toContainText('Sam Kerr');
  await expect(page.locator('#app')).toContainText('@sam_kerr');
  await page.goto('/#today');

  // Exercise: its card in place of the tab, filled in to start with. The plan's length is a picker in a sheet.
  await toTab(page, 'Exercise');
  const ex = card(page, 'Exercise');
  await expect(ex).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start workout' })).toHaveCount(0);
  await expect(ex.getByLabel('Workouts a week')).toHaveValue('3');
  await expect(ex.getByLabel('Steps a day')).toHaveValue('7000');
  await ex.getByLabel('Workouts a week').fill('4');
  await ex.getByRole('button', { name: /^How long training runs/ }).click();
  await page.locator('#sheet').getByRole('radio', { name: '16 weeks' }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
  await ex.getByRole('radiogroup', { name: 'Cardio sessions a week' }).getByRole('radio', { name: '2' }).click();
  await ex.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: 'Cycle' }).click();
  await ex.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#toast')).toContainText('Exercise is set up');
  await expect(ex).toHaveCount(0);
  await expect(page.locator('#app h1')).toBeFocused();
  // The goal's week: on Your programme's How long it runs since 14 Dec (You's Goals row went).
  await page.goto('/#exercise/programme');
  await expect(page.locator('#app section[aria-labelledby="gl-train"]')).toContainText(/Week \d+ of 16/);

  // Study: a daily target and an exam (its date a calendar in a sheet).
  await toTab(page, 'Study');
  const st = card(page, 'Study');
  await st.getByLabel('Plan name').fill('Course A');
  await st.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Daily' }).click();
  await st.getByLabel('Minutes a study day').fill('45');
  await st.getByLabel('Exam name').fill('Practice Exam');
  await pickDate(page, 'Exam date', await isoIn(page, 70));
  await st.getByRole('button', { name: 'Done' }).click();
  await expect(st).toHaveCount(0);
  // Phase L5: the exam counts down on the plan's card.
  await expect(page.getByRole('list', { name: 'Exams for Course A' })).toContainText('Practice Exam');

  // Diet: the diet type, meal suggestions off, and the targets' calculator (its own info sheet, focus back after).
  await toTab(page, 'Nutrition');
  const dt = card(page, 'Nutrition');
  await dt.getByRole('radiogroup', { name: 'Diet' }).getByRole('radio', { name: 'Vegan' }).click();
  await setSwitch(page, 'Meal suggestions', false);
  await page.getByRole('button', { name: 'How this is worked out' }).click();
  await expect(page.locator('#sheet')).toContainText('Mifflin–St Jeor');
  await page.locator('#sheet').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'How this is worked out' })).toBeFocused();
  await dt.getByRole('button', { name: 'Done' }).click();
  await expect(dt).toHaveCount(0);

  // Planner, from Today's line: on Plan week, filled in from what is set up, with the week it makes.
  await toTab(page, 'Today');
  await nudge.getByRole('button', { name: 'Set up Your week' }).click();
  const pl = card(page, 'Planner');
  await expect(pl).toBeVisible();
  await expect(page.getByText('Plan the week as')).toHaveCount(0);
  await expect(pl.locator('.wgrid-days li')).toHaveCount(7);
  await pickTime(page, 'Wake up', '06:30');
  await expect(pl.locator('.wgrid-days li').first().locator('.sr')).toContainText('06:30 Wake up');
  await pl.getByRole('button', { name: 'Done' }).click();
  await expect(pl).toHaveCount(0);
  await expect(page.getByText('Plan the week as')).toBeVisible();
  await page.keyboard.press('Escape');
  // All set up: no lines left on Today, nor after a reload, and You shows the name.
  await expect(page.getByRole('region', { name: /fill in your day|New in your plan/ })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(page.getByRole('region', { name: /fill in your day|New in your plan/ })).toHaveCount(0);
  for (const t of ['Exercise', 'Study', 'Nutrition']) {
    await toTab(page, t);
    await expect(page.locator('.setupcard')).toHaveCount(0);
  }
  await openYou(page);
  await expect(page.locator('.youprof b.clip')).toHaveText('Sam Kerr'); // The full name from About you (15 Dec)
  // Settings shows what the set-up chose.
  await page.locator('#app').getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Exercise, .*4 days/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Nutrition, Vegan/ })).toBeVisible();
  await page.getByRole('button', { name: /^Nutrition, Vegan/ }).click();
  await page.getByRole('button', { name: /^Diet, Vegan/ }).click();
  await expect(page.getByRole('switch', { name: /^Meal suggestions/ })).toHaveAttribute('aria-checked', 'false');
  await page.context().close();
});

test('areas not chosen are hidden; switching one on brings its set-up back, and off hides it again', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'areaswitch@example.com');
  await firstRun(page, '', ['Study', 'Your week']);
  await expect(page.locator('#tabs button', { hasText: 'Study' })).toHaveCount(0);
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Plan week' })).toHaveCount(0);
  const nudge = page.getByRole('region', { name: /fill in your day|New in your plan/ });
  await expect(nudge.getByRole('button', { name: 'Set up Exercise' })).toBeVisible();
  await expect(nudge.getByRole('button', { name: /^Nutrition$/ })).toBeVisible();
  // The lines can be hidden (with Undo); the cards stay on their tabs.
  await nudge.getByRole('button', { name: 'Later' }).click();
  await expect(nudge).toHaveCount(0);
  await toTab(page, 'Nutrition');
  await expect(card(page, 'Nutrition')).toBeVisible();
  // Settings: no Study or Planner groups while they are off.
  await openSettings(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Study', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Planner' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'What you track, 2 of 4 areas' })).toBeVisible();
  await page.getByRole('button', { name: /^What you track/ }).click();
  await setSwitch(page, 'Study', true);
  await setSwitch(page, 'Planner', true);
  await setSwitch(page, 'Nutrition', false);
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  // One row per area that is on (14 Dec).
  await expect(page.getByRole('button', { name: /^Your week/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Nutrition/ })).toHaveCount(0);
  await closeSettings(page);
  // (Settings closes to You, the tab it opens from since the owner's navigation, 11 Dec.)
  await toTab(page, 'Today');
  // Study is back, with its set-up; Nutrition has gone from Health (no segments); Today lists the two areas switched on
  // again.
  await page.locator('#tabs button.t-health').click();
  await expect(page.getByRole('tablist', { name: 'Health' })).toHaveCount(0);
  await expect(page).toHaveURL(/#exercise$/);
  await toTab(page, 'Today');
  await expect(nudge.getByRole('button', { name: /^Study$/ })).toBeVisible();
  await expect(nudge.getByRole('button', { name: /^Your week$/ })).toBeVisible();
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Plan week' })).toBeVisible();
  await toTab(page, 'Study');
  await expect(card(page, 'Study')).toBeVisible();
  await page.context().close();
});

test('an existing plan has nothing to set up, and You shows the account until a name is given', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'oldsetup@example.com');
  await page.getByText('I was sent a profile file').click();
  await page.fill('textarea[aria-label="Profile text"]', fixtureProfile());
  await page.click('text=Import and start');
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(page.getByRole('region', { name: /fill in your day|New in your plan/ })).toHaveCount(0);
  for (const t of ['Exercise', 'Study', 'Nutrition']) {
    await toTab(page, t);
    await expect(page.locator('.setupcard'), t).toHaveCount(0);
  }
  await toTab(page, 'Today');
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  await expect(page.getByText('Plan the week as')).toBeVisible();
  await expect(page.locator('.setupcard')).toHaveCount(0);
  await openYou(page);
  await expect(page.locator('.youprof b')).toHaveText('oldsetup@example.com');
  // A name given in Settings takes the account's place.
  await page.locator('#app').getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Your name, Not set' }).click();
  // First and last, as About you asks (15 Dec).
  await page.locator('#sheet').getByRole('textbox', { name: 'First name' }).fill('Alex');
  await page.locator('#sheet').getByRole('textbox', { name: 'Last name' }).fill('Lee');
  await page.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Your name, Alex Lee' })).toBeFocused();
  await page.getByRole('button', { name: 'Back to You' }).click();
  await expect(page.locator('.youprof b')).toHaveText('Alex Lee');
  await page.context().close();
});
