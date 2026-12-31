// Phase I, "Plan your week": the weekday templates (cfg.schedule), adding a workout day, and moving a workout just
// this week or every week. Pure: every function takes the plan and a way to read days and returns new copies with an
// Undo patch (see planchange.ts). A move just this week has the same stored shape as a study block's (moves.ts
// moveStudyWeek: Day.skip on the old day, an Extra with `from` and `src` on the new one).
//
// Every change to the plan is dated (history.ts): it applies from `today`, and past days keep the plan they had. A
// week is put together from three sources (the template in effect each day, skips, and copies), so every change that
// alters a template finishes with reconcile(), which makes today and the six days after it agree with the new plan:
// one workout a day at most, each planned workout once (or skipped by the person), and anything done or started
// left where it is. test/data/model.test.ts checks those rules over random sequences of changes.
import { addD, DN, dayFull, dow, mins, pad, uid, wkStart } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { gymTimeFor, retimed } from '../../shared/model/gymdays.ts';
import { cleanDate, cleanId, cleanTime } from '../../shared/model/validate.ts';
import type { Block, Cfg, Day, Extra, Kind, Track } from '../../shared/model/types.ts';
import { datesFrom, targetsOn, templateOn } from './history.ts';
import { hiddenKind } from './plan.ts';
import { type DayOf, type Done, draft, type Refused, refused } from './planchange.ts';

export { templateOn } from './history.ts';
/** The weekdays as the planner lists them: Monday first (weekday numbers are 0 = Sunday, as everywhere). */
export const WEEK_ORDER: readonly number[] = [1, 2, 3, 4, 5, 6, 0];
/** The most blocks one weekday holds (validate.ts keeps 60) and things one day holds under "added for today". */
const MAX_BLOCKS = 60,
  MAX_EXTRA = 30,
  MAX_TARGET = 14,
  DAY_MIN = 24 * 60;
/** The label of a gym block that leaves the workout to the rotation on the day. */
export const ROTATION_LABEL = 'Gym session';

export interface Options {
  /** Makes ids for new blocks and extras. The app's uid() by default; tests pass a counter. */
  newId?: () => string;
}
/** A change to the weekly plan: the real today (it applies from then) and the days, to keep the next week right. */
export interface PlanOptions extends Options {
  today: string;
  dayOf: DayOf;
}
/** Minutes from s to e, running past midnight when e is before s ("23:30"–"00:30" is 60). The app's own mins() and
 *  blockMinutes() give 0 for a block past midnight; every length Phase I works out uses this instead. */
export function spanMins(s: string, e: string): number {
  if (!s || !e) return 0;
  return mins(s, e) || (e < s ? DAY_MIN - mins(e, s) : 0);
}
/** A block's length: its times (past midnight too), else its minutes. */
const blockLen = (b: { s: string; e: string; m?: number }): number => spanMins(b.s, b.e) || b.m || 0;
/** Sets a gym or study block's `m` from its times: only past midnight, where the app's own minutes come out as 0. */
function fitM(b: Block): void {
  if (b.s && b.e && !mins(b.s, b.e)) b.m = spanMins(b.s, b.e);
  else if (b.s && b.e) delete b.m;
}
const isWeekday = (w: number): boolean => Number.isInteger(w) && w >= 0 && w <= 6;
const sortByTime = (bs: readonly Block[]): Block[] => [...bs].sort((p, q) => (p.s || 'zz').localeCompare(q.s || 'zz'));
const gymIn = (list: readonly Block[]): Block | null => list.find((b) => b.kind === 'gym') ?? null;
const gymOn = (cfg: Cfg, at: string | number): Block | null => gymIn(templateOn(cfg, at));
const toMin = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const fromMin = (m: number): string => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const dayName = (d: string): string => dayFull(dow(d));
/** A new id not already used in `taken`. */
function freshId(taken: Set<string>, newId: () => string): string {
  let id = newId();
  while (taken.has(id)) id = newId();
  taken.add(id);
  return id;
}
/** Checks a start and an optional end typed in. An end before the start runs past midnight, as the app already
 *  allows (Today and the week grid draw it to the end of the day); an end equal to the start is refused. */
function checkTimes(s: string, e: string): { s: string; e: string } | string {
  const cs = s ? cleanTime(s) : '',
    ce = e ? cleanTime(e) : '';
  if ((s && !cs) || (e && !ce)) return 'Use a time like 18:30';
  if (cs && ce && cs === ce) return 'End at a different time from the start';
  return { s: cs, e: ce };
}

/* ----- what is on a day ----- */
/** A skip the plan made, not the person (r4a #10, r4b #2): 'next', a new workout that starts next week because the day
 *  already has one; 'aside', a rest day's own workout set aside because another was moved onto that day. Neither offers
 *  Undo (skipNote), and unmove() refuses them. validate.ts must keep the `plan` field (one of the two words). */
export type PlanSkip = { to: string; plan?: 'next' | 'aside' };
const planSkip = (why: 'next' | 'aside'): { to: string } => ({ to: '', plan: why }) as PlanSkip;
const planWhy = (day: Day, id: string): 'next' | 'aside' | null =>
  (day.skip?.[id] as PlanSkip | undefined)?.plan ?? null;
/** Whether a day's skip of a block was made by the plan. */
export const planMade = (day: Day, id: string): boolean => !!planWhy(day, id);
/**
 * What a skipped weekly workout's row says on a day, and whether it offers Undo. Null when the block isn't skipped. A
 * workout that starts next week says so with no Undo; a rest day's workout set aside for one moved there isn't shown
 * (the moved one is the day's workout); one the person moved or skipped offers Undo exactly when unmove() would put it
 * back (r6 #5: given the plan and the days, Undo is a dry run of unmove; without them, only "its own day `d` has passed"
 * is known, r5a #4).
 */
export function skipNote(
  day: Day,
  id: string,
  when?: { d: string; today: string; cfg?: Cfg; dayOf?: DayOf },
): { text: string; undo: boolean; show: boolean } | null {
  const sk = day.skip?.[id];
  if (!sk) return null;
  const why = planWhy(day, id);
  if (why === 'next') return { text: 'Starts next week', undo: false, show: true };
  if (why === 'aside') return { text: '', undo: false, show: false };
  const undo = !when
    ? true
    : when.cfg && when.dayOf
      ? unmove(when.cfg, when.dayOf, { day: when.d, id, today: when.today }).ok
      : when.d >= when.today;
  return { text: sk.to ? `Moved to ${dayName(sk.to)}` : 'Skipped', undo, show: true };
}
/** Why the workout on a day can't move: done, or started (a set with reps logged). */
export function settled(day: Day): 'done' | 'started' | null {
  const g = day.gym;
  if (!g || g.choice === 'none') return null;
  if (g.done) return 'done';
  return Object.values(g.sets ?? {}).some((a) => a.some((s) => (s?.r ?? 0) > 0)) ? 'started' : null;
}
/** A workout on a day: its weekly gym block (in the plan in effect that day), or a gym extra (moved there, or added
 *  for the day). */
