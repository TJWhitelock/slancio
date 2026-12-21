// "My physio's exercises" (owner, 21 Dec): adding, changing and removing an entry, and ticking each go off. The list is
// held exactly as given: these are the only changes to it, and each is the person's tap. Not dated (shared/model/
// physio.ts): nothing that judges a day reads it. A go is ticked on the day given (the actions always pass today).
import { uid } from '../../../shared/model/dates.ts';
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
import { cfg, editDay, readDay, saveDay, save } from '../docs.ts';
import { done, type Outcome, refuse } from './outcome.ts';

/** What the entry sheet sends: numbers as typed (null when blank). */
export interface PxForm {
  n: string;
  lib?: string;
  sets: number | null;
  u: PxUnit;
  reps: number | null;
  hold: number | null;
  side: boolean;
  often: PxOften;
  kit: string;
  note: string;
}
const inRange = (v: number | null | undefined, [lo, hi]: readonly [number, number]): v is number =>
  v != null && Number.isInteger(v) && v >= lo && v <= hi;
/** The form as an entry, or what is wrong with it (the first thing, said beside the form). Never clamped. */
export function formItem(f: PxForm, id: string): PhysioItem | string {
  if (!f.n.trim()) return 'Give it a name';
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
  if (c.physio && c.physio.v !== 1)
    return refuse('This list was saved by a newer version of the app. Update to change it.');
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
  save('cfg');
  return done;
}
/** The list as kept, with its removals. */
const store = (c: { physio?: PhysioStore }): PhysioStore =>
  c.physio?.gone ? { v: 1, items: physioOf(c), gone: { ...c.physio.gone } } : { v: 1, items: physioOf(c) };
/** Takes an entry off the list, remembering when, so another phone's older copy doesn't bring it back. Days already
 *  ticked keep their ticks. Returns what puts it back (Undo), or null when there was no such entry. */
export function removeEntry(id: string): (() => void) | null {
  const c = cfg(),
    list = physioOf(c),
    k = list.findIndex((x) => x.id === id),
    was = list[k];
  if (!was || (c.physio && c.physio.v !== 1)) return null;
  const s = store(c);
  c.physio = { v: 1, items: list.filter((x) => x.id !== id), gone: { ...s.gone, [id]: Date.now() } };
  save('cfg');
  // Back in its place, as changed now (so it beats the removal on another phone), and its removal forgotten.
  return () => {
    const now = cfg(),
      back = store(now),
      items = [...back.items];
    if (items.some((x) => x.id === id)) return;
    items.splice(Math.min(k, items.length), 0, { ...was, at: Date.now() });
    const gone = { ...back.gone };
    delete gone[id];
    now.physio = Object.keys(gone).length ? { v: 1, items, gone } : { v: 1, items };
    save('cfg');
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
