// Where set-up's study goes on each day (owner, 26 Dec: workouts and study never overlap), worked out from a plan
// alone. docs.ts save() runs it on every save of the plan made on this phone, the one point every change to the week
// goes through, so no path that moves a workout can miss it (re-review 2), and it is part of that save: dated with it,
// and put back by its Undo (a restored plan places the same way). Only set-up's own study blocks (`by`) move; a block
// the person copied, moved or edited is theirs and is left exactly as it is, and so is anything planned for one date
// only (Day.at, a workout moved just this once): the person's own choice for that day wins (re-review 3).
import { clone, uid } from '../../shared/model/dates.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { placedMins, studyPlansOf } from '../../shared/model/studyplans.ts';
import { withHistory } from '../../shared/model/history.ts';
import type { Block, Cfg } from '../../shared/model/types.ts';
import { cleanSetup } from '../../shared/model/validate.ts';
import { timeOnDay, type WeekTimes } from '../../shared/model/weektimes.ts';
import { workBusy } from '../../shared/model/shiftfit.ts';
import { readWork } from '../../shared/model/work.ts';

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
/**
 * What keeps a weekday busy for study, as [start, end] minutes in order (final walk N1: two subjects both at 16:00,
 * running into the 18:00 workout): anything timed on it (a block with a start and an end, free time and set-up's own
 * study aside: the workouts, Work, a class, study the person placed), the timed set sessions (a fixed session on that
 * day, or a walk or an Other with that day; an hour when no length is given), and the work hours of a week that is the
 * same every week, with the travel either side (shiftfit.ts workBusy; a rota's or a changing week's are fitted on the
 * day, dated.ts clearOfShift). Set-up's own study is added as each subject is placed (placedWeek).
 */
function busyOn(c: Cfg, weekday: number, day: readonly Block[]): [number, number][] {
  const cardio = exerciseOf(c).plan?.cardio,
    span = (at: string, m: number | undefined): [number, number] => [toMins(at), toMins(at) + (m || 60)],
    work = readWork(c.settings.work),
    same = !!work && (work.mode ?? 'same') === 'same',
    shifts = same && work ? workBusy(work.week[weekday] ?? null, work.week[(weekday + 6) % 7] ?? null) : [];
  return [
    ...day
      .filter((b) => !mine(b) && b.kind !== 'free' && b.s && b.e && toMins(b.e) > toMins(b.s))
      .map((b): [number, number] => [toMins(b.s), toMins(b.e)]),
    ...(cardio?.fixed ?? []).filter((x) => !x.any && x.day === weekday && x.at).map((x) => span(x.at ?? '', x.mins)),
    ...(cardio?.extra ?? []).filter((x) => x.days.includes(weekday) && x.at).map((x) => span(x.at ?? '', x.mins)),
    ...shifts.map((x): [number, number] => [x.s, x.e]),
  ].sort((a, b) => a[0] - b[0]);
}
/**
 * Study's time on a day for `m` minutes from `at`, clear of `busy` (studySlot): as asked when clear; else after what
 * it runs into, so long as it ends by bedtime; else before it, from waking; else it has no time that day (null).
 */
function studyAt(
  at: string,
  m: number,
  day: readonly Block[],
  busy: readonly [number, number][],
): { s: string; e: string } | null {
  const { wake, bed } = wakeBed(day),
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
 * Each subject's time on each of its days, as a study block (Fable's review M6, capture 098: set-up made the study
 * plans but never put study on the week). With no study time ('' or none) none is made up: the block holds the minutes
 * and its plan, marked as set-up's (`by`). With a study time (`at`) the subjects go one after another, in the plans'
 * order (final walk N1): the first at the study time, or round what keeps the day busy (busyOn, studyAt), each next one
 * round that and the ones placed before it, so no two overlap. One with no room that day keeps no time ('' none): the
 * day's plan leaves it off (dated.ts blocksFor), so it is not planned, and Your first week says so (flow.ts
 * studyNoRoom). With a weekend time too (31 Dec, `at.we`), Saturday's and Sunday's take it ('' none). Left out, a
 * block keeps the time it has. Only set-up's blocks follow the subject's days and minutes, and go with it; every other
 * block is left exactly as it is. A day with a study block for the plan gets none, and nor does a day whose minutes are
 * as they were (`was`), so one deleted stays deleted. With `onlyNew` (Settings, re-review 4), nor does a day that had
 * minutes at all: a block the person deleted stays deleted whatever its minutes become, and only a day newly on (or a
 * new plan) gets one. Set-up's own pages put one back when that day's time changes there (onboarding review).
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
      asked = at === undefined ? '' : timeOnDay(at.wk, at.we, day),
      busy = asked ? busyOn(c, day, list) : [],
      when = (b: Pick<Block, 's'> | null, m: number): { s: string; e: string; noRoom?: true } => {
        if (at === undefined) return b?.s ? { s: b.s, e: hhmmOf(toMins(b.s) + m) } : { s: '', e: '' };
        const w = asked ? studyAt(asked, m, list, busy) : null;
        // A time asked and no room for it that day: marked so, as placed (review of 0f6f5f80).
        if (!w) return asked ? { s: '', e: '', noRoom: true } : { s: '', e: '' };
        // Taken now: the next subject goes round it.
        busy.push([toMins(w.s), toMins(w.s) + m]);
        busy.sort((x, y) => x[0] - y[0]);
        return w;
      },
      // Each plan's own block this day (the first, when there are two), and what it becomes.
      own = new Map<string, Block>(),
      placed = new Map<string, Block>(),
      added: Block[] = [];
    for (const b of list) {
      const p = mine(b) ? plans.find((x) => x.id === b.p) : undefined;
      // Gone, weekly now, off this day or a second one for the same plan: it goes.
      if (p && placedMins(p, day) && !own.has(p.id)) own.set(p.id, b);
    }
    for (const p of plans) {
      const m = placedMins(p, day),
        b = own.get(p.id);
      if (b) {
        const w = when(b, m),
          { noRoom: _n, ...was } = b;
        placed.set(
          b.id,
          b.m === m && b.label === p.name && b.s === w.s && b.e === w.e && !!b.noRoom === !!w.noRoom
            ? b
            : { ...was, m, label: p.name, ...w },
        );
        continue;
      }
      const had = was.get(p.id)?.[day] ?? 0;
      if (!m || m === had || (onlyNew && had > 0)) continue;
      if (list.some((x) => !mine(x) && x.kind === 'study' && (x.p === p.id || (!x.p && p.id === first)))) continue;
      added.push({ id: uid(), ...when(null, m), label: p.name, kind: 'study', m, p: p.id, by: 'setup' });
    }
    next[day] = [...list.flatMap((b) => (!mine(b) ? [b] : ((placed.get(b.id) ?? []) as Block[]))), ...added];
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
