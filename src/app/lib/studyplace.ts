// Where set-up's study goes on each day (owner, 26 Dec: workouts and study never overlap), worked out from a plan
// alone. docs.ts save() runs it on every save of the plan made on this phone, the one point every change to the week
// goes through, so no path that moves a workout can miss it (re-review 2), and it is part of that save: dated with it,
// and put back by its Undo (a restored plan places the same way). Only set-up's own study blocks (`by`) move; a block
// the person copied, moved or edited is theirs and is left exactly as it is.
import { clone, uid } from '../../shared/model/dates.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { studyPlansOf } from '../../shared/model/studyplans.ts';
import { withHistory } from '../../shared/model/history.ts';
import type { Block, Cfg, Day } from '../../shared/model/types.ts';
import { cleanSetup } from '../../shared/model/validate.ts';

/** A weekday's waking and bedtime (setup.ts wakeBed's rule, here so the plan's save needs nothing from the app). */
function wakeBed(day: readonly Block[]): { wake?: string; bed?: string } {
  const mark = (l: string): string | undefined =>
    day.find((b) => b.kind === 'note' && !b.e && b.label === l)?.s || undefined;
  return { wake: mark('Wake up'), bed: mark('Go to bed') };
}

const toMins = (t: string): number => {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return h * 60 + m;
};
export const hhmmOf = (n: number): string => {
  const x = Math.max(0, Math.min(23 * 60 + 59, n));
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
/** The workouts at a time on a weekday, as [start, end] minutes, in order: its gym blocks and the timed set sessions
 *  (a fixed session on that day, or a walk or an Other with that day; an hour when no length is given). */
function busyOn(c: Cfg, weekday: number, day: readonly Pick<Block, 'kind' | 's' | 'e'>[]): [number, number][] {
  const cardio = exerciseOf(c).plan?.cardio,
    span = (at: string, m: number | undefined): [number, number] => [toMins(at), toMins(at) + (m || 60)];
  return [
    ...day.filter((b) => b.kind === 'gym' && b.s && b.e).map((b): [number, number] => [toMins(b.s), toMins(b.e)]),
    ...(cardio?.fixed ?? []).filter((x) => !x.any && x.day === weekday && x.at).map((x) => span(x.at ?? '', x.mins)),
    ...(cardio?.extra ?? []).filter((x) => x.days.includes(weekday) && x.at).map((x) => span(x.at ?? '', x.mins)),
  ].sort((a, b) => a[0] - b[0]);
}
/**
 * Days and times: study's time on a day for `m` minutes from `at`. Clear of every workout, it stays at `at`. Otherwise
 * it goes after the workouts it runs into (after the last, when one follows another), so long as it ends by bedtime;
 * else before them, from waking; else it has no time that day (null).
 */
function studyAt(
  c: Cfg,
  at: string,
  m: number,
  weekday: number,
  day: readonly Block[],
  more: readonly Pick<Block, 'kind' | 's' | 'e'>[] = [],
): { s: string; e: string } | null {
  const busy = busyOn(c, weekday, [...day, ...more]),
    { wake, bed } = wakeBed(day),
    first = wake ? toMins(wake) : 0,
    last = bed && toMins(bed) > first ? toMins(bed) : 24 * 60 - 1,
    hits = (s: number): [number, number] | undefined => busy.find(([a, b]) => s < b && a < s + m),
    asked = toMins(at);
  // As chosen, when clear of the workouts and over by midnight (no block is cut short).
  if (!hits(asked) && asked + m <= 24 * 60 - 1) return { s: at, e: hhmmOf(asked + m) };
  let after = asked;
  for (let h = hits(after); h; h = hits(after)) after = h[1];
  if (after + m <= last) return { s: hhmmOf(after), e: hhmmOf(after + m) };
  let before = (hits(asked)?.[0] ?? asked) - m;
  for (let h = hits(before); h; h = hits(before)) before = h[0] - m;
  if (before >= first) return { s: hhmmOf(before), e: hhmmOf(before + m) };
  return null;
}
/** Set-up's own study block: a study plan's, put there by set-up. */
export const mine = (b: Block): boolean => b.kind === 'study' && b.by === 'setup' && !!b.p;
/** Each study plan's minutes on each weekday now (placing with these adds no block). */
export const minutesNow = (c: Cfg): Map<string, number[]> =>
  new Map(studyPlansOf(c.settings).map((p) => [p.id, p.target === 'daily' ? [...p.days] : []] as const));

/**
 * Each daily subject's time on each of its days, as a study block (Fable's review M6, capture 098: set-up made the
 * study plans but never put study on the week). With Just the days no time is asked, so none is made up: the block
 * holds the minutes and its plan, marked as set-up's (`by`). With Days and times (`at`) each block starts at the study
 * time, or round the workouts (studyAt). Left out, a block keeps the time it has. Only set-up's blocks follow the
 * subject's days and minutes, and go with it; every other block is left exactly as it is. A day with a study block for
 * the plan gets none; a day whose minutes are as they were (`was`) gets none either, so one deleted stays deleted.
 * Returns the week as it would be.
 */
export function placedWeek(c: Cfg, was: ReadonlyMap<string, readonly number[]>, at?: string): Record<number, Block[]> {
  const plans = studyPlansOf(c.settings),
    first = plans[0]?.id,
    next: Record<number, Block[]> = {};
  for (let day = 0; day < 7; day++) {
    const list = c.schedule[day] ?? [],
      out: Block[] = [],
      when = (b: Pick<Block, 's'> | null, m: number): { s: string; e: string } =>
        at === undefined
          ? b?.s
            ? { s: b.s, e: hhmmOf(toMins(b.s) + m) }
            : { s: '', e: '' }
          : at
            ? (studyAt(c, at, m, day, list) ?? { s: '', e: '' })
            : { s: '', e: '' };
    for (const b of list) {
      if (!mine(b)) {
        out.push(b);
        continue;
      }
      const p = plans.find((x) => x.id === b.p),
        m = p && p.target === 'daily' ? (p.days[day] ?? 0) : 0;
      // Gone, weekly now, off this day or a second one for the same plan: it goes.
      if (!p || !m || out.some((x) => mine(x) && x.p === b.p)) continue;
      const w = when(b, m);
      out.push(b.m === m && b.label === p.name && b.s === w.s && b.e === w.e ? b : { ...b, m, label: p.name, ...w });
    }
    for (const p of plans) {
      const m = p.target === 'daily' ? (p.days[day] ?? 0) : 0;
      if (!m || m === was.get(p.id)?.[day]) continue;
      if (out.some((b) => b.kind === 'study' && (b.p === p.id || (!b.p && p.id === first)))) continue;
      out.push({ id: uid(), ...when(null, m), label: p.name, kind: 'study', m, p: p.id, by: 'setup' });
    }
    next[day] = out;
  }
  return next;
}
/** The weekdays whose blocks a placing changes. */
export const changedDays = (c: Cfg, next: Record<number, Block[]>): number[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((d) => JSON.stringify(next[d] ?? []) !== JSON.stringify(c.schedule[d] ?? []));

/**
 * Set-up's study placed on a plan about to be saved, in place: from the study time chosen, nothing without one. With
 * `dated`, the move is dated from `today` with the rest of the save (a day's changes merge, the earliest "before"
 * winning), so days gone by read as before. Returns whether anything moved.
 */
export function placeStudyIn(c: Cfg, today: string, dated: boolean): boolean {
  const at = cleanSetup(c.settings.setup).studyAt;
  if (!at) return false;
  const next = placedWeek(c, minutesNow(c), at),
    days = changedDays(c, next);
  if (!days.length) return false;
  const before = dated ? clone(c) : null;
  c.schedule = { ...c.schedule, ...next };
  if (before) withHistory(before, c, today);
  return true;
}

/**
 * One date's set-up study, off that day's own workouts (re-review 2: a workout moved just this once): the times it
 * would be at that day only (Day.at), or null when the day needs no change. A block skipped that day, or given a time of
 * the person's own that day that clears the workouts, is left as it is.
 */
export function dayStudy(c: Cfg, weekday: number, day: Day): Record<string, { s: string; e: string }> | null {
  const at = cleanSetup(c.settings.setup).studyAt;
  if (!at || day.off) return null;
  const plans = studyPlansOf(c.settings),
    template = c.schedule[weekday] ?? [],
    shown = (b: Block): Block => {
      const own = day.at?.[b.id];
      return own ? { ...b, s: own.s, e: own.e } : b;
    },
    blocks = template.filter((b) => !day.skip?.[b.id]).map(shown),
    // That day's other workouts: one moved or kept there, at a time and not done.
    more = (day.extra ?? []).filter((x) => x.kind === 'gym' && !x.done && x.s && x.e),
    busy = busyOn(c, weekday, [...blocks, ...more]),
    clashes = (s: string, e: string): boolean => !!s && busy.some(([a, z]) => toMins(s) < z && a < toMins(e || s));
  const out = { ...(day.at ?? {}) };
  let moved = false;
  for (const b of template) {
    if (!mine(b) || day.skip?.[b.id]) continue;
    const own = day.at?.[b.id];
    if (own ? !clashes(own.s, own.e) : !clashes(b.s, b.e)) continue;
    const p = plans.find((x) => x.id === b.p),
      m = p && p.target === 'daily' ? (p.days[weekday] ?? 0) : 0;
    if (!m) continue;
    const w = studyAt(
      c,
      at,
      m,
      weekday,
      blocks.filter((x) => x.id !== b.id),
      more,
    ) ?? { s: '', e: '' };
    out[b.id] = w;
    moved = true;
  }
  return moved ? out : null;
}
