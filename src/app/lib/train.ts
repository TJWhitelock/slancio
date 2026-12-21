// Train: what a session lifted, best sets, new bests and the history of one workout. Pure reads of the store.
import { knownExercises } from './exercises.ts';
import { fmtS } from '../../shared/model/dates.ts';
import { meta } from '../../shared/model/defaults.ts';
import type { Exercise, GymLog, SetLog } from '../../shared/model/types.ts';
import { allowedAt, EXERCISES, type HomeKit, LADDERS, ladderOf } from '../../shared/model/library.ts';
import { allDays, cfg, readDay } from './docs.ts';
import { signed } from './home.ts';
import { exerciseNames, liftSessions } from './stats.ts';
import { exDone } from './plan.ts';

/** A set as people say it: "20 kg × 12", "12 reps" with no weight, "30 s" for a timed hold. */
export function setText(w: number | null | undefined, r: number, u?: 'sec'): string {
  if (u === 'sec') return w ? `${w} kg × ${r} s` : `${r} s`;
  return w ? `${w} kg × ${r}` : `${r} reps`;
}

/** Last time's sets as one line: "40 kg × 10, 10, 9" when the weight was the same throughout, else each set. */
export function lastLine(sets: SetLog[], u?: 'sec'): string {
  const ws = new Set(sets.map((x) => x.w ?? null)),
    reps = sets.map((x) => x.r ?? 0).join(', ');
  if (ws.size === 1) {
    const w = [...ws][0];
    return u === 'sec' ? (w ? `${w} kg × ${reps} s` : `${reps} s`) : w ? `${w} kg × ${reps}` : `${reps} reps`;
  }
  return sets.map((x) => setText(x.w, x.r ?? 0, u)).join(', ');
}

/** The exercise to go to after exercise `gx`: the next one not done yet, after it first, then before it. */
export const nextTodo = (exs: Exercise[], g: GymLog, gx: number): number | undefined => {
  const i = exs.findIndex((x, j) => j > gx && !exDone(x, g)),
    k = i >= 0 ? i : exs.findIndex((x, j) => j < gx && !exDone(x, g));
  return k >= 0 ? k : undefined;
};
/** What comes after a rest, with exercise `gx` on screen: "set 2 of 3", the next exercise still to do, or "finish". */
export function restNext(exs: Exercise[], g: GymLog, gx: number): string {
  const e = exs[gx];
  if (!e) return 'finish';
  const a = g.sets?.[e.id] ?? [],
    open = Array.from({ length: e.sets }, (_, i) => i).find((i) => !((a[i]?.r ?? 0) > 0));
  if (open !== undefined) return `set ${open + 1} of ${e.sets}`;
  const t = nextTodo(exs, g, gx);
  return t === undefined ? 'finish' : (exs[t]?.n ?? 'finish');
}

/** An exercise's rep range: "8–12", "10", or "30–45 sec" for a timed hold. */
export const range = (e: Exercise): string =>
  (e.lo === e.hi ? String(e.lo) : `${e.lo}–${e.hi}`) + (e.u === 'sec' ? ' sec' : '');

/** The warm-up for an exercise that has one, from the weight planned for it. */
export function warmText(e: Exercise, w: number | null): string | null {
  if (!meta(e).warm || !w) return null;
  const r = (x: number) => Math.max(2.5, Math.round((w * x) / 2.5) * 2.5);
  return `Warm-up: 8 reps at ${r(0.5)} kg, then 5 reps at ${r(0.75)} kg. These do not count as sets.`;
}

/* ---------- versions on a ladder (home-kit plan, sections 6 and 7) ---------- */
/** A line for a version where its name doesn't say it all (mockup 7). */
const VERSION_SUB: Readonly<Record<string, string>> = {
  inclinepush: 'Hands on a chair or step',
  slowpush: '3 s down, 1 s pause',
  feetpush: 'Feet on a chair or step',
  feetpike: 'Feet on a chair or step',
  slowsquat: '3 s down, 2 s pause',
  splitsup: 'Wall or worktop',
  calf2sup: 'Wall or worktop',
  bwbulgarian: 'Back foot on a chair or bench',
  bwstepup: 'Chair or step',
  sitstand: 'Solid chair, no wheels or arms, back against a wall',
  slsitstand: 'Solid chair, no wheels or arms, back against a wall',
  slowcurl: '3 s out',
  slowcalf1: '3 s down',
  negpull: '3 to 5 s down',
};
/** The versions of an exercise's ladder the kit allows, easiest first (Change version); empty when not on one. Under
 *  question 3 or 4 Yes (`lift8`) no timed hold. */
export function versionsOf(
  id: string,
  kit: readonly HomeKit[],
  lift8 = false,
): { id: string; n: string; sub?: string }[] {
  const l = LADDERS[ladderOf(id) ?? ''] ?? [];
  return l
    .filter((x) => x === id || (allowedAt(x, kit) && !(lift8 && EXERCISES[x]?.sec)))
    .map((x) => ({
      id: x,
      n: (EXERCISES[x]?.n ?? x).replace(/ \(per (leg|arm|side)\)$/, ''),
      ...(VERSION_SUB[x] ? { sub: VERSION_SUB[x] } : {}),
    }));
}
/** "Level 3 of 5": where an exercise is among the versions the kit allows; null when not on a ladder (or alone). */
export function levelOf(id: string, kit: readonly HomeKit[], lift8 = false): { at: number; of: number } | null {
  const v = versionsOf(id, kit, lift8);
  return v.length > 1 ? { at: v.findIndex((x) => x.id === id) + 1, of: v.length } : null;
}
/** A version's line on the Workouts list (mockups Q4 and Q8): "Level 1 of 3 · solid chair, no wheels or arms, back
 *  against a wall"; '' when not on a ladder. */
export function versionLine(id: string, kit: readonly HomeKit[], lift8 = false): string {
  const lv = levelOf(id, kit, lift8),
    sub = VERSION_SUB[id];
  if (!lv) return '';
  return [`Level ${lv.at} of ${lv.of}`, sub ? sub.charAt(0).toLowerCase() + sub.slice(1) : '']
    .filter(Boolean)
    .join(' · ');
}
/** "knee push-ups", "split squats, holding a support". */
const plural = (n: string): string =>
  n
    .replace(/ \(per (leg|arm|side)\)$/, '')
    .replace(/^./, (c) => c.toLowerCase())
    .replace(/^([^,]+)/, (m) => (m.endsWith('s') ? m : `${m}s`));
/** The warm-up for a bodyweight version (section 7): one easy set of the version below at the bottom of the range, or
 *  of this one at half of it on the first rung. Null for anything not on a ladder. */
export function bwWarm(e: Exercise, kit: readonly HomeKit[], lift8 = false): string | null {
  const v = versionsOf(e.id, kit, lift8),
    at = v.findIndex((x) => x.id === e.id);
  if (at < 0 || !EXERCISES[e.id]?.hk) return null;
  const below = at > 0 ? v[at - 1] : undefined,
    n = below ? e.lo : Math.ceil(e.lo / 2),
    unit = e.u === 'sec' ? 'seconds' : 'reps';
  return `One easy set of ${plural(EXERCISES[below?.id ?? e.id]?.n ?? e.n)}, ${n} ${unit}. Not counted.`;
}

/** Exercises timed in seconds, across every workout. */
const timed = (): Set<string> => new Set([...knownExercises()].filter(([, x]) => x.u === 'sec').map(([id]) => id));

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
