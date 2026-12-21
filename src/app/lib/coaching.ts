// Phase K in the app, reading only: the goals and the coach's store as the plan holds them, the trainer's answers, the
// training phase of a day, the words for a tab's overline, and the coach's cards for today. The pure logic is in
// goals.ts, coach.ts and trainer.ts; the changes are in changes/goals.ts.
import { noStepUp } from './weekcheck.ts';
import { today, wkStart } from '../../shared/model/dates.ts';
import {
  emptyStore,
  loadCoach,
  seedLighter,
  suggestions,
  swaps,
  type Card,
  type CoachInput,
  type CoachStore,
} from './coach.ts';
import { examDatesOn, examOn, planOn, trackingOn } from './dated.ts';
import { allDays, cfg, readDay } from './docs.ts';
import { historyOf, viewOn } from './history.ts';
import type { Shape } from '../../shared/model/defaults.ts';
import {
  areaLabel,
  effective,
  loadGoals,
  todayLabel,
  trainingPhase,
  weeksOf,
  type Goals,
  type Phase,
} from './goals.ts';
import { cleanAnswers, type Answers } from './trainer.ts';
import { easierOn, exerciseOn } from '../../shared/model/exerciseplan.ts';
import { LEG_PATTERNS, nearRace } from '../../shared/model/goalplan.ts';
import { EXERCISES } from '../../shared/model/library.ts';
import { stillBack } from '../../shared/model/backcard.ts';

/** The goals as the plan holds them (cfg.goals), or, before they are stored, the plan's reading of its old settings.
 *  `readOnly` when another version of the app stored them: they are shown as ongoing and never saved over. */
export const goalsState = (t = today()): ReturnType<typeof loadGoals> => {
  // Before they are stored, read from the plan as it is on `t` (its exam date is dated, I-int r4 #1), so a change
  // from a later week never moves today's countdown.
  const c = cfg();
  return loadGoals(c.goals, historyOf(c) ? viewOn(c, t) : c, t);
};
export const goals = (t = today()): Goals => goalsState(t).goals;

/** The coach's store as stored (cfg.coach): what a change starts from. Another version of the app's store is
 *  read-only: no cards, and never saved over. */
export function storedCoach(): { store: CoachStore; readOnly: boolean } {
  const s = loadCoach(cfg().coach);
  return s ? { store: s, readOnly: false } : { store: emptyStore(), readOnly: true };
}
/** The coach's store to read from. Before the move to goals is stored (offline on a first visit, say), it reads the
 *  old plan's lighter weeks so far as the move will seed them (K-int r2 #3), so a week the old plan made lighter reads
 *  lighter from the start, not only once the move is stored. Reading only: nothing is stored here. */
export function coachState(): { store: CoachStore; readOnly: boolean } {
  const s = storedCoach();
  if (s.readOnly) return s;
  const g = goalsState();
  return g.stored || g.readOnly ? s : { store: seedLighter(s.store, g.goals), readOnly: false };
}
export const coachStore = (): CoachStore => coachState().store;

/** The personal trainer's answers, once they have been given (Train → Programme, or set-up). */
export function answers(): Answers | null {
  const a = cfg().trainer;
  return a && typeof a === 'object' ? cleanAnswers(a) : null;
}

/** The training phase of a day, in place of plan.ts phase(weekNo(d)): the old plan's phases before the plan moved to
 *  goals, a dated goal's while it was in place, and none ({ name: '', blk: 1 }) for an ongoing goal. Past days keep
 *  theirs whatever is changed later. */
export const phaseOn = (d: string): Phase => trainingPhase(goals(), d);
/** The shape of training's dated goal in place now (its length, settle-in and lighter weeks), which names the blocks
 *  an exercise can run in; null while training is ongoing (no blocks: every week reads as block 1). Not the old plan
 *  length in the settings (r1b #3). */
export function goalShape(t = today()): Shape | null {
  const g = effective(goals(t).training, t);
  if (g.kind !== 'dated') return null;
  return { weeks: weeksOf(g), settleIn: g.phases?.settleIn ?? 0, lighter: [...(g.phases?.lighter ?? [])] };
}
/** A week the coach's lighter-week card made lighter (accepted), as the plan's own lighter weeks are. */
export const coachLighter = (d: string): boolean => coachStore().lighter.includes(wkStart(d));

