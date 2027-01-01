// Set-up: the first run is About you and the areas wanted, then one set-up flow through them (first run phase 1, 15 Dec)
// and a last look at the week. Areas not chosen are hidden; switching one on later brings its set-up card to its tab,
// with Today listing what is left. A plan from before has nothing to set up.
// Pickers on a set-up card still open in sheets. On a touch phone.
import { test, expect, type Browser, type Page } from '@playwright/test';
import { again, fixturePlan, seed, who } from './fixture.ts';
import {
  addSetSession,
  addSubject,
  exerciseSessions,
  logFood,
  pickBorn,
  pickDate,
  pickDuration,
  pickOption,
  pickTicks,
  pickTime,
} from './pick.ts';
import {
  closeSettings,
  plannerToSetUp,
  firstRun as shellFirstRun,
  openSettings,
  openYou,
  toTab,
  DEFAULTS,
  stepTo,
} from './shell.ts';

async function phone(browser: Browser, baseURL: string, user: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who(user), url: baseURL }]);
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
  // The username comes from the names, and one taken by an earlier run of the test isn't offered: a name of its own.
  const last = `Kerr${again()}`,
    handle = `sam_${last.toLowerCase()}`;
  await page.getByRole('button', { name: 'Get started' }).click();
  // Two pages (onboarding redesign, 20 Dec; Fable's review S1): About you, then what to plan; the heading takes the
  // focus, and Back is in the header.
  await expect(h1(page, 'About you')).toBeFocused();
  // No "1 of 2" (readiness R3's rule), and no progress bar (owner, 23 Dec).
  await expect(page.locator('#fl-prog')).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText('Used to work out calories. Other people never see them.')).toBeVisible();
  // Not ready yet: a tap says what is missing and goes there.
  const next1 = page.getByRole('button', { name: 'Next', exact: true });
  // Never dimmed or marked switched off (Fable's review M5, 20 Dec).
  await expect(next1).not.toHaveAttribute('aria-disabled');
  await next1.click();
  await expect(page.getByLabel('First name')).toBeFocused();
  await expect(page.getByText('Add your first name')).toBeVisible();
  // The username and photo moved to Friends (owner, 23 Dec): not asked here.
  await page.getByLabel('First name').fill('Sam');
  await page.getByLabel('Last name (optional)').fill(last);
  await expect(page.getByRole('button', { name: /And a photo, for Friends/ })).toHaveCount(0);
  // Sex is required (15 Dec): a tap says so and goes there; one tap answers it.
  await next1.click();
  const sex = page.getByRole('radiogroup', { name: 'Sex' });
  // The group's first choice takes the focus, with the error read with the group (and why it is asked).
  await expect(sex.getByRole('radio', { name: 'Female' })).toBeFocused();
  await expect(sex).toHaveAttribute('aria-describedby', 'fr-sex-e fr-why');
  await expect(page.getByText('Choose one')).toBeVisible();
  // Female or male only (owner, 16 Dec).
  await expect(sex.getByRole('radio')).toHaveText(['Female', 'Male']);
  await sex.getByRole('radio', { name: 'Male', exact: true }).click();
  await expect(page.getByText('Choose one')).toHaveCount(0);
  // Month and year of birth (17 Dec): needed; a tap says so and goes to it, then two wheels and Set.
  await next1.click();
  await expect(page.getByText('Choose your month and year of birth')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Born Not set' })).toBeFocused();
  await pickBorn(page, 'March', 1996);
  await expect(page.getByText('Choose your month and year of birth')).toHaveCount(0);
  await next1.click();
  // Page 2: what to plan, none ticked.
  await expect(h1(page, 'What should Slancio plan?')).toBeFocused();
  // The three areas as Welcome names them (Your week is no longer picked here, 23 Dec: Settings switches it on).
  // Habits is the fourth (28 Dec).
  await expect(page.getByRole('checkbox')).toHaveCount(4);
  for (const a of ['Exercise', 'Nutrition', 'Study', 'Habits'])
    await expect(page.getByRole('checkbox', { name: new RegExp(`^${a}`) })).toHaveAttribute('aria-checked', 'false');
  const create = page.getByRole('button', { name: 'Next', exact: true });
  await expect(create).not.toHaveAttribute('aria-disabled');
  await create.click();
  await expect(page.getByText('Choose at least one')).toBeVisible();
  for (const a of ['Exercise', 'Nutrition', 'Study'])
    await page.getByRole('checkbox', { name: new RegExp(`^${a}`) }).click();
  // Back keeps what was typed: page 1, then Welcome and back again.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(h1(page, 'About you')).toBeFocused();
  await page.getByRole('button', { name: 'Back to Welcome' }).click();
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByLabel('First name')).toHaveValue('Sam');
  await expect(page.getByRole('button', { name: 'Born March 1996' })).toBeVisible();
  await expect(
    page.getByRole('radiogroup', { name: 'Sex' }).getByRole('radio', { name: 'Male', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await next1.click();
  await expect(page.getByRole('checkbox', { name: /^Study/ })).toHaveAttribute('aria-checked', 'true');
  // No "How should it plan your days?" (31 Dec): each step asks its own time.
  await expect(page.getByText('How should it plan your days?')).toHaveCount(0);
  await create.click();
  // This walk is the full pages (Fine-tune's, and a first run started before the slim one): the phone's slim marker
  // taken away and the app opened again where the flow is. The slim first run has its own spec (slim.spec.ts).
  await expect(h1(page, 'What should Slancio plan?')).toHaveCount(0, { timeout: 15000 });
  await page.evaluate(() => localStorage.removeItem('plantracker:setupquick'));
  // With Your week picked, as such a first run could (no longer a choice here).
  await plannerToSetUp(page);
  await page.reload();

  // The set-up flow (first run phase 1, 15 Dec): one area per screen, Exercise first, nothing chosen; Next says what is
  // missing. No tabs and no Later until it is done.
  const step = page.locator('#fl-h'),
    next = page.getByRole('button', { name: 'Next', exact: true }),
    pick = (group: string, name: string) =>
      page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click();
  // Your day first (set-up audit C2), then Exercise. The time picker, nothing preset (owner, 17 Dec; set-up audit F10:
  // common times as chips, none picked).
  await expect(step).toHaveText('Your day');
  for (const t of ['Wake up', 'Go to bed']) {
    await expect(page.getByRole('radiogroup', { name: t }), t).toHaveCount(0);
    await expect(page.getByRole('button', { name: `${t} Not set` }), t).toBeVisible();
    await expect(
      page.getByRole('group', { name: `${t}: common times` }).getByRole('button', { pressed: true }),
    ).toHaveCount(0);
  }
  await pickTime(page, 'Wake up', '06:30');
  await pickTime(page, 'Go to bed', '23:00');
  await pick('Do you work set hours?', 'No');
  // The gym's days and time are asked in Exercise, and a session's length comes from the workouts (owner, 20 Dec).
  await expect(page.getByRole('group', { name: 'Gym days' })).toHaveCount(0);
  await expect(page.getByText('Session length')).toHaveCount(0);
  await next.click();
  await expect(step).toHaveText('Exercise');
  // A page a question (onboarding redesign, 20 Dec): the focus on the page's question.
  const q = page.locator('#fl-q'),
    back = page.getByRole('button', { name: 'Back', exact: true });
  await expect(q).toHaveText('What do you want to plan?');
  await expect(q).toBeFocused();
  await expect(page.locator('#tabs')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Later', exact: true })).toHaveCount(0);
  // What do you want to plan? (Your week, 27 Dec): Weight training and Cardio, each with its line, nothing picked.
  const what = page.getByRole('group', { name: 'What do you want to plan?' });
  await expect(what.getByRole('button')).toHaveText([/^Weight training/, /^Cardio/]);
  for (const b of await what.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  // Next in full colour (Fable's review M5, 20 Dec); what is left only once Next is tapped (readiness R4).
  await expect(next).not.toHaveAttribute('aria-disabled');
  await expect(page.locator('#fl-left')).toHaveCount(0);
  await expect(page.getByRole('progressbar', { name: 'Set-up' })).toHaveCount(1);
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose Weight training, Cardio or both');
  await expect(page.locator('#fl-left')).toHaveText('1 left: What do you want to plan?');
  await what.getByRole('button', { name: /^Weight training/ }).click();
  await what.getByRole('button', { name: /^Cardio/ }).click();
  await next.click();
  // Your training: where, lifting so far and the main aim on one page. No "n of m" under the title (readiness R3).
  await expect(q).toHaveText('Your training');
  await expect(page.locator('#fl-prog')).toHaveCount(0);
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose where you train');
  await pick('Where', 'Gym');
  await pickOption(page, 'Lifting so far', 'New');
  await pickOption(page, 'Main aim', 'Build muscle');
  // Back keeps the answers given.
  await back.click();
  await expect(q).toHaveText('What do you want to plan?');
  await next.click();
  await expect(
    page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Gym', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await next.click();
  // Your training week: the days, the sessions (New: up to 3), how long each lasts, and the workout time.
  await expect(q).toHaveText('Your training week');
  await next.click();
  await expect(page.getByRole('alert')).toBeVisible();
  const days = page.getByRole('group', { name: 'Days you could lift', exact: true });
  for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])
    await days.getByRole('button', { name: new RegExp(`^${d}`) }).click();
  // Not set to start with (L3, F2).
  await expect(page.getByRole('group', { name: 'Weight training sessions a week' }).locator('output')).toHaveText(
    'Not set',
  );
  await stepTo(page, 'Weight training sessions a week', '3');
  await page
    .getByRole('group', { name: 'How long', exact: true })
    .getByRole('button', { name: '45 min', exact: true })
    .click();
  // Workout time only when the days are planned with times (owner, 26 Dec), and optional (point 3b, 30 Dec).
  if (await page.getByRole('button', { name: /^Start time/ }).count())
    await pickTime(page, 'Start time (optional)', '18:00');
  await next.click();
  // Steps moved to Habits and Extra glute work is gone (18 Dec).
  await expect(page.getByRole('radiogroup', { name: 'Track a daily step goal?' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Extra glute work' })).toHaveCount(0);
  // Cardio: what you like, nothing picked; its own days only once a run, ride, swim or row is ticked (G5).
  await expect(q).toHaveText('Cardio');
  await expect(page.getByRole('group', { name: 'Days you could do cardio', exact: true })).toHaveCount(0);
  const cardio = page.getByRole('group', { name: 'Cardio you like', exact: true });
  for (const b of await cardio.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose at least one kind of cardio');
  await cardio.getByRole('button', { name: 'Run', exact: true }).click();
  // The running question under the chips: 30 minutes or more is no run/walk start; one follow-up.
  await page
    .getByRole('group', {
      name: 'How long can you run without stopping, at a pace where you could chat?',
      exact: true,
    })
    .getByRole('button', { name: '30 minutes or more' })
    .click();
  await page
    .getByRole('group', { name: 'Running regularly for', exact: true })
    .getByRole('button', { name: 'A year or more' })
    .click();
  for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])
    await page
      .getByRole('group', { name: 'Days you could do cardio', exact: true })
      .getByRole('button', { name: new RegExp(`^${d}`) })
      .click();
  await expect(page.getByRole('group', { name: 'Cardio sessions a week' }).locator('output')).toHaveText('Not set');
  await stepTo(page, 'Cardio sessions a week', '2');
  await page
    .getByRole('group', { name: 'Each one lasts about', exact: true })
    .getByRole('button', { name: '30 min', exact: true })
    .click();
  await page
    .getByRole('group', { name: 'A longer one on', exact: true })
    .getByRole('button', { name: 'None', exact: true })
    .click();
  await next.click();
  // A 10 km run every Saturday, kept the same: a set session, in the lighter sheet.
  await expect(q).toHaveText('Set sessions');
  await pick('Anything you already do on a fixed day?', 'Yes, add them');
  await page.getByRole('button', { name: '+ Add a session' }).click();
  const ss = page.locator('#sheet');
  await expect(ss.locator('.shead h2')).toHaveText('Add a session');
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss.getByRole('alert')).toContainText('Choose what it is');
  await addSetSession(page, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
  await expect(page.getByRole('button', { name: /^Run 10 km/ })).toContainText('Saturday · long · keep the same');
  await next.click();
  // Your week, Exercise's last page: Next saves it (set-up audit F5: Next on every page).
  await expect(q).toHaveText('Your week');
  await expect(page.locator('.ywrows > li').filter({ hasText: /^Sat/ })).toContainText('Long run');
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Nutrition: the diet (No limits first), allergies, how food is logged and the targets, worked out from About you.
  await expect(step).toHaveText('Nutrition');
  await expect(step).toBeFocused();
  await expect(
    page.getByRole('radiogroup', { name: 'What do you eat?' }).getByRole('radio').first(),
  ).toHaveAccessibleName('No limits');
  await pick('What do you eat?', 'Vegan');
  // Allergies (18 Dec; 20 Dec: None a chip of its own beside Choose, which opens the list).
  const allergies = page.getByRole('group', { name: 'Allergies', exact: true });
  await expect(allergies.getByRole('button')).toHaveText(['None', /^Choose/]);
  await pickTicks(page, 'Allergies', ['Peanuts']);
  await expect(allergies.getByRole('button', { name: /^Peanuts/ })).toBeVisible();
  await logFood(page, 'Enter the day’s totals');
  await pick('A daily goal for calories and protein', 'Work them out for me');
  // No weigh-ins here (owner, 20 Dec: asked with the calculator only).
  await expect(page.getByText('How often do you want to weigh in?')).toHaveCount(0);
  await next.click();
  // The calculator as pages (Fable's S7): your height and weight, your day, your aim, then your targets.
  await expect(q).toHaveText('Your height and weight');
  // Born comes from About you (17 Dec): the calculator asks neither it nor an age.
  await expect(page.getByLabel('Age')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Born / })).toHaveCount(0);
  await page.getByLabel('Height (cm)').fill('180');
  await page.getByLabel('Weight (kg)').fill('80');
  await next.click();
  await pick('Your day, mostly', 'Sitting');
  // Exercise was planned in its step, so it's a line here, not asked again (owner, 18 Dec).
  await expect(page.getByText(/^\d sessions? a week, from your plan$/)).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Exercise sessions a week' })).toHaveCount(0);
  await next.click();
  const see = page.getByRole('button', { name: 'Next', exact: true });
  await see.click();
  // Four choices with weight training planned (Lose fat, build muscle, batch O3): named as one.
  await expect(page.getByRole('alert')).toHaveText('Choose your weight aim');
  await pick('Your weight', 'Keep steady');
  await see.click();
  await expect(page.getByRole('region', { name: 'Your targets' })).toContainText(/About [\d,]+ kcal a day/);
  await expect(page.getByRole('region', { name: 'Your targets' })).toContainText(/\d+ g protein/);
  // Keeping height and weight asked with nothing set, and weigh-ins (16 Dec): how often, nothing picked; once a week
  // asks the day, Saturday first.
  await expect(page.locator('#fl-left')).toHaveCount(0);
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose whether to keep your height and weight');
  await expect(page.locator('#fl-left')).toHaveText('2 left: Keep your height and weight, Weigh-ins');
  await pick('Keep your height and weight so Slancio can update your targets as your weight changes?', 'Yes');
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose how often you weigh in');
  await pick('How often you weigh in', 'Once a week');
  await expect(
    page.getByRole('radiogroup', { name: 'Weigh-in day' }).getByRole('radio', { name: 'Saturday' }),
  ).toHaveAttribute('aria-checked', 'true');
  await pick('Weigh-in day', 'Sunday');
  await next.click();

  // Study (18 Dec): a list of subjects, each added in its own sheet with a day, week or month target on the wheels,
  // preset days and an exam date (a calendar as a step in the sheet).
  await expect(step).toHaveText('Study');
  await next.click({ force: true });
  await expect(page.getByRole('alert')).toHaveText('Add what you are studying');
  await page.getByRole('button', { name: '+ Add a subject' }).click();
  const sub = page.locator('#sheet');
  await expect(sub.locator('.shead h2')).toHaveText('New subject');
  await sub.getByLabel('What are you studying?').fill('Course A');
  await sub.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Day' }).click();
  await sub.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sub.getByRole('alert')).toHaveText('Choose your study time a day');
  await pickDuration(page, 'Time a day', 0, 45);
  await sub.getByRole('radiogroup', { name: 'Days you study' }).getByRole('radio', { name: 'Custom' }).click();
  for (const d of ['Mon', 'Tue', 'Wed'])
    await sub.getByRole('group', { name: 'Which days' }).getByRole('button', { name: d }).click();
  await pickDate(page, 'Exam date (optional)', await isoIn(page, 70));
  // Stop at the exam, or keep going (set-up audit C13): asked, nothing picked.
  await sub
    .getByRole('radiogroup', { name: 'After the exam' })
    .getByRole('radio', { name: 'Stop at the exam' })
    .click();
  await sub.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sub).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Course A/ })).toContainText('45 min on Mon, Tue, Wed');
  // A second subject, by the week.
  await page.getByRole('button', { name: '+ Add another subject' }).click();
  await sub.getByLabel('What are you studying?').fill('Spanish');
  await sub.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Week' }).click();
  await pickDuration(page, 'Time a week', 2, 30);
  // Days for every target (set-up audit C12): Any day shares the week out.
  await sub.getByRole('radiogroup', { name: 'Days you study' }).getByRole('radio', { name: 'Any day' }).click();
  await sub.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Spanish/ })).toContainText('2 h 30 min a week');
  await next.click();

  // No habits pages: Habits was not ticked (28 Dec; e2e/habitsetup.spec.ts walks them).

  // Your first week (23 Dec; it was the last look): the plan's first seven days from Today's timeline, from its start
  // (first-week fix, 31 Dec), and Change rows that open the areas' pages again. Monday has study.
  await expect(step).toHaveText('Your first week');
  await expect(
    page.getByRole('list', { name: 'Your first week' }).locator('.fwday').filter({ hasText: /^Mon/ }),
  ).toContainText('Study');
  await expect(page.getByRole('button', { name: /^Change food/ })).toContainText('Vegan');
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  await expect(step).toHaveText('Exercise');
  await expect(q).toHaveText('Your week');
  // Opened from Your first week at Your week, the last page: its button saves it, nothing changed, and says so (item 5,
  // 31 Dec).
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(step).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();

  // Today: nothing left to set up; the first name's initial on the You tab.
  await expect(page.getByRole('region', { name: /Still to set up|New in your plan/ })).toHaveCount(0);
  await expect(page.locator('#tabs .avt')).toHaveText('S');
  // Friends: Your profile the first time it opens (23 Dec), the username suggested from the names; saved, Friends opens
  // on its tabs, and You shows the name and the username.
  await page.goto('/#friends');
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Username' })).toHaveValue(handle);
  await expect(sheet.locator('#sh-herr')).toHaveText('Available');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#app').getByRole('tab', { name: 'Following', exact: true })).toBeVisible();
  await page.goto('/#you');
  await expect(page.locator('#app')).toContainText(`Sam ${last}`);
  await expect(page.locator('#app')).toContainText(`@${handle}`);
  // Phase L5: the exam counts down on the plan's card.
  await page.goto('/#study');
  await expect(page.getByRole('list', { name: 'Exams for Course A' })).toContainText('Course A');
  // After a reload, still nothing to set up.
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  for (const t of ['Exercise', 'Study', 'Nutrition']) {
    await toTab(page, t);
    await expect(page.locator('.setupcard')).toHaveCount(0);
  }
  await openYou(page);
  await expect(page.locator('.youprof b.clip')).toHaveText(`Sam ${last}`); // The full name from About you (15 Dec)
  // Settings shows what the set-up chose.
  await page.locator('#app').getByRole('button', { name: 'Settings', exact: true }).click();
  // New, 4 a week: the suggestion is 3 full-body days (splits.ts), and that is what is saved.
  await expect(page.getByRole('button', { name: /^Exercise, Full body, 3 days/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Nutrition, Vegan/ })).toBeVisible();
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
  // Exercise brings Your day, asked first (set-up audit C2), so Plan week is there from the start.
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Plan week' })).toBeVisible();
  // The flow set up the two areas chosen: nothing left on Today.
  const nudge = page.getByRole('region', { name: /Still to set up|New in your plan/ });
  await expect(nudge).toHaveCount(0);
  // Settings: no Study or Planner groups while they are off.
  await openSettings(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Study', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Planner' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^What you track, Workouts, food(?!.*study)/ })).toBeVisible();
  await page.getByRole('button', { name: /^What you track/ }).click();
  await setSwitch(page, 'Study', true);
  await setSwitch(page, 'Your day', true);
  await setSwitch(page, 'Nutrition', false);
  await page.getByRole('button', { name: 'Back to Settings' }).click();
  // One row per area that is on (14 Dec); Your week's row is "Your day" (batch D).
  await expect(page.getByRole('button', { name: /^Your day/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Nutrition/ })).toHaveCount(0);
  await closeSettings(page);
  // (Settings closes to You, the tab it opens from since the owner's navigation, 11 Dec.)
  await toTab(page, 'Today');
  // Study is back, with its set-up; Nutrition has gone from Health (no segments); Today lists Study, switched on again
  // (Your day was set up in the flow).
  await page.locator('#tabs button.t-health').click();
  await expect(page.getByRole('tablist', { name: 'Health' })).toHaveCount(0);
  await expect(page).toHaveURL(/#exercise$/);
  await toTab(page, 'Today');
  await expect(nudge.getByRole('button', { name: 'Set up Study' })).toBeVisible();
  await expect(nudge.getByRole('button', { name: /^Your day$/ })).toHaveCount(0);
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
  // Track macros (18 Dec): the calculator is theirs.
  await seed(
    page,
    fixturePlan(undefined, (c) => {
      c.settings.track.food = 'mfp';
    }),
  );
  await page.reload();
  await expect(page.locator('#tabs')).toBeVisible();
  await expect(page.getByRole('region', { name: /Still to set up|New in your plan/ })).toHaveCount(0);
  for (const t of ['Exercise', 'Study', 'Nutrition']) {
    await toTab(page, t);
    await expect(page.locator('.setupcard'), t).toHaveCount(0);
  }
  await toTab(page, 'Today');
  await page.locator('#app .topbar').getByRole('button', { name: 'Plan week' }).click();
  await expect(page.getByText('Plan the week as')).toBeVisible();
  await expect(page.locator('.setupcard')).toHaveCount(0);
  await openYou(page);
  await expect(page.locator('.youprof b')).toHaveText(who('oldsetup@example.com'));
  // Names are set once in About you and only shown in Settings (owner, 16 Dec): an old plan with none sets each once
  // here (readiness R2), and then it is a value to read.
  await page.locator('#app').getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Your name, Not set' })).toBeVisible();
  await page.getByRole('button', { name: 'Sex, Not set' }).click();
  await expect(page.locator('#sheet').getByRole('radio')).toHaveText(['Female', 'Male']);
  await page.locator('#sheet').getByRole('radio', { name: 'Female', exact: true }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
  await expect(page.locator('#app')).toContainText('SexFemale');
  // The focus lands on the row, now a value to read.
  await expect(page.locator('#st-sex-row')).toBeFocused();
  await expect(page.getByRole('button', { name: /^Sex/ })).toHaveCount(0);
  // Born (17 Dec): an old plan has none; the calculator asks it once, and then it's kept and shown here.
  await expect(page.locator('#app')).toContainText('BornNot set');
  await page.getByRole('button', { name: /^Nutrition/ }).click();
  await page.getByRole('button', { name: /^Work (my targets out again|out my targets)$/ }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('button', { name: 'Born Not set' })).toBeVisible();
  await expect(sheet.getByLabel('Age')).toHaveCount(0);
  if (await sheet.getByRole('button', { name: /^Sex/ }).count()) {
    await sheet.getByRole('button', { name: /^Sex/ }).click();
    await sheet.getByRole('radio', { name: 'Female', exact: true }).click();
  }
  await pickBorn(page, 'March', 1996);
  await sheet.getByLabel('Height (cm)').fill('165');
  await sheet.getByLabel('Weight (kg)').fill('62');
  await sheet.getByRole('button', { name: 'Use these targets' }).click();
  await page.goBack();
  await expect(page.locator('#app')).toContainText('BornMarch 1996');
  await page.context().close();
});

