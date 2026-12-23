// Phase L6, flexible meal times (the owner's decision, 10 Dec 15:23): meals have no clock time. They sit in the day by
// part of day (Breakfast · morning, Lunch · midday, Dinner · evening, snacks between); ticking a meal records the time
// it was ticked, which can be changed. The Planner keeps rough meal windows, never shown, only so it doesn't put things
// on top of a meal (not the gym straight after lunch). Meal reminders are optional, each with its own time.
//
// Pure, like planchange.ts: each change takes the plan (and a way to read days) and hands back a Done. Nothing here
// changes what a past day counts: a meal's time is only where it sits, and moving meal blocks out of the weekly plan
// is dated (applies from today), so past days keep the template they had.
import { pad } from '../../shared/model/dates.ts';
import { SLOTN, SLOTS } from '../../shared/model/defaults.ts';
import { type MealTimes, newerMealTimes, readMealTimes } from '../../shared/model/diet.ts';
import type { Block, Cfg, Day, DaySlot, MealLog, Slot } from '../../shared/model/types.ts';
import { cleanTime } from '../../shared/model/validate.ts';
import { type DayOf, type Done, draft, type Refused, refused } from './planchange.ts';

/* ----- parts of the day ----- */
export type DayPart = 'morning' | 'midday' | 'between' | 'evening';
export const MEAL_PART: Record<DaySlot, DayPart> = {
  breakfast: 'morning',
  amsnack: 'morning',
  lunch: 'midday',
  snack: 'between',
  dinner: 'evening',
  evesnack: 'evening',
};
export const PART_NAME: Record<DayPart, string> = {
  morning: 'morning',
  midday: 'midday',
  between: 'between meals',
  evening: 'evening',
};
/** A meal's row label with no time: "Breakfast · morning", "Snack · between meals". */
export const partLabel = (slot: DaySlot): string => `${SLOTN[slot]} · ${PART_NAME[MEAL_PART[slot]]}`;

const toMin = (t: string): number => {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return h * 60 + m;
};
const toTime = (m: number): string => {
  const x = Math.min(23 * 60 + 59, Math.max(0, Math.round(m)));
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
};
/** The part of the day a clock time falls in (for the old fixed meal times and tick times): before 11:00 morning,
 *  before 14:30 midday, before 17:30 between meals, then evening. */
export function partOf(hhmm: string): DayPart {
  const m = toMin(hhmm);
  return m < 11 * 60 ? 'morning' : m < 14 * 60 + 30 ? 'midday' : m < 17 * 60 + 30 ? 'between' : 'evening';
}

/* ----- the Planner's rough windows (never shown) ----- */
export type MainMeal = 'breakfast' | 'lunch' | 'dinner';
export const MAIN_MEALS: readonly MainMeal[] = ['breakfast', 'lunch', 'dinner'];
export interface MealWindow {
  s: string;
  e: string;
}
/** Where meals roughly fall when nothing says otherwise (a convention): breakfast from waking for 90 minutes, lunch
 *  12:00 to 14:00, dinner 18:00 to 20:00. */
export const DEFAULT_WINDOWS: Readonly<Record<MainMeal, MealWindow>> = {
  breakfast: { s: '07:00', e: '08:30' },
  lunch: { s: '12:00', e: '14:00' },
  dinner: { s: '18:00', e: '20:00' },
};
/** How long a window lasts from a rough time the person's plan had (a meal block moved over), in minutes. */
const ROUGH_LENGTH = 60,
  BREAKFAST_LENGTH = 90;
/** The day's waking time, from its "Wake up" marker, if it has one. */
const wakeOf = (blocks: readonly Block[]): string =>
  blocks.find((b) => /^wake/i.test(b.label.trim()) && !!cleanTime(b.s))?.s ?? '';
/**
 * The rough meal windows for a day, from its blocks (breakfast starts at waking) and the rough times kept from meal
 * blocks the plan used to have (settings.mealTimes.rough). Hidden: only the Planner reads them, to avoid clashes.
 */
export function mealWindows(
  blocks: readonly Block[],
  times: MealTimes = readMealTimes(undefined),
): Record<MainMeal, MealWindow> {
  const r = times.rough,
    bs = r.breakfast ?? (wakeOf(blocks) || DEFAULT_WINDOWS.breakfast.s),
    at = (s: string, len: number): MealWindow => ({ s, e: toTime(toMin(s) + len) });
  return {
    breakfast: at(bs, r.breakfast ? ROUGH_LENGTH : BREAKFAST_LENGTH),
    lunch: r.lunch ? at(r.lunch, ROUGH_LENGTH) : { ...DEFAULT_WINDOWS.lunch },
    dinner: r.dinner ? at(r.dinner, ROUGH_LENGTH) : { ...DEFAULT_WINDOWS.dinner },
  };
}
/** The plan's windows for a date's blocks (the caller gives the day's blocks, e.g. dated.ts blocksFor(d).base). */
export const windowsFor = (cfg: Cfg, blocks: readonly Block[]): Record<MainMeal, MealWindow> =>
  mealWindows(blocks, readMealTimes(cfg.settings.mealTimes));
