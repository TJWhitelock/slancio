// Cross-training on a goal plan (batch G; Tom's review, 28 Dec, item 10; the cross-training research of 28 Dec, rules
// 5.1, changes 2, 3, 4 and 7, conflicts 5.3 and safety 5.4). An easy session of the goal's own activity can be ticked
// as done as a ride, swim or row, for the same minutes: it is logged under the activity done (so it counts in sessions
// done and in that activity's minutes, and never in the goal activity's longest in the last 30 days, which the long
// run steps from). After two weeks running with swaps and fewer than two goal sessions done, one note on the plan's
// card. Never a reason or a health claim, never a swap made for the person, nothing on Today.
import { type CardioLog, type CardioPlan, type Planned, swappable, totalsBy } from '../../shared/model/cardio.ts';
import { afterForCardio } from '../../shared/content/stretch.ts';
import { addD, wkStart } from '../../shared/model/dates.ts';
import { type Goal, goalAct } from '../../shared/model/goalplan.ts';
import { totalsLines } from './cardiowords.ts';
import { dismissKey } from './changes/goals.ts';
import { storedCoach } from './coaching.ts';
import { readDay } from './docs.ts';
import { cardioWeekOf, exercisePlanOn } from './exercise.ts';

type SwapAct = 'cycle' | 'swim' | 'row';
/** "Ride", "Swim", "Row": the chips of "Do it as…". */
export const SWAP_NAME: Record<SwapAct, string> = { cycle: 'Ride', swim: 'Swim', row: 'Row' };
/** "a ride", for "Logged as a ride." and "Save as a ride". */
export const SWAP_ONE: Record<SwapAct | 'run', string> = {
  run: 'a run',
  cycle: 'a ride',
  swim: 'a swim',
  row: 'a row',
};
const NOUN: Record<'run' | SwapAct, { one: string; many: string; verb: string }> = {
  run: { one: 'run', many: 'runs', verb: 'Run' },
  cycle: { one: 'ride', many: 'rides', verb: 'Ride' },
  swim: { one: 'swim', many: 'swims', verb: 'Swim' },
  row: { one: 'row', many: 'rows', verb: 'Row' },
};

/** The log of a planned session on its day, if it was ticked. */
export const logOf = (s: Pick<Planned, 'date' | 'id'>): CardioLog | undefined =>
  readDay(s.date).cardio?.find((l) => l.id === s.id);
/** A goal session ticked as done in another activity: that activity, else null. */
export function doneAs(s: Pick<Planned, 'date' | 'id' | 'act'>): CardioLog['act'] | null {
  const l = logOf(s);
  return l && l.act !== s.act ? l.act : null;
}
/**
 * The minutes "Do it as…" opens with (open point 1): the session's own; a swim or row plan's sessions are by the metre,
 * and the plan has no minutes for a distance of its own, so its easy-session minutes (`easyMins`, 30 by default), which
 * the person can change before saving.
 */
export const swapMins = (
  s: { mins?: number; km?: number },
  p: Pick<CardioPlan, 'easyMins'> | null | undefined,
): number => s.mins ?? p?.easyMins ?? 30;
/** The stretch "Last step" for a session, as soon as "Do it as…" has an activity picked (open point 2). */
export const lastStepFor = (s: { act: string; cls?: string }, as: SwapAct | null): ReturnType<typeof afterForCardio> =>
  afterForCardio({ act: as ?? s.act, ...(s.cls ? { cls: s.cls } : {}) });
/** Whether a planned session of the goal plan on day `d` offers "Do it as…" (rule 3). */
export function canSwap(d: string, s: Pick<Planned, 'id' | 'act' | 'type' | 'rw' | 'hard'>): boolean {
  return swappable(exercisePlanOn(d)?.cardio?.goal, s);
}

/** The goal plan's sessions in a week (its runs, the race and the fourth session), from the plan in effect then. */
const goalSessions = (monday: string): Planned[] =>
  (cardioWeekOf(monday)?.sessions ?? []).filter((s) => /^g(\d|x)$/.test(s.id) || s.id === 'race');

/**
 * The week's done sessions by the activity done (rule 5: a swap shows on its own activity's line): "Run · 1 h 20 min,
 * Ride · 40 min", each from the minutes or distance logged, else the session's own. Empty with nothing done.
 */
export function doneByLine(sessions: readonly Planned[]): string {
  const done = sessions.flatMap((s) => {
    const l = logOf(s);
    if (!l) return [];
    const mins = l.mins ?? (l.km == null ? s.mins : undefined),
      km = l.km ?? (l.mins == null && l.act === s.act ? s.km : undefined);
    return [{ act: l.act, ...(mins != null ? { mins } : {}), ...(km != null ? { km } : {}) }];
  });
  return done.length ? totalsLines(totalsBy(done)).join(', ') : '';
}

/**
 * The floor note (exercise 2.7.5; research change 4): after two full weeks running in which swaps left fewer than two
 * sessions of the goal's own activity done, one line on the plan's card: "Two runs a week keep this plan on its
 * steps." Once answered (Keep swapping or Run both) it comes back only after two more such weeks. A week with no swap
 * says nothing (a session not done is never "missed").
 */
export function floorNote(t: string): { line: string; keep: string; both: string } | null {
  const g = exercisePlanOn(t)?.cardio?.goal;
  if (!g) return null;
  const act = goalAct(g.dist),
    mon = wkStart(t),
    weeks = [addD(mon, -14), addD(mon, -7)],
    // The Monday it was answered (kept with the coach's answers, outside the dated plan: answering changes no week).
    answered = storedCoach().store.dismissed[floorKey(g)];
  if (weeks.some((w) => w < g.start || (answered != null && w < answered))) return null;
  for (const w of weeks) {
    let own = 0,
      swapped = 0;
    for (const s of goalSessions(w)) {
      const l = logOf(s);
      if (!l) continue;
      if (l.act === act) own++;
      // A swap only when done as another activity than planned: the fourth ride, done as a ride, is no swap (S1).
      else if (l.act !== s.act) swapped++;
    }
    if (!swapped || own >= 2) return null;
  }
  const n = NOUN[act];
  return { line: `Two ${n.many} a week keep this plan on its steps.`, keep: 'Keep swapping', both: `${n.verb} both` };
}

/** Where the note's answer is kept: per goal plan (its start), so a new plan starts afresh. */
export const floorKey = (g: Pick<Goal, 'start' | 'dist'>): string => `floor:${g.dist}:${g.start}`;
/** The note answered (Keep swapping or Run both): it goes from this week. */
export function floorAnswer(g: Pick<Goal, 'start' | 'dist'>, t: string): void {
  dismissKey(floorKey(g), wkStart(t));
}
/** The short help on a goal plan's page (research change 7): what stays, what can be swapped and what can't. */
export function crossHelp(g: Goal): string {
  const opts = (['cycle', 'swim', 'row'] as const).filter((a) => a !== goalAct(g.dist)).map((a) => NOUN[a].one),
    list = opts.length > 1 ? `${opts.slice(0, -1).join(', ')} or ${opts.at(-1)}` : (opts[0] ?? '');
  return `Your other cardio stays in your week. An easy session can be done as a ${list} for the same time and effort. The long and hard sessions stay as they are.`;
}