test('the set-up flow at 320px with large text: choices 44px or more to tap, nothing spills sideways', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('flownarrow@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await shellFirstRun(page, { flow: 'stay' });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  const check = async (where: string): Promise<void> => {
    // Segmented rows are 44px; chips look 36px and take a tap across 44px (checked in sheets.spec).
    const radios = page.locator('#app .seg [role="radio"]');
    const n = await radios.count();
    expect(await page.locator('#app [role="radio"], #app button').count(), where).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const b = await radios.nth(i).boundingBox();
      expect(b?.height ?? 0, `${where} ${i}`).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), where).toBe(true);
  };
  const pick = (group: string, name: string) =>
    page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click();
  // Exercise, Your week's pages (27 Dec): each page checked, then back to the first and Don't plan.
  await page
    .getByRole('group', { name: 'What do you want to plan?' })
    .getByRole('button', { name: /^Weight training/ })
    .click();
  await check('Exercise');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await DEFAULTS['ex-training']?.(page, {});
  await check('Your training');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-q')).toHaveText('Your training week');
  await check('Your training week');
  for (let i = 0; i < 8 && !(await page.getByRole('button', { name: 'Don’t plan Exercise' }).isVisible()); i++)
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Don’t plan Exercise' }).click();
  await logFood(page, 'Enter the day’s totals');
  await pick('A daily goal for calories and protein', 'Work them out for me');
  await check('Nutrition');
  await page.getByRole('button', { name: 'Don’t plan Nutrition' }).click();
  await check('Study');
  await page.getByRole('button', { name: 'Don’t plan Study' }).click();
  await check('Your week');
  await ctx.close();
});

