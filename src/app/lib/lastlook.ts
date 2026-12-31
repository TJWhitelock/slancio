// The last look (onboarding redesign, 20 Dec; Fable's review M6 and S9, mockup 18): the coming week as the plan has it,
// read from the same timeline as Today (so cardio, walks and study are there, not only the weekly blocks), and "Your
// Monday". Pure reads of the store.
import { addD, dow, hm, mins, today as todayNow } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { cfg } from './docs.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { blockMinutes, cap, classNoun, suggestion } from './plan.ts';
import { splitDay, timeline } from './today.ts';

/** The Monday Your week's preview shows: today on a Monday, else the next one. */
export const lookMonday = (t = todayNow()): string => (dow(t) === 1 ? t : addD(t, (8 - dow(t)) % 7));
/** The first day Your first week shows (first-week fix, 31 Dec: the plan's first seven days): the plan's start, or
 *  today once it has gone by. */
export const lookStart = (t = todayNow()): string => {
  const s = cfg().settings.start;
  return s && s > t ? s : t;
};

/** The workout a day's gym block holds ("Full body A"), or the block's own name. */
function workoutOn(d: string, b: { label: string }): string {
  const choice = suggestion(d).choice,
    w = cfg().workouts[choice];
  return choice === CLASS_ID ? cap(classNoun()) : (w?.name ?? b.label);
}
/** That workout's own minutes as built (one source for a workout's length, Tom's review 28 Dec), or 0 for a class. */
function workoutMins(d: string): number {
  const choice = suggestion(d).choice;
  return choice === CLASS_ID ? 0 : (cfg().workouts[choice]?.mins ?? 0);
}

export interface DayRow {
  at: string;
  label: string;
  /** The area's colour class (s-train, s-study). */
  cls: string;
}
/** "Your Monday": its training, cardio, walks, study and classes in time order, five at most (no meals, waking or
 *  work), from the same schedule Today shows. */
export function dayRows(d: string, max = 5): DayRow[] {
  const out: DayRow[] = [];
  // The day's rows as Today has them, any time that day after what has a time.
  const day = splitDay(timeline(d));
  for (const x of [...day.schedule, ...day.anytime]) {
    if (x.k === 'cardio' && x.session) {
      const m = x.session.mins ?? (x.t && x.e ? mins(x.t, x.e) : 0),
        // F4, L2: a run/walk session's minutes are the whole session's, its walks in them.
        rw = x.session.rw && !x.session.walkStage;
      out.push({
        at: x.t,
        label: [x.label, m > 0 ? `${hm(m)}${rw ? ', walks included' : ''}` : ''].filter(Boolean).join(' · '),
        cls: 's-train',
      });
    } else if (x.k === 'block' && !x.skip && (x.b.kind === 'gym' || x.b.kind === 'study')) {
      // A gym time says its workout's own length (the time held for it can be longer); study the time it has.
      const m = (x.b.kind === 'gym' && workoutMins(d)) || blockMinutes(x.b);
      out.push(
        x.b.kind === 'gym'
          ? {
              at: x.t,
              label: [workoutOn(d, x.b), m > 0 ? `about ${m} min` : ''].filter(Boolean).join(' · '),
              cls: 's-train',
            }
          : {
              at: x.t,
              label: ['Study', x.b.label !== 'Study' ? x.b.label : '', m > 0 ? hm(m) : ''].filter(Boolean).join(' · '),
              cls: 's-study',
            },
      );
    } else if (x.k === 'extra' && (x.x.kind === 'gym' || x.x.kind === 'study')) {
      const m = x.x.mins || (x.x.s && x.x.e ? mins(x.x.s, x.x.e) : 0);
      out.push({
        at: x.t,
        label: [x.x.kind === 'study' ? 'Study' : x.x.label, m > 0 ? hm(m) : ''].filter(Boolean).join(' · '),
        cls: x.x.kind === 'study' ? 's-study' : 's-train',
      });
    }
  }
  return out.slice(0, max);
}

/** Your first week's rows for a day (23 Dec): Your Monday's rows, and the gym workout the split puts on that day when
 *  there is no gym block to show it (Your week off: no gym times), with no time, as Today shows it then. */
export function weekRows(d: string, max = 3): DayRow[] {
  const rows = dayRows(d, max),
    c = cfg(),
    split = exerciseOf(c).plan?.split,
    i = split?.weekdays.indexOf(dow(d)) ?? -1;
  // A gym block on the day: Your Monday's rows already show the workout.
  const gymBlock = (c.schedule[dow(d)] ?? []).some((b) => b.kind === 'gym');
  if (!c.settings.track.train || c.settings.lifts <= 0 || i < 0 || gymBlock) return rows;
  // F4, M5: the workout the rotation walked forward gives the day, as Today and Exercise have it.
  const w = c.workouts[suggestion(d).choice];
  if (!w) return rows;
  return [
    { at: '', label: [w.name, w.mins ? `about ${w.mins} min` : ''].filter(Boolean).join(' · '), cls: 's-train' },
    ...rows,
    // The gym row besides the day's own (never one of them pushed off by it).
  ];
}
