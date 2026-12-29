// Physio entries in the weekly sets (agreed Q2, 19 Dec; physio ranked list item 5; batch G and its review). An entry
// picked from the library and done with gym sessions counts as sets for the muscles that lift works, as the workouts'
// own sets are counted (weeklySets: a muscle doing most of the work a whole set, a helping one half). If that takes a
// muscle past the weekly limit for the level, the app takes sets off its own accessory lifts for that muscle, a set at
// a time from the one with the most (a later workout's on a tie), down to one set, until it is back within the limit
// or nothing of its own is left to take. Only the app's own sets: never a lift the person added or swapped, or whose
// sets or reps they changed by hand (`own`). No lift is taken out, and what was taken is kept on the lift (`px`), so
// it all goes back when the entries stop counting. The physio's entry is never changed; a typed-in entry counts
// nothing. Pure.
//
// Kept apart from the split builder and the coach (test/physio/physio-boundary.test.ts): only the physio list's own
// change and a new set of workouts (changes/physio.ts) read it.
import { EXERCISES, type Pattern } from './library.ts';
import type { PhysioItem } from './physio.ts';
import { type Muscle, MUSCLES, muscleName, NOT_COUNTED, weeklySets, worksOf } from './splits.ts';
import type { Exercise, Workout } from './types.ts';

/** The app's own accessory lifts: one-joint movements (a calf raise, a lateral raise, a curl), never a main lift. */
const ACCESSORY: ReadonlySet<Pattern> = new Set<Pattern>([
  'calf',
  'calfbent',
  'abduct',
  'adduct',
  'lateral',
  'reardelt',
  'cuff',
  'biceps',
  'triceps',
  'fly',
  'kneeext',
  'kneeflex',
  'trunk',
]);
export const isAccessory = (id: string): boolean => ACCESSORY.has(EXERCISES[id]?.pattern as Pattern);

/** The entry counts towards the weekly sets: picked from the library, a lift that works a counted muscle, done with gym
 *  sessions. */
export function counts(x: PhysioItem): boolean {
  if (x.often !== 'gym' || !x.lib || !EXERCISES[x.lib] || NOT_COUNTED.has(x.lib)) return false;
  const w = worksOf(x.lib);
  return w.primary.length + w.secondary.length > 0;
}
/** The muscles an entry's sets are counted towards (the ones it works most, then the ones it helps), as the counting
 *  uses them. */
export function countsTowards(x: PhysioItem): Muscle[] {
  if (!counts(x) || !x.lib) return [];
  const w = worksOf(x.lib);
  return [...w.primary, ...w.secondary.filter((m) => !w.primary.includes(m))];
}

/** The entries' sets a week for each muscle: done with every gym session, `lifts` a week. */
export function physioWeekly(items: readonly PhysioItem[], lifts: number): Record<Muscle, number> {
  const out = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  for (const x of items) {
    if (!counts(x) || !x.lib) continue;
    const w = worksOf(x.lib);
    for (const m of w.primary) out[m] += x.sets * lifts;
    for (const m of w.secondary) out[m] += (x.sets * lifts) / 2;
  }
  return out;
}

/** A lift whose sets changed: by name, the sets and the workouts. */
export interface Taken {
  id: string;
  n: string;
  sets: number;
  workouts: string[];
}
export interface Trim {
  workouts: Record<string, Workout>;
  /** Every set taken, by lift (all of them, not only the ones taken just now). */
  taken: Taken[];
  /** The muscles past the limit because of the entries. */
  muscles: Muscle[];
}

/** The workouts with every set taken for the physio put back (`px` gone). */
export function untrimmed(workouts: Readonly<Record<string, Workout>>): Record<string, Workout> {
  const out = structuredClone(workouts) as Record<string, Workout>;
  for (const w of Object.values(out))
    for (const e of w.items) {
      if (e.px) e.sets += e.px;
      delete e.px;
    }
  return out;
}

/**
 * The workouts (untrimmed first) with the app's own accessory sets taken off where the entries take a muscle past
 * `cap`, each set taken kept on its lift (`px`). `own(key, exercise)` says which lifts are the app's own.
 */
