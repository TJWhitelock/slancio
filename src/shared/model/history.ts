// Dated plan history (owner's decision, 8 Dec 19:10): every change to what the counts read applies from the day it is
// made. Past days and weeks are judged by the plan in effect then.
//
// Stored shape (cfg.history, beside the plan; validate.ts keeps it through cleanHistory):
//   { v: 1, changes: [{ on: "YYYY-MM-DD", before: { schedule?: { [weekday]: Block[] }, habits?, settings? } }] }
// The plan's own fields (cfg.schedule, cfg.habits, cfg.settings) stay the plan as it is now, so every reader that
// wants today keeps working unchanged. Each change records only what it altered, as it was before: the plan in effect
// on a date is the plan now, with each later change's `before` put back, newest first. Old data has no history: one
// version from the start, so it loads and counts exactly as before.
import { addD, clone, dow, earlier } from './dates.ts';
import { defaultCfg } from './defaults.ts';
import { cleanFrozen, type Frozen } from './cardio.ts';
import { utf8Bytes } from '../limits.ts';
import {
  applyOwnDelta,
  cleanExercise,
  cleanOwnDelta,
  cleanPart,
  EXERCISE_PARTS,
  type ExercisePart,
  isOwnDelta,
  ownDelta,
  packPart,
} from './exercise.ts';
import type { OwnSplit } from './ownsplit.ts';
import { cleanDiet, DEFAULT_DIET } from './diet.ts';
import {
  SETTING_MAX,
  cleanBlocks,
  cleanDate,
  cleanHabits,
  cleanId,
  cleanNum,
  cleanSetup,
  cleanShow,
  cleanText,
  cleanTrack,
  cleanWeighDays,
} from './validate.ts';
import { cleanStoredPlans, cleanStudyMonth, MAX_PLAN_NAME } from './studyplans.ts';
import { cleanWork } from './work.ts';
import { type Block, type Cfg, type Habit, NUM_SETTINGS, type Settings } from './types.ts';

/** The settings the counts read, and so are dated: the number targets, the weigh-in days, the areas tracked, the
 *  rows shown, and the exam date and easing before it (their fortnight changes a week's targets and sets, I-int r4 #1),
 *  the study plans (Phase L5: their targets and exams; null in a change for "not stored yet", studyplans.ts) and the
 *  diet type (Phase L6) and the work hours (Phase L3: where the Planner fits the day
 *  around; null in a change for "not stored yet", work.ts) and the set-up (follow-ups, 14 Dec: the areas still to set
 *  up, whose rows a day neither shows nor counts; null in a change for "not stored yet"). Everything else in settings
 *  (look, names, the plan's start and length) is not. */
export const DATED_SETTINGS = [
  ...NUM_SETTINGS,
  'weighDays',
  'track',
  'show',
  'exam',
  'taper',
  'studyPlans',
  'diet',
  'work',
  'setup',
  // Ranked list 7 (17 Dec): the study plans paused (null in a change for "none paused yet").
  'pausedPlans',
  'studyMonth',
  // Macros meal by meal or by the day's total (18 Dec), from the day it was switched.
  'macroBy',
  // Eating times (22 Dec): the day's meal rows and count, from the day it was changed (null in a change: 4).
  'eats',
] as const;
export type DatedKey = (typeof DATED_SETTINGS)[number];
export type DatedSettings = Pick<Settings, DatedKey>;
/** The plan as the counts see it on one date. */
export interface Version {
  schedule: Record<number, Block[]>;
  habits: Habit[];
  settings: DatedSettings;
  /** Phase L4: the exercise plan (cfg.exercise: the split chosen, "Your own" and the cardio plan), whole. */
  exercise?: unknown;
}
export interface Change {
  /** The first day the plan after this change applies (the day it was made). */
  on: string;
  /** What it altered, as it was before: whole weekdays, the whole habit list, single settings, and the exercise
   *  plan's parts that changed (ExBefore). */
  before: {
    schedule?: Partial<Record<number, Block[]>>;
    habits?: Habit[];
    settings?: Partial<DatedSettings>;
    exercise?: ExBefore;
  };
}
/**
 * The exercise plan as it was before a change (Phase L4, r1 #4): only the parts that changed (split, own, cardio),
 * each as it was or null for none, "Your own" packed (exercise.ts packPart), so a long run of edits stays small. `whole`
 * instead when there was no exercise plan at all (null), or either side is another version (kept whole).
 */
export type ExBefore = Partial<Record<ExercisePart, unknown>> & { whole?: unknown };
/**
 * Judged results frozen when the oldest changes are compacted away, so no past day or week is ever judged again by a
 * different plan (the owner's rule: the past never changes). Days from `from` to before `until` read their results
 * here, and so do the weeks (by Monday) in that span. Both are Mondays, so a week is never part frozen.
 * - `days`: [scheduleDone, scheduleTotal, trainDone, trainTotal, mealsDone, mealsTotal, habitsDone, habitsTotal,
 *   mark, studyDue, studyPlanned, habit]: the counts dayCounts gave, the day's mark (onPlan: 0 not on plan, 1 on plan, 2
 *   nothing planned; plus 3 when before the plan's start), its study due in hours, the study minutes its schedule held
 *   (Today's study figure, I-int r3 #1) and whether a habit of its plan was done (1 or 0, for whether the day was
 *   active). A day with nothing (all 0, mark 2) is left out.
 * - `targets`: the day's targets and areas tracked, [protein, kcal, carbs, fat, fibre, areas, brisk (weekly minutes),
 *   brisk shown (1 or 0), period tracked (1 or 0, 29 Dec: Trends' period bands), eating times (3 to 6, 29 Dec: the
 *   day's meal rows and their names), areas still to set up (bits, 29 Dec: the rows a day hides, app dated.ts
 *   waitingOn)], kept as runs: each applies from its date to the next one's.
 * - `weeks`: [liftTarget, classTarget, studyTarget (hours), briskTarget, protein target, areas, good, study
 *   hours a week as set, cardioTarget (planned cardio sessions, 30 Dec)]. Good was 1 or 0 before 14 Dec; since, 100
 *   plus the week's score as a whole percentage (100 to 200), or 99 when it had nothing to score (app dated.ts
 *   frozenScore). Older apps read either as not good.
 * - `habitNames`: each daily habit's names by key, for a frozen day's habit rows (I-int r3), as their plan is no longer
 *   kept: [first day, name] in date order, '' for not in that day's plan from then. An entry only where that habit
 *   changes (review item 8, Tom, 29 Dec), so a habit renamed within the frozen span keeps on each day the name it had
 *   that day, and a rename costs one entry, not a copy of every habit's name.
 * - `exam`: the exam date ('' for none) and whether training eased before it (1 or 0), for a frozen day's exam line
 *   and exam fortnight (I-int r4 #1), as their plan is no longer kept. Kept as runs, as `targets` are.
 * - `study`: which plan a frozen day's study counted for, and that plan's name that day (Tom, 30 Dec), as their plan
 *   is no longer kept: `names`, each study plan's names by id, '' for not in that day's plans; `first`, the day's
 *   first plan (study with no plan of its own counts for it); and `blocks`, each weekday's study blocks' plans by
 *   block id ('' for none). Each as `habitNames` is: [first day, value] in date order, an entry only where it changes.
 * Areas are bits: train 1, study 2, habits 4, weight 8, body 16, kcal 32, food meals 64, food mfp 128. Areas still to
 * set up: exercise 1, study 2, diet 4, planner 8.
 */
