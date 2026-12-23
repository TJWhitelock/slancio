// The weekly check (ranked list 6, 17 Dec, the habits, study and sleep research): one question a week on Plan week,
// never on Today and never a notification. "How was the load?" Fine / A lot / Too much, and "And sleep?" Fine / Not
// enough time / Hard to sleep. The app acts only on these taps, never on a guess:
//  - "A lot" or "Too much": no step-up is suggested while that answer is this week's or last week's.
//  - "Too much": next week is offered as Busy.
//  - "Too much" twice running, or "Hard to sleep" two weeks running: a hold. Nothing extra is suggested anywhere until
//    the person ends it, and Plan week says so in one line.
// Answers are kept in the coach's store (its dismissed keys), by week.
import { addD, dow, wkStart } from '../../shared/model/dates.ts';
import { storedCoach } from './coaching.ts';
import { firstDay } from './dated.ts';

export type Load = 'fine' | 'alot' | 'too';
export type Sleep = 'fine' | 'time' | 'hard';
export const LOADS: readonly { v: Load; l: string }[] = [
  { v: 'fine', l: 'Fine' },
  { v: 'alot', l: 'A lot' },
  { v: 'too', l: 'Too much' },
];
export const SLEEPS: readonly { v: Sleep; l: string }[] = [
  { v: 'fine', l: 'Fine' },
  { v: 'time', l: 'Not enough time' },
  { v: 'hard', l: 'Hard to sleep' },
];
export const loadKey = (ws: string): string => `wk-load:${ws}`;
export const sleepKey = (ws: string): string => `wk-sleep:${ws}`;
/** The hold, dated so the later of two phones' values wins when they merge (the store keeps the larger string,
 *  review): "<date>:a:<week>:<too|hard>" while it holds, "<date>:b" once ended. */
export const HOLD_KEY = 'hold';
export const holdValue = (today: string, ws: string, why: 'too' | 'hard'): string => `${today}:a:${ws}:${why}`;
export const holdEnded = (today: string): string => `${today}:b`;

const said = (k: string): string | undefined => storedCoach().store.dismissed[k];
export const loadOf = (ws: string): Load | undefined => {
  const v = said(loadKey(ws));
  return v === 'fine' || v === 'alot' || v === 'too' ? v : undefined;
};
export const sleepOf = (ws: string): Sleep | undefined => {
  const v = said(sleepKey(ws));
  return v === 'fine' || v === 'time' || v === 'hard' ? v : undefined;
};

/** The week asked about on day `t`: this week from Friday, last week on Monday and Tuesday, none midweek (a week is
 *  judged near its end), and none before the plan's first day (readiness R7). Null when the coach store was saved by a
 *  newer app (the answer couldn't be kept). */
export function checkWeek(t: string): string | null {
  if (storedCoach().readOnly) return null;
  const n = dow(t),
    w = n === 5 || n === 6 || n === 0 ? wkStart(t) : n === 1 || n === 2 ? addD(wkStart(t), -7) : null;
  return w && addD(w, 6) >= firstDay() ? w : null;
}
/** What starts a hold from week `ws`'s answers: "Too much" or "Hard to sleep" that week and the week before. */
export const holdCause = (ws: string): 'too' | 'hard' | null => {
  const prev = addD(ws, -7);
  if (loadOf(ws) === 'too' && loadOf(prev) === 'too') return 'too';
  if (sleepOf(ws) === 'hard' && sleepOf(prev) === 'hard') return 'hard';
  return null;
};
export const startsHold = (ws: string): boolean => holdCause(ws) !== null;
/** A hold is on (until the person ends it). */
export const holdOn = (): boolean => /^\d{4}-\d{2}-\d{2}:a:/.test(said(HOLD_KEY) ?? '');
/** Why the hold is on: "Too much" twice running, or "Hard to sleep" two weeks running. */
export const holdWhy = (): 'too' | 'hard' | null => {
  const v = said(HOLD_KEY) ?? '';
  return holdOn() ? (v.endsWith(':too') ? 'too' : 'hard') : null;
};
/** No step-up is suggested on day `t`: a hold, or "A lot" / "Too much" for this week or last. */
export function noStepUp(t: string): boolean {
  if (holdOn()) return true;
  const ws = wkStart(t);
  return [ws, addD(ws, -7)].some((w) => loadOf(w) === 'alot' || loadOf(w) === 'too');
}
