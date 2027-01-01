// Phase L4 in the app, reading only: the exercise plan (split, "Your own" and cardio plan) as the plan holds it now and
// on a date, the cardio sessions planned on a day, the longest recent session, and the cardio plan's cards. The pure
// logic is in shared/model (splits.ts, ownsplit.ts, cardio.ts, cardiocards.ts, exerciseplan.ts); the changes are in
// changes/exercise.ts. Nothing here changes anything.
import { noStepUp } from './weekcheck.ts';
import { cardioCards } from '../../shared/model/cardiocards.ts';
import {
  type CardioPlan,
  keepSession,
  type Longest,
  longestBefore,
  type MoveDay,
  moveDays,
  type Planned,
  runPace,
} from '../../shared/model/cardio.ts';
import type { DatedWeek } from '../../shared/model/exerciseplan.ts';
import { addD, diffD, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import { FROM_RANGE, GOAL_WORDS, nearRace } from '../../shared/model/goalplan.ts';
import type { ExercisePlan } from '../../shared/model/exercise.ts';
import { EXERCISES, type HomeKit } from '../../shared/model/library.ts';
import { buildSplit, liftLevel, OLDER } from '../../shared/model/splits.ts';
import { ageNow } from './born.ts';
import { cardioWeek, easierOn, exerciseOf, exerciseOn, legsInWeek } from '../../shared/model/exerciseplan.ts';
import { withHistory } from '../../shared/model/history.ts';
import type { Cfg } from '../../shared/model/types.ts';
import type { Card } from '../../shared/model/coach.ts';
import { storedCoach } from './coaching.ts';
import { cfg, readDay } from './docs.ts';
import { isLegLift } from './plan.ts';

export * from '../../shared/model/exerciseplan.ts';

/** The exercise plan as it is now (null before one is chosen). */
export const exercisePlan = (): { plan: ExercisePlan | null } => exerciseOf(cfg());
/** The exercise plan in effect on a day. */
export const exercisePlanOn = (d: string): ExercisePlan | null => exerciseOn(cfg(), d);
/** Whether the gym split in place on a day made its week an easier one (fewer sets, the same weights). */
export const easierWeekOn = (d: string): boolean => easierOn(cfg(), d);
/** Race plans 6a, C (Q8): the race day when today is in its last three weeks, so adding a leg exercise asks first. */
export function raceToAsk(t = today()): string | null {
  const g = exerciseOf(cfg()).plan?.cardio?.goal;
  return g?.date && nearRace(g, t) ? g.date : null;
}
/** The library's leg lifts by name, lower case (an exercise typed in Settings › Workouts has an id of its own). */
let legNames: Set<string> | null = null;
const legNamed = (n: string): boolean => {
  legNames ??= new Set(
    Object.entries(EXERCISES)
      .filter(([id]) => isLegLift(id))
      .map(([, x]) => x.n.toLowerCase()),
  );
  return legNames.has(n.trim().toLowerCase());
};
const legLift = (e: { id: string; n?: string }): boolean => isLegLift(e.id) || (e.n != null && legNamed(e.n));
/**
 * Race plans 6a, C (Q8), one rule for both editors (the own split's and Settings › Workouts): adding a leg lift (from
 * the library, or typed with a library leg lift's name) in the last three weeks to a race asks Add after the race · Add
 * now first. `was`: the exercise before the edit; an edit that keeps a leg lift asks nothing. The race day, or null.
 */
export function raceAsk(e: { id: string; n?: string }, was?: { id: string; n: string } | null): string | null {
  if (!legLift(e) || (was && legLift(was))) return null;
  return raceToAsk();
}
/** What there is at home (home-kit plan): for a home plan, the kit it was built from (none for one from before the kit
 *  was asked: it swaps as it always did). "Home workout today" reads the day's own kit. */
export function kitNow(): HomeKit[] | undefined {
  const s = exerciseOf(cfg()).plan?.split;
  return s?.place === 'home' ? s.kit : undefined;
}
/**
 * What a new kit changes in a home plan (home-kit plan section 11, mockup 6): "3 exercises change: Dumbbell bench press
 * becomes Dumbbell floor press; … Your own swaps go." Null when the plan isn't a ready-made one at home, or nothing
 * changes.
 */
export function kitChanges(kit: readonly HomeKit[]): string | null {
  const s = exerciseOf(cfg()).plan?.split;
  if (!s || s.id === 'own' || s.place !== 'home') return null;
  const age = ageNow(),
    b = buildSplit(s.id, {
      aim: s.aim,
      level: liftLevel(s.level, age),
      place: 'home',
      kit,
      ...(s.equip ? { equip: s.equip } : {}),
      ...(s.sport ? { sport: s.sport } : {}),
      ...(s.length ? { length: s.length } : {}),
      ...(age != null && age >= OLDER ? { older: true } : {}),
    });
  if (!b) return null;
  const pairs: string[] = [];
  const add = (line: string): void => {
    if (!pairs.includes(line)) pairs.push(line);
  };
  for (const k of b.order) {
    const was = cfg().workouts[k]?.items ?? [],
      left = [...(b.workouts[k]?.items ?? [])],
      pat = (id: string) => EXERCISES[id]?.pattern;
    // Each exercise against the new one doing the same movement, else the next one left.
    for (const e of was) {
      const at = left.findIndex((x) => x.id === e.id),
        same = at >= 0 ? at : left.findIndex((x) => pat(x.id) === pat(e.id)),
        j = same >= 0 ? same : left.length ? 0 : -1,
        z = j >= 0 ? left.splice(j, 1)[0] : undefined;
      if (!z) add(`${e.n} goes`);
      else if (z.id !== e.id) add(`${e.n} becomes ${z.n}`);
    }
    for (const z of left) add(`${z.n} comes in`);
  }
  if (!pairs.length) return null;
  const shown = pairs.slice(0, 4),
    more = pairs.length - shown.length;
  return `${pairs.length} ${pairs.length === 1 ? 'exercise changes' : 'exercises change'}: ${shown.join('; ')}${more ? `; and ${more} more` : ''}. Your own swaps go.`;
}
/** The day's cardio ticks. */
const logsOn = (d: string) => readDay(d).cardio;
/** The longest session logged in the 30 days before a week (its Monday not included), which caps that week's
 *  suggestions: every day of the week reads the same, and logging later in the week never changes it. */
export const longestFor = (d: string): Longest | null => longestBefore(wkStart(d), logsOn);
/** The cardio week a day is in, from the plan in effect on that day. */
export const cardioWeekOf = (d: string): DatedWeek | null => cardioWeek(cfg(), d, longestFor(d));
/** Set-up audit W2, W3 (1 Jan): a goal plan's own week, as Today has it: its sessions a week (set sessions apart) and
 *  its long session's day, from the week ahead when this one started mid-week. One source for Settings' rows; null
 *  without a goal plan. */
export function goalWeekNow(t = today()): { n: number; long: number | null } | null {
  const c = exerciseOf(cfg()).plan?.cardio;
  if (!c?.goal) return null;
  const start = cfg().settings.start,
    d = start && wkStart(start) === wkStart(t) ? addD(wkStart(t), 7) : t,
    sets = new Set(c.fixed.map((x) => x.id)),
    mine = (cardioWeekOf(d)?.sessions ?? []).filter((s) => !sets.has(s.id) && s.act !== 'walk' && s.act !== 'other');
  return { n: mine.length, long: mine.find((s) => s.type === 'long')?.day ?? null };
}
/** Set-up audit C21 (1 Jan): a goal plan in place, named where the person looks (You › Goals, Health › Exercise): "Half
 *  marathon", "15 weeks to go · Sun 28 Feb" (or "No date: builds to it, then holds there"). Null without one. */
export function goalNowWords(t = today()): { name: string; line: string } | null {
  const g = exerciseOf(cfg()).plan?.cardio?.goal;
  if (!g) return null;
  if (!g.date) return { name: GOAL_WORDS[g.dist], line: 'No date: builds to it, then holds there' };
  const left = diffD(g.date, t),
    n = Math.ceil(left / 7);
  return {
    name: GOAL_WORDS[g.dist],
    // After the day the goal is done, with its date (review of the merge, 1 Jan: it read "Event day" for good).
    line:
      left < 0
        ? `Done · ${fmtD(g.date)}`
        : left === 0
          ? 'Event day'
          : `${n} ${n === 1 ? 'week' : 'weeks'} to go · ${fmtD(g.date)}`,
  };
}
/** The cardio sessions planned on a day, from the plan in effect that day. */
export const cardioPlannedOn = (d: string): Planned[] => (cardioWeekOf(d)?.sessions ?? []).filter((s) => s.date === d);
/** Whether a planned cardio session was ticked off on its day. */
export const cardioDone = (d: string, id: string): boolean => !!readDay(d).cardio?.some((l) => l.id === id);
/** O5: whether a session planned today (a walk aside) is already ticked off: a cardio change saved now keeps today
 *  as it is (keptToday). */
export const tickedToday = (t = today()): boolean =>
  cardioPlannedOn(t).some((s) => s.act !== 'walk' && cardioDone(t, s.id));
/** O5 (review, 30 Dec): the cardio plan as a change saved today stores it: with today's sessions as they are now when
 *  one of them is already ticked off (CardioPlan.keep), so the change never re-plans what was done, whatever is ticked
 *  later; with no day kept otherwise (one kept on another day is dropped). */
export function keptToday(p: CardioPlan, t = today()): CardioPlan {
  const { keep: _k, ...rest } = p;
  return tickedToday(t) ? { ...rest, keep: { d: t, s: cardioPlannedOn(t).map(keepSession) } } : rest;
}
/**
 * O5 (review, 30 Dec): a change to the exercise plan from today (`next`, made from `prev`), with its cardio plan as a
 * change saved today stores it (keptToday), so gym days, a split, a coach card or set-up never re-plan a session
 * already ticked today; dated again in the history from `prev`. Unchanged when the exercise plan didn't change, or
 * nothing about the day kept does.
 */
export function withKept(prev: Cfg, next: Cfg, t = today()): Cfg {
  const was = exerciseOf(prev).plan,
    now = exerciseOf(next).plan;
  if (!now?.cardio || JSON.stringify(was) === JSON.stringify(now)) return next;
  const cardio = keptToday(now.cardio, t);
  if (JSON.stringify(cardio) === JSON.stringify(now.cardio)) return next;
  const out = structuredClone(next);
  out.exercise = { ...now, cardio };
  return withHistory(prev, out, t);
}
/** O5: on a day kept as it was by a change saved that day, the plan its sessions came from (the plan before the
 *  change); null on any other day. */
export function keptPlanOn(d: string): CardioPlan | null {
  const c = exercisePlanOn(d)?.cardio;
  return c?.keep?.d === d ? (exercisePlanOn(addD(d, -1))?.cardio ?? null) : null;
}
/** O5: the first day Move… offers: today, or tomorrow when a session planned today (a walk aside) is already ticked
 *  off. The move is saved from today all the same; that day stays as it was (keptToday). */
export const moveFrom = (t = today()): string => (tickedToday(t) ? addD(t, 1) : t);
/**
 * O5, Move… just this week: a set session or class planned on `d` this week, from `moveFrom` on and not ticked off.
 * Its usual day, the day to go back to when it is moved and that day is still to come ("Back to Friday"), and the
 * days it could go to this week (cardio.ts moveDays, with the legs days of the
 * plan that day). Null for anything else: a session the plan suggests or a goal plan's run (the plan places those), a
 * day gone by, a later week. A day before the plan's start can't change (O7), so nothing moves from or to one.
 */
export function moveOffer(
  d: string,
  id: string,
  t = today(),
): { s: Planned; usual: number; back: string | null; days: MoveDay[] } | null {
  const p = exerciseOf(cfg()).plan?.cardio,
    set = p?.fixed.find((x) => x.id === id && !x.any),
    start = cfg().settings.start,
    from = start && start > moveFrom(t) ? start : moveFrom(t);
  if (!p || !set || d < from || d >= addD(wkStart(t), 7) || cardioDone(d, id)) return null;
  const week = cardioWeekOf(d),
    s = week?.sessions.find((x) => x.id === id && x.date === d);
  if (!week || !s?.fixed) return null;
  const usual = addD(wkStart(d), (set.day + 6) % 7);
  return {
    s,
    usual: set.day,
    back: usual !== d && usual >= from ? usual : null,
    days: moveDays(p, week.sessions, s, legsInWeek(cfg(), d), from),
  };
}
/** O5: the sessions on `d` that Move… just this week offers to move (its rows on a day to come open their sheet). One
 *  look at the week for the whole day, not one for each row. */
export function movableOn(d: string, t = today()): Set<string> {
  if (d <= t || d >= addD(wkStart(t), 7)) return new Set();
  return new Set(
    cardioPlannedOn(d)
      .filter((s) => {
        const o = s.fixed ? moveOffer(d, s.id, t) : null;
        return !!o && (!!o.back || o.days.some((x) => !x.taken));
      })
      .map((s) => s.id),
  );
}
/** Running batch 2: the days in the last 120 (today included) with a run/walk session of today's plan logged. */
export function runWalkDays(t: string): string[] {
  const c = exercisePlanOn(t)?.cardio,
    ids = new Set((c?.fixed ?? []).filter((s) => s.rw).map((s) => s.id)),
    // C9: in a suggested week on the ladder, every suggested run is a run/walk session ("s" ids).
    suggested = !!c && !c.own && !!c.rw && c.acts.includes('run');
  if (!ids.size && !suggested) return [];
  const out: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const d = addD(t, -i);
    if ((logsOn(d) ?? []).some((l) => ids.has(l.id) || (suggested && l.act === 'run' && /^s\d$/.test(l.id))))
      out.push(d);
  }
  return out;
}
/** Running batch 2, goal plans: the last day a run was logged (today and the 60 days before) and the longest run in
 *  minutes in the 30 days before today (a race left out). */