export type Item = { k: 'block'; b: Block } | { k: 'extra'; x: Extra };
const itemId = (i: Item): string => (i.k === 'block' ? i.b.id : i.x.id);
const itemLabel = (i: Item): string => (i.k === 'block' ? i.b.label : i.x.label);
/** The workouts on a day: its weekly gym block unless skipped or moved off, and its gym extras. A block on a day where
 *  "Not training today" was chosen is still there (settled as a rest day). */
export function workoutsOn(cfg: Cfg, day: Day, d: string): Item[] {
  const out: Item[] = [],
    b = gymOn(cfg, d);
  if (b && !day.skip?.[b.id]) out.push({ k: 'block', b });
  for (const x of day.extra ?? []) if (x.kind === 'gym') out.push({ k: 'extra', x });
  return out;
}
/** A workout in the way on a day, other than `except` (by id): one of its workouts, or one done or started there with
 *  nothing planned. Where "Not training today" was chosen, the day's own weekly block doesn't count: a move sets it
 *  aside. */
function workoutThere(
  cfg: Cfg,
  day: Day,
  d: string,
  except = '',
): { found: Item | null; id: string; label: string } | null {
  const rest = day.gym?.choice === 'none',
    items = workoutsOn(cfg, day, d).filter((i) => itemId(i) !== except && !(rest && i.k === 'block'));
  const first = items[0];
  if (first) return { found: first, id: itemId(first), label: itemLabel(first) };
  if (settled(day) && !workoutsOn(cfg, day, d).length)
    return { found: null, id: '', label: 'a workout already logged' };
  return null;
}

/* ----- the planner page ----- */
/** How the gym days sit against the workouts and classes a week (as weekStats shares them out). `spare` is gym days
 *  that neither target uses; `short` is how many more gym days the targets need. */
export interface TargetCheck {
  gymDays: number;
  lifts: number;
  classes: number;
  spare: number;
  short: number;
}
/** Weekdays with a gym block: the most workouts and classes an ordinary week has room for (plan.ts `avail`). */
export const gymDays = (cfg: Cfg): number => [0, 1, 2, 3, 4, 5, 6].filter((w) => gymOn(cfg, w)).length;
export function targetCheck(cfg: Cfg): TargetCheck {
  const g = gymDays(cfg),
    { lifts, pilates } = cfg.settings,
    want = lifts + pilates;
  return { gymDays: g, lifts, classes: pilates, spare: Math.max(0, g - want), short: Math.max(0, want - g) };
}
export interface WeekRow {
  weekday: number;
  /** "Monday", "Mon". */
  name: string;
  short: string;
  /** The weekday's blocks in time order (untimed last), as the schedule editor lists them. */
  blocks: Block[];
  /** The weekday's gym block, if it has one. */
  workout: Block | null;
  /** Planned study on the weekday, in minutes. */
  studyMins: number;
  /** Ids of blocks from an area that is switched off: kept in the plan, not shown on the day. */
  hidden: string[];
}
/** The "Your week" planner: seven weekday rows, Monday first, and the gym days against the targets. It shows the plan
 *  as it is now (from today on). */
export function weekRows(cfg: Cfg): { rows: WeekRow[]; check: TargetCheck } {
  const t: Track = cfg.settings.track;
  const rows = WEEK_ORDER.map((w): WeekRow => {
    const blocks = sortByTime(templateOn(cfg, w));
    return {
      weekday: w,
      name: dayFull(w),
      short: DN[w] ?? '',
      blocks,
      workout: gymIn(blocks),
      studyMins: blocks.filter((b) => b.kind === 'study').reduce((a, b) => a + blockLen(b), 0),
      hidden: blocks.filter((b) => hiddenKind(b.kind, t)).map((b) => b.id),
    };
  });
  return { rows, check: targetCheck(cfg) };
}

/* ----- keeping the next seven days right ----- */
type Draft = ReturnType<typeof draft>;
/** What reconcile did: days where a workout done or started was kept as a one-off because the plan no longer has it,
 *  and days where a new workout waits until the next week because the day already has one. */
export interface WindowNote {
  kept: string[];
  deferred: string[];
}
/**
 * After the weekly plan changed (from today), make today and the next six days agree with it. For each day whose
 * planned workout changed:
 * - the old one going: done or started on the day, it stays as a one-off ("kept"); moved elsewhere just this week and
 *   not started there, the copy and the note of the move go (started or done, the copy stays as it is); skipped, the
 *   skip goes;
 * - the new one coming: if the day already has a workout (a one-off moved there, or one logged with nothing planned),
 *   the new one is set aside on that day and starts the week after ("deferred").
 * Days it reaches but doesn't change are guarded, so an Undo after they change is refused.
 */
function reconcile(dr: Draft, before: Cfg, today: string, newId: () => string): WindowNote {
  const note: WindowNote = { kept: [], deferred: [] },
    reached: string[] = [];
  for (const d of datesFrom(today, addD(today, 6))) {
    const oldB = gymOn(before, d),
      newB = gymOn(dr.cfg, d);
    if (JSON.stringify(templateOn(before, d)) !== JSON.stringify(templateOn(dr.cfg, d))) reached.push(d);
    if (oldB?.id === newB?.id) continue;
    if (oldB) {
      const day = dr.peek(d),
        sk = day.skip?.[oldB.id];
      if (!sk) {
        if (settled(day)) {
          const r = dr.day(d),
            ids = new Set([...(r.extra ?? []).map((x) => x.id), ...templateOn(dr.cfg, d).map((b) => b.id)]);
          (r.extra ??= []).push({
            id: freshId(ids, newId),
            label: oldB.label,
            kind: 'gym',
            mins: blockLen(oldB),
            s: oldB.s,
            e: oldB.e,
            ...(settled(day) === 'done' ? { done: true } : {}),
          });
          note.kept.push(d);
        }
      } else {
        const there = sk.to ? dr.peek(sk.to) : null,
          x = there ? (there.extra ?? []).find((y) => y.src === oldB.id && y.from === d) : undefined;
        // Done or started where it went, or moved to a day already gone (r6 #1: that day is past and stays as it was):
        // the move stays as it was. Otherwise the copy and the note of it go.
        if (!(x && there && (settled(there) || (sk.to && sk.to < today)))) {
          if (x && sk.to) {
            const t = dr.day(sk.to);
            t.extra = (t.extra ?? []).filter((y) => y.id !== x.id);
          }
          const r = dr.day(d);
          if (r.skip) delete r.skip[oldB.id];
        }
      }
    }
    if (newB) {
      const day = dr.peek(d),
        others = (day.extra ?? []).filter((x) => x.kind === 'gym');
      if (others.length || (settled(day) && !(oldB && !day.skip?.[oldB.id]))) {
        const r = dr.day(d);
        (r.skip ??= {})[newB.id] = planSkip('next');
        note.deferred.push(d);
      }
    }
  }
  dr.guard(reached);
  return note;
}

