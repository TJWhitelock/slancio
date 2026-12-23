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
  pickSplit,
  pickTicks,
  pickTime,
} from './pick.ts';
import {
  closeSettings,
  DEFAULTS,
  firstRun as shellFirstRun,
  openSettings,
  openYou,
  pastStretch,
  toTab,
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
/** The gym's pages (onboarding redesign, 20 Dec), a tap each, ending on the days (a split of `split`: "suggested",
 *  or one of the others). `check` runs on each page before its answer. */
async function gymPages(
  page: Page,
  o: { where?: string; level?: string; aim?: string; sport?: string; n?: string; split?: string | RegExp } = {},
  check: (where: string) => Promise<void> = async () => {},
): Promise<void> {
  const steps: [string, string][] = [
    ['Where do you train?', o.where ?? 'Gym'],
    ...((o.where ?? 'Gym') === 'Gym' ? ([['What does your gym have?', 'Mix']] as [string, string][]) : []),
    ['How much lifting have you done?', o.level ?? 'Some'],
    ['What’s your aim?', o.aim ?? 'General fitness'],
    ['How many workouts a week?', o.n ?? '3'],
  ];
  for (const [q, a] of steps) {
    await expect(page.locator('#fl-q')).toHaveText(q);
    await check(q);
    // By how its name starts: an answer can carry a line under it (a sport).
    await pickOption(page, q, new RegExp(`^${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    // Help with a sport (21 Dec): "Which sport?" opens on the same page; Running moves on.
    if (q === 'What’s your aim?' && a === 'Help with a sport') {
      await check('Which sport?');
      await pickOption(page, 'Which sport?', new RegExp(`^${o.sport ?? 'Running'}`));
    }
  }
  await expect(page.locator('#fl-q')).toHaveText('Your workouts');
  await check('Your workouts');
  await pickSplit(page, o.split ?? 'suggested');
  await expect(page.locator('#fl-q')).toHaveText(/^Which days/);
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
  // The three areas as Welcome names them (Your week is in every plan now, 23 Dec).
  await expect(page.getByRole('checkbox')).toHaveCount(3);
  for (const a of ['Exercise', 'Nutrition', 'Study'])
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
  await create.click();
  // This walk is the full pages (Fine-tune's, and a first run started before the slim one): the phone's slim marker
  // taken away and the app opened again where the flow is. The slim first run has its own spec (slim.spec.ts).
  await expect(h1(page, 'What should Slancio plan?')).toHaveCount(0, { timeout: 15000 });
  await page.evaluate(() => localStorage.removeItem('plantracker:setupquick'));
  await page.reload();

  // The set-up flow (first run phase 1, 15 Dec): one area per screen, Exercise first, nothing chosen; Next says what is
  // missing. No tabs and no Later until it is done.
  const step = page.locator('#fl-h'),
    next = page.getByRole('button', { name: 'Next', exact: true }),
    pick = (group: string, name: string) =>
      page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click();
  await expect(step).toHaveText('Exercise');
  // A page a question (onboarding redesign, 20 Dec): the focus on the page's question.
  const q = page.locator('#fl-q'),
    back = page.getByRole('button', { name: 'Back', exact: true });
  await expect(q).toHaveText('What do you want to plan?');
  await expect(q).toBeFocused();
  await expect(page.locator('#tabs')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Later', exact: true })).toHaveCount(0);
  // What do you want to plan? (18 Dec): nothing picked.
  const what = page.getByRole('group', { name: 'What do you want to plan?' });
  await expect(what.getByRole('button')).toHaveText(['Gym', 'Cardio']);
  for (const b of await what.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  // Next in full colour (Fable's review M5, 20 Dec); what is left only once Next is tapped (readiness R4).
  await expect(next).not.toHaveAttribute('aria-disabled');
  await expect(page.locator('#fl-left')).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose Gym, Cardio or both');
  await expect(page.locator('#fl-left')).toHaveText('1 left: What do you want to plan?');
  await what.getByRole('button', { name: 'Gym' }).click();
  await what.getByRole('button', { name: 'Cardio' }).click();
  await next.click();
  // Where (19 Dec), a page of its own: Gym or Home; Next on every page (23 Dec).
  await expect(q).toHaveText('Where do you train?');
  // No "n of m" under the title (readiness R3).
  await expect(page.locator('#fl-prog')).toHaveCount(0);
  await expect(next).toBeVisible();
  const where = page.getByRole('group', { name: 'Where do you train?' });
  await expect(where.getByRole('button')).toHaveText(['Gym', 'Home']);
  await pickOption(page, 'Where do you train?', /^Home/);
  // What there is at home (home-kit plan, 21 Dec): nothing picked; Next says what is missing; then Dumbbells and Bench.
  await expect(q).toHaveText('What do you have at home?');
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose what you have at home');
  const kit = page.getByRole('group', { name: 'What do you have at home?' });
  await kit.getByRole('button', { name: 'Dumbbells', exact: true }).click();
  await kit.getByRole('button', { name: 'Bench', exact: true }).click();
  await next.click();
  // Experience: the four, nothing picked. Back keeps the answer given, then Next carries on.
  await expect(q).toHaveText('How much lifting have you done?');
  // Each with its line under it (owner, 23 Dec), read as the button's description.
  await expect(page.getByRole('group', { name: 'How much lifting have you done?' }).getByRole('button')).toHaveText([
    /^New\s*Never lifted, or only a little$/,
    /^Back after 3 months or more\s*Lifted before, then stopped$/,
    /^Some\s*Lifting regularly for under a year$/,
    /^Lots\s*A year or more, and you know the main lifts$/,
  ]);
  await expect(
    page
      .getByRole('group', { name: 'How much lifting have you done?' })
      .getByRole('button', { name: 'New', exact: true }),
  ).toHaveAccessibleDescription('Never lifted, or only a little');
  await back.click();
  await expect(q).toHaveText('What do you have at home?');
  await back.click();
  await expect(q).toHaveText('Where do you train?');
  await expect(where.getByRole('button', { name: /^Home/ })).toHaveAttribute('aria-pressed', 'true');
  await next.click();
  await expect(kit.getByRole('button', { name: 'Dumbbells', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await next.click();
  await pickOption(page, 'How much lifting have you done?', 'New');
  await pickOption(page, 'What’s your aim?', 'Build muscle');
  await pickOption(page, 'How many workouts a week?', '4');
  // Your workouts (a page, 20 Dec): the sets line said once, the suggestion in one tap, the others a tap away.
  await expect(q).toHaveText('Your workouts');
  await expect(page.getByText(/About 6 hard sets for each main muscle a week at your level/)).toBeVisible();
  await expect(
    page.getByText(/^Why this\? At 3 workouts a week it trains each muscle three times a week/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'See others' }).click();
  await expect(
    page.getByRole('group', { name: 'Others' }).getByRole('button', { name: /^I’ll build my own/ }),
  ).toBeVisible();
  await pickSplit(page, 'suggested');
  // Days and time: the gym time asked here, where the gym is (owner, 20 Dec), as Your week is planned too.
  await expect(q).toHaveText('Which days, and what time?');
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose your gym time');
  await pickTime(page, 'What time do you usually go?', '18:00');
  await next.click();
  // Steps moved to Habits and Extra glute work is gone (18 Dec).
  await expect(page.getByRole('radiogroup', { name: 'Track a daily step goal?' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Extra glute work' })).toHaveCount(0);
  // Cardio as short pages (onboarding redesign, 20 Dec; Fable's review section 5): what you do first, nothing picked.
  await expect(q).toHaveText('What cardio do you do, or want to do?');
  const cardio = page.getByRole('group', { name: 'What cardio do you do, or want to do?' });
  await expect(cardio.getByRole('button')).toHaveText(['Run', 'Cycle', 'Swim', 'Row', 'A class', 'Something else']);
  for (const b of await cardio.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  await next.click();
  await expect(page.getByRole('alert')).toHaveText('Choose at least one kind of cardio');
  await cardio.getByRole('button', { name: 'Run' }).click();
  await next.click();
  // Running batch 2, on its own page: 30 minutes or more is no run/walk start; C9: one follow-up.
  await pickOption(
    page,
    'How long can you run without stopping, at a pace where you could chat?',
    '30 minutes or more',
  );
  await pickOption(page, 'Running regularly for', 'A year or more');
  // A 10 km run every Saturday, kept the same: a set session, in the lighter sheet.
  await pickOption(page, 'Matches, team training or classes on set days?', 'Yes, add them');
  const ss = page.locator('#sheet');
  await expect(ss.locator('.shead h2')).toHaveText('Add a session');
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss.getByRole('alert')).toContainText('Choose what it is');
  await addSetSession(page, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
  await expect(page.getByRole('button', { name: /^Run 10 km/ })).toContainText('Saturday · long · keep the same');
  await next.click();
  await pickOption(page, 'Shall Slancio suggest the rest of your week?', 'Just my own');
  // Your week, Cardio's last page: Looks right saves Exercise.
  await expect(q).toHaveText('Your week');
  await expect(page.getByRole('list').filter({ hasText: 'Mon' }).last()).toContainText('Long run 10 km');
  await page.getByRole('button', { name: 'Looks right' }).click();
  // Yoga batch C: "Stretch at the end of sessions?" last, left unanswered.
  await pastStretch(page);

  // Nutrition: the diet (Everything first), allergies, how food is logged and the targets, worked out from About you.
  await expect(step).toHaveText('Nutrition');
  await expect(step).toBeFocused();
  await expect(
    page.getByRole('radiogroup', { name: 'What do you eat?' }).getByRole('radio').first(),
  ).toHaveAccessibleName('Everything');
  await pick('What do you eat?', 'Vegan');
  // Allergies (18 Dec; 20 Dec: None a chip of its own beside Choose, which opens the list).
  const allergies = page.getByRole('group', { name: 'Allergies', exact: true });
  await expect(allergies.getByRole('button')).toHaveText(['None', /^Choose/]);
  await pickTicks(page, 'Allergies', ['Peanuts']);
  await expect(allergies.getByRole('button', { name: /^Peanuts/ })).toBeVisible();
  await logFood(page, 'Track macros');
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
  const see = page.getByRole('button', { name: 'See my targets', exact: true });
  await see.click();
  await expect(page.getByRole('alert')).toHaveText('Choose your aim');
  await pick('Your aim', 'Hold steady');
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
  await sub.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sub).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Course A/ })).toContainText('45 min a day');
  // A second subject, by the week.
  await page.getByRole('button', { name: '+ Add another subject' }).click();
  await sub.getByLabel('What are you studying?').fill('Spanish');
  await sub.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: 'Week' }).click();
  await pickDuration(page, 'Time a week', 2, 30);
  await sub.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Spanish/ })).toContainText('2 h 30 min a week');
  await next.click();

  // Your week, last: Back goes to Study with its answers, then on again.
  await expect(step).toHaveText('Your week');
  await page.getByRole('button', { name: 'Back to Study' }).click();
  await expect(step).toHaveText('Study');
  await expect(page.getByRole('button', { name: /^Course A/ })).toBeVisible();
  await next.click();
  await expect(step).toHaveText('Your week');
  // The time picker, nothing preset (owner, 17 Dec): no chips of set times and no "Other".
  for (const t of ['Wake up', 'Go to bed']) {
    await expect(page.getByRole('radiogroup', { name: t }), t).toHaveCount(0);
    await expect(page.getByRole('button', { name: `${t} Not set` }), t).toBeVisible();
  }
  await pickTime(page, 'Wake up', '06:30');
  await pickTime(page, 'Go to bed', '23:00');
  await pick('Do you work set hours?', 'No');
  // The gym's days and time are asked in Exercise, and a session's length comes from the workouts (owner, 20 Dec).
  await expect(page.getByRole('group', { name: 'Gym days' })).toHaveCount(0);
  await expect(page.getByText('Session length')).toHaveCount(0);
  await next.click();

  // Habits (18 Dec): nothing picked; each pick comes with a suggestion to change, and no time of day. Steps are asked
  // here; Stretch left set-up. Back goes to the last area.
  await expect(step).toHaveText('Habits');
  await expect(page.getByRole('button', { name: 'Back to Your week' })).toBeVisible();
  const habits = page.getByRole('group', { name: 'Habits' });
  await expect(habits.getByRole('button')).toHaveText(['Steps', 'Water', 'Read', 'Meditate']);
  for (const b of await habits.getByRole('button').all()) await expect(b).toHaveAttribute('aria-pressed', 'false');
  await habits.getByRole('button', { name: 'Steps' }).click();
  await page
    .getByRole('radiogroup', { name: 'A usual day for you' })
    .getByRole('radio', { name: '4,000–6,000' })
    .click();
  // A usual day plus 1,000.
  await expect(page.getByRole('group', { name: 'Steps a day' }).locator('output')).toHaveText('6,000');
  await page.getByRole('button', { name: 'More, steps a day' }).click();
  await expect(page.getByRole('group', { name: 'Steps a day' }).locator('output')).toHaveText('6,500');
  await habits.getByRole('button', { name: 'Read' }).click();
  await expect(page.getByRole('button', { name: 'How long 10 min', exact: true })).toBeVisible();
  await expect(page.getByLabel('When will you do it? (optional)')).toHaveCount(0);
  await page.getByRole('button', { name: 'See my plan' }).click();

  // Your first week (23 Dec; it was the last look): the coming week from Today's timeline, Monday first, and Change
  // rows that open the areas' pages again.
  await expect(step).toHaveText('Your first week');
  await expect(page.getByRole('list', { name: 'Your first week' }).locator('.fwday').first()).toContainText('Study');
  await expect(page.getByRole('button', { name: /^Change food/ })).toContainText('Vegan');
  await page.getByRole('button', { name: /^Change workouts/ }).click();
  await expect(step).toHaveText('Exercise');
  await expect(q).toHaveText('Your workouts');
  // Opened from Your first week: saved from any page, nothing changed.
  await page.getByRole('button', { name: 'Save and see your plan' }).click();
  await expect(step).toHaveText('Your first week');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('#tabs')).toBeVisible();

  // Today: nothing left to set up; the first name's initial on the You tab.
  await expect(page.getByRole('region', { name: /fill in your day|New in your plan/ })).toHaveCount(0);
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
  // Your week is in every plan now (owner, 23 Dec): Plan week is there from the start.
  await expect(page.locator('#app .topbar').getByRole('button', { name: 'Plan week' })).toBeVisible();
  // The flow set up the two areas chosen: nothing left on Today.
  const nudge = page.getByRole('region', { name: /fill in your day|New in your plan/ });
  await expect(nudge).toHaveCount(0);
  // Settings: no Study or Planner groups while they are off.
  await openSettings(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Study', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Planner' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'What you track, 3 of 4 areas' })).toBeVisible();
  await page.getByRole('button', { name: /^What you track/ }).click();
  await setSwitch(page, 'Study', true);
  await setSwitch(page, 'Your week', true);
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
  await expect(nudge.getByRole('button', { name: 'Set up Study' })).toBeVisible();
  // Your week was set up in the first run: nothing to set up for it.
  await expect(nudge.getByRole('button', { name: /^Your week$/ })).toHaveCount(0);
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
  // Exercise, a page a question (20 Dec): each page checked, then back to the first and Don't plan.
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await check('Exercise');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await gymPages(page, {}, check);
  await check('Which days');
  for (let i = 0; i < 8 && !(await page.getByRole('button', { name: 'Don’t plan Exercise' }).isVisible()); i++)
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Don’t plan Exercise' }).click();
  await logFood(page, 'Track macros');
  await pick('A daily goal for calories and protein', 'Work them out for me');
  await check('Nutrition');
  await page.getByRole('button', { name: 'Don’t plan Nutrition' }).click();
  await check('Study');
  await page.getByRole('button', { name: 'Don’t plan Study' }).click();
  await check('Your week');
  await ctx.close();
});

test('at 320px with large text: the day letters are 44px and wrap, and no row pushes the page sideways (M3)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true });
  await ctx.addCookies([{ name: 'testuser', value: who('daylettersnarrow@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await shellFirstRun(page, { areas: ['Exercise', 'Your week'], flow: 'stay' });
  const what = page.getByRole('group', { name: 'What do you want to plan?' });
  await what.getByRole('button', { name: 'Gym' }).click();
  await what.getByRole('button', { name: 'Cardio' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  // The capture's 324px page (shot 122): Experience's long answer pushed its row past the edge.
  const narrow = async (): Promise<void> =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await gymPages(
    page,
    { level: 'Back after 3 months or more', aim: 'Help with a sport', n: '4', split: /^Upper\/lower/ },
    narrow,
  );
  for (const g of ['Gym days', 'Days you can train']) {
    await narrow();
    if (g === 'Days you can train') {
      // The gym time (Your week is planned too), then Cardio's pages to its days.
      await pickTime(page, 'What time do you usually go?', '18:00');
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await page
        .getByRole('group', { name: 'What cardio do you do, or want to do?' })
        .getByRole('button', { name: 'Cycle' })
        .click();
      await narrow();
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await pickOption(page, 'Matches, team training or classes on set days?', 'No');
      await pickOption(page, 'Shall Slancio suggest your week?', 'Suggest sessions');
      await narrow();
    }
    const chips = page.getByRole('group', { name: g }).getByRole('button');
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

test('the flow offers every split for the days, takes feet and inches, stone and pounds, and study in hours and minutes', async ({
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
  // Owner, 16 Dec: at 3 a week, Push, pull, legs as well as Full body, 3 days.
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Where do you train?', 'Gym');
  await pickOption(page, 'What does your gym have?', 'Mix');
  await pickOption(page, 'How much lifting have you done?', 'Some');
  await pickOption(page, 'What’s your aim?', 'Build muscle');
  await pickOption(page, 'How many workouts a week?', '3');
  // Your workouts (a page, 20 Dec): the suggestion, then the others, one line each: how often each muscle is trained
  // and about how long a session is.
  await expect(page.getByRole('button', { name: 'Use Full body, 3 days' })).toBeVisible();
  await page.getByRole('button', { name: 'See others' }).click();
  const yours = page.getByRole('group', { name: 'Others' });
  await expect(yours.getByRole('button')).toHaveCount(3);
  // The name, and its line read as the description (23 Dec).
  await expect(yours.getByRole('button').nth(0)).toHaveAccessibleName('Upper, lower, full body');
  await expect(yours.getByRole('button').nth(0)).toHaveAccessibleDescription(/^Each muscle twice a week/);
  await expect(yours.getByRole('button').nth(1)).toHaveAccessibleName('Push, pull, legs, 3 days');
  await expect(yours.getByRole('button').nth(1)).toHaveAccessibleDescription(/^Each lift once a week/);
  await expect(yours.getByRole('button').nth(2)).toHaveAccessibleName(/^I’ll build my own/);
  // Nothing to expand; "See the workouts" is a sheet.
  await expect(page.locator('#app')).not.toContainText('If you skip a day:');
  await yours.getByRole('button', { name: /^Push, pull, legs/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your week is in every plan (23 Dec): the gym time is asked with the days.
  await expect(page.locator('#fl-q')).toHaveText('Which days, and what time?');
  // Back: the pick kept, its workouts a sheet away.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(yours.getByRole('button', { pressed: true })).toHaveAccessibleName(/^Push, pull, legs/);
  await page.getByRole('button', { name: 'See the workouts' }).click();
  await expect(page.locator('#sheet .shead h2')).toHaveText('Push, pull, legs, 3 days');
  await expect(page.locator('#sheet')).toContainText('If you skip a day:');
  await page.locator('#sheet').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Extra glute work was removed (18 Dec).
  await expect(page.getByRole('switch', { name: 'Extra glute work' })).toHaveCount(0);
  await pickTime(page, 'What time do you usually go?', '18:00');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pastStretch(page);
  // Nutrition: the calculator in feet and inches, stone and pounds.
  await pick('What do you eat?', 'Everything');
  await pickTicks(page, 'Allergies', ['None']);
  await logFood(page, 'Track macros');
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
  await pick('Your aim', 'Hold steady');
  await page.getByRole('button', { name: 'See my targets', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Your targets' })).toContainText(/About [\d,]+ kcal a day/);
  await pick('Keep your height and weight so Slancio can update your targets as your weight changes?', 'No');
  await pick('How often you weigh in', 'Every day');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Study: hours and minutes on the wheels (18 Dec).
  await addSubject(page, 'Course A', 'Week', 4, 30);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Your week (in every plan now, 23 Dec), then Habits, then Your first week's Change rows.
  await DEFAULTS.week?.(page, {});
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Change study/ })).toContainText('Course A · Weekly · 4 h 30');
  await expect(page.getByRole('button', { name: /^Change workouts/ })).toContainText('Push, pull, legs, 3 days');
  await page.context().close();
});

test('answers in a set-up step survive a reload part-way through it (owner, 19 Dec)', async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'flowreload@example.com');
  await shellFirstRun(page, { areas: ['Exercise', 'Nutrition'], flow: 'stay' });
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Where do you train?', /^Home/);
  // What there is at home (home-kit plan, 21 Dec): dumbbells and a bench.
  const kit = page.getByRole('group', { name: 'What do you have at home?' });
  await kit.getByRole('button', { name: 'Dumbbells', exact: true }).click();
  await kit.getByRole('button', { name: 'Bench', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'How much lifting have you done?', 'Some');
  // Closed part-way: the answers come back, and the flow resumes at the first page still to answer.
  await page.reload();
  await expect(page.locator('#fl-h')).toHaveText('Exercise');
  await expect(page.locator('#fl-q')).toHaveText('What’s your aim?');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(
    page.getByRole('group', { name: 'How much lifting have you done?' }).getByRole('button', { name: 'Some' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Help with a sport (21 Dec; Help my running, 19 Dec): a fourth aim, then which sport, each saying what it sets; the
  // split names the heavier lifts.
  const aims = page.getByRole('group', { name: 'What’s your aim?' });
  await expect(aims.getByRole('button')).toHaveText([
    /^Get stronger/,
    /^Build muscle/,
    /^General fitness/,
    /^Help with a sport/,
  ]);
  await pickOption(page, 'What’s your aim?', 'Help with a sport');
  await expect(page.getByRole('group', { name: 'Which sport?' }).getByRole('button').first()).toHaveText(
    /^Running\s*General fitness reps, heavier sets on one or two leg lifts, calf raises$/,
  );
  await pickOption(page, 'Which sport?', /^Running/);
  await pickOption(page, 'How many workouts a week?', '4');
  await page.getByRole('button', { name: 'See the workouts' }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByText(/^Heavier sets of 5 to 8 reps: /)).toBeVisible();
  await expect(sheet.getByText(/seated dumbbell calf raise/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await pickSplit(page, 'suggested');
  // Your week is in every plan (23 Dec): the gym time is asked with the days.
  await pickTime(page, 'What time do you usually go?', '18:00');
  await page.getByRole('button', { name: 'Next' }).click();
  await pastStretch(page);
  await expect(page.locator('#fl-h')).toHaveText('Nutrition');
  // Saved: what is left on the phone is only Nutrition's, and nothing for Exercise.
  const kept = await page.evaluate(() => localStorage.getItem('plantracker:setupdraft'));
  expect(kept === null || !JSON.parse(kept).exercise).toBe(true);
  await page.context().close();
});

test('gym days (C5): seven chips under Your workouts with the right number on, a further one refused; Your week reads the same days; cardio only has no Gym group', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'gymdayschips@example.com');
  await shellFirstRun(page, { areas: ['Exercise', 'Your week'], flow: 'stay' });
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await gymPages(page, { split: /^Push, pull, legs/ });
  const chips = page.getByRole('group', { name: 'Gym days' });
  await expect(chips.getByRole('button')).toHaveCount(7);
  await expect(chips.getByRole('button', { pressed: true })).toHaveText(['M', 'W', 'F']);
  // The workout word sits under its letter, read out with the day.
  await expect(chips.getByRole('button', { name: 'Friday, Legs' })).toBeVisible();
  // A fourth is refused, with what to do instead; nothing changes.
  await chips.getByRole('button', { name: 'Thursday', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Turn a day off first' })).toBeVisible();
  await expect(chips.getByRole('button', { pressed: true })).toHaveCount(3);
  // Friday off, Thursday on: the workouts keep their order.
  await chips.getByRole('button', { name: 'Friday, Legs' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click({ force: true });
  await expect(page.getByRole('alert')).toHaveText('Pick 3 gym days');
  await chips.getByRole('button', { name: 'Thursday', exact: true }).click();
  await expect(chips.getByRole('button', { pressed: true })).toHaveText(['M', 'W', 'T']);
  await expect(chips.getByRole('button', { name: 'Thursday, Legs' })).toBeVisible();
  // The gym time on the same page (Your week is planned too).
  await pickTime(page, 'What time do you usually go?', '18:00');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pastStretch(page);
  // Your week: sleep and work only (owner, 20 Dec); the gym's days and time are Exercise's.
  await expect(page.locator('#fl-h')).toHaveText('Your week');
  await expect(page.getByRole('group', { name: 'Gym days' })).toHaveCount(0);
  await expect(page.getByText('Session length')).toHaveCount(0);
  await page.context().close();

  // Cardio only: Your week asks nothing about the gym.
  const p2 = await phone(browser, baseURL, 'cardioweek@example.com');
  await shellFirstRun(p2, { areas: ['Exercise', 'Your week'], flow: 'stay' });
  await p2.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Cardio' }).click();
  await p2.getByRole('button', { name: 'Next', exact: true }).click();
  await p2
    .getByRole('group', { name: 'What cardio do you do, or want to do?' })
    .getByRole('button', { name: 'Run' })
    .click();
  await p2.getByRole('button', { name: 'Next', exact: true }).click();
  // C9: the running question when Run is picked.
  await pickOption(p2, 'How long can you run without stopping, at a pace where you could chat?', '30 minutes or more');
  await pickOption(p2, 'Running regularly for', 'A year or more');
  await pickOption(p2, 'Matches, team training or classes on set days?', 'No');
  await pickOption(p2, 'Shall Slancio suggest your week?', 'Suggest sessions');
  await p2.getByRole('group', { name: 'Sessions a week', exact: true }).getByRole('button', { name: '3' }).click();
  await p2.getByRole('group', { name: 'A run, usually' }).getByRole('button', { name: '30 min' }).click();
  await p2.getByRole('button', { name: 'See my week', exact: true }).click();
  await p2.getByRole('button', { name: 'Looks right', exact: true }).click();
  await pastStretch(p2);
  await expect(p2.locator('#fl-h')).toHaveText('Your week');
  await expect(p2.getByRole('heading', { name: 'Gym' })).toHaveCount(0);
  await expect(p2.getByText('Gym time')).toHaveCount(0);
  await pickTime(p2, 'Wake up', '07:00');
  await pickTime(p2, 'Go to bed', '22:30');
  await p2.getByRole('radiogroup', { name: 'Do you work set hours?' }).getByRole('radio', { name: 'No' }).click();
  await p2.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(p2.locator('#fl-h')).not.toHaveText('Your week');
  await p2.context().close();
});

test('gym-day chips at 320px with large text: each 44px or more, nothing spills sideways', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  await ctx.addCookies([{ name: 'testuser', value: who('gymnarrow@example.com'), url: baseURL }]);
  const page = await ctx.newPage();
  await page.goto('/');
  await shellFirstRun(page, { areas: ['Exercise'], flow: 'stay' });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  await page.getByRole('group', { name: 'What do you want to plan?' }).getByRole('button', { name: 'Gym' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await gymPages(page, { split: /^Push, pull, legs/ });
  const chips = page.getByRole('group', { name: 'Gym days' }).getByRole('button');
  await expect(chips).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    const b = await chips.nth(i).boundingBox();
    expect(b?.height ?? 0, `chip ${i}`).toBeGreaterThanOrEqual(44);
    expect(b?.width ?? 0, `chip ${i}`).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await ctx.close();
});

test('gym days round a Saturday long run (C6): Full body 3 gets three equal offers, none picked; Push, pull, legs puts legs on Monday', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'gymfit@example.com');
  await shellFirstRun(page, { areas: ['Exercise'], flow: 'stay' });
  const what = page.getByRole('group', { name: 'What do you want to plan?' });
  await what.getByRole('button', { name: 'Gym' }).click();
  await what.getByRole('button', { name: 'Cardio' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await gymPages(page);
  // Letters, each read out with its workout.
  const on = page.getByRole('group', { name: 'Gym days' }).getByRole('button', { pressed: true });
  await expect(on).toHaveText(['M', 'W', 'F']);
  expect(await on.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual([
    'Monday, Full',
    'Wednesday, Full',
    'Friday, Full',
  ]);
  // A 10 km long run every Saturday, a set session, on Cardio's pages (the gym time first: Your week is in every plan).
  await pickTime(page, 'What time do you usually go?', '18:00');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page
    .getByRole('group', { name: 'What cardio do you do, or want to do?' })
    .getByRole('button', { name: 'Run' })
    .click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(
    page,
    'How long can you run without stopping, at a pace where you could chat?',
    '30 minutes or more',
  );
  await pickOption(page, 'Running regularly for', 'A year or more');
  await pickOption(page, 'Matches, team training or classes on set days?', 'Yes, add them');
  await addSetSession(page, { act: 'Run', day: 'Saturday', how: 'Long', km: 10 });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await pickOption(page, 'Shall Slancio suggest the rest of your week?', 'Just my own');
  // On Your week, the gym days place themselves round it: nothing fits, so equal rows, none picked. Owner, 19 Dec: with
  // No hard session the day before legs on, Full body on Sunday (the day after the long run) isn't offered.
  await expect(page.getByText('Three full-body days leave no clear day before your long run.')).toBeVisible();
  const offers = page.getByRole('radiogroup', { name: 'Ways to fit your gym days' });
  await expect(offers.getByRole('radio')).toHaveCount(2);
  for (const r of await offers.getByRole('radio').all()) await expect(r).toHaveAttribute('aria-checked', 'false');
  await expect(offers.getByRole('radio').nth(0)).toHaveAccessibleName(
    /^Push, pull, legs ?Mon, Wed, Fri · legs on Monday/,
  );
  await expect(offers.getByRole('radio').nth(1)).toHaveAccessibleName(/^Full body 2 days ?Mon and Thu/);
  await offers.getByRole('radio', { name: /^Push, pull, legs/ }).click();
  await expect(offers.getByRole('radio', { checked: true })).toHaveAccessibleName(/^Push, pull, legs/);
  // The week follows: legs on Monday, push Wednesday, pull Friday.
  const week = page.getByRole('list').filter({ hasText: 'Mon' }).last();
  for (const [d, w] of [
    ['Mon', 'Legs'],
    ['Wed', 'Push'],
    ['Fri', 'Pull'],
  ] as const)
    await expect(week.getByRole('listitem').filter({ hasText: new RegExp(`^${d}`) })).toContainText(w);
  await page.getByRole('button', { name: 'Looks right' }).click();
  await pastStretch(page);
  await expect(page.locator('#fl-h')).not.toHaveText('Exercise');
  await page.context().close();
});
