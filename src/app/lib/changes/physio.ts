// "My physio's exercises" (owner, 21 Dec): adding, changing and removing an entry, and ticking each go off. The list is
// held exactly as given: these are the only changes to it, and each is the person's tap. Not dated (shared/model/
// physio.ts): nothing that judges a day reads it. A go is ticked on the day given (the actions always pass today).
import { ageFrom, today, uid } from '../../../shared/model/dates.ts';
import { chooseSplit, exerciseOf } from '../../../shared/model/exerciseplan.ts';
import {
  backNote,
  counts,
  liftsPrint,
  setsTaken,
  type Taken,
  trimChange,
  trimForPhysio,
  trimNote,
  untrimmed,
} from '../../../shared/model/physiosets.ts';
import type { Cfg, Exercise, Workout } from '../../../shared/model/types.ts';
import { showPxNote } from '../pxnote.ts';
import { liftLevel, SET_BANDS } from '../../../shared/model/splits.ts';
import {
  cleanItem,
  goesOf,
  type PhysioItem,
  type PhysioStore,
  type PxOften,
  type PxUnit,
  PX_MAX,
  PX_RANGE,
  physioOf,
} from '../../../shared/model/physio.ts';
import { cfg, editDay, onCfgSave, readDay, saveDay, save } from '../docs.ts';
import { done, type Outcome, refuse } from './outcome.ts';

/** What the entry sheet sends: numbers as typed (null when blank). */
export interface PxForm {
  n: string;
  lib?: string;
  sets: number | null;
  /** Null until chosen (31 Dec). */
  u: PxUnit | null;
  reps: number | null;
  hold: number | null;
  side: boolean;
  /** Null until How often is chosen; 'day' or 'week' while its number isn't (31 Dec). */
  often: PxOften | 'day' | 'week' | null;
  kit: string;
  note: string;
}
const inRange = (v: number | null | undefined, [lo, hi]: readonly [number, number]): v is number =>
  v != null && Number.isInteger(v) && v >= lo && v <= hi;
/** The form as an entry, or what is wrong with it (the first thing, said beside the form). Never clamped. */
export function formItem(f: PxForm, id: string): PhysioItem | string {
  if (!f.n.trim()) return 'Give it a name';
  // Nothing is filled in for a new entry (31 Dec): what is missing is asked for.
  if (f.u == null) return 'Choose what it’s counted in';
  if (f.sets == null) return 'Choose the sets';
  if (f.u !== 'sec' && f.reps == null) return 'Choose the reps';
  if (f.u !== 'reps' && f.hold == null) return 'Enter the seconds';
  if (f.often == null) return 'Choose how often';
  if (f.often === 'day') return 'Choose the times a day';
  if (f.often === 'week') return 'Choose the days a week';
  if (!inRange(f.sets, PX_RANGE.sets)) return 'Sets: 1 to 10';
  if (f.u !== 'sec' && !inRange(f.reps, PX_RANGE.reps)) return 'Reps: 1 to 50';
  if (f.u !== 'reps' && !inRange(f.hold, PX_RANGE.hold)) return 'Seconds: 1 to 300';
  if (f.often !== 'gym' && 'day' in f.often && !inRange(f.often.day, PX_RANGE.day)) return 'Times a day: 1 to 12';
  if (f.often !== 'gym' && 'week' in f.often && !inRange(f.often.week, PX_RANGE.week)) return 'Days a week: 1 to 7';
  const it = cleanItem({
    id,
    n: f.n,
    ...(f.lib ? { lib: f.lib } : {}),
    sets: f.sets,
    u: f.u,
    ...(f.u !== 'sec' ? { reps: f.reps } : {}),
    ...(f.u !== 'reps' ? { hold: f.hold } : {}),
    ...(f.side ? { side: true } : {}),
    often: f.often,
    kit: f.kit,
    note: f.note,
  });
  return it ?? 'Give it a name';
}
/** Adds an entry (null) or changes one, in its place. */
export function saveEntry(id: string | null, f: PxForm): Outcome {
  const c = cfg(),
    list = physioOf(c);
  if (id && !list.some((x) => x.id === id)) return refuse('That has been removed from the list');
  if (!id && list.length >= PX_MAX) return refuse(`You can have up to ${PX_MAX}`);
  const taken = new Set(list.map((x) => x.id));
  let nid = id ?? `px${uid()}`;
  while (!id && taken.has(nid)) nid = `px${uid()}`;
  const it = formItem(f, nid);
  if (typeof it === 'string') return refuse(it);
  // When, so of two phones' copies the one changed last wins (merge.ts).
  it.at = Date.now();
  c.physio = { ...store(c), items: id ? list.map((x) => (x.id === id ? it : x)) : [...list, it] };
  quietly(() => save('cfg'));
  return done;
}
/** The weekly limit the entries are counted against: the level's, for a ready-made split (0 with none). */
function capOf(c: Cfg, t = today()): number {
  const split = exerciseOf(c).plan?.split;
  if (!split || split.id === 'own') return 0;
  const age = c.settings.born ? ageFrom(c.settings.born, t) : null;
  return SET_BANDS[liftLevel(split.level, age)].cap;
}
/** What the entries were counted against (the workouts, the entries that count, the limit), as a fingerprint. */
const printOf = (c: Cfg, workouts: Record<string, Workout>): string =>
  liftsPrint(workouts, c.order, physioOf(c), capOf(c));
