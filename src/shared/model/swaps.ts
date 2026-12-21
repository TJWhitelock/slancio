// Swaps in a session (owner, 18 Dec 23:08, the recommended answers): any exercise can be swapped for another that
// trains the same movement, "Equipment not free?" takes the next one in one tap, and "Home workout today" turns the
// day's workout into its home version. Each is for that day only (the day's gym log keeps it), with "From now on" to
// change the plan instead. Pure: the plan is never changed here.
import { EXERCISES, type HomeKit, type Level, ladderOf, type Place } from './library.ts';
import { type Aim, atHome, bwScheme } from './splits.ts';
import { alternatives } from './trainer.ts';
import type { Exercise, GymLog } from './types.ts';

/** An exercise as another one from the library: its name, weight step and seconds, with the sets and reps kept. */
export function asLibrary(e: Exercise, to: string): Exercise {
  const x = EXERCISES[to];
  if (!x) return e;
  const out: Exercise = { ...e, id: to, n: x.n, step: x.step, w: null };
  if (x.sec) out.u = 'sec';
  else delete out.u;
  delete out.cue;
  return out;
}
/** The level and aim "Home workout today" picks for (the trainer's answers), and question 3 or 4 Yes (as the
 *  builder: sets of 8 reps or more, no timed hold). */
export interface HomeFor {
  level?: Level;
  aim?: Aim;
  lift8?: boolean;
}
/** Home-kit plan section 10: each planned lift's home version from the day's kit (null: nothing in the kit for it). */
export function homeMap(
  items: readonly Exercise[],
  kit: readonly HomeKit[],
  o: HomeFor = {},
): Map<string, string | null> {
  const used = new Set<string>(),
    out = new Map<string, string | null>();
  for (const e of items) {
    const to = atHome(e.id, kit, { level: o.level ?? 'some', used, ...(o.lift8 ? { lift8: true } : {}) });
    out.set(e.id, to);
    if (to) used.add(to);
  }
  return out;
}
/** A workout's exercises as done on a day: its home version that day, then its own swaps. An exercise that would
 *  become one the workout already has is left out (two rows can share a home version). From the day's kit
 *  (home-kit plan), each takes what the kit allows, with the home version's own reps and rest for bodyweight. */
export function asDone(
  items: readonly Exercise[],
  g?: Pick<GymLog, 'swap' | 'home' | 'homeKit'> | null,
  o: HomeFor = {},
): Exercise[] {
  if (!g?.home && !g?.swap) return items.map((e) => ({ ...e }));
  if (g.home && g.homeKit) {
    const m = homeMap(items, g.homeKit, o),
      seen = new Set<string>(),
      out: Exercise[] = [];
    for (const e of items) {
      const to = m.get(e.id);
      if (!to || seen.has(to)) continue;
      seen.add(to);
      const x = to === e.id ? { ...e } : asLibrary(e, to);
      if (to !== e.id && (EXERCISES[to]?.bw || ladderOf(to))) {
        const s = bwScheme(to, e.sets, o.aim ?? 'general', o.level ?? 'some', o.lift8);
        Object.assign(x, { sets: s.sets, lo: s.lo, hi: s.hi, rest: s.rest });
      }
      out.push(x);
    }
    return out;
  }
  const seen = new Set<string>(),
    out: Exercise[] = [];
  for (const e of items) {
    const home = g.home ? (EXERCISES[e.id]?.home ?? e.id) : e.id,
      to = g.swap?.[e.id] ?? home,
      x = to === e.id ? { ...e } : asLibrary(e, to);
    if (seen.has(x.id)) continue;
    seen.add(x.id);
    out.push(x);
  }
  return out;
}
/** What an exercise can be swapped for: the same movement first (trainer.ts alternatives), never one the workout
 *  already has; under question 3 or 4 Yes (`lift8`) never a timed hold. */
export function swapChoices(
  id: string,
  place: Place,
  inWorkout: readonly string[],
  kit?: readonly HomeKit[],
  lift8 = false,
) {
  return choicesFor(id, place, inWorkout, kit).filter((x) => !(lift8 && EXERCISES[x.id]?.sec));
}
function choicesFor(id: string, place: Place, inWorkout: readonly string[], kit?: readonly HomeKit[]) {
  const me = EXERCISES[id]?.pattern;
  // From the home kit (home-kit plan): what the kit allows, the same movement or its stand-in.
  if (place === 'home' && kit) return alternatives(id, place, kit).filter((x) => !inWorkout.includes(x.id));
  // At the gym the same movement only; at home its home version too, whatever its movement.
  return alternatives(id, place).filter(
    (x) =>
      !inWorkout.includes(x.id) &&
      !x.similar &&
      (EXERCISES[x.id]?.pattern === me || (place === 'home' && x.id === EXERCISES[id]?.home)),
  );
}
/** "Equipment not free?": the next lift for the same movement, or null when there is none. */
export const nextFree = (
  id: string,
  place: Place,
  inWorkout: readonly string[],
  kit?: readonly HomeKit[],
  lift8 = false,
) => swapChoices(id, place, inWorkout, kit, lift8)[0] ?? null;
/** The planned exercise behind one shown on a day: the one it was swapped from, or whose home version it is. */
export function plannedId(
  g: Pick<GymLog, 'swap' | 'home' | 'homeKit'>,
  shown: string,
  items: readonly Exercise[] = [],
  o: HomeFor = {},
): string {
  const from = Object.entries(g.swap ?? {}).find(([, to]) => to === shown)?.[0];
  if (from) return from;
  if (g.home && g.homeKit)
    return [...homeMap(items, g.homeKit, o).entries()].find(([, to]) => to === shown)?.[0] ?? shown;
  if (g.home) return items.find((x) => x.id !== shown && EXERCISES[x.id]?.home === shown)?.id ?? shown;
  return shown;
}