/* ----- editing a weekday ----- */
/** What changed on one weekday. `changed` is a block that stayed (same id) but whose time, name or kind is new. */
export interface DayChange {
  weekday: number;
  kept: Block[];
  changed: { block: Block; was: Block }[];
  added: Block[];
  removed: Block[];
  unchanged: boolean;
}
/** The gym days against the targets before and after a change, so the planner can update its note. */
export interface CheckChange {
  before: TargetCheck;
  after: TargetCheck;
}
const sameBlock = (a: Block, b: Block): boolean =>
  a.label === b.label && a.kind === b.kind && a.s === b.s && a.e === b.e && a.m === b.m && a.txt === b.txt;
function changeOn(weekday: number, before: readonly Block[], after: readonly Block[]): DayChange {
  const out: DayChange = { weekday, kept: [], changed: [], added: [], removed: [], unchanged: false };
  for (const b of after) {
    const was = before.find((x) => x.id === b.id);
    if (!was) out.added.push(b);
    else if (sameBlock(was, b)) out.kept.push(b);
    else out.changed.push({ block: b, was });
  }
  out.removed = before.filter((x) => !after.some((b) => b.id === x.id));
  out.unchanged = !out.added.length && !out.removed.length && !out.changed.length;
  return out;
}

export type CopyRefusal = 'bad-day' | 'no-days';
/**
 * Copies one weekday's plan to other weekdays (the planner's "Copy to other days…"), from today on. Each chosen day
 * ends up with the same blocks as `from`, in the same order. A block already on the day with the same name and kind
 * keeps its id, so ticks still match it; its time follows `from` and it is listed as `changed`.
 */
export function copyWeekday(
  cfg: Cfg,
  from: number,
  to: readonly number[],
  opts: PlanOptions,
): (Done & { changes: DayChange[]; check: CheckChange; window: WindowNote }) | Refused<CopyRefusal> {
  if (!isWeekday(from) || !to.every(isWeekday)) return refused('bad-day', 'Pick days of the week');
  const targets = [...new Set(to)].filter((w) => w !== from);
  if (!targets.length) return refused('no-days', 'Pick at least one other day');
  const newId = opts.newId ?? uid,
    src = templateOn(cfg, from),
    dr = draft(cfg, opts.dayOf, opts.today),
    changes: DayChange[] = [];
  for (const w of targets) {
    const before = templateOn(cfg, w),
      free = [...before],
      taken = new Set<string>();
    const after = src.map((b): Block => {
      const i = free.findIndex((x) => x.kind === b.kind && x.label === b.label);
      const match = i >= 0 ? free.splice(i, 1)[0] : undefined;
      // A copy is the person's own (re-review M1): set-up never moves or removes it. It is a new to-do, out of any
      // group (batch O6), unless it is the block already there, which keeps its own.
      const { id: _, by: _by, g: _g, ...rest } = b,
        kept = match && !taken.has(match.id) ? match : undefined;
      return { ...rest, id: kept?.id ?? '', ...(kept?.g ? { g: kept.g } : {}) };
    });
    for (const b of after) if (b.id) taken.add(b.id);
    for (const b of after) if (!b.id) b.id = freshId(taken, newId);
    const list = dr.schedule(w);
    list.splice(0, list.length, ...after);
    changes.push(changeOn(w, before, after));
  }
  const window = reconcile(dr, cfg, opts.today, newId);
  return dr.done({ changes, check: { before: targetCheck(cfg), after: targetCheck(dr.cfg) }, window });
}

/** A block as the weekday editor sends it: an `id` for one already on the day, none for a new one. */
export interface BlockInput {
  id?: string;
  label: string;
  s: string;
  e: string;
  kind: Kind;
  m?: number;
  txt?: string;
  /** A study block's plan, kept as it was. */
  p?: string;
  /** Set-up's own block, kept as it was (an edited or moved block is sent without it: the person's own). */
  by?: 'setup';
  /** The group of a to-do added to several weekdays at once (batch O6), kept as it was. */
  g?: string;
}
export type SetRefusal = 'bad-day' | 'no-name' | 'bad-time' | 'study-needs-time' | 'two-workouts' | 'too-many';
/** Checks one block from the editor. Returns the clean block, or why not. */
function checkBlock(x: BlockInput): Omit<Block, 'id'> | { why: SetRefusal; problem: string } {
  const label = x.label.trim().slice(0, 80);
  if (!label) return { why: 'no-name', problem: 'Give it a name' };
  const t = checkTimes(x.s, x.e);
  if (typeof t === 'string') return { why: 'bad-time', problem: t };
  const { s, e } = t;
  const m = x.m != null && Number.isFinite(x.m) ? Math.round(Math.min(1440, Math.max(0, x.m))) : 0;
  if (x.kind === 'study' && !spanMins(s, e) && !m)
    return { why: 'study-needs-time', problem: 'Add times or minutes so the study hours count' };
  const b: Omit<Block, 'id'> = { label, s, e, kind: x.kind };
  // The app counts a block's minutes from its times, or else `m`. Past midnight its times give 0, so study and gym
  // blocks keep their length in `m` too (the only kinds whose minutes count).
  const counted = x.kind === 'study' || x.kind === 'gym',
    len = mins(s, e) ? 0 : (counted && spanMins(s, e)) || m;
  if (len) b.m = len;
  const txt = x.txt?.trim().slice(0, 20);
  if (txt) b.txt = txt;
  if (x.kind === 'study' && x.p) {
    b.p = x.p;
    if (x.by === 'setup') b.by = 'setup';
  }
  const g = cleanId(x.g);
  if (g) b.g = g;
  // A workout set-up wrote keeps its mark through any save of its day (F3 re-check: deleting or adding another block
  // dropped it, so weight training taken off left the workout behind).
  if (x.kind === 'gym' && x.by === 'setup') b.by = 'setup';
  return b;
}
/**
 * Sets a weekday's default plan from today on: replaces its blocks with the ones given (the weekday editor's Save, as
 * one change with one Undo). A block keeps the id it came with when that id is valid and not already used; otherwise
 * it gets a new one. One workout a day at most, because a day logs one gym session (Day.gym). `at` on a refusal is the
 * position of the block at fault.
 */
export function setWeekday(
  cfg: Cfg,
  weekday: number,
  blocks: readonly BlockInput[],
  opts: PlanOptions,
): (Done & { change: DayChange; check: CheckChange; window: WindowNote }) | (Refused<SetRefusal> & { at?: number }) {
  const r = setWeekdays(cfg, [{ weekday, blocks }], opts);
  if (!r.ok) return r;
  const { changes, ...rest } = r;
  return { ...rest, change: changes[0] as DayChange };
}
/**
 * Sets several weekdays' plans from today on, as one change with one Undo (setWeekday's rules for each day): a to-do
 * added to several weekdays at once, or taken off all of them (batch O6). Refused as a whole when any day is.
 */