export interface Ledger {
  from: string;
  until: string;
  days: Record<string, number[]>;
  targets: Record<string, number[]>;
  weeks: Record<string, number[]>;
  habitNames?: Record<string, [string, string][]>;
  exam?: Record<string, [string, number]>;
  /** Phase L4 (r1 #4): what frozen days read from the exercise plan, as they read it when frozen: the planned cardio
   *  sessions (cardio.ts Frozen) a week at a time, [Monday, each day's Monday to Sunday] in date order, an entry only
   *  where the week differs from the week before (review item 8b, Tom, 29 Dec); the Mondays of the gym split's easier
   *  weeks; and the split chosen (runs, as `targets` are; null for none). */
  ex?: { cardioWeeks: [string, Frozen[][]][]; easier: string[]; split: Record<string, unknown> };
  /** Macros tracked meal by meal (18 Dec), as runs: 1 or 0. */
  macro?: Record<string, number>;
  study?: LedgerStudy;
}
/** The ledger's study plans (see `study` at Ledger). */
export interface LedgerStudy {
  names: Record<string, [string, string][]>;
  first: [string, string][];
  blocks: Record<string, Record<string, [string, string][]>>;
}
/** Lengths of the ledger's rows, and a day with nothing in it. */
export const LEDGER_DAY = 12,
  LEDGER_TARGETS = 11,
  LEDGER_WEEK = 9;
const EMPTY_DAY = [0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0];
/** A week with no cardio sessions. */
const NO_CARDIO: Frozen[][] = [[], [], [], [], [], [], []];
export interface History {
  v: 1;
  changes: Change[];
  ledger?: Ledger;
}
/** The budget for the history in a saved plan (which may be 256 KB in all). Above it, the app compacts the oldest
 *  changes into the ledger (compactHistory); MAX_CHANGES is only a backstop. */
export const MAX_HISTORY_BYTES = 150_000;
export const MAX_CHANGES = 2_000;

/** JSON with object keys in a fixed order, so the same value always gives the same text however it was built. */
export function stable(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x as Record<string, unknown>).sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0)),
        )
      : x,
  );
}
const same = (a: unknown, b: unknown): boolean => stable(a) === stable(b);

/** A plan that may carry its history. */
export type DatedCfg = Cfg & { history?: unknown };
/** The plan's history as stored, trusted in memory (validate.ts cleans it when loading). Null when there is none, or
 *  when it is a newer version this app can't read: then every date is judged by the plan as it is now. */
export function historyOf(cfg: Cfg): History | null {
  const h = (cfg as DatedCfg).history as History | undefined;
  return h && h.v === 1 && Array.isArray(h.changes) && (h.changes.length || h.ledger) ? h : null;
}
/** A stored history this app can't read (a newer version): kept as it is, never written over. */
const newer = (cfg: Cfg): boolean => {
  const h = (cfg as DatedCfg).history as { v?: unknown } | undefined;
  return !!h && typeof h === 'object' && h.v !== 1;
};

const liveVersion = (cfg: Cfg): Version => ({
  schedule: cfg.schedule,
  habits: cfg.habits,
  settings: Object.fromEntries(DATED_SETTINGS.map((k) => [k, cfg.settings[k]])) as DatedSettings,
  exercise: cfg.exercise,
});
/** A change's "before" altered something. */
const altered = (b: Change['before']): boolean => !!(b.schedule || b.habits || b.settings || b.exercise);
/** A stored exercise plan of this version (or none, as one with no parts); null for another version or junk. */
function v1(x: unknown): Record<string, unknown> | null {
  if (x == null) return { v: 1 };
  return x && typeof x === 'object' && !Array.isArray(x) && (x as { v?: unknown }).v === 1
    ? (x as Record<string, unknown>)
    : null;
}
/** What changed in the exercise plan from `a` to `b`, as `a` had it: the parts that differ (packed), or whole when
 *  there was none before or either is another version. Null when nothing changed. */
function exDiff(a: unknown, b: unknown): ExBefore | null {
  if (same(a ?? null, b ?? null)) return null;
  const x = v1(a),
    y = v1(b);
  if (a == null || !x || !y) return { whole: clone(a ?? null) };
  const out: ExBefore = {};
  for (const p of EXERCISE_PARTS)
    if (!same(x[p] ?? null, y[p] ?? null))
      out[p] =
        x[p] == null
          ? null
          : // "Your own" edited: only the days that changed (r1 #4).
            p === 'own' && y.own != null && !isOwnDelta(x.own) && !isOwnDelta(y.own)
            ? ownDelta(cleanPart('own', x.own) as OwnSplit, cleanPart('own', y.own) as OwnSplit)
            : clone(packPart(p, x[p]));
  return Object.keys(out).length ? out : null;
}
/** The exercise plan with a change's "before" put back. */
function applyEx(cur: unknown, b: ExBefore): unknown {
  if ('whole' in b) return b.whole ?? undefined;
  const out: Record<string, unknown> = { ...(v1(cur) ?? { v: 1 }) };
  for (const p of EXERCISE_PARTS)
    if (p in b) {
      const v = b[p];
      if (v == null) delete out[p];
      else if (p === 'own' && isOwnDelta(v)) {
        const o = applyOwnDelta(out.own, v);
        if (o) out.own = o;
        else delete out.own;
      } else out[p] = v;
    }
  return out;
}
/** The plan in effect on a date. For today and later (or with no history) it is the plan as it is now. The result is
 *  read-only: it shares parts with the plan. */
