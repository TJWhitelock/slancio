// Physio entries in the weekly sets (agreed Q2, 19 Dec; physio ranked list item 5; batch G). An entry picked from the
// library and done with gym sessions counts as sets for the muscles that lift works, as the workouts' own sets are
// counted (weeklySets: a muscle doing most of the work a whole set, a helping one half). If that takes a muscle past
// the weekly limit for the level, the app takes sets off its own accessory lifts for that muscle (a set at a time from
// the one with the most, a later workout's on a tie), down to one set and then out (a workout keeps three exercises at
// least), until it is back within the limit or nothing of its own is left to take. The physio's entry is never changed, and a
// typed-in entry (no library lift) counts nothing. Pure: the same workouts and entries always give the same result.
//
// Kept apart from the split builder and the coach (test/physio/physio-boundary.test.ts): only the physio list's own
// change reads it, when an entry is added or changed.
import { EXERCISES, type Pattern } from './library.ts';
import type { PhysioItem } from './physio.ts';
import { type Muscle, MUSCLES, muscleName, NOT_COUNTED, weeklySets, worksOf } from './splits.ts';
import type { Workout } from './types.ts';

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
/** A workout keeps at least this many exercises. */
const KEEP = 3;

/** The entry counts towards the weekly sets: picked from the library, a lift that works a counted muscle, done with gym
 *  sessions. */
export function counts(x: PhysioItem): boolean {
  if (x.often !== 'gym' || !x.lib || !EXERCISES[x.lib] || NOT_COUNTED.has(x.lib)) return false;
  const w = worksOf(x.lib);
  return w.primary.length + w.secondary.length > 0;
}
/** The muscles an entry counts towards (the ones it works most), for the note. */
export const countsTowards = (x: PhysioItem): Muscle[] => (counts(x) && x.lib ? worksOf(x.lib).primary : []);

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

/** What the app took off its own lifts: each lift by name, the sets taken and the workouts, and whether it went. */
export interface Taken {
  id: string;
  n: string;
  sets: number;
  workouts: string[];
  gone: boolean;
  /** The workouts it came out of. */
  out: string[];
}
export interface Trim {
  workouts: Record<string, Workout>;
  taken: Taken[];
  /** The muscles past the limit because of the entries. */
  muscles: Muscle[];
}

/** The workouts with the app's own accessory sets taken off where the entries take a muscle past `cap`. */
export function trimForPhysio(
  workouts: Readonly<Record<string, Workout>>,
  order: readonly string[],
  lifts: number,
  items: readonly PhysioItem[],
  cap: number,
): Trim {
  const out = structuredClone(workouts) as Record<string, Workout>,
    keys = order.filter((k) => out[k]),
    px = physioWeekly(items, lifts),
    week = (): Record<Muscle, number> => weeklySets(out, keys, lifts),
    over = (m: Muscle): boolean => week()[m] + px[m] > cap + 1e-9,
    took = new Map<string, Taken>(),
    muscles: Muscle[] = [];
  for (const m of MUSCLES) {
    if (px[m] <= 0 || !over(m)) continue;
    muscles.push(m);
    for (let guard = 0; guard < 200 && over(m); guard++) {
      // The lift with the most sets first (a later workout's on a tie), a set at a time; at one set each, one comes out.
      let pick: { k: string; at: number } | null = null;
      for (const k of [...keys].reverse()) {
        const w = out[k];
        w?.items.forEach((e, at) => {
          if (!ACCESSORY.has(EXERCISES[e.id]?.pattern as Pattern) || !worksOf(e.id).primary.includes(m)) return;
          const best = pick ? out[pick.k]?.items[pick.at] : undefined;
          if (e.sets > 1 && (!best || e.sets > best.sets)) pick = { k, at };
        });
      }
      if (!pick)
        for (const k of [...keys].reverse()) {
          const w = out[k];
          if (pick || !w || w.items.length <= KEEP) continue;
          const at = w.items
            .map((e) => ACCESSORY.has(EXERCISES[e.id]?.pattern as Pattern) && worksOf(e.id).primary.includes(m))
            .lastIndexOf(true);
          if (at >= 0) pick = { k, at };
        }
      const got = pick as { k: string; at: number } | null,
        w = got ? out[got.k] : undefined,
        e = got && w ? w.items[got.at] : undefined;
      if (!got || !w || !e) break;
      if (e.sets > 1) e.sets--;
      else w.items.splice(got.at, 1);
      const t = took.get(e.id) ?? { id: e.id, n: e.n, sets: 0, workouts: [], gone: false, out: [] };
      t.sets++;
      if (!t.workouts.includes(w.name)) t.workouts.push(w.name);
      if (!w.items.includes(e)) {
        t.gone = true;
        t.out.push(w.name);
      }
      took.set(e.id, t);
    }
  }
  // The workouts named in the week's order.
  const names = keys.map((k) => out[k]?.name ?? workouts[k]?.name ?? '');
  for (const t of took.values()) {
    t.workouts.sort((a, b) => names.indexOf(a) - names.indexOf(b));
    t.out.sort((a, b) => names.indexOf(a) - names.indexOf(b));
  }
  return { workouts: out, taken: [...took.values()], muscles };
}

/**
 * The note after an entry is added or changed (agreed Q2): "Calf raises from your physio count towards calves. Taken
 * off: 2 sets of standing calf raise (Lower A)." Null when nothing was taken off.
 */
export function trimNote(entry: PhysioItem, t: Pick<Trim, 'taken'>): string | null {
  if (!t.taken.length) return null;
  const ms = countsTowards(entry).map((m) => muscleName(m).toLowerCase()),
    name = entry.n.trim(),
    head = ms.length
      ? `${name} from your physio ${/s$/i.test(name) ? 'count' : 'counts'} towards ${and(ms)}.`
      : `${name} from your physio counts towards your weekly sets.`,
    parts = t.taken.map(
      (x) =>
        `${x.sets} ${x.sets === 1 ? 'set' : 'sets'} of ${lower(x.n)} (${x.workouts.join(', ')})${x.out.length ? `, now out of ${and(x.out)}` : ''}`,
    );
  return `${head} Taken off: ${and(parts)}.`;
}
const and = (xs: readonly string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? '');
/** An exercise's name in a sentence: lower case, unless it starts with a name of its own ("Romanian deadlift"). */
const lower = (n: string): string =>
  /^[A-Z][a-z]/.test(n) && !/^(Romanian|Smith|Bulgarian|Pallof|Copenhagen|Nordic)\b/.test(n)
    ? n.charAt(0).toLowerCase() + n.slice(1)
    : n;