export function setWeekdays(
  cfg: Cfg,
  days: readonly { weekday: number; blocks: readonly BlockInput[] }[],
  opts: PlanOptions,
): (Done & { changes: DayChange[]; check: CheckChange; window: WindowNote }) | (Refused<SetRefusal> & { at?: number }) {
  if (
    !days.length ||
    !days.every((x) => isWeekday(x.weekday)) ||
    new Set(days.map((x) => x.weekday)).size < days.length
  )
    return refused('bad-day', 'Pick a day of the week');
  const newId = opts.newId ?? uid,
    dr = draft(cfg, opts.dayOf, opts.today),
    changes: DayChange[] = [];
  for (const { weekday, blocks } of days) {
    if (blocks.length > MAX_BLOCKS) return refused('too-many', `A day can hold up to ${MAX_BLOCKS} blocks`);
    if (blocks.filter((b) => b.kind === 'gym').length > 1)
      return refused('two-workouts', 'A day can have one workout. Move the other to another day.');
    const checked: Omit<Block, 'id'>[] = [];
    for (const [i, x] of blocks.entries()) {
      const b = checkBlock(x);
      if ('why' in b) return { ...refused(b.why, b.problem), at: i };
      checked.push(b);
    }
    // Ids given first, each once and only if valid; then new ids for the rest, never one already used.
    const ids = blocks.map((x) => (x.id && cleanId(x.id) ? x.id : '')),
      taken = new Set<string>();
    for (const [i, id] of ids.entries()) {
      if (id && !taken.has(id)) taken.add(id);
      else ids[i] = '';
    }
    const out = checked.map((b, i): Block => ({ id: ids[i] || freshId(taken, newId), ...b })),
      list = dr.schedule(weekday);
    list.splice(0, list.length, ...out);
    changes.push(changeOn(weekday, templateOn(cfg, weekday), out));
  }
  const window = reconcile(dr, cfg, opts.today, newId);
  return dr.done({ changes, check: { before: targetCheck(cfg), after: targetCheck(dr.cfg) }, window });
}

/** The name a workout's block gets: the workout's name, or the class's ("Barre class"). */
function workoutLabel(cfg: Cfg, key: string): string | null {
  if (key === CLASS_ID) {
    const n = cfg.settings.className;
    return n && n !== 'Class' ? `${n} class` : 'Class';
  }
  return cfg.workouts[key]?.name ?? null;
}
/** Which workout a gym block names, when its label is a workout's name (as addWorkoutDay writes it when one is
 *  chosen). Null for the plain "Gym session": the rotation decides on the day. */
export function workoutOfBlock(cfg: Cfg, b: Block): string | null {
  if (b.kind !== 'gym' || b.label === ROTATION_LABEL) return null;
  if (b.label === workoutLabel(cfg, CLASS_ID)) return CLASS_ID;
  return Object.keys(cfg.workouts).find((k) => cfg.workouts[k]?.name === b.label) ?? null;
}
/** The usual length of a gym session in this plan: the average of its gym blocks, or an hour (plan.ts sessionMinutes,
 *  without the store). */
function usualSession(cfg: Cfg): number {
  const ms = [0, 1, 2, 3, 4, 5, 6]
    .flatMap((w) => templateOn(cfg, w))
    .filter((b) => b.kind === 'gym')
    .map(blockLen)
    .filter((m) => m > 0);
  return ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 60;
}
/** A block's span in minutes from midnight. No end counts as half an hour, as on Today; an end before the start runs
 *  to midnight. */
function spanOf(s: string, e: string): [number, number] {
  const a = toMin(s);
  return [a, !e ? a + 30 : e > s ? toMin(e) : DAY_MIN];
}
/** Blocks in a list whose times overlap s–e. */
function overlapsIn(list: readonly Block[], s: string, e: string, not = ''): Block[] {
  const [a, z] = spanOf(s, e);
  return sortByTime(
    list.filter((b) => {
      if (b.id === not || !b.s) return false;
      const [bs, be] = spanOf(b.s, b.e);
      return bs < z && a < be;
    }),
  );
}

export interface AddWorkoutDay {
  weekday: number;
  /** Start time, "HH:MM"; '' with `untimed`. */
  s: string;
  /** No start time (any time that day): only the workout's length in minutes. */
  untimed?: boolean;
  /** End time. By default the workout's length (or the plan's usual session); past midnight if it runs over. */
  e?: string;
  /** Left out: "Next in rotation", a block called "Gym session" whose workout is picked on the day. Opt in to a
   *  particular one with a key of cfg.workouts, or the class (CLASS_ID). */
  workout?: string;
}
/** The weekly target the new day affects. `suggested` is set only when the week had no spare gym day before, so the
 *  new day is the only room for another session; `choices` then lists "Keep N" (the default) and "Raise to N+1". */
export interface TargetSuggestion {
  key: 'lifts' | 'pilates';
  gymDaysBefore: number;
  gymDaysAfter: number;
  now: number;
  suggested: number | null;
  choices: { n: number; label: string }[] | null;
}
export type AddRefusal = 'bad-day' | 'bad-time' | 'no-workout' | 'has-workout' | 'day-full';
/**
 * Adds a workout day to the weekly plan from today on: a gym block on the weekday. Refuses a weekday that already has
 * one (a day logs one session). Says what it overlaps, and whether the workouts (or classes) a week could go up (see
 * TargetSuggestion). It never applies that; use setWeeklyTarget, and combine() for one Undo.
 */