/**
 * The first meal a span clashes with: it overlaps the meal's window, or starts less than `gap` minutes after the
 * window ends (pass 60 for a hard session: not the gym straight after lunch). A span with no end counts as 30 minutes.
 * Breakfast only clashes with something straight after it (L6 r1 #10): an early session before breakfast is fine, as
 * breakfast just comes after it. Null when it clashes with none.
 */
export function mealClash(s: string, e: string, w: Record<MainMeal, MealWindow>, gap = 0): MainMeal | null {
  if (!cleanTime(s)) return null;
  const a = toMin(s),
    b = cleanTime(e) && toMin(e) > a ? toMin(e) : a + 30;
  return (
    MAIN_MEALS.find((m) =>
      m === 'breakfast' ? a >= toMin(w[m].e) && a < toMin(w[m].e) + gap : a < toMin(w[m].e) + gap && b > toMin(w[m].s),
    ) ?? null
  );
}

/* ----- where meals sit on the timeline ----- */
/** Where a meal with no tick time sits, for ordering only (never shown): the start of its window (breakfast at
 *  waking), the snack halfway between lunch and dinner, the morning snack halfway between breakfast and lunch, the
 *  evening snack 90 minutes after dinner's window (eating times, 22 Dec). */
export function mealAnchor(slot: DaySlot, w: Record<MainMeal, MealWindow>): string {
  if (slot === 'snack') return toTime((toMin(w.lunch.e) + toMin(w.dinner.s)) / 2);
  if (slot === 'amsnack') return toTime((toMin(w.breakfast.e) + toMin(w.lunch.s)) / 2);
  if (slot === 'evesnack') return toTime(toMin(w.dinner.e) + 90);
  return w[slot].s;
}
/** A meal's place on the timeline: the time it was ticked when it has one, else its anchor. */
export const mealKey = (slot: DaySlot, log: MealLog | undefined, w: Record<MainMeal, MealWindow>): string =>
  log?.done && cleanTime(log.at) ? (log.at as string) : mealAnchor(slot, w);
/** What a meal row says about when: the time it was ticked ("Lunch · 13:05"), or the meal's name. A meal
 *  logged before tick times were kept (or for another day) has no time: it shows its part of the day. */
export function mealWhen(
  slot: DaySlot,
  log?: MealLog,
  name: string = SLOTN[slot],
): { part: DayPart; label: string; at: string | null } {
  const at = log?.done ? cleanTime(log.at) || null : null;
  // The meal's name alone when it has no time (combined review, 14 Dec): no "· morning".
  return { part: MEAL_PART[slot], label: at ? `${name} · ${at}` : name, at };
}
/**
 * A day's timed items with its meals put in place: the items in time order, and each meal after every item at or
 * before its key (so breakfast comes after waking up at the same time); meals with the same key keep the order given
 * (give them breakfast, lunch, snack, dinner). Works on any item shape.
 */
export function placeMeals<T, M>(
  timed: readonly T[],
  timeOf: (x: T) => string,
  meals: readonly M[],
  keyOf: (m: M) => string,
): (T | M)[] {
  const items = timed.map((x, i) => ({ x, t: timeOf(x), i })).sort((p, q) => p.t.localeCompare(q.t) || p.i - q.i),
    ms = meals.map((m, i) => ({ m, k: keyOf(m), i })).sort((p, q) => p.k.localeCompare(q.k) || p.i - q.i),
    out: (T | M)[] = [];
  let j = 0;
  for (const it of items) {
    while (j < ms.length && (ms[j] as { k: string }).k < it.t) out.push((ms[j++] as { m: M }).m);
    out.push(it.x);
  }
  while (j < ms.length) out.push((ms[j++] as { m: M }).m);
  return out;
}

/* ----- the time a meal was had ----- */
/** The time to record when a meal is logged: now, for today; nothing for another day (it sits at its part of the
 *  day). Pass it to mealweek.ts logAte/logIdea/logRecent as `at`. */
export function tickTime(d: string, now: Date = new Date()): string | undefined {
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return d === day ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : undefined;
}
/** "When did you have it?": changes the time a logged meal was had, with Undo. Refuses a meal not logged and a time
 *  that isn't HH:MM. A time can be changed, not taken away: a save without it would look like an older app's, and
 *  the stored time would come back (carry.ts). */
export function setMealTime(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  slot: DaySlot,
  hhmm: string,
): Done | Refused<'not-logged' | 'bad-time'> {
  if (!dayOf(d)?.meals?.[slot]?.done) return refused('not-logged', 'Log the meal first');
  const at = cleanTime(hhmm);
  if (!at) return refused('bad-time', 'Enter a time like 12:30');
  const dr = draft(cfg, dayOf);
  (dr.day(d).meals?.[slot] as MealLog).at = at;
  return dr.done({});
}