export function runsNow(t: string): { last: string | null; longest: number | null } {
  let last: string | null = null;
  for (let i = 0; i <= 60 && !last; i++)
    if ((logsOn(addD(t, -i)) ?? []).some((l) => l.act === 'run')) last = addD(t, -i);
  return { last, longest: longestBefore(t, logsOn)?.by?.run?.mins ?? null };
}
/** Race plans 6b: the longest session of a goal's activity in the last 30 days, from the logs: minutes for a run or a
 *  ride, metres for a swim (pool distance); null when none was logged. */
export function longestOf(t: string, act: 'run' | 'cycle' | 'swim' | 'row'): number | null {
  const by = longestBefore(t, logsOn)?.by?.[act];
  // A swim or a row in metres, to 50 m, at most what the goal sheet takes (review: a 6 km row filled 6000).
  if (act === 'swim' || act === 'row')
    return by?.km ? Math.min(FROM_RANGE[act][1], Math.round((by.km * 1000) / 50) * 50) : null;
  return by?.mins ?? null;
}
/** Race plans 6b, F1: the person's own running pace from their logs (minutes a km), or null. */
export const paceNow = (t: string): number | null => runPace(t, logsOn);
/** The cardio plan's cards for today: clashes to sort out and the long session's next step. Working them out changes
 *  nothing. */
export function cardioCardsNow(t: string): Card[] {
  const st = storedCoach();
  // The longest before this week's Monday, as the week's cap reads it (r1 #11).
  const all = cardioCards({
    cfg: cfg(),
    store: st.store,
    today: t,
    longest: longestFor(t),
    rwDays: runWalkDays(t),
    runs: runsNow(t),
  });
  // The weekly check (ranked list 6): no longer long session after "A lot" or "Too much", or in a hold. Clash cards
  // stay: they move or ease load.
  return noStepUp(t) ? all.filter((c) => c.id !== 'cardio:long') : all;
}