export function addWorkoutDay(
  cfg: Cfg,
  o: AddWorkoutDay,
  opts: PlanOptions,
):
  | (Done & { block: Block; overlaps: Block[]; target: TargetSuggestion; window: WindowNote })
  | (Refused<AddRefusal> & { clash?: Block }) {
  if (!isWeekday(o.weekday)) return refused('bad-day', 'Pick a day of the week');
  const s = o.untimed ? '' : cleanTime(o.s);
  if (!s && !o.untimed) return refused('bad-time', 'Pick a start time');
  const label = o.workout == null ? ROTATION_LABEL : workoutLabel(cfg, o.workout);
  if (!label) return refused('no-workout', 'That workout is no longer in your plan');
  const clash = gymOn(cfg, o.weekday);
  if (clash) return { ...refused('has-workout', `${dayFull(o.weekday)} already has a workout.`), clash };
  const list = templateOn(cfg, o.weekday);
  if (list.length >= MAX_BLOCKS) return refused('day-full', `A day can hold up to ${MAX_BLOCKS} blocks`);
  let e: string;
  const len = (o.workout && o.workout !== CLASS_ID ? cfg.workouts[o.workout]?.mins : 0) || usualSession(cfg);
  if (!s) e = '';
  else if (o.e) {
    const t = checkTimes(s, o.e);
    if (typeof t === 'string') return refused('bad-time', t);
    e = t.e;
  } else e = fromMin((toMin(s) + len) % DAY_MIN);
  const newId = opts.newId ?? uid,
    dr = draft(cfg, opts.dayOf, opts.today),
    block: Block = {
      id: freshId(new Set(list.map((b) => b.id)), newId),
      label,
      s,
      e,
      kind: 'gym',
      ...(s ? {} : { m: len }),
    };
  // Past midnight the app's own minutes come out as 0: keep the length in `m`, which it falls back to.
  if (s) fitM(block);
  dr.schedule(o.weekday).push(block);
  const window = reconcile(dr, cfg, opts.today, newId);
  const key = o.workout === CLASS_ID ? 'pilates' : 'lifts',
    before = gymDays(cfg),
    { lifts, pilates } = cfg.settings,
    now = cfg.settings[key],
    // Only when no gym day was spare before: then the new day is the room for one more.
    suggested = before === lifts + pilates && now < MAX_TARGET ? now + 1 : null;
  return dr.done({
    block,
    overlaps: s ? overlapsIn(list, s, e) : [],
    window,
    target: {
      key,
      gymDaysBefore: before,
      gymDaysAfter: before + 1,
      now,
      suggested,
      choices:
        suggested == null
          ? null
          : [
              { n: now, label: `Keep ${now}` },
              { n: suggested, label: `Raise to ${suggested}` },
            ],
    },
  });
}
/** Sets the workouts a week ("lifts") or classes a week ("pilates") from today on: a whole number from 0 to 14. Weeks
 *  already over keep the target they had. */
export function setWeeklyTarget(
  cfg: Cfg,
  key: 'lifts' | 'pilates',
  n: number,
  opts: { today: string },
): (Done & { was: number; now: number; fromNextWeek: boolean }) | Refused<'bad-number'> {
  if (!Number.isFinite(n) || n < 0 || n > MAX_TARGET)
    return refused('bad-number', `Enter a number from 0 to ${MAX_TARGET}`);
  const dr = draft(cfg, () => undefined, opts.today),
    now = Math.round(n);
  dr.target(key, now);
  const r = dr.done({ was: cfg.settings[key], now });
  // This week counts the lowest target on any of its days (dated.ts weekPlan), so a raise counts from next week:
  // the toast says "From next week: 4 a week." (r5a #7).
  const ws = wkStart(opts.today),
    low = Math.min(...Array.from({ length: 7 }, (_, i) => targetsOn(r.cfg, addD(ws, i))[key]));
  return { ...r, fromNextWeek: low < now };
}

/* ----- moving a workout ----- */
export interface MoveWorkout {
  /** The day the workout is on now, and its id there (a weekly gym block, or a gym extra on that day). */
  from: string;
  id: string;
  /** The day picked. "Every week" moves the block to that day's weekday. */
  to: string;
  mode: 'week' | 'every';
  /** The real today: a workout can't be moved to a day before it, and "every week" applies from it. */
  today: string;
  /** The time now ("HH:MM"). Moving to today without new times, a workout whose start has passed goes in untimed. */
  now?: string;
  /** When the new day already has a workout, swap the two (in "every week", their weekdays). */
  swap?: boolean;
  /** New times on the new day. */
  at?: { s: string; e: string };
  /** Every week only: when this week's workout would be lost (thisWeek.lost), keep it on its own day this week as a
   *  one-off. The UI's "Keep this week's on <day>": call again with this set. */
  keepThisWeek?: boolean;
}
export type MoveRefusal =
  | 'bad-date'
  | 'not-found'
  | 'not-a-workout'
  | 'not-in-template'
  | 'same-day'
  | 'past'
  | 'too-far'
  | 'other-week'
  | 'day-off'
  | 'has-workout'
  | 'done'
  | 'started'
  | 'day-full'
  | 'bad-time';
/** What an every-week move does. `date` is where the workout now lands first (the picked day, today to six days on),
 *  and `off` says if that is a day off. `weekDate` is the new weekday's date in the moved workout's own week (its own
 *  day's week, even when it was moved into the next week just this once), and `past` says whether that has gone. `lost`: that week's workout was still to come but its new day has gone, so the week
 *  would lose it (offer "Keep this week's on <day>": call again with keepThisWeek). `kept`: it was kept as a one-off.
 *  `doubled`: that week's was already done or started and the new day is still to come, so the week would show it
 *  twice (offer "Skip it this week": the app's skipToday(date, id)). `otherLost`: in a swap, the same for the other
 *  workout. */
export interface ThisWeek {
  date: string;
  weekDate: string;
  past: boolean;
  off: boolean;
  lost: boolean;
  kept: boolean;
  doubled: boolean;
  otherLost: boolean;
}
export type MoveResult =
  | (Done & {
      kind: 'moved' | 'back';
      swapped: boolean;
      from: string;
      to: string;
      label: string;
      /** The new day is in a different week from where it was ("This counts towards next week."). */
      crossesWeek: boolean;
      /** Its time had passed, so it went in untimed (or the swapped one did). */
      late: boolean;
      /** The new day was a rest day ("Not training today"); it's now a workout day ("Thursday was a rest day; it's now
       *  a workout day."). */
      restCleared: boolean;
    })
  | (Done & {
      kind: 'every';
      swapped: boolean;
      from: number;
      to: number;
      label: string;
      overlaps: Block[];
      /** The new day is in a later week than the workout's own week. */
      crossesWeek: boolean;
      thisWeek: ThisWeek;
      window: WindowNote;
    })
  | (Refused<MoveRefusal> & { clash?: { id: string; label: string; swappable: boolean } });

const stays = (why: 'done' | 'started', d: string, label = 'this one'): string =>
  why === 'done'
    ? `You've already done ${label}, so it stays on ${dayName(d)}.`
    : `You've already started ${label}, so it stays on ${dayName(d)}.`;
/** New times for a move, checked; null for none given. */
function newTimes(at: MoveWorkout['at']): { s: string; e: string } | string | null {
  if (!at) return null;
  if (!at.s) return 'Pick a start time';
  return checkTimes(at.s, at.e);
}
/** The workout with this id on a day (a weekly gym block or a gym extra), something else with the id, or nothing. */
function findOn(cfg: Cfg, day: Day, d: string, id: string): Item | { k: 'other' } | null {
  const b = templateOn(cfg, d).find((x) => x.id === id);
  if (b) return b.kind === 'gym' ? { k: 'block', b } : { k: 'other' };
  const x = (day.extra ?? []).find((y) => y.id === id);
  if (x) return x.kind === 'gym' ? { k: 'extra', x } : { k: 'other' };
  return null;
}
/** A copy's own day, when that day's plan still has the block it came from (otherwise the copy is a one-off). */
function homeOf(cfg: Cfg, item: Item, from: string): { home: string; src: string } | null {
  if (item.k === 'block') return { home: from, src: item.b.id };
  const x = item.x;
  if (!x.src || !x.from) return null;
  return templateOn(cfg, x.from).some((b) => b.id === x.src && b.kind === 'gym') ? { home: x.from, src: x.src } : null;
}

