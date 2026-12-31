// Where set-up's study goes on each day (owner, 26 Dec: workouts and study never overlap), worked out from a plan
// alone. docs.ts save() runs it on every save of the plan made on this phone, the one point every change to the week
// goes through, so no path that moves a workout can miss it (re-review 2), and it is part of that save: dated with it,
// and put back by its Undo (a restored plan places the same way). Only set-up's own study blocks (`by`) move; a block
// the person copied, moved or edited is theirs and is left exactly as it is, and so is anything planned for one date
// only (Day.at, a workout moved just this once): the person's own choice for that day wins (re-review 3).
import { clone, uid } from '../../shared/model/dates.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { studyPlansOf } from '../../shared/model/studyplans.ts';
import { withHistory } from '../../shared/model/history.ts';
import type { Block, Cfg } from '../../shared/model/types.ts';
import { cleanSetup } from '../../shared/model/validate.ts';
import { timeOnDay, type WeekTimes } from '../../shared/model/weektimes.ts';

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
 * Study's time on a day for `m` minutes from `at`. Clear of every workout, it stays at `at`. Otherwise
 * it goes after the workouts it runs into (after the last, when one follows another), so long as it ends by bedtime;
 * else before them, from waking; else it has no time that day (null).
 */
function studyAt(
  c: Cfg,
  at: string,
  m: number,
  weekday: number,
  day: readonly Block[],
): { s: string; e: string } | null {
  const busy = busyOn(c, weekday, day),
    { wake, bed } = wakeBed(day),
    first = wake ? toMins(wake) : 0,
    last = bed && toMins(bed) > first ? toMins(bed) : 24 * 60 - 1,
    start = studySlot(toMins(at), m, first, last, (s) => busy.find(([a, b]) => s < b && a < s + m), busy.length);
  return start == null ? null : { s: hhmmOf(start), e: hhmmOf(start + m) };
}
/**
 * The start (minutes) of `m` minutes of study asked for at `asked`, given what it runs into (`hits`): as asked when
 * clear and over by midnight; else after what it runs into, ending by `last`; else before it, from `first`; else null
 * (no room that day). Each step past a workout moves it past one of at most `slots` workouts, so the search is capped
 * at that many steps each way: past the cap it is no room, and it never loops (re-review 3).
 */
export function studySlot(
  asked: number,
  m: number,
  first: number,
  last: number,
  hits: (s: number) => readonly [number, number] | undefined,
  slots: number,
): number | null {
  if (!hits(asked) && asked + m <= 24 * 60 - 1) return asked;
  const cap = slots + 1;
  let after = asked,
    n = 0;
  for (let h = hits(after); h; h = hits(after)) {
    if (++n > cap) return null;
    after = h[1];
  }
  if (after + m <= last) return after;
  let before = (hits(asked)?.[0] ?? asked) - m;
  n = 0;
  for (let h = hits(before); h; h = hits(before)) {
    if (++n > cap) return null;
    before = h[0] - m;
  }
  return before >= first ? before : null;
}
/** Set-up's own study block: a study plan's, put there by set-up. */
export const mine = (b: Block): boolean => b.kind === 'study' && b.by === 'setup' && !!b.p;
/** Each study plan's minutes on each weekday now (placing with these adds no block). */
export const minutesNow = (c: Cfg): Map<string, number[]> =>
  new Map(studyPlansOf(c.settings).map((p) => [p.id, p.target === 'daily' ? [...p.days] : []] as const));

/**
 * Each daily subject's time on each of its days, as a study block (Fable's review M6, capture 098: set-up made the
 * study plans but never put study on the week). With no study time ('' or none) none is made up: the block holds the
 * minutes and its plan, marked as set-up's (`by`). With a study time (`at`) each block starts at it, or round the
 * workouts (studyAt); with a weekend one too (31 Dec, `at.we`), Saturday's and Sunday's take it ('' none). Left out, a
 * block keeps the time it has. Only set-up's blocks follow the
 * subject's days and minutes, and go with it; every other block is left exactly as it is. A day with a study block for
 * the plan gets none, and nor does a day whose minutes are as they were (`was`), so one deleted stays deleted. With
 * `onlyNew` (Settings, re-review 4), nor does a day that had minutes at all: a block the person deleted stays deleted
 * whatever its minutes become, and only a day newly on (or a new plan) gets one. Set-up's own pages put one back when
 * that day's time changes there (onboarding review).
 * Returns the week as it would be.
 */
export function placedWeek(
  c: Cfg,
  was: ReadonlyMap<string, readonly number[]>,
  at?: WeekTimes,
  onlyNew = false,
): Record<number, Block[]> {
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
          : timeOnDay(at.wk, at.we, day)
            ? (studyAt(c, timeOnDay(at.wk, at.we, day), m, day, list) ?? { s: '', e: '' })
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
      const had = was.get(p.id)?.[day] ?? 0;
      if (!m || m === had || (onlyNew && had > 0)) continue;
      if (out.some((b) => b.kind === 'study' && (b.p === p.id || (!b.p && p.id === first)))) continue;
      out.push({ id: uid(), ...when(null, m), label: p.name, kind: 'study', m, p: p.id, by: 'setup' });
    }
    next[day] = out;
  }
  return next;
}
/** The study times chosen in set-up: the weekdays' and, when it differs, the weekends' (31 Dec); undefined with
 *  neither set (no time on any day). */
export function studyTimes(c: Cfg): WeekTimes | undefined {
  const st = cleanSetup(c.settings.setup);
  if (!st.studyAt && !st.studyAtWeekend) return undefined;
  return { wk: st.studyAt ?? '', ...(st.studyAtWeekend === undefined ? {} : { we: st.studyAtWeekend }) };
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
  const at = studyTimes(c);
  if (!at) return false;
  const next = placedWeek(c, minutesNow(c), at),
    days = changedDays(c, next);
  if (!days.length) return false;
  const before = dated ? clone(c) : null;
  c.schedule = { ...c.schedule, ...next };
  if (before) withHistory(before, c, today);
  return true;
}
