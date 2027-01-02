// Test helpers for the date and time fields. Dates are picked the way a person does, by tapping the calendar (a step
// in a sheet, or just below its field on a set-up page). Times are set on two wheels, hours and minutes (16 Dec).
import { expect, type Locator, type Page } from '@playwright/test';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "Monday 7 December 2026", as the calendar reads each day out. */
export function spoken(iso: string): string {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  return `${DAYS[dt.getDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** Opens the date field with this label, goes to the right month and taps the day. */
export async function pickDate(page: Page, label: string, iso: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${esc(label)}(\\s|$)`) }).click();
  const cal = page.getByRole('group', { name: `${label}: choose a date` });
  await expect(cal).toBeVisible();
  const [y = 0, m = 1] = iso.split('-').map(Number);
  const want = y * 12 + m - 1;
  for (let i = 0; i < 40; i++) {
    const [mn = '', yr = '0'] = (await cal.locator('.calh b').innerText()).split(' ');
    const at = Number(yr) * 12 + MONTHS.indexOf(mn);
    if (at === want) break;
    await cal.getByRole('button', { name: at < want ? 'Next month' : 'Previous month' }).click();
  }
  await cal.getByRole('button', { name: spoken(iso) }).click();
  await expect(cal).toHaveCount(0);
}

/** On Settings → Study (Plans and exams, 14 Dec): sets the first exam's date in the Exam sheet (the calendar is a step
 *  in it), or adds one, and saves. */
export async function setExamDate(page: Page, iso: string): Promise<void> {
  const app = page.locator('#app'),
    exam = app.getByRole('button', { name: /^Exam / }).first();
  await ((await exam.count()) ? exam : app.getByRole('button', { name: /^Add an exam/ }).first()).click();
  await pickDate(page, 'Exam date', iso);
  await page.locator('#sheet').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#sheet')).toHaveCount(0);
}

/** Sets "HH:MM" on the time field with this label (owner, 16 Dec: two wheels in a sheet): opens it, taps the hour
 *  and the minute, and taps Set. */
export async function pickTime(page: Page, label: string, hhmm: string): Promise<void> {
  const [h, m] = hhmm.split(':') as [string, string];
  await page
    .getByRole('button', { name: new RegExp(`^${esc(label)}:? (\\d\\d:\\d\\d|Not set)$`) })
    .first()
    .click();
  const hours = page.getByRole('spinbutton', { name: 'Hours', exact: true }),
    minutes = page.getByRole('spinbutton', { name: 'Minutes', exact: true });
  await expect(hours).toBeVisible();
  await hours.locator(`[data-v="${h}"]`).click();
  await expect(hours).toHaveAttribute('aria-valuetext', h);
  await minutes.locator(`[data-v="${m}"]`).click();
  await expect(minutes).toHaveAttribute('aria-valuetext', m);
  await page.locator('#sheet').getByRole('button', { name: 'Set', exact: true }).click();
  await expect(hours).toHaveCount(0);
}
/** Sets a month and year on a "Born" field (17 Dec): opens it, taps the month and the year, and taps Set. */
export async function pickBorn(page: Page, month: string, year: number, label = 'Born'): Promise<void> {
  await page
    .getByRole('button', { name: new RegExp(`^${esc(label)} ([A-Z][a-z]+ \\d{4}|Not set)$`) })
    .first()
    .click();
  const m = page.getByRole('spinbutton', { name: 'Month', exact: true }),
    y = page.getByRole('spinbutton', { name: 'Year', exact: true });
  await expect(m).toBeVisible();
  await m.locator(`[data-v="${month}"]`).click();
  await expect(m).toHaveAttribute('aria-valuetext', month);
  await y.locator(`[data-v="${year}"]`).click();
  await expect(y).toHaveAttribute('aria-valuetext', String(year));
  await page.locator('#sheet').getByRole('button', { name: 'Set', exact: true }).click();
  await expect(m).toHaveCount(0);
}
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The time field with this label, by what it shows ("07:30" or "Not set"). */
export function timeField(page: Page | Locator, label: string, shown: string): Locator {
  // A field reads "label shown"; a chip on a row (Reminders, 17 Dec) "label: shown".
  return page.getByRole('button', { name: new RegExp(`^${esc(label)}:? ${esc(shown)}$`) });
}

/** Picks an option on a choice field ("Workouts a week 3 ›", owner 18 Dec): opens its list and taps the option; on a
 *  page the list is a sheet that closes on the tap. */