test('at 320px with large text: the days are 44px and wrap, and no row pushes the page sideways (M3)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true });
  await ctx.addCookies([{ name: 'testuser', value: who('daylettersnarrow@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await shellFirstRun(page, { areas: ['Exercise', 'Your week'], flow: 'stay' });
  await page
    .getByRole('group', { name: 'What do you want to plan?' })
    .getByRole('button', { name: /^Weight training/ })
    .click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  // The capture's 324px page (shot 122): Experience's long answer pushed its row past the edge.
  const narrow = async (): Promise<void> =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await DEFAULTS['ex-training']?.(page, { 'ex-level': 'Back after 3 months or more' });
  await narrow();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  for (const g of ['Days you could lift']) {
    await narrow();
    // The seven days (Every day, set-up audit F10, is a chip of its own beside them).
    const chips = page
      .getByRole('group', { name: g })
      .getByRole('button')
      .filter({ hasNotText: /Every day|My days off/ });
    await expect(chips).toHaveCount(7);
    const boxes = await chips.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    for (const b of boxes) {
      expect(b.width, g).toBeGreaterThanOrEqual(44);
      expect(b.height, g).toBeGreaterThanOrEqual(44);
      expect(b.right, g).toBeLessThanOrEqual(320);
    }
    // No two letters overlap.
    for (let i = 1; i < boxes.length; i++) {
      const a = boxes[i - 1],
        b = boxes[i];
      expect(a.top === b.top ? b.left >= a.right - 0.5 : b.top >= a.bottom - 0.5, `${g} ${i}`).toBe(true);
    }
  }
  await ctx.close();
});

test('the flow takes feet and inches, stone and pounds, and study in hours and minutes', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'flowunits@example.com');
  await shellFirstRun(page, { areas: ['Exercise', 'Nutrition', 'Study'], flow: 'stay' });
  const pick = (group: string, name: string | RegExp) =>
    page
      .getByRole('radiogroup', { name: group })
      .getByRole('radio', { name, exact: typeof name === 'string' })
      .click();
  // Exercise: Weight training at the gym, Some, Build muscle, 3 days: Full body, 3 days.
  await page
    .getByRole('group', { name: 'What do you want to plan?' })
    .getByRole('button', { name: /^Weight training/ })
    .click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await DEFAULTS['ex-training']?.(page, { 'ex-aim': 'Build muscle' });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await DEFAULTS['ex-lift-week']?.(page, {});
  await expect(page.getByRole('button', { name: /^Change workouts: full body, 3 days/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Set sessions: neither answer to start with (L3, F2).
  await expect(page.locator('#fl-q')).toHaveText('Set sessions');
  await DEFAULTS['ex-sets']?.(page, {});
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: /^Next$/ }).click();
  // Nutrition: the calculator in feet and inches, stone and pounds.
  await pick('What do you eat?', 'No limits');
  await pickTicks(page, 'Allergies', ['None']);
  await logFood(page, 'Enter the day’s totals');
  await pick('A daily goal for calories and protein', 'Work them out for me');
  // Born comes from About you (17 Dec): the calculator asks neither it nor an age.
  await expect(page.getByLabel('Age')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Born / })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pick('Height in', 'ft and in');
  await page.getByLabel('Feet').fill('5');
  await page.getByLabel('Inches').fill('10');
  await pick('Weight in', 'st and lb');
  await page.getByLabel('Stone').fill('12');
  await page.getByLabel('Pounds').fill('8');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pick('Your day, mostly', 'Sitting');
  await exerciseSessions(page, 'None');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pick('Your weight', 'Keep steady');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Your targets' })).toContainText(/About [\d,]+ kcal a day/);
  await pick('Keep your height and weight so Slancio can update your targets as your weight changes?', 'No');
  await pick('How often you weigh in', 'Every day');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Study: hours and minutes on the wheels (18 Dec).
  await addSubject(page, 'Course A', 'Week', 4, 30);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your first week's Change rows (23 Dec).
  await expect(page.getByRole('button', { name: /^Change study/ })).toContainText('Course A · 4 h 30 a week');
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toContainText('Full body, 3 days');
  await page.context().close();
});

test('answers in a set-up step survive a reload part-way through it (owner, 19 Dec)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'flowreload@example.com');
  await shellFirstRun(page, { areas: ['Exercise', 'Nutrition'], flow: 'stay' });
  await page
    .getByRole('group', { name: 'What do you want to plan?' })
    .getByRole('button', { name: /^Weight training/ })
    .click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Home', exact: true }).click();
  await pickOption(page, 'Lifting so far', 'Some');
  // Closed part-way: the answers come back, and the flow resumes at the first page still to answer.
  await page.reload();
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await expect(page.locator('#fl-q')).toHaveText('Your training');
  await expect(
    page.getByRole('radiogroup', { name: 'Where' }).getByRole('radio', { name: 'Home', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(
    page.getByRole('group', { name: 'Lifting so far' }).getByRole('button', { name: 'Some' }),
  ).toHaveAttribute('aria-pressed', 'true');
  // Home: what you have there (H5, F2), nothing picked yet.
  const kit = page.getByRole('group', { name: 'What you have at home', exact: true });
  await expect(kit.getByRole('button', { pressed: true })).toHaveCount(0);
  await kit.getByRole('button', { name: 'Nothing', exact: true }).click();
  // Help with a sport (21 Dec; Help my running, 19 Dec): a fourth aim, then which sport, each saying what it sets.
  const aims = page.getByRole('group', { name: 'Main aim' });
  await expect(aims.getByRole('button')).toHaveText([
    /^Get stronger/,
    /^Build muscle/,
    // Lose fat, build muscle is asked on Nutrition's Your weight when Nutrition is planned (set-up audit F8).
    /^General fitness/,
    /^Help with a sport/,
  ]);
  await pickOption(page, 'Main aim', 'Help with a sport');
  await expect(page.getByRole('group', { name: 'Which sport?' }).getByRole('button').first()).toHaveText(
    /^Running\s*General fitness reps, heavier sets on one or two leg lifts, calf raises$/,
  );
  // Which sport? is the last answer on the page: Next goes on by itself (pick.ts).
  await pickOption(page, 'Which sport?', /^Running/);
  await expect(page.locator('#fl-q')).toHaveText('Your training week');
  await DEFAULTS['ex-lift-week']?.(page, {});
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Running as the sport puts runs in the plan: Cardio is asked, Run already liked.
  await expect(page.locator('#fl-q')).toHaveText('Cardio');
  await expect(
    page.getByRole('group', { name: 'Cardio you like', exact: true }).getByRole('button', { name: 'Run' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await DEFAULTS['ex-cardio']?.(page, { 'ex-cardio': [] });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-q')).toHaveText('Set sessions');
  await DEFAULTS['ex-sets']?.(page, {});
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-q')).toHaveText('Your week');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#fl-h')).toHaveText('Nutrition');
  // Saved: what is left on the phone is only Nutrition's, and nothing for Exercise.
  const kept = await page.evaluate(() => localStorage.getItem('plantracker:setupdraft'));
  expect(kept === null || !JSON.parse(kept).exercise).toBe(true);
  await page.context().close();
});

test('Your day, asked first (set-up audit C2), asks nothing about weight training', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const p2 = await phone(browser, baseURL, 'cardioweek@example.com');
  await shellFirstRun(p2, { areas: ['Exercise', 'Your week'], flow: 'stay', day: false });
  await expect(p2.locator('section.flowstep[data-page="week"]')).toBeVisible();
  await expect(p2.locator('#fl-h')).toHaveText('Your day');
  await expect(p2.getByRole('heading', { name: 'Gym' })).toHaveCount(0);
  await expect(p2.getByText('Gym time')).toHaveCount(0);
  await expect(p2.getByText('Workout time')).toHaveCount(0);
  await pickTime(p2, 'Wake up', '07:00');
  await pickTime(p2, 'Go to bed', '22:30');
  await p2.getByRole('radiogroup', { name: 'Do you work set hours?' }).getByRole('radio', { name: 'No' }).click();
  await p2.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(p2.locator('#fl-h')).not.toHaveText('Your day');
  await p2.context().close();
});
