// Train: what a session lifted, best sets, new bests and the history of one workout. Pure reads of the store.
import { fmtS } from '../../shared/model/dates.ts';
import type { GymLog } from '../../shared/model/types.ts';
import { allDays, cfg, readDay } from './docs.ts';
import { signed } from './home.ts';
import { exerciseNames, liftSessions } from './stats.ts';

/** A set as people say it: "20 kg × 12", "12 reps" with no weight, "30 s" for a timed hold. */
export function setText(w: number | null | undefined, r: number, u?: 'sec'): string {
  if (u === 'sec') return w ? `${w} kg × ${r} s` : `${r} s`;
  return w ? `${w} kg × ${r}` : `${r} reps`;
}

/** Exercises timed in seconds, across every workout. */
const timed = (): Set<string> =>
  new Set(
    Object.values(cfg().workouts)
      .flatMap((w) => w.items)
      .filter((e) => e.u === 'sec')
      .map((e) => e.id),
  );

/** Kg lifted (weight × reps of every set done; timed holds count as sets but not as kg) and how many sets were done. */
export function sessionTotals(g: GymLog | undefined): { kg: number; sets: number } {
  const secs = timed();
  let kg = 0,
    sets = 0;
  for (const [id, list] of Object.entries(g?.sets ?? {}))
    for (const x of list)
      if ((x.r ?? 0) > 0) {
        sets++;
        if (!secs.has(id)) kg += (x.w ?? 0) * (x.r ?? 0);
      }
  return { kg: Math.round(kg), sets };
}

export interface Best {
  w: number;
  r: number;
  d: string;
}
/** The best set before a day: the heaviest, then the most reps at that weight, and the first day it was done. */
export function bestBefore(ex: string, d: string): Best | null {
  let best: Best | null = null;
  for (const s of (liftSessions()[ex] ?? []).filter((x) => x.d < d).sort((a, b) => a.d.localeCompare(b.d)))
    if (!best || s.top > best.w || (s.top === best.w && s.reps > best.r)) best = { w: s.top, r: s.reps, d: s.d };
  return best;
}

/** Sets on a day that beat the best from before it, in the workout's order. A first ever session isn't a "best". */
export function newBests(d: string): { id: string; name: string; set: string; up: string; was: string }[] {
  const g = readDay(d).gym;
  if (!g?.sets) return [];
  const items = cfg().workouts[g.choice]?.items ?? [],
    names = exerciseNames(),
    order = [...items.map((e) => e.id), ...Object.keys(g.sets).filter((id) => !items.some((e) => e.id === id))];
  const out: { id: string; name: string; set: string; up: string; was: string }[] = [];
  for (const id of order) {
    const done = (g.sets[id] ?? []).filter((x) => (x.r ?? 0) > 0);
    if (!done.length) continue;
    const w = Math.max(...done.map((x) => x.w ?? 0)),
      r = Math.max(...done.filter((x) => (x.w ?? 0) === w).map((x) => x.r ?? 0)),
      best = bestBefore(id, d);
    if (!best || !(w > best.w || (w === best.w && r > best.r))) continue;
    const dr = r - best.r,
      u = items.find((e) => e.id === id)?.u ?? (timed().has(id) ? 'sec' : undefined);
    out.push({
      id,
      name: names[id] ?? id,
      set: setText(w, r, u),
      up: w > best.w ? signed(w - best.w, ' kg') : u === 'sec' ? `+${dr} s` : `+${dr} ${dr === 1 ? 'rep' : 'reps'}`,
      was: fmtS(best.d),
    });
  }
  return out;
}

/** Kg lifted in the last sessions of one workout up to a day, oldest first. Sessions with nothing lifted are left out. */
export function workoutHistory(choice: string, d: string, n = 6): { d: string; kg: number }[] {
  return allDays()
    .filter((x) => x <= d && readDay(x).gym?.choice === choice)
    .sort()
    .map((x) => ({ d: x, kg: sessionTotals(readDay(x).gym).kg }))
    .filter((x) => x.kg > 0)
    .slice(-n);
}