export async function pickChoice(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page
    .getByRole('button', { name: new RegExp(`^${esc(label)} `) })
    .first()
    .click();
  const list = page.getByRole('radiogroup', { name: label, exact: true });
  await list.getByRole('radio', { name: option, exact: typeof option === 'string' }).click();
  await expect(list).toHaveCount(0);
}
/** Answers that open a follow-up on the same page, so the page stays (lib/pages.ts `follow`): Help with a sport
 *  (Which sport?), Team or Racket sport (its match link), 30 minutes or more (Running regularly for), Yes to set
 *  sessions (their sheet), Just my own (its list). */
const STAYS = /^(Help with a sport|Team sport|Racket sport|30 minutes or more|Yes, add them|Just my own)/;
/** An answer on a one-question page of set-up (onboarding redesign, 20 Dec): its button in the group the page's
 *  question names (pressed or not). Next on every page (23 Dec): when the group is the page's own question and the
 *  answer opens nothing more on the page, Next is pressed, as a person now does after a tap. */
export async function pickOption(page: Page, question: string, name: string | RegExp): Promise<void> {
  const b = page
    .getByRole('group', { name: question, exact: true })
    .getByRole('button', { name, exact: typeof name === 'string' });
  await b.click();
  const fq = page.locator('#fl-q'),
    // The page's own question, or a follow-up opened on it (Which sport?, Running regularly for).
    own =
      (await fq.count()) > 0 &&
      ((await fq.textContent({ timeout: 1000 }).catch(() => null)) === question ||
        question === 'Which sport?' ||
        question === 'Running regularly for'),
    said = ((await b.textContent({ timeout: 1000 }).catch(() => '')) ?? '').trim();
  if (!own || STAYS.test(said) || (await page.locator('#sheet').count())) {
    // Just my own with sessions already added opens nothing more (no list to add to): Next.
    if (!/^Just my own/.test(said) || (await page.getByRole('button', { name: /^\+ Add/ }).count())) return;
  }
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
}
/** A chip in a group of chips (pick any, or one of a few). */
const FULL_DAY: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};
/** The days a round-letter radio group lets you pick (the others are shown, not pickable), by full name, then any
 *  choice after them ("None"). */
export async function openDays(group: Locator): Promise<string[]> {
  return group
    .locator('[role="radio"]:not([aria-disabled="true"])')
    .evaluateAll((rs) => rs.map((r) => r.getAttribute('aria-label') ?? (r.textContent ?? '').trim()));
}
export async function pickChip(group: Locator, name: string | RegExp): Promise<void> {
  const b = group.getByRole('button', { name, exact: typeof name === 'string' });
  // A weekday is a round letter now (walkthrough F6 leftover): its radio, by the day's full name.
  if ((await b.count()) || typeof name !== 'string') await b.click();
  else await group.getByRole('radio', { name: FULL_DAY[name] ?? name, exact: true }).click();
}
/** "Your workouts" (onboarding redesign, 20 Dec: a page): "Use {the suggestion}" (for "suggested", or when it is the
 *  one named), else one of the others ("I'll build my own") under See others; then Next (23 Dec). */
export async function pickSplit(page: Page, option: 'suggested' | string | RegExp): Promise<void> {
  const app = page.locator('#app');
  // The page may still be on its way (a tap on the page before moves on a moment later).
  await expect(page.locator('#fl-q')).toHaveText('Your workouts');
  const use = app.getByRole('button', { name: /^Use / }),
    name = ((await use.textContent()) ?? '').replace(/^Use /, '');
  if (option === 'suggested' || (typeof option === 'string' ? name === option : option.test(name))) await use.click();
  else {
    const more = app.getByRole('button', { name: 'See others' });
    if (await more.isVisible()) await more.click();
    await app
      .getByRole('group', { name: 'Others', exact: true })
      .getByRole('button', { name: option, exact: typeof option === 'string' })
      .click();
  }
  // Next on every page (23 Dec), as a person now does after picking.
  await page.locator('section.flowstep > button.btn:not(.tonal):not(.text)').click();
}
/**
 * A session in set-up's lighter sheet (onboarding redesign, 20 Dec): "+ Add a session" (or "+ Add another") unless the
 * sheet is open already, what it is, the running question if asked, the day (or days for a walk or something else, with
 * a name), how hard, and under More a time or distance and Build when given; then Add.
 */