export function trimForPhysio(
  workouts: Readonly<Record<string, Workout>>,
  order: readonly string[],
  lifts: number,
  items: readonly PhysioItem[],
  cap: number,
  own: (k: string, e: Exercise) => boolean = () => true,
): Trim {
  const out = untrimmed(workouts),
    keys = order.filter((k) => out[k]),
    px = physioWeekly(items, lifts),
    week = (): Record<Muscle, number> => weeklySets(out, keys, lifts),
    over = (m: Muscle): boolean => week()[m] + px[m] > cap + 1e-9,
    mine = new Set<Exercise>(keys.flatMap((k) => (out[k]?.items ?? []).filter((e) => own(k, e)))),
    muscles: Muscle[] = [];
  for (const m of MUSCLES) {
    if (px[m] <= 0 || !over(m)) continue;
    muscles.push(m);
    for (let guard = 0; guard < 200 && over(m); guard++) {
      // The lift with the most sets first (a later workout's on a tie), a set at a time, never below one: no lift is
      // taken out.
      let pick: Exercise | null = null;
      for (const k of [...keys].reverse())
        for (const e of out[k]?.items ?? [])
          if (mine.has(e) && isAccessory(e.id) && worksOf(e.id).primary.includes(m) && e.sets > 1)
            if (!pick || e.sets > pick.sets) pick = e;
      if (!pick) break;
      pick.sets--;
      pick.px = (pick.px ?? 0) + 1;
    }
  }
  return { workouts: out, taken: setsTaken(out, keys), muscles };
}
/** The sets kept on each lift (`px`), by lift, in the week's order. */
export function setsTaken(workouts: Readonly<Record<string, Workout>>, order: readonly string[]): Taken[] {
  const by = new Map<string, Taken>();
  for (const k of order) {
    const w = workouts[k];
    for (const e of w?.items ?? []) {
      if (!e.px) continue;
      const t = by.get(e.id) ?? { id: e.id, n: e.n, sets: 0, workouts: [] };
      t.sets += e.px;
      if (w && !t.workouts.includes(w.name)) t.workouts.push(w.name);
      by.set(e.id, t);
    }
  }
  return [...by.values()];
}
/** What changed between two trims of the same workouts: sets newly taken, and sets put back. */
export function trimChange(before: readonly Taken[], after: readonly Taken[]): { taken: Taken[]; back: Taken[] } {
  const diff = (a: readonly Taken[], b: readonly Taken[]): Taken[] =>
    a.flatMap((x) => {
      const n = x.sets - (b.find((z) => z.id === x.id)?.sets ?? 0);
      return n > 0 ? [{ ...x, sets: n }] : [];
    });
  return { taken: diff(after, before), back: diff(before, after) };
}

/**
 * The note when sets are taken off (agreed Q2; review S5): the entries that count and the muscles their sets count
 * towards, as the counting uses them, then each lift: "Bench press from your physio counts towards chest, shoulders and
 * triceps. Taken off: 2 sets of cable fly (Upper A, Upper B)." Null when nothing was taken.
 */
export function trimNote(entries: readonly PhysioItem[], taken: readonly Taken[]): string | null {
  if (!taken.length) return null;
  const counted = entries.filter(counts),
    names = counted.map((x) => x.n.trim()),
    ms = [...new Set(counted.flatMap(countsTowards))].map((m) => muscleName(m).toLowerCase()),
    // "Calf raises … count", "Bench press … counts" (a name's own words, before any "(per side)").
    one = names.length === 1 && !/[^s]s$/i.test((names[0] ?? '').replace(/\s*\(.*\)$/, '')),
    head = `${and(names)} from your physio ${one ? 'counts' : 'count'} towards ${and(ms)}.`;
  return `${head} Taken off: ${and(taken.map(setsWords))}.`;
}
/** The note when sets go back (review S4): an entry off the list or no longer with gym sessions. */
export function backNote(why: string, back: readonly Taken[]): string | null {
  if (!back.length) return null;
  return `${why} Back in your workouts: ${and(back.map(setsWords))}.`;
}
const setsWords = (x: Taken): string =>
  `${x.sets} ${x.sets === 1 ? 'set' : 'sets'} of ${lower(x.n)} (${x.workouts.join(', ')})`;
const and = (xs: readonly string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? '');
/** An exercise's name in a sentence: lower case, unless it starts with a name of its own ("Romanian deadlift"). */
const lower = (n: string): string =>
  /^[A-Z][a-z]/.test(n) && !/^(Romanian|Smith|Bulgarian|Pallof|Copenhagen|Nordic)\b/.test(n)
    ? n.charAt(0).toLowerCase() + n.slice(1)
    : n;

/** A short fingerprint of what the entries were last counted against: the workouts' lifts (their order, and each
 *  lift's id, sets, sets taken and whether it was changed by hand), the entries that count (re-review S2: one added or
 *  removed on another phone shows) and the limit, so a change to any of them is counted again. */
export function liftsPrint(
  workouts: Readonly<Record<string, Workout>>,
  order: readonly string[],
  items: readonly PhysioItem[] = [],
  cap = 0,
): string {
  const s = `${order
    .map(
      (k) =>
        `${k}:${(workouts[k]?.items ?? []).map((e) => `${e.id}/${e.sets}/${e.px ?? 0}${e.hand ? 'h' : ''}`).join(',')}`,
    )
    .join(';')}|${items
    .filter(counts)
    .map((x) => `${x.id}/${x.lib}/${x.sets}`)
    .join(',')}|${cap}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