/**
 * A tab's words about the goals for its overline: Today says training's week or countdown (else study's),
 * Study says study's. Null when the area is ongoing, so "Week 1 of 26" only shows for a dated goal. A day gone by shows
 * what it showed then.
 */
export function goalLabel(tab: string, d: string): string | null {
  if (tab === 'today') return todayLabel(goals(), d);
  if (tab === 'study') return areaLabel(goals(), 'study', d);
  return null;
}

/** What the coach's cards are worked out from: the plan, every logged day, the goals and the trainer's answers. */
function coachInput(t: string, store: CoachStore, hurts: readonly string[], lift8 = false): CoachInput {
  const a = answers(),
    sp = exerciseOn(cfg(), t)?.split,
    seen = new Map<string, { exam: string; taper: boolean; train: boolean; exams: string[] }>(),
    easier = new Map<string, boolean>();
  return {
    cfg: cfg(),
    days: allDays(),
    dayOf: readDay,
    today: t,
    store,
    goals: goals(t),
    ...(a ? { level: a.level, aim: a.aim, avoid: a.avoid } : {}),
    hurts,
    place: planOn(t).settings.progPlace === 'home' ? 'home' : 'gym',
    // Home-kit plan: a home plan from the kit swaps within it.
    ...(sp?.place === 'home' && sp.kit ? { kit: sp.kit } : {}),
    ...(cfg().settings.homeDbMax ? { dbMax: cfg().settings.homeDbMax } : {}),
    // Question 3 or 4 Yes (from the caller: nothing here reads the health answers): no card offers a timed hold.
    ...(lift8 ? { lift8: true } : {}),
    // The split in place today, as dated (a change from a later week leaves today's cards as they were, I-int r3).
    ...(sp ? { split: { id: sp.id, from: sp.from, cadence: sp.cadence } } : {}),
    // Phase L4: the gym split's easier weeks, as they were planned on each day (the dated plan), count as the plan's
    // own lighter weeks.
    // Read once per week (r1 #7): the cards ask for many days.
    easier: (d) => {
      const m = wkStart(d);
      let e = easier.get(m);
      if (e === undefined) {
        e = easierOn(cfg(), m);
        easier.set(m, e);
      }
      return e;
    },
    // The exam as each day had it (K-int r2 #4), read once per day: the cards read it for every session.
    examOn: (d) => {
      let e = seen.get(d);
      if (!e) {
        e = { ...examOn(d), train: trackingOn(d).train, exams: examDatesOn(d) };
        seen.set(d, e);
      }
      return e;
    },
  };
}
/** The coach's cards for today (coach.ts suggestions), when training is tracked. `hurts` are exercises said to hurt
 *  in this visit (workout mode's "This hurts"). Working them out changes nothing. */
export function coachCards(t: string, hurts: readonly string[] = [], lift8 = false): Card[] {
  const st = coachState();
  // Training tracked as dated (a change from a later week leaves today's cards as they were, I-int r3).
  if (st.readOnly || !trackingOn(t).train) return [];
  const input = coachInput(t, st.store, hurts, lift8),
    // C16: "Still back after a break?" after 8 weeks of logged workouts at Back after 3 months or more.
    all = [...suggestions(input), ...stillBack(input)];
  // The weekly check (ranked list 6): after "A lot" or "Too much", or during a hold, nothing asks for more weight. The
  // days card stays: it follows the person's own days and can make the plan smaller (review).
  // Running batch 3 #26: in the last three weeks to a race, no "go up" for the legs and nothing new (no freshen up).
  const race = nearRace(exerciseOn(cfg(), t)?.cardio?.goal, t),
    kept = race
      ? all.filter(
          (c) =>
            c.id !== 'freshen' &&
            !(
              c.kind === 'progression' &&
              LEG_PATTERNS.has(EXERCISES[c.id.slice('progression:'.length) as keyof typeof EXERCISES]?.pattern ?? '')
            ),
        )
      : all;
  return noStepUp(t) ? kept.filter((c) => c.kind !== 'progression') : kept;
}
/** Workout mode's "This hurts" for exercise `id`: the card to stop and swap it, shown even if a card like it was put
 *  off before ("Not now" is for the Train tab's cards, not for something that hurts now). Null when read-only. */
export function hurtCard(t: string, id: string, lift8 = false): Card | null {
  const st = coachState();
  if (st.readOnly) return null;
  return swaps(coachInput(t, { ...st.store, dismissed: {} }, [id], lift8)).find((c) => c.id === `swap:${id}`) ?? null;
}