export async function addSetSession(
  page: Page,
  o: {
    act: 'Run' | 'Cycle' | 'Swim' | 'Row' | 'A class' | 'Walk' | 'Something else';
    day?: string;
    days?: string[];
    name?: string;
    /** A class's class (fine comb 31 Dec, L4: none is chosen to start with); Spin unless given. */
    cls?: string;
    how?: 'Easy' | 'Long' | 'Hard';
    mins?: number;
    km?: number;
    build?: boolean;
  },
): Promise<void> {
  const ss = page.locator('#sheet'),
    // "Yes, add them" opens it a moment after the tap.
    open = await ss
      .getByRole('radiogroup', { name: 'Activity' })
      .waitFor({ timeout: 1500 })
      .then(() => true)
      .catch(() => false);
  if (!open) await page.getByRole('button', { name: /^\+ Add (a session|another|something fixed)$/ }).click();
  await ss.getByRole('radiogroup', { name: 'Activity' }).getByRole('radio', { name: o.act, exact: true }).click();
  if (o.name) await ss.getByLabel('Name').fill(o.name);
  if (o.day) await ss.getByRole('radiogroup', { name: 'Day' }).getByRole('radio', { name: o.day }).click();
  for (const d of o.days ?? []) await ss.getByRole('group', { name: 'Days' }).getByRole('button', { name: d }).click();
  // Set-up audit F9 (1 Jan): plain words (Easy-going, A long one, Hard work).
  if (o.how)
    await ss
      .getByRole('radiogroup', { name: 'How hard' })
      .getByRole('radio', { name: o.how === 'Long' ? /^A long one/ : new RegExp(`^${o.how}`) })
      .click();
  if (o.act === 'A class') {
    // A class and its minutes are asked (L4): its minutes on the sheet itself, 45 unless given.
    await ss
      .getByRole('radiogroup', { name: 'Class' })
      .getByRole('radio', { name: o.cls ?? 'Spin', exact: true })
      .click();
    await ss.getByLabel('Minutes', { exact: true }).fill(String(o.mins ?? 45));
  } else if (o.mins || o.km || o.build) {
    await ss.getByRole('button', { name: 'More' }).click();
    if (o.mins || o.km)
      await ss
        .getByRole('radiogroup', { name: 'Track by' })
        .getByRole('radio', { name: o.km ? 'Distance' : 'Time' })
        .click();
    if (o.mins) await ss.getByLabel('Minutes').fill(String(o.mins));
    if (o.km) await ss.getByLabel(/^Distance in /).fill(String(o.km));
    if (o.build) await ss.getByRole('radiogroup', { name: 'Each week' }).getByRole('radio', { name: 'Build' }).click();
  }
  await ss.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(ss).toHaveCount(0);
}
/** Sets a length of time on its field (owner, 18 Dec: hours and minutes wheels): opens it, taps the hours and the
 *  minutes, and taps Set. */
export async function pickDuration(page: Page, label: string, h: number, m: number): Promise<void> {
  await page
    .getByRole('button', { name: new RegExp(`^${esc(label)} `) })
    .first()
    .click();
  const hours = page.getByRole('spinbutton', { name: 'Hours', exact: true }),
    minutes = page.getByRole('spinbutton', { name: 'Minutes', exact: true });
  await expect(hours).toBeVisible();
  await hours.locator(`[data-v="${h}"]`).click();
  await expect(hours).toHaveAttribute('aria-valuetext', String(h));
  await minutes.locator(`[data-v="${String(m).padStart(2, '0')}"]`).click();
  await expect(minutes).toHaveAttribute('aria-valuetext', String(m).padStart(2, '0'));
  await page.locator('#sheet').getByRole('button', { name: 'Set', exact: true }).click();
  await expect(hours).toHaveCount(0);
}
/** Ticks on a list field (owner, 18 Dec; set-up's Allergies, 20 Dec: a "None" chip beside "Choose"): None in one tap,
 *  else opens its list, sets exactly these ticks, and taps Done. */