export function versionOn(cfg: Cfg, date: string): Version {
  const h = historyOf(cfg),
    live = liveVersion(cfg);
  if (!h?.changes.length || date >= (h.changes[h.changes.length - 1]?.on ?? '')) return live;
  const out: Version = {
    schedule: { ...live.schedule },
    habits: live.habits,
    settings: { ...live.settings },
    exercise: live.exercise,
  };
  for (let i = h.changes.length - 1; i >= 0; i--) {
    const c = h.changes[i];
    if (!c || c.on <= date) break;
    for (const [w, list] of Object.entries(c.before.schedule ?? {})) if (list) out.schedule[Number(w)] = list;
    if (c.before.habits) out.habits = c.before.habits;
    Object.assign(out.settings, c.before.settings ?? {});
    if (c.before.exercise) out.exercise = applyEx(out.exercise, c.before.exercise);
  }
  return out;
}
/** A day's blocks: for a date, the template in effect that day; for a weekday number, the plan as it is now. */
export const templateOn = (cfg: Cfg, at: string | number): Block[] =>
  typeof at === 'string' ? (versionOn(cfg, at).schedule[dow(at)] ?? []) : (cfg.schedule[at] ?? []);
/** The targets and the other dated settings in effect on a date. */
export const targetsOn = (cfg: Cfg, date: string): DatedSettings => versionOn(cfg, date).settings;
/** The whole plan as it was on a date: the plan with its dated parts as they were then. The same object when nothing
 *  differs, so readers can use it anywhere they use cfg(). */
export function viewOn(cfg: Cfg, date: string): Cfg {
  const v = versionOn(cfg, date);
  if (v.schedule === cfg.schedule && v.habits === cfg.habits) return cfg;
  const out: Cfg = { ...cfg, schedule: v.schedule, habits: v.habits, settings: { ...cfg.settings, ...v.settings } };
  if (v.exercise === undefined) delete out.exercise;
  else out.exercise = v.exercise;
  return out;
}

/** What changed in the dated parts between two plans, as it was before. Null when nothing did. */
function diff(prev: Cfg, next: Cfg): Change['before'] | null {
  const before: Change['before'] = {};
  for (let w = 0; w < 7; w++)
    if (!same(prev.schedule[w] ?? [], next.schedule[w] ?? []))
      (before.schedule ??= {})[w] = clone(prev.schedule[w] ?? []);
  if (!same(prev.habits, next.habits)) before.habits = clone(prev.habits);
  for (const k of DATED_SETTINGS)
    if (!same(prev.settings[k], next.settings[k]))
      // Absent before (study plans not stored yet, Phase L5) is kept as null, which a saved history keeps.
      (before.settings ??= {} as Partial<DatedSettings>)[k] = clone(prev.settings[k] ?? null) as never;
  return altered(before) ? before : null;
}
/**
 * The history after a change made today, from the plan before (`prev`) to after (`next`). Changes made the same day
 * merge into one: the earliest "before" of each part is kept, and a part changed back to how it was drops out. Nothing
 * is ever dropped by date or size here (r4a #7, #8): only compactHistory() shortens a history, after freezing what the
 * dropped changes would alter. A ledger is carried over as it is. Returns undefined for no history.
 */
export function record(prev: Cfg, next: Cfg, today: string): History | undefined {
  if (newer(prev)) return (prev as DatedCfg).history as History;
  const changes = clone(historyOf(prev)?.changes ?? []),
    d = diff(prev, next),
    lastChange = changes[changes.length - 1]?.on;
  // The exercise plan as it was before today's changes (the day before the last change, when that was today), so a
  // second change the same day is recorded against how the day started (r1 #4).
  const startEx = lastChange && lastChange >= today ? versionOn(prev, addD(lastChange, -1)).exercise : prev.exercise,
    ex = exDiff(startEx, next.exercise);
  if (d || ex) {
    const last = changes[changes.length - 1];
    // The same day (or, if the clock went back, a later one): merge into it; the earliest "before" wins.
    if (last && last.on >= today) {
      const b = last.before;
      for (const [w, list] of Object.entries(d?.schedule ?? {}))
        if (!(w in (b.schedule ?? {}))) (b.schedule ??= {})[Number(w)] = list;
      if (d?.habits && !b.habits) b.habits = d.habits;
      for (const [k, v] of Object.entries(d?.settings ?? {}))
        if (!(k in (b.settings ?? {}))) (b.settings ??= {} as Partial<DatedSettings>)[k as DatedKey] = v as never;
    } else changes.push({ on: today, before: d ?? {} });
  }
  // Today's change: a part now back as it was before is no change. (Only today's: an older change's "after" is not
  // the plan as it is now.)
  const top = changes[changes.length - 1];
  if (top && top.on >= today) {
    const live = liveVersion(next),
      b = top.before;
    for (const w of Object.keys(b.schedule ?? {}))
      if (b.schedule && same(b.schedule[Number(w)] ?? [], live.schedule[Number(w)] ?? [])) delete b.schedule[Number(w)];
    if (b.schedule && !Object.keys(b.schedule).length) delete b.schedule;
    if (b.habits && same(b.habits, live.habits)) delete b.habits;
    for (const k of Object.keys(b.settings ?? {}) as DatedKey[])
      if (b.settings && same(b.settings[k], live.settings[k])) delete b.settings[k];
    if (b.settings && !Object.keys(b.settings).length) delete b.settings;
    // The exercise plan: what changed since the day started, worked out again whole (null: back as it was).
    if (ex) b.exercise = ex;
    else delete b.exercise;
    if (!altered(b)) changes.pop();
  }
  // Nothing is ever trimmed here: dropping a change would judge the days before it by another plan. Past the budget,
  // compactHistory() freezes those days' results first.
  const ledger = historyOf(prev)?.ledger;
  return changes.length || ledger ? { v: 1, changes, ...(ledger ? { ledger: clone(ledger) } : {}) } : undefined;
}