/**
 * Moves a workout. "Just this week" ('week') uses the same stored shape as moves.ts moveStudyWeek: the old day gets
 * `skip[id] = { to }`, the new day an Extra with `from` and `src` (keeping the block's times, where a study copy is
 * left untimed), so Today's "Moved to …" row and its Undo (unskip) work unchanged. A weekly block already moved
 * is moved from where it is now. It moves from any of the last seven days or the next six, to any day from today to
 * six days on. Moving the copy back to its own day puts it back; a gym extra added for one day just moves. "Every week"
 * ('every') moves the gym block to the new day's weekday in the weekly plan from today, then keeps the next seven days
 * right (see reconcile).
 *
 * A day where "Not training today" was chosen takes the workout: the rest choice and that day's own gym block go. With
 * `swap`, the workout already on the new day moves to the old day (or, every week, to the old weekday).
 */
export function moveWorkout(cfg: Cfg, dayOf: DayOf, o: MoveWorkout, opts: Options = {}): MoveResult {
  if (!cleanDate(o.from) || !cleanDate(o.to) || !cleanDate(o.today)) return refused('bad-date', 'Pick a day');
  const read = (d: string): Day => dayOf(d) ?? {},
    found = findOn(cfg, read(o.from), o.from, o.id);
  if (!found) return refused('not-found', 'That workout is no longer on this day');
  if (found.k === 'other') return refused('not-a-workout', 'Only a workout can be moved here');
  const t = newTimes(o.at);
  if (typeof t === 'string') return refused('bad-time', t);
  const newId = opts.newId ?? uid;
  return o.mode === 'every'
    ? moveEvery(cfg, dayOf, read, o, found, t, newId)
    : moveWeek(cfg, dayOf, read, o, found, t, newId);
}

/** Moves one workout from one day to another in a draft. Returns what happened. */
function shift(
  dr: Draft,
  item: Item,
  from: string,
  to: string,
  times: { s: string; e: string } | null,
  newId: () => string,
): 'moved' | 'back' {
  const h = homeOf(dr.cfg, item, from);
  if (item.k === 'extra' && h && to === h.home) {
    // Back to its own day: the skip goes, and so does the copy.
    const hd = dr.day(h.home);
    if (hd.skip) delete hd.skip[h.src];
    const f = dr.day(from);
    f.extra = (f.extra ?? []).filter((x) => x.id !== item.x.id);
    return 'back';
  }
  // Ids on the new day: its extras and its weekly blocks, so a copy never shares an id with either.
  const t = dr.day(to),
    taken = new Set([...(t.extra ?? []).map((x) => x.id), ...templateOn(dr.cfg, to).map((b) => b.id)]),
    own = item.k === 'block' ? { s: item.b.s, e: item.b.e } : { s: item.x.s, e: item.x.e },
    at = times ?? own,
    len = spanMins(at.s, at.e) || (item.k === 'block' ? blockLen(item.b) : item.x.mins);
  if (item.k === 'block') {
    const b = item.b,
      f = dr.day(from);
    (f.skip ??= {})[b.id] = { to };
    (t.extra ??= []).push({
      id: freshId(taken, newId),
      label: b.label,
      kind: 'gym',
      mins: len,
      s: at.s,
      e: at.e,
      from,
      src: b.id,
    });
  } else {
    const x = item.x,
      f = dr.day(from);
    f.extra = (f.extra ?? []).filter((y) => y.id !== x.id);
    const moved: Extra = { ...x, s: at.s, e: at.e, mins: len, id: taken.has(x.id) ? freshId(taken, newId) : x.id };
    if (!h) {
      // A one-off (or a copy whose day no longer plans it): it just moves, and any note of a move on its old day goes.
      if (x.src && x.from) {
        const od = dr.day(x.from);
        if (od.skip?.[x.src]?.to === from) delete od.skip[x.src];
      }
      delete moved.src;
      delete moved.from;
    }
    (t.extra ??= []).push(moved);
    // A copy: its own day now points to the new day.
    if (h) {
      const hd = dr.day(h.home);
      (hd.skip ??= {})[h.src] = { to };
    }
  }
  return 'moved';
}

function moveWeek(
  cfg: Cfg,
  dayOf: DayOf,
  read: (d: string) => Day,
  o: MoveWorkout,
  first: Item,
  at: { s: string; e: string } | null,
  newId: () => string,
): MoveResult {
  const { to, today } = o,
    last = addD(today, 6);
  // A weekly block already moved just this week is moved from where it is now (its copy).
  let item: Item = first,
    from = o.from;
  if (first.k === 'block') {
    const went = read(from).skip?.[first.b.id]?.to;
    const x = went ? (read(went).extra ?? []).find((y) => y.src === first.b.id && y.from === from) : undefined;
    if (went && x) {
      item = { k: 'extra', x };
      from = went;
    }
  }
  // From any of the last seven days (a missed workout, even last Sunday's on a Monday) or the next six.
  // The day it is on now counts too (r6 #4): a copy moved to a day more than six days ago stays there.
  if (o.from < addD(today, -6) || o.from > last || from < addD(today, -6))
    return refused('other-week', 'That workout is too far from today to move');
  if (from === to) return refused('same-day', from === o.from ? 'Pick another day' : `It's already on ${dayName(to)}`);
  if (to < today) return refused('past', 'Pick today or a later day');
  if (to > last) return refused('too-far', 'Pick a day in the next 7 days');
  const why = settled(read(from));
  if (why) return refused(why, stays(why, from));
  const there = read(to);
  if (there.off) return refused('day-off', `${dayName(to)} is a day off. Turn that off on the day to train.`);
  const h = homeOf(cfg, item, from),
    clash = workoutThere(cfg, there, to, h && to === h.home ? h.src : '');
  // The other workout, when swapping: movable, and its new day (this one's old day) has gone neither by date nor by
  // already holding another workout.
  let other: Item | null = null;
  if (clash) {
    const fromDay = read(from),
      leftOnFrom = workoutsOn(cfg, fromDay, from).filter((i) => itemId(i) !== itemId(item)),
      swappable = !!clash.found && !settled(there) && from >= today && !leftOnFrom.length;
    if (!o.swap || !swappable)
      return {
        ...refused(
          'has-workout',
          o.swap && !swappable
            ? `${dayName(to)}'s workout can't move to ${dayName(from)}.`
            : `${dayName(to)} already has a workout.`,
        ),
        clash: { id: clash.id, label: clash.label, swappable },
      };
    other = clash.found;
  }
  if (!other && (there.extra ?? []).length >= MAX_EXTRA) return refused('day-full', `${dayName(to)} is full`);
  // Times: new ones, else its own; moved to today after its start has passed, it goes in untimed.
  let late = false;
  const timesFor = (i: Item, day: string): { s: string; e: string } | null => {
    if (at && i === item) return at;
    const own = i.k === 'block' ? { s: i.b.s, e: i.b.e } : { s: i.x.s, e: i.x.e };
    if (day === today && o.now && own.s && own.s <= o.now) {
      late = true;
      return { s: '', e: '' };
    }
    return null;
  };
  const dr = draft(cfg, dayOf);
  // A rest day chosen on a day a workout arrives: training now, so the rest choice and that day's own weekly block go.
  const clearRest = (d: string, arriving: Item, arrivingFrom: string): boolean => {
    if (dr.peek(d).gym?.choice !== 'none') return false;
    const r = dr.day(d);
    delete r.gym;
    const own = gymOn(cfg, d),
      ah = homeOf(cfg, arriving, arrivingFrom),
      ownIsArriving = !!ah && ah.home === d && own?.id === ah.src;
    if (own && !r.skip?.[own.id] && !ownIsArriving) (r.skip ??= {})[own.id] = planSkip('aside');
    return true;
  };
  const restCleared = clearRest(to, item, from);
  const kind = shift(dr, item, from, to, timesFor(item, to), newId);
  if (other) {
    clearRest(from, other, to);
    shift(dr, other, to, from, timesFor(other, from), newId);
  }
  return dr.done({
    kind,
    swapped: !!other,
    from,
    to,
    label: itemLabel(item),
    crossesWeek: wkStart(to) !== wkStart(from),
    late,
    restCleared,
  });
}