/**
 * Agreed Q2 (batch G and its review): the physio's library lifts done with gym sessions count towards their muscles'
 * weekly sets. This counts them against the workouts as they are now: every set taken before goes back first, then
 * the app's own accessory sets come off where a muscle passes the limit for the level. "Own" is a lift as the ready-made
 * split builds it for the person's answers (same lift, same sets): nothing added, swapped or changed by hand, and
 * nothing in your own split. Writes the workouts into `c` and returns what changed (sets newly taken, sets put back),
 * and the workouts before, for Undo. The entries themselves never change.
 */
export function recount(c: Cfg, t = today()): { taken: Taken[]; back: Taken[]; before: Record<string, Workout> } {
  const before = structuredClone(c.workouts),
    was = setsTaken(c.workouts, c.order),
    split = exerciseOf(c).plan?.split,
    lifts = c.settings.lifts;
  let next = untrimmed(c.workouts);
  if (split && split.id !== 'own' && lifts > 0) {
    const built = chooseSplit({ ...c, workouts: next }, { ...split }, t),
      base = built.ok ? built.cfg.workouts : null,
      own = (k: string, e: Exercise): boolean =>
        !e.hand && base?.[k]?.items.find((x) => x.id === e.id)?.sets === e.sets;
    next = trimForPhysio(next, c.order, lifts, physioOf(c), capOf(c, t), own).workouts;
  }
  c.workouts = next;
  c.physio = { ...store(c), seen: printOf(c, next) };
  return { ...trimChange(was, setsTaken(next, c.order)), before };
}
/** Counts the entries again after a change to them, saves, and says what changed with Undo (the workouts put back as
 *  they were). `why` opens the note when sets only went back ("Calf raise is off your list."). */
export function recountAndSay(why: string): void {
  const c = cfg(),
    r = recount(c);
  quietly(() => save('cfg'));
  sayChange(r, why);
}
function sayChange(r: ReturnType<typeof recount>, why: string): void {
  const text = trimNote(physioOf(cfg()), r.taken) ?? backNote(why, r.back);
  if (!text) return;
  const after = JSON.stringify(cfg().workouts);
  showPxNote({
    text,
    undo: () => {
      const now = cfg();
      if (JSON.stringify(now.workouts) !== after) return "It has changed since, so it wasn't put back";
      now.workouts = r.before;
      // As counted: the workouts put back aren't counted again by themselves.
      now.physio = { ...store(now), seen: printOf(now, r.before) };
      quietly(() => save('cfg'));
      return undefined;
    },
  });
}
/**
 * A new set of workouts (a programme rebuilt, a split chosen, a swap): the entries are counted against it once, as the
 * plan is saved, and what that takes off is said with Undo (review S4). The same lifts as last counted: nothing to do.
 */
function onSave(c: Cfg): void {
  if (counting) return;
  const list = physioOf(c);
  if (!list.some(counts) && !Object.values(c.workouts).some((w) => w.items.some((e) => e.px))) return;
  if (c.physio && c.physio.v !== 1) return;
  if (c.physio?.seen === printOf(c, c.workouts)) return;
  counting = true;
  try {
    const r = recount(c);
    queueMicrotask(() => sayChange(r, 'Your workouts or My physio’s exercises changed.'));
  } finally {
    counting = false;
  }
}
let counting = false;
/** A save of the list's own (an entry added, changed or removed): counted by its caller, not by the save. */
function quietly(f: () => void): void {
  const was = counting;
  counting = true;
  try {
    f();
  } finally {
    counting = was;
  }
}
onCfgSave(onSave);
/** The list as kept, with its removals. */
const store = (c: { physio?: PhysioStore }): PhysioStore => ({
  v: 1,
  items: physioOf(c),
  ...(c.physio?.gone ? { gone: { ...c.physio.gone } } : {}),
  ...(c.physio?.seen ? { seen: c.physio.seen } : {}),
});
/** Takes an entry off the list, remembering when, so another phone's older copy doesn't bring it back. Days already
 *  ticked keep their ticks. Returns what puts it back (Undo), or null when there was no such entry. */
export function removeEntry(id: string): (() => void) | null {
  const c = cfg(),
    list = physioOf(c),
    k = list.findIndex((x) => x.id === id),
    was = list[k];
  if (!was || (c.physio && c.physio.v !== 1)) return null;
  const s = store(c);
  c.physio = { ...s, items: list.filter((x) => x.id !== id), gone: { ...s.gone, [id]: Date.now() } };
  quietly(() => save('cfg'));
  // Back in its place, as changed now (so it beats the removal on another phone), and its removal forgotten.
  return () => {
    const now = cfg(),
      back = store(now),
      items = [...back.items];
    if (items.some((x) => x.id === id)) return;
    items.splice(Math.min(k, items.length), 0, { ...was, at: Date.now() });
    const gone = { ...back.gone };
    delete gone[id];
    now.physio = { ...back, items, ...(Object.keys(gone).length ? { gone } : {}) };
    if (!Object.keys(gone).length) delete now.physio.gone;
    quietly(() => save('cfg'));
  };
}
/** How many goes of an entry are ticked on the day. */
export const pxGoes = (day: string, id: string): number => readDay(day).px?.[id] ?? 0;
/** One go more (on) or fewer on the day, never past the day's goes or below none. Returns the count now, or null when
 *  there is no such entry or nothing changed. */
export function tickGo(day: string, id: string, on: boolean): number | null {
  const it = physioOf(cfg()).find((x) => x.id === id);
  if (!it) return null;
  const was = pxGoes(day, id),
    max = goesOf(it),
    now = on ? Math.min(max, was + 1) : Math.max(0, Math.min(max, was) - 1);
  if (now === was) return null;
  const r = editDay(day);
  if (now > 0) (r.px ??= {})[id] = now;
  else if (r.px) {
    delete r.px[id];
    if (!Object.keys(r.px).length) delete r.px;
  }
  saveDay(day);
  return now;
}