/** How a past day and week are judged, for the ledger: the app's date-aware readers (dated.ts ledgerJudge()). `day`
 *  gives the day's row then its targets (LEDGER_DAY + LEDGER_TARGETS numbers); `week` gives the week's row. */
export interface Judge {
  day(d: string): number[];
  week(ws: string): number[];
  /** The daily habits in the day's plan, for their names. */
  habits?(d: string): readonly Habit[];
  /** The exam date and easing before it in the day's plan. */
  exam?(d: string): [string, number];
  /** Phase L4: what a day reads from the exercise plan (exerciseplan.ts exerciseJudge). */
  exercise?(d: string): { cardio: Frozen[]; easier: boolean; split: unknown };
  /** Macros tracked meal by meal that day (18 Dec): 1 or 0. */
  macro?(d: string): number;
  /** The study plans in the day's plan, in order, and the plan of each study block in its weekday's template (30 Dec). */
  study?(d: string): { plans: readonly { id: string; name: string }[]; blocks: readonly { id: string; p: string }[] };
}
/** The size of a stored history, in bytes of JSON (UTF-8, as the server counts it). */
export const historyBytes = (cfg: Cfg): number => utf8Bytes(JSON.stringify((cfg as DatedCfg).history ?? null));
/** Whether the history is past its budget and should be compacted. */
export const overBudget = (cfg: Cfg, budget = MAX_HISTORY_BYTES): boolean =>
  historyBytes(cfg) > budget || (historyOf(cfg)?.changes.length ?? 0) > MAX_CHANGES;
const monday = (d: string): string => addD(d, -((dow(d) + 6) % 7));
/** The last day compaction may freeze up to (not including): the Monday on or before six days ago. The last seven
 *  days stay open: a missed workout from them can still be moved, so their templates and counts must stay live. */
export const freezeLimit = (today: string): string => monday(addD(today, -6));
/**
 * Compacts the history down to `target` (60% of the budget by default) without judging any past day or week again
 * (r4a #7). The oldest changes go, but first the results of every day and week they could alter are frozen into the
 * ledger, as `judge` gives them now: from the Monday of `from` (the first day anything could be counted: the earlier
 * of the plan's start and the first day logged) up to the Monday after the last change dropped. Only changes before
 * freezeLimit(today) can go, so nothing still open is frozen. `judge` must read the plan given, history and all (the
 * app calls this right after saving it). Pure otherwise: returns the new plan, or the same one when nothing can go.
 */
export function compactHistory(cfg: Cfg, judge: Judge, opts: { from: string; today: string; target?: number }): Cfg {
  const h = historyOf(cfg);
  if (!h) return cfg;
  const target = opts.target ?? Math.floor(MAX_HISTORY_BYTES * 0.6),
    changes = [...h.changes],
    limit = freezeLimit(opts.today);
  // Measured once, then each dropped change's own bytes (and its comma) taken off: rebuilding the whole history's JSON
  // on every pass took up to a second on a long history (byte-count review, 29 Dec).
  let size = utf8Bytes(JSON.stringify({ v: 1, changes, ledger: h.ledger }));
  const dropped: Change[] = [];
  while (changes.length && (size > target || changes.length > MAX_CHANGES) && (changes[0]?.on ?? '') < limit) {
    const c = changes.shift() as Change;
    dropped.push(c);
    size -= utf8Bytes(JSON.stringify(c)) + (changes.length ? 1 : 0);
  }
  const last = dropped[dropped.length - 1];
  if (!last) return cfg;
  // A change made on a day alters how the days before it are judged: freeze them, to the end of that week.
  const until = earlier(addD(monday(last.on), 7), limit),
    first = monday(opts.from);
  const ledger: Ledger = clone(h.ledger ?? { from: first, until: first, days: {}, targets: {}, weeks: {} });
  if (first < ledger.from) {
    // The plan's start moved earlier than the ledger (r5b #2). Those days are judged now by changes about to go, so
    // freeze them first. The old first day keeps its own targets run: the first freeze always starts one there.
    if (ledger.until > ledger.from) {
      freeze(ledger, judge, first, ledger.from, false);
      joinAt(ledger, ledger.from);
    } else ledger.until = first;
    ledger.from = first;
  }
  freeze(ledger, judge, ledger.until, until, ledger.until > ledger.from);
  if (until > ledger.until) ledger.until = until;
  const out = clone(cfg) as DatedCfg;
  out.history = { v: 1, changes, ledger } satisfies History;
  return out;
}
/** Freezes the days and weeks from `a` up to `b` (both Mondays) into the ledger, as the judge gives them now. `on`:
 *  the day before `a` is frozen already, so its runs and lists carry on (an entry only where they change). */
