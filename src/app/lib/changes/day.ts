// Changes to one day: ticking things off, extras added for the day, skipping or moving, and the day's numbers.
// Every function takes the day it changes ("YYYY-MM-DD") and saves it.
import { dow, fmtD, mins, uid } from '../../../shared/model/dates.ts';
import type { Block, Kind, Off } from '../../../shared/model/types.ts';
import { cfg, editDay, save, saveDay } from '../docs.ts';
import { blockMinutes } from '../plan.ts';
import { done, refuse, type Outcome } from './outcome.ts';

const blockOn = (day: string, id: string): Block | undefined =>
  (cfg().schedule[dow(day)] ?? []).find((x) => x.id === id);

/** Ticks or unticks a block from the weekly schedule. Returns whether it is now ticked (null if there is no such block). */
export function tick(day: string, id: string): boolean | null {
  const b = blockOn(day, id);
  if (!b) return null;
  const r = editDay(day);
  r.t ??= {};
  const now = !r.t[id];
  if (now) r.t[id] = { m: blockMinutes(b), k: b.kind, l: b.label };
  else delete r.t[id];
  saveDay(day);
  return now;
}
/** Ticks or unticks something added for this day only. Returns whether it is now done. */
export function tickExtra(day: string, id: string): boolean | null {
  const e = (editDay(day).extra ?? []).find((x) => x.id === id);
  if (!e) return null;
  e.done = !e.done;
  saveDay(day);
  return e.done;
}
export function removeExtra(day: string, id: string): void {
  const r = editDay(day);
  r.extra = (r.extra ?? []).filter((x) => x.id !== id);
  saveDay(day);
}
/** Puts a skipped or moved block back, and removes the copy from the day it was moved to. */
export function unskip(day: string, id: string): void {
  const r = editDay(day),
    sk = r.skip?.[id];
  if (!sk || !r.skip) return;
  if (sk.to) {
    const t = editDay(sk.to);
    t.extra = (t.extra ?? []).filter((x) => !(x.src === id && x.from === day));
    saveDay(sk.to);
  }
  delete r.skip[id];
  saveDay(day);
}
export function skipToday(day: string, id: string): void {
  const r = editDay(day);
  (r.skip ??= {})[id] = { to: '' };
  if (r.t) delete r.t[id];
  saveDay(day);
}
/** Moves a study block to another day (or just skips it when `to` is empty). Returns a message for a move. */
export function moveStudy(day: string, id: string, to: string): string | null {
  const b = blockOn(day, id);
  if (!b) return null;
  const r = editDay(day);
  (r.skip ??= {})[id] = { to };
  if (r.t) delete r.t[id];
  saveDay(day);
  if (!to) return null;
  (editDay(to).extra ??= []).push({
    id: uid(),
    label: b.label,
    mins: blockMinutes(b),
    kind: 'study',
    s: '',
    e: '',
    from: day,
    src: id,
  });
  saveDay(to);
  return `Moved to ${fmtD(to)}`;
}
export function addStudy(day: string, m: number): void {
  (editDay(day).extra ??= []).push({ id: uid(), label: 'Extra study', mins: m, kind: 'study', s: '', e: '' });
  saveDay(day);
}

export interface NewItem {
  label: string;
  s: string;
  e: string;
  kind: Kind;
  mins: number | null;
  /** Add to the weekly schedule (every week) rather than this day only. */
  weekly: boolean;
  /** Which weekday's schedule to add to, when adding from the schedule editor. */
  day?: number;
}
export function addItem(day: string, o: NewItem): Outcome {
  const label = o.label.trim();
  if (!label) return refuse('Give it a name');
  const m = mins(o.s, o.e) || o.mins || 0;
  if (o.kind === 'study' && !m) return refuse('Add times or minutes so the study hours count');
  if (o.day != null || o.weekly) {
    const b: Block = { id: uid(), s: o.s, e: o.e, label, kind: o.kind };
    if (!mins(o.s, o.e) && m) b.m = m;
    (cfg().schedule[o.day ?? dow(day)] ??= []).push(b);
    save('cfg');
  } else {
    (editDay(day).extra ??= []).push({ id: uid(), label, kind: o.kind, mins: m, s: o.s, e: o.e });
    saveDay(day);
  }
  return done;
}
export function saveExtra(day: string, id: string, o: { label: string; s: string; e: string }): Outcome {
  const label = o.label.trim();
  if (!label) return refuse('Give it a name');
  const x = (editDay(day).extra ?? []).find((e) => e.id === id);
  if (x) {
    x.label = label;
    x.s = o.s;
    x.e = o.e;
    const m = mins(o.s, o.e);
    if (m) x.mins = m;
    saveDay(day);
  }
  return done;
}

export function setOff(day: string, v: Off | ''): void {
  const r = editDay(day);
  if (v) r.off = v;
  else delete r.off;
  saveDay(day);
}
export function togglePeriod(day: string): void {
  const r = editDay(day);
  r.period = !r.period;
  saveDay(day);
}
/** Returns whether the habit is now ticked. */
export function toggleHabit(day: string, k: string): boolean {
  const r = editDay(day);
  r.hab ??= {};
  r.hab[k] = !r.hab[k];
  saveDay(day);
  return r.hab[k];
}
export function setBrisk(day: string, v: number | null): void {
  const r = editDay(day);
  if (v && v > 0) r.brisk = Math.round(v);
  else delete r.brisk;
  saveDay(day);
}
/** Weights outside 20 to 300 kg are treated as a typing mistake and clear the entry. */
export function setWeight(day: string, v: number | null): void {
  const r = editDay(day);
  if (v && v > 20 && v < 300) r.w = Math.round(v * 10) / 10;
  else delete r.w;
  saveDay(day);
}