function moveEvery(
  cfg: Cfg,
  dayOf: DayOf,
  read: (d: string) => Day,
  o: MoveWorkout,
  found: Item,
  at: { s: string; e: string } | null,
  newId: () => string,
): MoveResult {
  // The weekly block and its own day (`home`), and where this occurrence is now (`occur`: its day, or its copy's).
  let home: string, src: string;
  if (found.k === 'block') {
    home = o.from;
    src = found.b.id;
  } else {
    const x = found.x;
    if (!x.src || !x.from) return refused('not-in-template', 'This workout is only on this day');
    home = x.from;
    src = x.src;
  }
  const fromW = dow(home),
    block = templateOn(cfg, fromW).find((b) => b.id === src && b.kind === 'gym');
  if (!block) return refused('not-in-template', 'This workout is only on this day');
  const went = read(home).skip?.[src]?.to,
    occur = went || home,
    skippedThisWeek = went === '';
  const toW = dow(o.to);
  if (toW === fromW) return refused('same-day', 'Pick another day');
  // No time picked: with a weekend time kept (31 Dec), a move across to the weekend takes it and one off the weekend
  // the weekdays' time (gymdays.ts gymTimeFor); otherwise its own times.
  const atWeekend = cfg.settings.setup?.gymAtWeekend,
    t = at ? undefined : gymTimeFor(cfg.schedule, fromW, toW, atWeekend),
    own = t === undefined ? block : retimed(block, t),
    s = at ? at.s : own.s,
    e = at ? at.e : own.e;
  const clash = gymOn(cfg, toW);
  if (clash && !o.swap)
    return {
      ...refused('has-workout', `${dayFull(toW)} already has a workout.`),
      clash: { id: clash.id, label: clash.label, swappable: true },
    };
  if (!clash && templateOn(cfg, toW).length >= MAX_BLOCKS)
    return refused('day-full', `A day can hold up to ${MAX_BLOCKS} blocks`);
  // This week (the next seven days, where the change applies): the new day must be free of other workouts. A copy of
  // this same workout there, not started, is fine: it is cleared. With a swap, the other workout's new day must be too.
  const today = o.today,
    dTo = datesFrom(today, addD(today, 6)).find((d) => dow(d) === toW) ?? o.to,
    dFrom = datesFrom(today, addD(today, 6)).find((d) => dow(d) === fromW) ?? home;
  const toDay = read(dTo),
    inTheWay = workoutsOn(cfg, toDay, dTo).filter(
      (i) =>
        !(i.k === 'extra' && i.x.src === src && i.x.from === dFrom && !settled(toDay)) &&
        !(clash && i.k === 'block' && i.b.id === clash.id),
    );
  if (inTheWay.length || (settled(toDay) && !workoutsOn(cfg, toDay, dTo).length)) {
    const first = inTheWay[0];
    return {
      ...refused('has-workout', `${dayName(dTo)} already has a workout this week.`),
      clash: {
        id: first ? itemId(first) : '',
        label: first ? itemLabel(first) : 'a workout already logged',
        swappable: false,
      },
    };
  }
  if (clash) {
    const fromDay = read(dFrom),
      blocking = workoutsOn(cfg, fromDay, dFrom).filter(
        (i) =>
          !(i.k === 'block' && i.b.id === src) &&
          !(i.k === 'extra' && i.x.src === clash.id && i.x.from === dTo && !settled(fromDay)),
      );
    if (
      blocking.length ||
      (settled(toDay) && workoutsOn(cfg, toDay, dTo).some((i) => i.k === 'block' && i.b.id === clash.id))
    )
      return {
        ...refused('has-workout', `${dayFull(toW)}'s workout can't move to ${dayFull(fromW)} this week.`),
        clash: { id: clash.id, label: clash.label, swappable: false },
      };
  }
  const dr = draft(cfg, dayOf, today),
    fromList = dr.schedule(fromW),
    toList = dr.schedule(toW),
    taken = new Set(toList.filter((b) => b.id !== clash?.id).map((b) => b.id)),
    moved: Block = { ...(at ? block : own), s, e, id: taken.has(block.id) ? freshId(taken, newId) : block.id };
  // New times replace any time written as text ("txt"), which would otherwise still show.
  if (at) {
    delete moved.txt;
    fitM(moved);
  }
  fromList.splice(
    fromList.findIndex((b) => b.id === block.id),
    1,
  );
  if (clash) {
    // Swap: the other workout takes this one's weekday, keeping its own times (or, across the weekend with a weekend
    // time kept, that side's: gymTimeFor).
    const i = toList.findIndex((b) => b.id === clash.id),
      back = new Set(fromList.map((b) => b.id)),
      ct = gymTimeFor(cfg.schedule, toW, fromW, atWeekend),
      other = ct === undefined ? clash : retimed(clash, ct);
    toList.splice(i, 1);
    fromList.push({ ...other, id: back.has(clash.id) ? freshId(back, newId) : clash.id });
  }
  toList.push(moved);
  // This week's occurrence, before the change.
  const occurDay = read(occur),
    occurWhy = skippedThisWeek ? null : settled(occurDay),
    window = reconcile(dr, cfg, today, newId);
  // The week this occurrence belongs to: its own day's week, even when it was moved into the next week just this once.
  const ws = wkStart(home),
    weekDate = addD(ws, (toW + 6) % 7),
    past = weekDate < today,
    off = !!read(dTo).off,
    // From today the plan no longer has it on its own day; if its new day in that week has gone, the week loses it.
    gone = home >= today && !skippedThisWeek,
    lost = gone && past && !occurWhy && !(window.kept.length && window.kept.includes(occur));
  // Keep that week's workout on its day as a one-off, when asked, so the week doesn't lose it.
  let kept = false;
  if (lost && o.keepThisWeek) {
    const k = dr.day(occur),
      ids = new Set([...(k.extra ?? []).map((x) => x.id), ...templateOn(dr.cfg, occur).map((b) => b.id)]);
    const others = workoutsOn(dr.cfg, k, occur).length;
    if ((k.extra ?? []).length < MAX_EXTRA && !others) {
      const copy = went ? (occurDay.extra ?? []).find((y) => y.src === src && y.from === home) : undefined,
        like = copy ?? { s: block.s, e: block.e, mins: blockLen(block) };
      (k.extra ??= []).push({
        id: freshId(ids, newId),
        label: block.label,
        kind: 'gym',
        mins: like.mins,
        s: like.s,
        e: like.e,
      });
      kept = true;
    }
  }
  // In a swap, the other workout's own week: from today its weekday is this one's old weekday.
  let otherLost = false;
  if (clash) {
    const oWs = wkStart(dTo),
      oDate = addD(oWs, (fromW + 6) % 7);
    otherLost = oDate < today && !settled(read(dTo)) && !window.deferred.includes(oDate);
  }
  return dr.done({
    kind: 'every' as const,
    swapped: !!clash,
    from: fromW,
    to: toW,
    label: block.label,
    overlaps: s ? overlapsIn(toList, s, e, moved.id) : [],
    crossesWeek: wkStart(dTo) !== ws,
    window,
    thisWeek: {
      date: dTo,
      weekDate,
      past,
      off,
      lost: lost && !kept,
      kept,
      doubled: !!occurWhy && !past && !read(weekDate).off && !window.deferred.includes(weekDate),
      otherLost,
    },
  });
}