function freeze(ledger: Ledger, judge: Judge, a: string, b: string, on: boolean): void {
  // Each habit's name as the day before had it ('' for not in its plan), and the cardio week before.
  const names = new Map<string, string>();
  if (on)
    for (const [k, list] of Object.entries(ledger.habitNames ?? {})) {
      const e = lastOn(list, addD(a, -1));
      if (e) names.set(k, e[1]);
    }
  // The study plans' names and first plan, and each weekday's blocks' plans, as the days before had them (30 Dec).
  const planNames = new Map<string, string>(),
    blockPlans = new Map<string, string>();
  let firstPlan = '';
  if (on && ledger.study) {
    const S = ledger.study;
    for (const [id, list] of Object.entries(S.names)) {
      const e = lastOn(list, addD(a, -1));
      if (e) planNames.set(id, e[1]);
    }
    firstPlan = lastOn(S.first, addD(a, -1))?.[1] ?? '';
    for (const [w, ids] of Object.entries(S.blocks))
      for (const [id, list] of Object.entries(ids)) {
        const e = lastOn(list, addD(a, -1));
        if (e) blockPlans.set(`${w}:${id}`, e[1]);
      }
  }
  let lastWeek = stable((on && ledger.ex ? lastOn(ledger.ex.cardioWeeks, addD(a, -1))?.[1] : null) ?? NO_CARDIO),
    week: Frozen[][] = [];
  let last = on ? latest(ledger.targets, addD(a, -1)) : null,
    lastExam = on ? latest(ledger.exam ?? {}, addD(a, -1)) : null,
    lastSplit: { v: unknown } | null = on && ledger.ex ? { v: latest(ledger.ex.split, addD(a, -1)) } : null,
    lastMacro = on ? latest(ledger.macro ?? {}, addD(a, -1)) : null;
  for (let d = a; d < b; d = addD(d, 1)) {
    const all = judge.day(d),
      row = all.slice(0, LEDGER_DAY),
      t = all.slice(LEDGER_DAY, LEDGER_DAY + LEDGER_TARGETS);
    if (stable(row) !== stable(EMPTY_DAY)) ledger.days[d] = row;
    if (!last || stable(last) !== stable(t)) ledger.targets[d] = last = t;
    if (judge.habits) {
      const now = new Map(judge.habits(d).map((h) => [h.k, h.label])),
        put = (k: string, label: string): void => {
          ((ledger.habitNames ??= {})[k] ??= []).push([d, label]);
          names.set(k, label);
        };
      for (const [k, label] of now) if (names.get(k) !== label) put(k, label);
      for (const [k, label] of names) if (label && !now.has(k)) put(k, '');
    }
    if (judge.exam) {
      const e = judge.exam(d);
      if (!lastExam || stable(lastExam) !== stable(e)) (ledger.exam ??= {})[d] = lastExam = e;
    }
    if (judge.exercise) {
      const x = judge.exercise(d),
        L = (ledger.ex ??= { cardioWeeks: [], easier: [], split: {} });
      week.push(clone(x.cardio));
      // A whole week at a time (a and b are Mondays): kept only when it differs from the week before.
      if (dow(d) === 0) {
        const w = stable(week);
        if (w !== lastWeek) L.cardioWeeks.push([addD(d, -6), week]);
        lastWeek = w;
        week = [];
      }
      if (x.easier && dow(d) === 1 && !L.easier.includes(d)) L.easier.push(d);
      if (!lastSplit || stable(lastSplit.v ?? null) !== stable(x.split ?? null)) {
        L.split[d] = clone(x.split ?? null);
        lastSplit = { v: x.split ?? null };
      }
    }
    if (judge.study) {
      const x = judge.study(d),
        S = (ledger.study ??= { names: {}, first: [], blocks: {} }),
        now = new Map(x.plans.map((p) => [p.id, p.name])),
        name = (id: string, v: string): void => {
          (S.names[id] ??= []).push([d, v]);
          planNames.set(id, v);
        };
      for (const [id, v] of now) if (planNames.get(id) !== v) name(id, v);
      for (const [id, v] of planNames) if (v && !now.has(id)) name(id, '');
      const f = x.plans[0]?.id ?? '';
      if (f !== firstPlan) S.first.push([d, (firstPlan = f)]);
      // Only the day's own weekday: a block on some weekdays costs nothing on the others.
      const w = String(dow(d)),
        bs = new Map(x.blocks.map((b) => [b.id, b.p])),
        block = (id: string, p: string): void => {
          ((S.blocks[w] ??= {})[id] ??= []).push([d, p]);
          blockPlans.set(`${w}:${id}`, p);
        };
      for (const [id, p] of bs) if ((blockPlans.get(`${w}:${id}`) ?? '') !== p) block(id, p);
      for (const [k, p] of blockPlans)
        if (p && k.startsWith(`${w}:`) && !bs.has(k.slice(w.length + 1))) block(k.slice(w.length + 1), '');
    }
    if (judge.macro) {
      const m = judge.macro(d);
      // Only once meal by meal was ever used: a ledger without it reads 0.
      if ((lastMacro ?? 0) !== m) (ledger.macro ??= {})[d] = lastMacro = m;
    }
  }
  for (let ws = a; ws < b; ws = addD(ws, 7)) ledger.weeks[ws] = judge.week(ws);
}
/** After freezing the days before the ledger's old first day `at` (the plan's start moved earlier): each list back in
 *  date order, ended on `at` where the new days end with a habit or cardio the old first day didn't have, and no entry
 *  that changes nothing. */
function joinAt(ledger: Ledger, at: string): void {
  // `first`: the first day the list is read on from `at` (a weekday's blocks: that weekday's first, review 30 Dec), so
  // an entry goes in only where something changes.
  const join = <T>(list: [string, T][], none: T, first = at): [string, T][] => {
    const before = list.filter((e) => e[0] < at),
      after = list.filter((e) => e[0] >= at),
      end = before[before.length - 1];
    if (end && stable(end[1]) !== stable(none) && after[0]?.[0] !== first) after.unshift([first, none]);
    const out = [...before, ...after];
    return out.filter((e, i) => i === 0 || stable(e[1]) !== stable(out[i - 1]?.[1]));
  };
  const names = ledger.habitNames;
  if (names) for (const [k, list] of Object.entries(names)) names[k] = join(list, '');
  const S = ledger.study;
  if (S) {
    for (const [k, list] of Object.entries(S.names)) S.names[k] = join(list, '');
    S.first = join(S.first, '');
    for (const [w, ids] of Object.entries(S.blocks))
      for (const [k, list] of Object.entries(ids)) ids[k] = join(list, '', addD(at, (Number(w) + 6) % 7));
  }
  if (ledger.ex) ledger.ex.cardioWeeks = join(ledger.ex.cardioWeeks, NO_CARDIO);
}
/** The entry in effect on a day in a list of [first day, value] in date order: the last on or before it. */
function lastOn<T>(list: readonly [string, T][], d: string): [string, T] | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    if (e && e[0] <= d) return e;
  }
  return null;
}
/** The run in effect on a day: the one with the latest date on or before it. */
function latest<T>(runs: Record<string, T>, d: string): T | null {
  let best = '';
  for (const k of Object.keys(runs)) if (k <= d && k > best) best = k;
  return best ? (runs[best] ?? null) : null;
}
/** What a frozen day read from the exercise plan, or null when the day isn't frozen (or was frozen before the
 *  exercise plan was kept in the ledger). */
