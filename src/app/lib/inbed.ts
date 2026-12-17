// Time in bed under 7 hours (ranked list 3, 17 Dec; the sleep research's "sleep window and the 7-hour floor"). The app
// holds planned bed and wake times only, so every length is "in bed", never sleep. When a night the week plans leaves
// under 7 hours in bed, Plan week asks once: "Is this your usual sleep, or the time you're in bed?", with a third
// answer, "A sleep programme set these times". The answer is only recorded and nothing more is said: it is kept with
// the plan (the coach's dismissed keys, so every phone knows) for 90 days, or until bed or wake time moves by 30
// minutes or more. Asked while the Planner is on.
import { addD, DN, diffD, dow } from '../../shared/model/dates.ts';
import { areaOn, needsSetup } from './areas.ts';
import { storedCoach } from './coaching.ts';
import { frameOf, toTime } from './planner.ts';

export const INBED_KEY = 'inbed';
/** Under this many minutes in bed, the question is asked. */
export const INBED_FLOOR = 7 * 60;
/** How long an answer is kept, in days, and how far a bed or wake time moves (minutes) before it is asked again. */
export const INBED_KEEP_DAYS = 90,
  INBED_MOVE = 30;

export interface Night {
  /** The day the night starts. */
  d: string;
  /** Bedtime, minutes from that day's midnight (past midnight counts on past 24:00). */
  bed: number;
  /** Waking, minutes from the next day's midnight. */
  wake: number;
  /** Minutes in bed. */
  len: number;
}
/** "Thu 23:15–06:00": the night by the day it starts. */
export const nightText = (n: Night): string => `${DN[dow(n.d)]} ${toTime(n.bed)}–${toTime(n.wake)}`;

/** The shortest night in bed the week of `ws` plans, from `t` on (a night starts on one of its days). */
export function shortestNight(ws: string, t: string): Night | null {
  let best: Night | null = null;
  for (let i = 0; i < 7; i++) {
    const d = addD(ws, i);
    if (d < t) continue;
    const bed = frameOf(d).bed,
      wake = frameOf(addD(d, 1)).wake,
      len = wake + 1440 - bed;
    if (!best || len < best.len) best = { d, bed, wake, len };
  }
  return best;
}
/** What an answer is kept as: the night's bed and wake times, and the day it was given. */
export const inBedSig = (n: Night, t: string): string => `${n.bed}-${n.wake}@${t}`;
function readSig(s: string | undefined): { bed: number; wake: number; on: string } | null {
  const m = /^(\d+)-(\d+)@(\d{4}-\d{2}-\d{2})$/.exec(s ?? '');
  return m ? { bed: Number(m[1]), wake: Number(m[2]), on: m[3] as string } : null;
}
/** The night to ask about on Plan week for the week of `ws`, or null. */
export function inBedAsk(ws: string, t: string): Night | null {
  // A coach store saved by a newer app can't keep the answer here, so it isn't asked (as checkthese.ts).
  if (!areaOn('planner') || needsSetup('planner') || storedCoach().readOnly) return null;
  const n = shortestNight(ws, t);
  if (!n || n.len >= INBED_FLOOR) return null;
  const a = readSig(storedCoach().store.dismissed[INBED_KEY]);
  if (
    a &&
    diffD(t, a.on) < INBED_KEEP_DAYS &&
    Math.abs(a.bed - n.bed) < INBED_MOVE &&
    Math.abs(a.wake - n.wake) < INBED_MOVE
  )
    return null;
  return n;
}