/* ----- putting a move back ----- */
export type UnmoveRefusal = 'bad-date' | 'not-moved' | 'plan' | 'done' | 'started' | 'has-workout' | 'past';
/**
 * Today's Undo on a "Moved to …" (or "Skipped") row: puts a weekly workout moved or skipped just this week back
 * on its own day. If the move was a swap, the other workout goes back to its own day too. Refuses when either copy has
 * been started or done (it stays where it was done), when the skip was the plan's (a workout starting next week, or one
 * set aside for a moved-in workout: "Starts next week", no Undo), when its own day now holds another workout, or when
 * its own day (or, in a swap, the other workout's) has passed: a workout can't go back to a day that's gone (r5a #4).
 * Use this in place of the app's unskip, which undoes only half of a swap and removes a started copy.
 */
export function unmove(
  cfg: Cfg,
  dayOf: DayOf,
  o: { day: string; id: string; today: string },
): (Done & { swapped: boolean; label: string }) | Refused<UnmoveRefusal> {
  if (!cleanDate(o.day) || !cleanDate(o.today)) return refused('bad-date', 'Pick a day');
  const read = (d: string): Day => dayOf(d) ?? {},
    home = o.day,
    hd = read(home),
    b = templateOn(cfg, home).find((x) => x.id === o.id && x.kind === 'gym'),
    sk = hd.skip?.[o.id];
  if (!b || !sk) return refused('not-moved', 'That workout is on its day already');
  if (planMade(hd, o.id)) return refused('plan', 'This one starts next week');
  if (home < o.today)
    return refused(
      'past',
      sk.to ? `${dayName(home)} has passed, so it stays on ${dayName(sk.to)}.` : `${dayName(home)} has passed.`,
    );
  const there = sk.to ? read(sk.to) : null,
    copy = there ? (there.extra ?? []).find((x) => x.src === o.id && x.from === home) : undefined;
  if (copy && there) {
    const why = settled(there);
    if (why) return refused(why, stays(why, sk.to));
  }
  // A swap: the other day's own workout was moved here at the same time.
  const other = sk.to ? gymOn(cfg, sk.to) : null,
    otherCopy =
      other && sk.to && there?.skip?.[other.id]?.to === home
        ? (hd.extra ?? []).find((x) => x.src === other.id && x.from === sk.to)
        : undefined;
  if (otherCopy && other) {
    const why = settled(hd);
    if (why) return refused(why, stays(why, home, other.label));
    if (sk.to < o.today)
      return refused('past', `${dayName(sk.to)} has passed, so ${other.label} stays on ${dayName(home)}.`);
  }
  // Its own day must be free for it, once the other workout (in a swap) has gone home.
  const blocking = workoutsOn(cfg, hd, home).filter((i) => !(otherCopy && i.k === 'extra' && i.x.id === otherCopy.id));
  if (blocking.length || (!otherCopy && settled(hd) && !workoutsOn(cfg, hd, home).length))
    return refused('has-workout', `${dayName(home)} already has a workout.`);
  const dr = draft(cfg, dayOf),
    h = dr.day(home);
  if (h.skip) delete h.skip[o.id];
  if (copy && sk.to) {
    const t = dr.day(sk.to);
    t.extra = (t.extra ?? []).filter((x) => x.id !== copy.id);
    // It had been moved onto a rest day: that day is a rest day again, with its own workout back.
    const own = gymOn(cfg, sk.to);
    if (own && planWhy(t, own.id) === 'aside') {
      if (t.skip) delete t.skip[own.id];
      t.gym ??= { choice: 'none' };
    }
  }
  if (otherCopy && other && sk.to) {
    h.extra = (h.extra ?? []).filter((x) => x.id !== otherCopy.id);
    const t = dr.day(sk.to);
    if (t.skip) delete t.skip[other.id];
  }
  return dr.done({ swapped: !!otherCopy, label: b.label });
}

/** One day in the "Move…" picker: whether each kind of move is allowed, and if not why (a MoveRefusal code). */
export interface MoveChoice {
  date: string;
  week: true | MoveRefusal;
  every: true | MoveRefusal;
}
/** The days a workout can be moved to, today and the six after it, each with what moveWorkout would say. Checked
 *  without a swap, so 'has-workout' means "offer to swap". */
export function moveChoices(cfg: Cfg, dayOf: DayOf, from: string, id: string, today: string): MoveChoice[] {
  const check = (to: string, mode: 'week' | 'every'): true | MoveRefusal => {
    const r = moveWorkout(cfg, dayOf, { from, id, to, mode, today }, { newId: () => 'x' });
    return r.ok ? true : r.reason;
  };
  return Array.from({ length: 7 }, (_, i) => {
    const date = addD(today, i);
    return { date, week: check(date, 'week'), every: check(date, 'every') };
  });
}