export function ledgerExercise(cfg: Cfg, d: string): { cardio: Frozen[]; easier: boolean; split: unknown } | null {
  const l = ledgerOf(cfg);
  if (!frozen(l, d) || !l.ex) return null;
  return {
    cardio: lastOn(l.ex.cardioWeeks, d)?.[1][(dow(d) + 6) % 7] ?? [],
    easier: l.ex.easier.includes(monday(d)),
    split: latest(l.ex.split, d),
  };
}
/** The ledger, when the history has one. */
export const ledgerOf = (cfg: Cfg): Ledger | null => historyOf(cfg)?.ledger ?? null;
const frozen = (l: Ledger | null, d: string): l is Ledger => !!l && d >= l.from && d < l.until;
/** A frozen day's row (LEDGER_DAY numbers), or null when the day isn't frozen. */
export function ledgerDay(cfg: Cfg, d: string): number[] | null {
  const l = ledgerOf(cfg);
  return frozen(l, d) ? (l.days[d] ?? EMPTY_DAY) : null;
}
/** A frozen day's targets and areas (LEDGER_TARGETS numbers), or null when the day isn't frozen. */
export function ledgerTargets(cfg: Cfg, d: string): number[] | null {
  const l = ledgerOf(cfg);
  return frozen(l, d) ? latest(l.targets, d) : null;
}
/** A daily habit's name on a frozen day, or null when the day isn't frozen or its plan didn't have the habit. */
export function ledgerHabitName(cfg: Cfg, d: string, k: string): string | null {
  const l = ledgerOf(cfg);
  return (frozen(l, d) && lastOn(l.habitNames?.[k] ?? [], d)?.[1]) || null;
}
/** A frozen day's exam date and easing before it, or null when the day isn't frozen (or was frozen before the exam
 *  was kept, I-int r4 #1). */
export function ledgerExam(cfg: Cfg, d: string): { exam: string; taper: boolean } | null {
  const l = ledgerOf(cfg),
    e = frozen(l, d) ? latest(l.exam ?? {}, d) : null;
  return e ? { exam: e[0], taper: e[1] === 1 } : null;
}
/** A frozen day's study plans (30 Dec): their ids, its first plan first, and each one's name that day; or null when
 *  the day isn't frozen. */
export function ledgerStudyPlans(cfg: Cfg, d: string): { ids: string[]; names: Record<string, string> } | null {
  const l = ledgerOf(cfg);
  if (!frozen(l, d)) return null;
  const S = l.study,
    names: Record<string, string> = {};
  for (const [id, list] of Object.entries(S?.names ?? {})) {
    const v = lastOn(list, d)?.[1];
    if (v) names[id] = v;
  }
  const first = (S && lastOn(S.first, d)?.[1]) || '';
  return { ids: [...(first ? [first] : []), ...Object.keys(names).filter((id) => id !== first)], names };
}
/** The plan of a study block on a frozen day, as its weekday's template had it ('' for none), or null when the day
 *  isn't frozen. */
export function ledgerBlockPlan(cfg: Cfg, d: string, id: string): string | null {
  const l = ledgerOf(cfg);
  return frozen(l, d) ? (lastOn(l.study?.blocks[String(dow(d))]?.[id] ?? [], d)?.[1] ?? '') : null;
}
/** A frozen day's macros tracked meal by meal (18 Dec), or null when the day isn't frozen. */
export function ledgerMacro(cfg: Cfg, d: string): boolean | null {
  const l = ledgerOf(cfg);
  return frozen(l, d) ? latest(l.macro ?? {}, d) === 1 : null;
}
/** A frozen week's row (LEDGER_WEEK numbers), by any day of the week, or null when the week isn't frozen. */
export function ledgerWeek(cfg: Cfg, d: string): number[] | null {
  const l = ledgerOf(cfg),
    ws = monday(d);
  return frozen(l, ws) ? (l.weeks[ws] ?? null) : null;
}
/** The plan after a change, with its history updated for today: what a change stores. */
export function withHistory(prev: Cfg, next: Cfg, today: string): Cfg {
  const h = record(prev, next, today),
    out = next as DatedCfg;
  if (h) out.history = h;
  else delete out.history;
  return out;
}

/** A stored history from anywhere (a saved plan, a backup), for validate.ts: junk and anything malformed go; dates
 *  must be real and in order, each once; blocks, habits and settings are cleaned by the plan's own rules. Nothing is
 *  cut by count (r5b #6): a saved plan is at most
 *  256 KB anyway, and compaction keeps the history inside its budget. Returns undefined for none, or the value
 *  untouched when it is a newer version (never downgraded). */
