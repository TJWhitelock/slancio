// The last look (onboarding redesign, 20 Dec; Fable's review M6 and S9, mockup 18): the coming week as the plan has it,
// read from the same timeline as Today (so cardio, walks and study are there, not only the weekly blocks), and "Your
// Monday" in the card Welcome's example uses. Pure reads of the store.
import { addD, dayFull, dow, hm, mins, today as todayNow } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import type { Block } from '../../shared/model/types.ts';
import { cfg } from './docs.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { blockMinutes, cap, classNoun, suggestion } from './plan.ts';
import { type Item, splitDay, timeline } from './today.ts';

/** The Monday the last look shows: today on a Monday, else the next one. */
export const lookMonday = (t = todayNow()): string => (dow(t) === 1 ? t : addD(t, (8 - dow(t)) % 7));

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
const isWorkMark = (x: Item): boolean =>
  x.k === 'marker' && !!x.b.e && (x.b.kind === 'note' || x.b.kind === 'free') && /work/i.test(x.b.label);

/** The words for one item in a day's line, or null for what the line leaves out (meals, habits, waking, bedtime). */
function word(d: string, x: Item): string | null {
  if (x.k === 'marker') return isWorkMark(x) ? 'work' : null;
  if (x.k === 'cardio') return x.label || null;
  if (x.k === 'block') {
    if (x.skip) return null;
    if (x.b.kind === 'gym') return workoutOn(d, x.b);
    if (x.b.kind === 'study') return 'study';
    return x.b.label;
  }
  if (x.k === 'extra') return x.x.kind === 'study' ? 'study' : x.x.label;
  return null;
}

/** A timed item as a bar (or a mark) on the week chart; null for one with no clock time (it is in the words only). */
function bar(x: Item): Block | null {
  if (!x.t) return null;
  if (x.k === 'marker') return { ...x.b, id: x.b.id, s: x.t, e: x.b.e ?? '', label: x.label } as Block;
  if (x.k === 'block') return x.skip ? null : { ...x.b, s: x.t };
  if (x.k === 'extra') return { id: x.x.id, s: x.t, e: x.x.e, label: x.x.label, kind: x.x.kind } as Block;
  // Cardio and walks are drawn with training (mockup 18: "Training, cardio and walks").
  if (x.k === 'cardio') return { id: x.id, s: x.t, e: x.e, label: x.label, kind: 'gym' };
  return null;
}

/** The coming week (from `ws`, a Monday): each weekday's bars for the chart and its line ("Walk, work, Full body A,
 *  study"), and whether any cardio is drawn. */
export function weekLook(ws: string = lookMonday()): {
  schedule: Record<number, Block[]>;
  text: Record<number, string>;
  cardio: boolean;
  walk: boolean;
} {
  const schedule: Record<number, Block[]> = {},
    text: Record<number, string> = {};
  let cardio = false,
    walk = false;
  for (let i = 0; i < 7; i++) {
    const d = addD(ws, i),
      day = dow(d),
      items = timeline(d),
      ws2: string[] = [];
    for (const x of items) {
      const w = word(d, x);
      if (w && !ws2.includes(w)) ws2.push(w);
      if (x.k === 'cardio' && x.t) {
        cardio = true;
        if (x.session?.act === 'walk') walk = true;
      }
    }
    schedule[day] = items.map(bar).filter((b): b is Block => !!b);
    const line = ws2.join(', ');
    text[day] = `${dayFull(day)}: ${line ? line.charAt(0).toUpperCase() + line.slice(1) : 'nothing planned'}`;
  }
  return { schedule, text, cardio, walk };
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
  for (const x of splitDay(timeline(d)).schedule) {
    if (x.k === 'cardio' && x.session) {
      const m = x.session.mins ?? (x.t && x.e ? mins(x.t, x.e) : 0);
      out.push({ at: x.t, label: [x.label, m > 0 ? hm(m) : ''].filter(Boolean).join(' · '), cls: 's-train' });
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
  const order = c.order.filter((k) => c.workouts[k]),
    w = order.length ? c.workouts[order[i % order.length] as string] : undefined;
  if (!w) return rows;
  return [
    { at: '', label: [w.name, w.mins ? `about ${w.mins} min` : ''].filter(Boolean).join(' · '), cls: 's-train' },
    ...rows,
    // The gym row besides the day's own (never one of them pushed off by it).
  ];
}
