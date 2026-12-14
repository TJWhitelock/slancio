// Hands the Logbook the app's own rules, so its good weeks, stamps and shelf always agree with Today, Train, Eat and
// Progress. Reads the store; logbook.ts itself stays pure.
import { allDays, cfg, readDay } from './docs.ts';
import { examOn, examTitleOn, figureTargets, goodFrom, trackingOn, weekScore } from './dated.ts';
import type { LogSource } from './logbook.ts';
import { logPhaseName } from '../../shared/model/goals.ts';
import { goals } from './coaching.ts';
import { PROTEIN_OK, dayCounts, foodTotals, liftDone, onPlan } from './plan.ts';
import { exerciseNames, liftSessions } from './stats.ts';
import { banked, bySubject, studyOn } from './study.ts';
import { sessionTotals } from './train.ts';

/** Remembers a one-argument function's answers for the life of one source (one render of the Logbook). */
function memo<T>(f: (d: string) => T): (d: string) => T {
  const m = new Map<string, T>();
  return (d) => {
    if (!m.has(d)) m.set(d, f(d));
    return m.get(d) as T;
  };
}

/**
 * train.newBests for every day at once. newBests looks back over all earlier sessions for each exercise, so asking it
 * day by day over years of history is slow; this walks each exercise's sessions once, oldest first, keeping the best so
 * far. Same rule (the heaviest set, then the most reps at that weight; a first session is never a best), same order
 * (the workout's own exercises first) and the same names; a test checks it against newBests day by day.
 */
export function bestsByDay(): (d: string) => { id: string; name: string }[] {
  const names = exerciseNames(),
    beat = new Map<string, Set<string>>();
  for (const [id, list] of Object.entries(liftSessions())) {
    let best: { w: number; r: number } | null = null;
    for (const x of [...list].sort((a, b) => a.d.localeCompare(b.d))) {
      const better = !best || x.top > best.w || (x.top === best.w && x.reps > best.r);
      if (best && better) {
        const set = beat.get(x.d) ?? new Set<string>();
        set.add(id);
        beat.set(x.d, set);
      }
      if (better) best = { w: x.top, r: x.reps };
    }
  }
  return (d) => {
    const ids = beat.get(d);
    if (!ids) return [];
    const g = readDay(d).gym,
      items = (cfg().workouts[g?.choice ?? '']?.items ?? []).map((e) => e.id),
      order = [...items, ...Object.keys(g?.sets ?? {}).filter((id) => !items.includes(id))];
    return order.filter((id) => ids.has(id)).map((id) => ({ id, name: names[id] ?? id }));
  };
}

/** A source for one look at the Logbook. Make a new one after anything changes: answers are remembered. */
export function appSource(today: string): LogSource {
  const split = (k: string): [string, string] => k.split('|') as [string, string],
    scoreOf = memo((k) => weekScore(...split(k))?.pct ?? null),
    goodOf = memo((k) => goodFrom(...split(k)));
  const days = allDays(),
    // Phases come from the goals (Phase K): the old plan's before the move to goals, then training's (or study's) dated
    // goal, and none at all for an ongoing one, so an ongoing plan never gets a "New block, fresh page".
    g = goals(today);
  return {
    today,
    // Only the start and the exam's name are read from the plan as it is now. The areas tracked, the protein target and
    // the exam date are read for each day by the plan it had (dated.ts), so a later change never moves a stamp or a
    // week gone by (J-int r1b #1).
    // Phase L5: the name of the exam that matters today, by its study plan (L5 r1 #2).
    settings: { start: cfg().settings.start, examName: examTitleOn(today) },
    trackingOn: memo(trackingOn),
    proteinOn: memo((d) => figureTargets(d).protein),
    examOn: memo((d) => examOn(d).exam),
    allDays: () => days,
    readDay,
    onPlan: memo(onPlan),
    // Cached by week and day (score review #7): the Logbook asks for each week a few times.
    weekScore: (ws, upTo) => scoreOf(`${ws}|${upTo}`),
    goodFrom: (ws, upTo) => goodOf(`${ws}|${upTo}`),
    dayCounts: memo(dayCounts),
    liftDone,
    studyOn: memo(studyOn),
    sessionTotals,
    newBests: bestsByDay(),
    foodTotals: memo(foodTotals),
    proteinOk: PROTEIN_OK,
    bySubject,
    banked,
    phaseName: memo((d) => logPhaseName(g, d)),
  };
}