export function cleanHistory(raw: unknown): History | undefined | { v: number } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as { v?: unknown; changes?: unknown };
  // A newer version is kept as it is (never downgraded), up to the history's budget: anything bigger can't be a history
  // this app would have written, and is dropped rather than carried along on every save (I-int r1b #8).
  if (typeof o.v === 'number' && o.v > 1)
    return utf8Bytes(JSON.stringify(o)) <= MAX_HISTORY_BYTES ? (o as { v: number }) : undefined;
  if (o.v !== 1 || !Array.isArray(o.changes)) return undefined;
  const out: Change[] = [];
  // Each part is cleaned by the plan's own rules for it directly, not through a whole cleanCfg (I-int r1b #8: that made
  // a large history cost the Worker far more CPU than a request may use).
  let defaults: Settings | undefined;
  for (const c of o.changes) {
    if (!c || typeof c !== 'object') continue;
    const on = cleanDate((c as { on?: unknown }).on),
      b = (c as { before?: unknown }).before;
    if (!on || (out.length && on <= (out[out.length - 1]?.on ?? ''))) continue;
    if (!b || typeof b !== 'object') continue;
    const raw2 = b as { schedule?: unknown; habits?: unknown; settings?: unknown; exercise?: unknown },
      before: Change['before'] = {};
    if (raw2.schedule && typeof raw2.schedule === 'object' && !Array.isArray(raw2.schedule)) {
      const sc = raw2.schedule as Record<string, unknown>;
      for (const k of Object.keys(sc).filter((x) => /^[0-6]$/.test(x)))
        (before.schedule ??= {})[Number(k)] = cleanBlocks(sc[k]);
    }
    if (Array.isArray(raw2.habits)) before.habits = cleanHabits(raw2.habits);
    if (raw2.settings && typeof raw2.settings === 'object' && !Array.isArray(raw2.settings)) {
      const st = raw2.settings as Record<string, unknown>,
        keys = DATED_SETTINGS.filter((k) => k in st);
      for (const k of keys) {
        const out2 = (before.settings ??= {} as Partial<DatedSettings>);
        if (k === 'weighDays') out2.weighDays = cleanWeighDays(st.weighDays);
        else if (k === 'track') out2.track = cleanTrack(st.track);
        else if (k === 'show') out2.show = cleanShow(st.show);
        else if (k === 'exam') out2.exam = cleanDate(st.exam) ?? '';
        else if (k === 'studyPlans') out2.studyPlans = cleanStoredPlans(st.studyPlans);
        else if (k === 'pausedPlans')
          out2.pausedPlans = (
            Array.isArray(st.pausedPlans)
              ? [...new Set(st.pausedPlans.filter((x): x is string => typeof x === 'string' && x.length <= 40))].slice(
                  0,
                  6,
                )
              : null
          ) as never;
        else if (k === 'studyMonth')
          out2.studyMonth = (st.studyMonth == null ? null : cleanStudyMonth(st.studyMonth)) as never;
        else if (k === 'macroBy') out2.macroBy = (st.macroBy === 'meal' ? 'meal' : null) as never;
        else if (k === 'eats') out2.eats = (st.eats === 3 || st.eats === 5 || st.eats === 6 ? st.eats : null) as never;
        else if (k === 'diet') out2.diet = cleanDiet(st.diet) ?? DEFAULT_DIET;
        else if (k === 'work') out2.work = cleanWork(st.work);
        else if (k === 'setup') out2.setup = (st.setup === null ? null : cleanSetup(st.setup)) as never;
        else if (k === 'taper')
          out2.taper = typeof st.taper === 'boolean' ? st.taper : (defaults ??= defaultCfg().settings).taper;
        else {
          defaults ??= defaultCfg().settings;
          out2[k] = (cleanNum(st[k], 0, SETTING_MAX[k]) ?? defaults[k]) as never;
        }
      }
    }
    // Phase L4: the exercise plan's parts as they were (null for none; junk reads as none), or the whole plan.
    const exb = cleanExBefore(raw2.exercise);
    if (exb) before.exercise = exb;
    if (altered(before)) out.push({ on, before });
  }
  const ledger = cleanLedger((o as { ledger?: unknown }).ledger);
  return out.length || ledger ? { v: 1, changes: out, ...(ledger ? { ledger } : {}) } : undefined;
}
/** A stored exercise "before": known parts, each cleaned (null or junk: none; "Your own" packed again), or whole. */
function cleanExBefore(raw: unknown): ExBefore | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if ('whole' in r) return { whole: r.whole == null ? null : (cleanExercise(r.whole) ?? null) };
  const out: ExBefore = {};
  for (const p of EXERCISE_PARTS)
    if (p in r) {
      if (p === 'own' && isOwnDelta(r[p])) {
        const d = cleanOwnDelta(r[p]);
        out[p] = d ?? null;
        continue;
      }
      const c = r[p] == null ? undefined : cleanPart(p, r[p]);
      out[p] = c == null ? null : packPart(p, c);
    }
  return Object.keys(out).length ? out : undefined;
}
/** A stored ledger: two Mondays in order, and rows of finite numbers of the right length, by real dates between them
 *  (weeks by Monday). The caps are well above what fits in a saved plan. */
function cleanLedger(raw: unknown): Ledger | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as {
      from?: unknown;
      until?: unknown;
      days?: unknown;
      targets?: unknown;
      weeks?: unknown;
      habitNames?: unknown;
      exam?: unknown;
      ex?: unknown;
      macro?: unknown;
      study?: unknown;
    },
    from = cleanDate(o.from),
    until = cleanDate(o.until);
  if (!from || !until || from > until || dow(from) !== 1 || dow(until) !== 1) return undefined;
  const rows = (v: unknown, n: number, max: number, mondays: boolean): Record<string, number[]> => {
    const out: Record<string, number[]> = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    for (const [d, r] of Object.entries(v as Record<string, unknown>).slice(0, max))
      if (
        cleanDate(d) &&
        d >= from &&
        d < until &&
        (!mondays || dow(d) === 1) &&
        Array.isArray(r) &&
        r.length === n &&
        r.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 100_000)
      )
        out[d] = r as number[];
    return out;
  };
  // Each habit's names (review item 8): real keys (as cleanHabits keeps them), each with [day, name] by real dates in
  // the span, in order, each once; names cut as cleanHabits cuts them, and '' (not in the plan) only after a name. The
  // old copy of every name per change (`names`) is not read (beta: no old formats).
  const habitNames: Record<string, [string, string][]> = {};
  if (o.habitNames && typeof o.habitNames === 'object' && !Array.isArray(o.habitNames))
    for (const [k, raw2] of Object.entries(o.habitNames as Record<string, unknown>).slice(0, 500)) {
      if (cleanId(k) !== k || !Array.isArray(raw2)) continue;
      const list: [string, string][] = [];
      for (const e of raw2.slice(0, 4000)) {
        if (!Array.isArray(e) || e.length !== 2 || typeof e[1] !== 'string') continue;
        const [d, label] = e as [unknown, string],
          l = cleanText(label, 60);
        if (typeof d !== 'string' || !inSpan(d, from, until) || d <= (list[list.length - 1]?.[0] ?? '')) continue;
        if (l || list.length) list.push([d, l]);
      }
      if (list.length) habitNames[k] = list;
    }
  // The exam's runs: a real date or '' for none, and easing on (1) or off (0).
  const exam: Record<string, [string, number]> = {};
  if (o.exam && typeof o.exam === 'object' && !Array.isArray(o.exam))
    for (const [d, r] of Object.entries(o.exam as Record<string, unknown>).slice(0, 8000))
      if (
        cleanDate(d) &&
        d >= from &&
        d < until &&
        Array.isArray(r) &&
        r.length === 2 &&
        (r[0] === '' || cleanDate(r[0]) === r[0]) &&
        (r[1] === 0 || r[1] === 1)
      )
        exam[d] = [r[0] as string, r[1] as number];
  // Meal by meal's runs (18 Dec): 1 or 0.
  const macro: Record<string, number> = {};
  if (o.macro && typeof o.macro === 'object' && !Array.isArray(o.macro))
    for (const [d, r] of Object.entries(o.macro as Record<string, unknown>).slice(0, 8000))
      if (cleanDate(d) && d >= from && d < until && (r === 0 || r === 1)) macro[d] = r;
  return {
    from,
    until,
    days: rows(o.days, LEDGER_DAY, 8000, false),
    targets: rows(o.targets, LEDGER_TARGETS, 8000, false),
    weeks: rows(o.weeks, LEDGER_WEEK, 1200, true),
    ...(Object.keys(habitNames).length ? { habitNames } : {}),
    ...(Object.keys(exam).length ? { exam } : {}),
    ...(cleanLedgerEx(o.ex, from, until) ?? {}),
    ...(Object.keys(macro).length ? { macro } : {}),
    ...(cleanLedgerStudy(o.study, from, until) ?? {}),
  };
}