export async function pickTicks(page: Page, label: string, names: string[]): Promise<void> {
  const chips = page.locator('#app').getByRole('group', { name: label, exact: true }),
    sheet = page.locator('#sheet');
  if (await chips.count()) {
    if (names.length === 1 && names[0] === 'None') {
      await chips.getByRole('button', { name: /None$/ }).click();
      return;
    }
    await chips.locator('button[aria-haspopup="dialog"]').click();
  } else
    await page
      .getByRole('button', { name: new RegExp(`^${esc(label)} `) })
      .first()
      .click();
  const list = sheet.getByRole('group', { name: label, exact: true });
  for (const box of await list.getByRole('checkbox').all()) {
    const want = names.includes((await box.textContent()) ?? '');
    if ((await box.getAttribute('aria-checked')) !== String(want)) await box.click();
  }
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(list).toHaveCount(0);
}
/** How you'll log food in set-up (batch E, 29 Dec): one of four rows, each with its line. */
export type FoodAnswer = 'Just show my targets' | 'Tick meals' | 'Enter the day’s totals' | 'Meal by meal';
export async function logFood(page: Page, which: FoodAnswer): Promise<void> {
  await page
    .getByRole('group', { name: 'How you’ll log food', exact: true })
    .getByRole('button', { name: which, exact: true })
    .click();
}
/** The calculator's exercise (owner, 18 Dec): from the Exercise step when it was planned there, asked otherwise. */
export async function exerciseSessions(page: Page, which: string): Promise<void> {
  const ask = page.getByRole('radiogroup', { name: 'Exercise sessions a week' }),
    line = page.getByText(/sessions? a week, from your plan$/);
  await expect(ask.or(line)).toBeVisible();
  if (await ask.isVisible()) await ask.getByRole('radio', { name: which, exact: true }).click();
}
/** Adds a study subject in set-up (owner, 18 Dec): its sheet, what it is, a target by Day, Week or Month on the
 *  wheels, the days, and an exam date if given (with whether study stops at it); then Add. */
export async function addSubject(
  page: Page,
  name: string,
  target: 'Day' | 'Week' | 'Month',
  h: number,
  m: number,
  o: { days?: 'Every day' | 'Weekdays' | 'Weekends'; exam?: string; until?: 'Stop at the exam' | 'Keep going' } = {},
): Promise<void> {
  await page.getByRole('button', { name: /^\+ Add (a|another) subject$/ }).click();
  const sub = page.locator('#sheet');
  await sub.getByLabel('What are you studying?').fill(name);
  await sub.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: target }).click();
  await pickDuration(page, `Time a ${target.toLowerCase()}`, h, m);
  // The days for every target (set-up audit C12): a week or a month is shared out; its "Every day" is "All days".
  const days = o.days ?? 'Every day';
  await sub
    .getByRole('radiogroup', { name: 'Days you study' })
    .getByRole('radio', { name: target !== 'Day' && days === 'Every day' ? 'All days' : days })
    .click();
  if (o.exam) {
    await pickDate(page, 'Exam date (optional)', o.exam);
    // Stop at the exam, or keep going (set-up audit C13): nothing picked; Keep going unless given.
    await sub
      .getByRole('radiogroup', { name: 'After the exam' })
      .getByRole('radio', { name: o.until ?? 'Keep going' })
      .click();
  }
  await sub.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sub).toHaveCount(0);
}

/** Switches a reminder on in Notification settings (Tom, 28 Dec: nothing pre-filled): its switch opens empty time
 *  wheels, with Set greyed until a time is picked; the hour and minute are tapped and Set saves it. */
export async function switchOnAt(page: Page, name: string, hhmm: string): Promise<void> {
  const [h, m] = hhmm.split(':') as [string, string];
  await page.getByRole('switch', { name, exact: true }).click();
  const sheet = page.locator('#sheet'),
    hours = sheet.getByRole('spinbutton', { name: 'Hours', exact: true }),
    minutes = sheet.getByRole('spinbutton', { name: 'Minutes', exact: true }),
    set = sheet.getByRole('button', { name: 'Set', exact: true });
  await expect(hours).toHaveAttribute('aria-valuetext', 'Not chosen');
  await expect(minutes).toHaveAttribute('aria-valuetext', 'Not chosen');
  await expect(set).toBeDisabled();
  await hours.locator(`[data-v="${h}"]`).click();
  await expect(hours).toHaveAttribute('aria-valuetext', h);
  await minutes.locator(`[data-v="${m}"]`).click();
  await expect(minutes).toHaveAttribute('aria-valuetext', m);
  await set.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('switch', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
}
/** As switchOnAt, for a reminder whose switch opens a few choices with none chosen (a workout's lead, study's timing):
 *  the tap on one saves it. */
export async function switchOnChoice(page: Page, name: string, choice: string): Promise<void> {
  await page.getByRole('switch', { name, exact: true }).click();
  const sheet = page.locator('#sheet');
  await expect(sheet.getByRole('radio')).not.toHaveCount(0);
  await expect(sheet.getByRole('radio', { checked: true })).toHaveCount(0);
  await sheet.getByRole('radio', { name: choice }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('switch', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
}
