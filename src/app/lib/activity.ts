// The You tab's Activity (approved 12 Dec, Strava-style): what was done, newest first, grouped by week. Workouts and
// classes finished, cardio sessions ticked off, and study by plan, each with its day and figures. Pure reads of your
// own store: workout names are the ones they have now (as History shows them), study plans as that day had them.
// Only days that hold something done are read in full, so years of history stay quick.
import { logDist } from './cardiowords.ts';
import { addD, dayName, dow, mins, pd, today, wkStart } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { sessionName } from '../../shared/model/cardio.ts';
import { allDays, cfg, readDay } from './docs.ts';
import { cardioPlannedOn } from './exercise.ts';
import { classLabel, isWorkout } from './plan.ts';
import { weekDates } from './sharecard.ts';
import { studyByPlan, studyPlanName } from './studyplans.ts';
import { fig } from './words.ts';
import { sessionTotals } from './train.ts';

export type ActivityKind = 'gym' | 'study' | 'cardio';
export interface ActivityItem {
  d: string;
  kind: ActivityKind;
  /** Unique within its day: 'gym', the cardio session's id, or the study plan's id. */
  key: string;
  /** "Today", "Yesterday", "Tue" this week; "Sat 28" before it. */
  when: string;
  title: string;
  sub: string;
}
export interface ActivityWeek {
  week: string;
  /** "This week", "Last week", or the week's dates ("9–15 Nov"). */
  label: string;
  items: ActivityItem[];
}

/** A workout or class was finished that day. */
const gymDone = (d: string): boolean => {
  const g = readDay(d).gym;
  return !!g?.done && (isWorkout(g.choice) || g.choice === CLASS_ID);
};
/** Every workout and class finished, and every cardio session logged, up to today ("38 workouts" on the header): what
 *  History lists (H4, 30 Dec: a runner's runs counted for nothing). */
export function workoutCount(now: string = today()): number {
  return allDays()
    .filter((d) => d <= now)
    .reduce((n, d) => n + (gymDone(d) ? 1 : 0) + (readDay(d).cardio?.length ?? 0), 0);
}
/** A quick look at a day's record: could it hold anything done? (A workout or class finished, a cardio session, or
 *  study time.) Only such days are read in full. */
function mayHave(d: string): boolean {
  const r = readDay(d);
  return (
    !!r.gym?.done ||
    !!r.cardio?.length ||
    Object.values(r.t ?? {}).some((x) => x.k === 'study' && x.m > 0) ||
    (r.extra ?? []).some((x) => x.kind === 'study' && x.done)
  );
}

/** A workout's length from its start and finish ("HH:MM"; a finish before the start is past midnight), in minutes:
 *  0 when not both are known or it comes out longer than 10 hours. */
function lengthOf(s?: string, e?: string): number {
  if (!s || !e) return 0;
  const m = e < s ? mins(s, '24:00') + mins('00:00', e) : mins(s, e);
  return m <= 600 ? m : 0;
}
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function whenOf(d: string, now: string): string {
  if (d === now) return 'Today';
  if (d === addD(now, -1)) return 'Yesterday';
  if (wkStart(d) === wkStart(now)) return dayName(dow(d));
  return `${dayName(dow(d))} ${pd(d).getDate()}`;
}

/** What was done on a day: the workout or class, cardio sessions, then study by plan. */
export function activityOn(d: string, now: string): ActivityItem[] {
  const r = readDay(d),
    when = whenOf(d, now),
    out: ActivityItem[] = [];
  const g = r.gym;
  if (g && gymDone(d)) {
    const title = isWorkout(g.choice) ? (cfg().workouts[g.choice]?.name ?? 'Workout') : classLabel(),
      length = lengthOf(g.s, g.e),
      sets = sessionTotals(g).sets,
      sub = [length ? fig(length) : '', sets ? plural(sets, 'set', 'sets') : ''].filter(Boolean).join(' · ');
    out.push({ d, kind: 'gym', key: 'gym', when, title, sub: sub || 'Done' });
  }
  const planned = r.cardio?.length ? cardioPlannedOn(d) : [];
  for (const c of r.cardio ?? []) {
    const p = planned.find((x) => x.id === c.id),
      cls = p?.cls,
      // F4: a run/walk session ticked off is Run/walk (the walking stage a brisk walk); something else logged by the
      // name it was given.
      same = p && p.act === c.act ? p : undefined,
      name = c.name ?? p?.name,
      title =
        c.act === 'class' || c.act === 'walk' || c.act === 'other' || c.type
          ? sessionName({
              act: c.act,
              type: c.type ?? 'easy',
              cls,
              ...(name ? { name } : {}),
              ...(same?.rw ? { rw: true as const } : {}),
              ...(same?.walkStage ? { walkStage: true as const } : {}),
            })
          : { run: 'Run', cycle: 'Ride', swim: 'Swim', row: 'Row' }[c.act],
      // A row in metres (review of cardio extras).
      sub = [logDist(c), c.mins ? fig(c.mins) : ''].filter(Boolean).join(' · ');
    out.push({ d, kind: 'cardio', key: `c-${c.id}`, when, title, sub: sub || 'Done' });
  }
  for (const [p, m] of Object.entries(studyByPlan(d))) {
    if (m < 1) continue;
    const name = studyPlanName(p, d);
    out.push({ d, kind: 'study', key: `s-${p}`, when, title: name ? `Study · ${name}` : 'Study', sub: fig(m) });
  }
  return out;
}

/** The last `weeks` weeks to `now` that have something done, newest first, and whether there is more before them. */
export function activityWeeks(now: string, weeks: number): { weeks: ActivityWeek[]; more: boolean } {
  const from = addD(wkStart(now), -7 * (weeks - 1)),
    days = allDays().filter((d) => d <= now && mayHave(d)),
    byWeek = new Map<string, ActivityItem[]>();
  for (const d of [...days].reverse()) {
    if (d < from) break;
    const items = activityOn(d, now);
    if (!items.length) continue;
    const w = wkStart(d);
    byWeek.set(w, [...(byWeek.get(w) ?? []), ...items]);
  }
  const thisWeek = wkStart(now),
    label = (w: string): string =>
      w === thisWeek ? 'This week' : w === addD(thisWeek, -7) ? 'Last week' : weekDates(w),
    // Newest first, stopping at the first earlier day with something done.
    more = [...days].reverse().some((d) => d < from && activityOn(d, now).length > 0);
  return { weeks: [...byWeek].map(([week, items]) => ({ week, label: label(week), items })), more };
}