/** The ledger's study plans (30 Dec): lists of [day, value] by real dates in its span, in order, each once; ids and
 *  names as the plans' own cleaner keeps them; '' (none) only after a value. Junk goes. */
function cleanLedgerStudy(raw: unknown, from: string, until: string): { study: LedgerStudy } | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as { names?: unknown; first?: unknown; blocks?: unknown },
    obj = (v: unknown): Record<string, unknown> =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const list = (v: unknown, value: (x: unknown) => string | null): [string, string][] => {
    const out: [string, string][] = [];
    if (!Array.isArray(v)) return out;
    for (const e of v.slice(0, 4000)) {
      if (!Array.isArray(e) || e.length !== 2) continue;
      const [d, x] = e as [unknown, unknown],
        c = x === '' ? '' : value(x);
      if (c === null || typeof d !== 'string' || !inSpan(d, from, until)) continue;
      if (d <= (out[out.length - 1]?.[0] ?? '')) continue;
      if (c || out.length) out.push([d, c]);
    }
    return out;
  };
  const name = (x: unknown): string | null =>
      typeof x === 'string' && x.trim() ? cleanText(x, MAX_PLAN_NAME).trim() || null : null,
    names: Record<string, [string, string][]> = {},
    blocks: LedgerStudy['blocks'] = {};
  for (const [id, v] of Object.entries(obj(r.names)).slice(0, 200)) {
    const l = list(v, name);
    if (cleanId(id) === id && l.length) names[id] = l;
  }
  for (const [w, ids] of Object.entries(obj(r.blocks)))
    if (/^[0-6]$/.test(w))
      for (const [id, v] of Object.entries(obj(ids)).slice(0, 500)) {
        const l = list(v, cleanId);
        if (cleanId(id) === id && l.length) (blocks[w] ??= {})[id] = l;
      }
  const first = list(r.first, cleanId);
  return Object.keys(names).length || first.length || Object.keys(blocks).length
    ? { study: { names, first, blocks } }
    : undefined;
}
/** A real date from `from` up to `until`. */
const inSpan = (d: string, from: string, until: string): boolean => !!cleanDate(d) && d >= from && d < until;
/** The ledger's exercise part: frozen cardio weeks and runs by real dates in its span, Mondays for weeks. */
function cleanLedgerEx(raw: unknown, from: string, until: string): { ex: NonNullable<Ledger['ex']> } | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as { cardioWeeks?: unknown; easier?: unknown; split?: unknown },
    span = (d: string): boolean => inSpan(d, from, until),
    ex: NonNullable<Ledger['ex']> = { cardioWeeks: [], easier: [], split: {} };
  // The cardio weeks (review item 8b): by Mondays in order, each once, seven days of up to seven sessions, junk sessions
  // dropped. The old copy of each day's sessions (`cardio`) is not read (beta: no old formats).
  if (Array.isArray(r.cardioWeeks))
    for (const e of r.cardioWeeks.slice(0, 1200)) {
      if (!Array.isArray(e) || e.length !== 2) continue;
      const [d, week] = e as [unknown, unknown];
      if (typeof d !== 'string' || !span(d) || dow(d) !== 1) continue;
      if (d <= (ex.cardioWeeks[ex.cardioWeeks.length - 1]?.[0] ?? '')) continue;
      if (!Array.isArray(week) || week.length !== 7 || !week.every((x) => Array.isArray(x))) continue;
      ex.cardioWeeks.push([
        d,
        (week as unknown[][]).map((day) =>
          day
            .slice(0, 7)
            .map(cleanFrozen)
            .filter((x): x is Frozen => !!x),
        ),
      ]);
    }
  if (Array.isArray(r.easier))
    ex.easier = [...new Set(r.easier.filter((d): d is string => typeof d === 'string' && span(d) && dow(d) === 1))]
      .sort()
      .slice(0, 1200);
  if (r.split && typeof r.split === 'object' && !Array.isArray(r.split))
    for (const [d, v] of Object.entries(r.split as Record<string, unknown>).slice(0, 2000))
      if (span(d)) ex.split[d] = v == null ? null : (cleanPart('split', v) ?? null);
  return { ex };
}
/** The dates from `a` to `b`, inclusive. */
export function datesFrom(a: string, b: string): string[] {
  const out: string[] = [];
  for (let d = a; d <= b; d = addD(d, 1)) out.push(d);
  return out;
}