/* ----- meal reminders (Settings > Diet) ----- */
/** The meal reminders set: a time for each meal that has one. None by default. */
export const mealReminders = (cfg: Cfg): Partial<Record<Slot, string>> => readMealTimes(cfg.settings.mealTimes).remind;
/** Sets a meal's reminder time, or turns it off (null), with Undo. Not dated (nothing past is judged by it). Refuses a
 *  time that isn't HH:MM, and meal times saved by a newer version of the app (never written over). */
export function setMealReminder(cfg: Cfg, slot: Slot, hhmm: string | null): Done | Refused<'bad-time' | 'read-only'> {
  if (newerMealTimes(cfg.settings.mealTimes))
    return refused(
      'read-only',
      'Your meal times were saved by a newer version of Slancio. Update the app to change them.',
    );
  const at = hhmm == null ? null : cleanTime(hhmm);
  if (hhmm != null && !at) return refused('bad-time', 'Enter a time like 12:30');
  const cur = readMealTimes(cfg.settings.mealTimes),
    remind = { ...cur.remind };
  if (at) remind[slot] = at;
  else delete remind[slot];
  const dr = draft(cfg, () => undefined);
  dr.setting('mealTimes', { ...cur, remind } satisfies MealTimes);
  return dr.done({});
}
/** The meals whose reminder is due at `hhmm` on a day: its time has come and the meal isn't logged yet. Only while
 *  meals are how food is tracked; none on a day off. Earliest first. */
export function dueReminders(cfg: Cfg, day: Day | undefined, hhmm: string): Slot[] {
  if (cfg.settings.track.food !== 'meals' || day?.off) return [];
  const r = mealReminders(cfg);
  return SLOTS.filter((s) => {
    const t = r[s];
    return !!t && t <= hhmm && !day?.meals?.[s]?.done;
  }).sort((a, b) => (r[a] as string).localeCompare(r[b] as string));
}

/* ----- meal blocks in the weekly plan: moved to parts of the day ----- */
/** A block that is a meal and nothing else ("Lunch", "Lunch break", "Dinner time", "Supper"), and isn't a workout or
 *  study: which meal it is. */
export function mealBlockSlot(b: Block): Slot | null {
  if (b.kind === 'gym' || b.kind === 'study') return null;
  const m = /^(breakfast|lunch|dinner|supper|snack)(\s+(time|break))?$/i.exec(b.label.trim());
  if (!m) return null;
  const w = (m[1] ?? '').toLowerCase();
  return w === 'supper' ? 'dinner' : (w as Slot);
}
/** The meal blocks in the weekly plan now: what migrateMealBlocks would move. */
export function mealBlocks(cfg: Cfg): { w: number; b: Block; slot: Slot }[] {
  const out: { w: number; b: Block; slot: Slot }[] = [];
  for (let w = 0; w < 7; w++)
    for (const b of cfg.schedule[w] ?? []) {
      const slot = mealBlockSlot(b);
      if (slot) out.push({ w, b, slot });
    }
  return out;
}
/**
 * Moves meal blocks out of the weekly plan (meals now sit by part of the day), from today: dated like any change to
 * the week, so past days keep the template they had and every figure they showed. Each meal's most common start time
 * (the earliest on a tie) is kept as its rough time, so the Planner's windows still avoid it. Offer it, don't run it
 * unasked. Refuses when there are none, or the meal times were saved by a newer version.
 */
export function migrateMealBlocks(
  cfg: Cfg,
  today: string,
): (Done & { moved: { w: number; label: string; slot: Slot; s: string }[] }) | Refused<'none' | 'read-only'> {
  const found = mealBlocks(cfg);
  if (!found.length) return refused('none', 'No meal blocks in your week');
  if (newerMealTimes(cfg.settings.mealTimes))
    return refused(
      'read-only',
      'Your meal times were saved by a newer version of Slancio. Update the app to change them.',
    );
  const dr = draft(cfg, () => undefined, today),
    starts: Partial<Record<Slot, Map<string, number>>> = {};
  for (const w of new Set(found.map((x) => x.w))) {
    const list = dr.schedule(w),
      keep = list.filter((b) => !mealBlockSlot(b));
    list.splice(0, list.length, ...keep);
  }
  for (const x of found) {
    const s = cleanTime(x.b.s);
    if (!s) continue;
    const m = (starts[x.slot] ??= new Map());
    m.set(s, (m.get(s) ?? 0) + 1);
  }
  const cur = readMealTimes(cfg.settings.mealTimes),
    rough = { ...cur.rough };
  for (const [slot, m] of Object.entries(starts) as [Slot, Map<string, number>][]) {
    const best = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (best) rough[slot] = best[0];
  }
  dr.setting('mealTimes', { ...cur, rough } satisfies MealTimes);
  return dr.done({ moved: found.map((x) => ({ w: x.w, label: x.b.label, slot: x.slot, s: x.b.s })) });
}
