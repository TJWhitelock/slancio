// Plan logic: weeks and blocks, what to train next, weight targets, daily ticks, weekly totals.
// Pure reads of the store; nothing here changes data.
import { anyHabit, habitDone } from './habits.ts';
import {
  addD,
  dayName,
  diffD,
  dow,
  earlier,
  fmtS,
  later,
  mins,
  pad,
  today,
  wkStart,
} from '../../shared/model/dates.ts';
import { CLASS_ID, SLOTS, blockIn, lighterIn, shapeFor, type Shape } from '../../shared/model/defaults.ts';
import { allDays, body, cfg, readDay } from './docs.ts';
import type { Block, Exercise, Extra, GymLog, Kind, Mfp, SetLog, Slot, Track } from '../../shared/model/types.ts';

/** Protein counts as on target at 90% of the target or more. The one rule for every screen. */
export const PROTEIN_OK = 0.9;

export const classLabel = (): string => cfg().settings.className || 'Class';
/** Whether to mention blood results in privacy, backup and delete wording: the feature is on, or some are stored. */
export const hasBloods = (): boolean => cfg().flags.bloods || body().bloods.length > 0;
/** "barre class" → "Barre class". */
export const cap = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);
/** The class's own name, or '' when it has none ('Class' is the name a plan gets when none was given). */
const className = (): string => {
  const n = cfg().settings.className;
  return n && n !== 'Class' ? n : '';
};
/** "Barre class", or "class" when it has no name: for "Log Barre class", "Log class". */
export const classNoun = (): string => (className() ? `${className()} class` : 'class');
/** "Barre classes", or "classes": for "1 of 2 classes". */
export const classesNoun = (): string => (className() ? `${className()} classes` : 'classes');
/** "Barre classes a week", or "Classes a week" when the class has no name. */
export const classesLabel = (): string => {
  const n = cfg().settings.className;
  return n && n !== 'Class' ? `${n} classes a week` : 'Classes a week';
};
export const blockMinutes = (b: Block): number => mins(b.s, b.e) || b.m || 0;
export const planStart = (): string => wkStart(cfg().settings.start || today());
export const weekNo = (d: string): number => Math.floor(diffD(d, planStart()) / 7) + 1;

export interface Phase {
  name: string;
  blk: number;
  light?: boolean;
  tip?: string;
}
/** The plan's shape, from its length in the settings. */
export const planShape = (): Shape => shapeFor(cfg().settings.weeks);
export function phase(w: number): Phase {
  const s = planShape();
  if (w < 1) return { name: `Starts ${fmtS(planStart())}`, blk: 1 };
  if (w <= s.settleIn)
    return { name: 'Settle in', blk: 1, tip: 'Use your current weights. Stop every set with 2 reps left.' };
  if (lighterIn(w, s)) return { name: 'Lighter week', blk: blockIn(w, s), light: true };
  if (w <= s.weeks) return { name: `Block ${blockIn(w, s)}`, blk: blockIn(w, s) };
  return { name: 'Plan complete', blk: blockIn(s.weeks, s) };
}
/** The weeks each block covers, e.g. [[1, 9], [10, 18], [19, 26]]. A short plan has fewer blocks. */
export function blockRanges(s: Shape = planShape()): [number, number][] {
  const ends = [...s.lighter, s.weeks];
  return ends.map((e, i) => [i ? (ends[i - 1] ?? 0) + 1 : 1, e]);
}
/** "weeks 1–9", or "week 4" for a block of one week. */
export const weeksText = ([a, b]: [number, number]): string => (a === b ? `week ${a}` : `weeks ${a}–${b}`);
/** The choices for which weeks an exercise runs in, named by the blocks this plan has. Block 2 only is off (but
 *  still listed) when the plan is too short to have a block 2. */
export function blkChoices(s: Shape = planShape()): { v: '' | '1,3' | '2'; l: string; off: boolean }[] {
  const br = blockRanges(s),
    odd = [1, 3].filter((b) => br[b - 1]),
    two = br[1];
  return [
    { v: '', l: `All ${s.weeks} weeks`, off: false },
    {
      v: '1,3',
      l: `${odd.length > 1 ? 'Blocks' : 'Block'} ${odd.join(' and ')} (${odd
        .map((b, i) => {
          const r = br[b - 1] as [number, number];
          return i ? (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`) : weeksText(r);
        })
        .join(' and ')})`,
      off: false,
    },
    { v: '2', l: `Block 2 only (${two ? weeksText(two) : `not in a ${s.weeks}-week plan`})`, off: !two },
  ];
}
/** "blocks 1 and 3", naming only the blocks this plan has. */
export function blkText(blk: number[], s: Shape = planShape()): string {
  const n = blockRanges(s).length,
    have = blk.filter((b) => b <= n);
  if (!have.length) return `block ${blk.join(' and ')} (not in this plan)`;
  return `${have.length > 1 ? 'blocks' : 'block'} ${have.join(' and ')}`;
}
/** The last day of the plan. */
export const planEnd = (): string => addD(planStart(), cfg().settings.weeks * 7 - 1);

export const timeOf = (b: { s?: string; e?: string; txt?: string }, fallback = 'Any time'): string =>
  b.txt || (b.s || '') + (b.e ? `–${b.e}` : '') || fallback;

/** Which areas the person tracks. */
export const tracking = (): Track => cfg().settings.track;
/** Whether a kind of block belongs to an area that is switched off (workouts with training, study with study). */
export function hiddenKind(k: Kind, t: Track = tracking()): boolean {
  return (k === 'gym' && !t.train) || (k === 'study' && !t.study);
}
/** The day's blocks, without any from an area that is switched off. The weekly plan itself keeps them, so they come
 *  back when the area is switched on again. */
export function blocksFor(d: string): { base: Block[]; extra: Extra[]; skip: Record<string, { to: string }> } {
  const rec = readDay(d),
    t = tracking();
  const base = (cfg().schedule[dow(d)] ?? [])
    .filter((b) => !hiddenKind(b.kind, t))
    .sort((a, b) => (a.s || '').localeCompare(b.s || ''));
  return { base, extra: (rec.extra ?? []).filter((x) => !hiddenKind(x.kind, t)), skip: rec.skip ?? {} };
}
/** Whether a tab is shown: Train only with training on, Eat only with food on, Study only with study on. */
export function tabShown(tab: string, t: Track = tracking()): boolean {
  return tab === 'gym' ? t.train : tab === 'food' ? t.food !== 'off' : tab === 'study' ? t.study : true;
}
/** MyFitnessPal totals count as entered once any one of the numbers is filled in. */
export const totalsIn = (m: Mfp | undefined): boolean => !!m && [m.kcal, m.p, m.c, m.f, m.fi].some((x) => x != null);

export interface MealView {
  id: string;
  n: string;
  kcal: number;
  p: number;
  done?: boolean;
  out?: boolean;
  nomac?: boolean;
  own?: boolean;
  c?: number;
  f?: number;
  fi?: number;
}
export function mealFor(d: string, slot: Slot): MealView {
  const rec = readDay(d),
    m = rec.meals?.[slot];
  if (m?.done) return m;
  const pick = rec.pick?.[slot] ?? cfg().picks[dow(d)]?.[slot];
  if (pick === 'out') return { id: 'out', n: 'Eating out', kcal: 0, p: 0, out: true };
  const opts = cfg().meals[slot] ?? [];
  const o = opts.find((x) => x.id === pick) ?? opts[0];
  return o ? { id: o.id, n: o.n, kcal: o.kcal, p: o.p } : { id: '', n: 'No option set', kcal: 0, p: 0 };
}

export interface Totals {
  kcal: number;
  p: number;
  c: number | null;
  f: number | null;
  fi: number | null;
  any: boolean;
  mfp: boolean;
  est: boolean;
}
export function foodTotals(d: string): Totals {
  const rec = readDay(d);
  if (rec.mfp) {
    const m = rec.mfp;
    return { kcal: m.kcal ?? 0, p: m.p ?? 0, c: m.c, f: m.f, fi: m.fi, any: true, mfp: true, est: false };
  }
  let kcal = 0,
    p = 0,
    any = false,
    est = false;
  const x: { c: number | null; f: number | null; fi: number | null } = { c: null, f: null, fi: null };
  for (const s of SLOTS) {
    const m = rec.meals?.[s];
    if (m?.done) {
      kcal += m.kcal || 0;
      p += m.p || 0;
      any = true;
      if (m.nomac || m.out) est = true;
      for (const k of ['c', 'f', 'fi'] as const) {
        const v = m[k];
        if (v != null) x[k] = (x[k] ?? 0) + v;
      }
    }
  }
  for (const f of rec.food ?? []) {
    kcal += f.kcal || 0;
    p += f.p || 0;
    any = true;
  }
  return { kcal, p, ...x, any, mfp: false, est };
}

/** Whether a workout record has anything logged: a set done or a weight typed in. Clearing it would lose these. */
export const setsIn = (g: GymLog | undefined): boolean =>
  Object.values(g?.sets ?? {}).some((a) => a.some((x) => !!x && ((x.r ?? 0) > 0 || x.w != null)));

/** A workout key: not the class, not "not training" (none), not nothing. */
export const isWorkout = (choice: string | undefined): boolean => !!choice && choice !== 'none' && choice !== CLASS_ID;

/** The day's gym record as Train and Today should show it: a workout started from one since replaced by a programme,
 *  with nothing logged yet, counts as not started, so the new programme's session is offered instead of an empty one. */
export function activeGym(d: string): GymLog | undefined {
  const g = readDay(d).gym;
  if (
    g &&
    !g.done &&
    isWorkout(g.choice) &&
    !cfg().workouts[g.choice] &&
    // The same test as setsLogged, so a typed weight is never dropped without asking.
    !setsIn(g)
  )
    return undefined;
  return g;
}
/** The day's workout while it is under way: chosen (a workout, not the class or a rest day) and not finished yet.
 *  This is what workout mode shows, and what the "Workout in progress" bar is about on today. Never on a day still
 *  to come: a workout starts only on its day (one chosen ahead by an older version is only planned). */
export function workoutUnderWay(d: string): GymLog | undefined {
  if (d > today()) return undefined;
  const g = activeGym(d);
  return g && !g.done && isWorkout(g.choice) ? g : undefined;
}
/** A workout was done that day: any finished session that isn't the class or a rest day, including one from
 *  workouts since replaced by a programme. */
export const liftDone = (d: string): boolean => {
  const g = readDay(d).gym;
  return !!g?.done && isWorkout(g.choice);
};

/* ----- the exam fortnight ----- */
/** Easing is on: an exam date, the setting on, and training tracked. */
const easing = (): boolean => {
  const s = cfg().settings;
  return s.taper && !!s.exam && s.track.train;
};
/** The days from two weeks before the exam up to the exam itself, when easing is on: how many days to go (0 on exam
 *  day), or null outside them. */
export function examFortnight(d: string): number | null {
  if (!easing()) return null;
  const n = diffD(cfg().settings.exam, d);
  return n >= 0 && n <= 13 ? n : null;
}
/** A week eased for the exam: at least four of its days are in the exam fortnight (the overlap of the week with the
 *  fourteen days up to the exam). */
export function taperWeek(d: string): boolean {
  if (!easing()) return false;
  const ws = wkStart(d),
    exam = cfg().settings.exam,
    from = addD(exam, -13),
    a = later(ws, from),
    b = earlier(addD(ws, 6), exam);
  return a <= b && diffD(b, a) + 1 >= 4;
}
/** How long a gym session is planned for, in minutes: the average of the gym blocks in the week, or an hour. */
export function sessionMinutes(): number {
  const ms = Object.values(cfg().schedule)
    .flat()
    .filter((b) => b.kind === 'gym')
    .map(blockMinutes)
    .filter((m) => m > 0);
  return ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 60;
}
/** The study minutes an exam week gains from its dropped session (0 in other weeks). */
export function freedStudy(d: string): number {
  if (!taperWeek(d)) return 0;
  const ws = wkStart(d);
  let avail = 0;
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i);
    if (!readDay(x).off && (cfg().schedule[dow(x)] ?? []).some((b) => b.kind === 'gym')) avail++;
  }
  return liftPlan(d, avail, true).freed;
}
/** Lifts for the week out of the days with a gym slot, one fewer in an exam week (never below one), and the study
 *  minutes that frees up. Pass `eased` when the caller already knows the week is an exam week. */
export function liftPlan(
  d: string,
  avail: number,
  eased = taperWeek(d),
  busy = busyWeek(d),
): { lifts: number; freed: number } {
  const base = Math.min(cfg().settings.lifts, avail);
  // A busy week also drops one (not a second one in an exam week), but its time isn't moved to study.
  if (!(eased || busy) || base <= 1) return { lifts: base, freed: 0 };
  return { lifts: base - 1, freed: eased ? sessionMinutes() : 0 };
}
/** A week planned as busy: a workout fewer and half the study target. */
export const busyWeek = (d: string): boolean => cfg().busy.includes(wkStart(d));

export interface WeekStats {
  ws: string;
  study: number;
  studyTarget: number;
  off: number;
  lifts: number;
  liftTarget: number;
  classes: number;
  classTarget: number;
  prot: number;
  brisk: number;
  briskTarget: number;
}
/** The week's figures and targets. `busy` asks what they would be with the week planned as busy (or not). */
export function weekStats(d: string, busy = busyWeek(d)): WeekStats {
  const ws = wkStart(d),
    s = cfg().settings;
  let study = 0,
    off = 0,
    lifts = 0,
    classes = 0,
    prot = 0,
    avail = 0,
    brisk = 0,
    openToExam = 0;
  for (let i = 0; i < 7; i++) {
    const x = addD(ws, i),
      rec = readDay(x);
    if (rec.off) off++;
    else {
      if (!s.exam || x <= s.exam) openToExam++;
      if ((cfg().schedule[dow(x)] ?? []).some((b) => b.kind === 'gym')) avail++;
    }
    for (const t of Object.values(rec.t ?? {})) if (t.k === 'study') study += t.m || 0;
    for (const e of rec.extra ?? []) if (e.done && e.kind === 'study') study += e.mins || 0;
    if (liftDone(x)) lifts++;
    if (rec.gym?.done && rec.gym.choice === CLASS_ID) classes++;
    if (s.protein > 0 && foodTotals(x).p >= s.protein * PROTEIN_OK) prot++;
    brisk += rec.brisk || 0;
  }
  // An exam week: a lift fewer, and the session's time added to study (only if there is a study target to add to).
  const lp = liftPlan(d, avail, taperWeek(d), busy),
    liftTarget = lp.lifts,
    classTarget = Math.min(s.pilates, Math.max(0, avail - Math.min(s.lifts, avail))),
    // The freed time is due in full on the days up to the exam that aren't off (as in the daily figures); days off
    // only scale the ordinary target.
    freedHours = s.studyMin > 0 && openToExam > 0 ? lp.freed / 60 : 0;
  const studyTarget = Math.round((((busy ? 0.5 : 1) * s.studyMin * (7 - off)) / 7 + freedHours) * 2) / 2;
  const briskTarget = Math.round((s.brisk * (7 - off)) / 7 / 5) * 5;
  return { ws, study, studyTarget, off, lifts, liftTarget, classes, classTarget, prot, brisk, briskTarget };
}

export function lastSets(exId: string, before: string): { d: string; sets: SetLog[] } | null {
  const ds = allDays();
  for (let i = ds.length - 1; i >= 0; i--) {
    const day = ds[i] as string;
    if (day >= before) continue;
    const s = readDay(day).gym?.sets?.[exId]?.filter((x) => x && (x.r ?? 0) > 0);
    if (s?.length) return { d: day, sets: s };
  }
  return null;
}

export function suggestion(d: string): { choice: string; warn: string } {
  const st = weekStats(d),
    W = cfg().workouts,
    order = cfg().order.filter((k) => W[k]);
  if (st.lifts >= st.liftTarget && st.classes < st.classTarget) return { choice: CLASS_ID, warn: '' };
  const ds = allDays();
  let last: string | null = null;
  for (let i = ds.length - 1; i >= 0; i--) {
    const x = ds[i] as string;
    if (x < d && liftDone(x)) {
      last = readDay(x).gym?.choice ?? null;
      break;
    }
  }
  let next = order[(order.indexOf(last ?? '') + 1) % order.length] ?? order[0] ?? '';
  const y = readDay(addD(d, -1)).gym;
  let warn = '';
  if (W[next]?.lower && y?.done && W[y.choice]?.lower) {
    const up = order.find((k) => !W[k]?.lower);
    if (up) {
      next = up;
      warn = 'You trained legs yesterday, so today is an upper day.';
    }
  }
  return { choice: next, warn };
}

export function exFor(key: string, d: string): Exercise[] {
  const w = cfg().workouts[key];
  if (!w) return [];
  const ph = phase(weekNo(d));
  return w.items
    .filter((e) => !e.blk || e.blk.includes(ph.blk))
    .map((e) => ({ ...e, sets: ph.light || examFortnight(d) != null ? Math.max(1, e.sets - 1) : e.sets }));
}

export interface Target {
  w: number | null;
  txt: string;
  up: boolean;
  lt?: string;
}
export function target(e: Exercise, d: string): Target {
  const last = lastSets(e.id, d);
  if (!last)
    return {
      w: e.w,
      txt: e.w != null ? `Start at ${e.w} kg` : `Pick a weight you can do for ${e.lo} good reps`,
      up: false,
    };
  const w = Math.max(...last.sets.map((s) => s.w || 0)) || null;
  const all = last.sets.length >= e.sets && last.sets.every((s) => (s.r ?? 0) >= e.hi);
  const lt = `Last time: ${last.sets.map((s) => (s.w ? `${s.w} kg × ` : '') + s.r).join(', ')}`;
  // In the exam fortnight the weights hold: keep what was lifted, no increases.
  if (examFortnight(d) != null)
    return {
      w,
      txt: w ? `Keep ${w} kg: exam fortnight, no increases` : 'Same as last time: exam fortnight',
      up: false,
      lt,
    };
  if (all && w && e.step > 0) return { w: w + e.step, txt: `Add weight today: ${w + e.step} kg`, up: true, lt };
  if (all) return { w, txt: 'You hit every rep. Add a rep or use a stronger band.', up: true, lt };
  return { w, txt: `${w ? `Stay at ${w} kg and ` : ''}aim for more reps`, up: false, lt };
}

export function setVals(
  e: Exercise,
  i: number,
  tg: Target,
  g: GymLog,
  last: { sets: SetLog[] } | null,
): { w: number | null; r: number; done: boolean } {
  const sv = g.sets?.[e.id]?.[i] ?? {},
    done = (sv.r ?? 0) > 0;
  const w = sv.w != null ? sv.w : tg.w;
  const lr = last?.sets[i]?.r ?? null;
  const r = done ? (sv.r ?? 0) : sv.pr != null ? sv.pr : tg.up && e.step > 0 ? e.lo : lr || e.lo;
  return { w, r, done };
}
export const setsDone = (e: Exercise, g: GymLog): number => {
  const a = g.sets?.[e.id] ?? [];
  let n = 0;
  for (let i = 0; i < e.sets; i++) if ((a[i]?.r ?? 0) > 0) n++;
  return n;
};
export const exDone = (e: Exercise, g: GymLog): boolean => setsDone(e, g) >= e.sets;

/* The rules for what counts on a day, kept in one place. "Nice to do" (optional) is neither a task nor a reminder:
   it counts only once it is done. */
/** Must be done to finish the day: tasks, study and the gym session. */
export const isTask = (k: Kind): boolean => k === 'routine' || k === 'study' || k === 'gym';
/** Shown on the day but never ticked or counted: reminders and free time. */
export const isReminder = (k: Kind): k is 'note' | 'free' => k === 'note' || k === 'free';
/** The gym is settled for the day once the workout is done or a rest day is chosen. */
export const gymSettled = (g: GymLog | undefined): boolean => !!g && (g.choice === 'none' || !!g.done);
export interface Count {
  done: number;
  total: number;
}
export interface DayCounts {
  /** Everything on the schedule, the workout included. */
  sched: Count;
  /** Just the workout (part of sched). */
  train: Count;
  meals: Count;
  habits: Count;
  done: number;
  total: number;
}

/** One set of numbers for a day, used by the ring, each section and the day strip, so they always add up. */
export function dayCounts(d: string): DayCounts {
  const rec = readDay(d),
    b = blocksFor(d),
    s = cfg().settings,
    sh = s.show,
    tr = s.track;
  const sched = { done: 0, total: 0 },
    train = { done: 0, total: 0 },
    meals = { done: 0, total: 0 },
    habits = { done: 0, total: 0 };
  if (!rec.off) {
    for (const x of b.base) {
      if (b.skip[x.id]) continue;
      if (x.kind === 'gym') {
        sched.total++;
        train.total++;
        if (gymSettled(rec.gym)) {
          sched.done++;
          train.done++;
        }
      } else if (isTask(x.kind)) {
        sched.total++;
        if (rec.t?.[x.id]) sched.done++;
      } else if (x.kind === 'optional' && rec.t?.[x.id]) {
        sched.total++;
        sched.done++;
      }
    }
    for (const x of b.extra) {
      if (x.kind === 'optional') {
        if (x.done) {
          sched.total++;
          sched.done++;
        }
        continue;
      }
      if (isReminder(x.kind)) continue;
      sched.total++;
      if (x.done) sched.done++;
    }
    for (const h of tr.habits ? cfg().habits : []) {
      if (sh[h.k] === false) continue;
      habits.total++;
      if (habitDone(h, rec)) habits.done++;
    }
    if (tr.habits && sh.brisk !== false) {
      habits.total++;
      if (rec.brisk) habits.done++;
    }
    if (tr.weight && sh.weigh !== false && s.weighDays.includes(dow(d))) {
      habits.total++;
      if (rec.w) habits.done++;
    }
  }
  // Food is the meals ticked, or in MyFitnessPal mode one item: the day's totals. A day off asks for nothing but
  // still counts what was logged.
  if (tr.food === 'mfp') {
    const inn = totalsIn(rec.mfp);
    if (!rec.off || inn) meals.total++;
    if (inn) meals.done++;
  } else if (tr.food === 'meals')
    for (const sl of SLOTS) {
      if (!rec.off) meals.total++;
      if (rec.meals?.[sl]?.done) {
        meals.done++;
        if (rec.off) meals.total++;
      }
    }
  return {
    sched,
    train,
    meals,
    habits,
    done: sched.done + meals.done + habits.done,
    total: sched.total + meals.total + habits.total,
  };
}

/** The day ring's four parts. They add up to the day's totals: Plan is the schedule without the workout, and Move is
 *  the daily habits (steps, brisk walking, weigh-in). */
export function ringParts(c: DayCounts): { plan: Count; train: Count; eat: Count; move: Count } {
  return {
    plan: { done: c.sched.done - c.train.done, total: c.sched.total - c.train.total },
    train: c.train,
    eat: c.meals,
    move: c.habits,
  };
}

/** The ring's parts that are switched on, in order. Plan (the schedule) is always there. */
export type PartKey = 'plan' | 'train' | 'eat' | 'move';
export function activeParts(t: Track = tracking()): PartKey[] {
  const out: PartKey[] = ['plan'];
  if (t.train) out.push('train');
  if (t.food !== 'off') out.push('eat');
  // Move holds the habits and the weigh-in, so it shows when either is on.
  if (t.habits || t.weight) out.push('move');
  return out;
}

/** A day is on plan when it is a day off or at least 80% of it is done. Null when nothing was planned. */
export function onPlan(d: string): boolean | null {
  if (readDay(d).off) return true;
  const c = dayCounts(d);
  return c.total ? c.done / c.total >= 0.8 : null;
}
export type WeekDayState = 'on' | 'missed' | 'today' | 'future' | 'before';
/** This week so far. Days before today count either way; today counts only once it is on plan, so the number never
 *  drops just because the day isn't finished yet. Days before the plan started are left out. */
export function weekOnPlan(
  d: string,
  /** The day to treat as today (by default `d`): days before it count either way, it counts once on plan. */
  now = d,
): {
  on: number;
  of: number;
  days: { d: string; f: number; state: WeekDayState }[];
} {
  const start = cfg().settings.start || '';
  let on = 0,
    of = 0;
  const days = Array.from({ length: 7 }, (_, i) => {
    const x = addD(wkStart(d), i),
      c = dayCounts(x),
      f = readDay(x).off ? 1 : c.total ? c.done / c.total : 0;
    let state: WeekDayState;
    if (x > now) state = 'future';
    else if (start && x < start) state = 'before';
    else {
      const p = onPlan(x);
      if (x === now) state = p ? 'on' : 'today';
      else state = p ? 'on' : 'missed';
      if (p !== null && (x < now || p)) of++;
      if (p) on++;
    }
    return { d: x, f: Math.min(1, f), state };
  });
  return { on, of, days };
}

/** Whether anything was done on a day, counting only the areas that are tracked (in MyFitnessPal mode, the totals). */
function anyActivity(d: string): boolean {
  const r = readDay(d),
    t = tracking();
  return !!(
    Object.values(r.t ?? {}).some((x) => !hiddenKind(x.k, t)) ||
    (t.food === 'meals' && r.meals && SLOTS.some((s) => r.meals?.[s]?.done)) ||
    (t.food === 'mfp' && totalsIn(r.mfp)) ||
    (t.train && r.gym?.done) ||
    (t.habits && anyHabit(r)) ||
    (r.extra ?? []).some((e) => e.done && !hiddenKind(e.kind, t))
  );
}
/** Days in a row with something done. Days off are skipped, and each week (Monday to Sunday) forgives one missed day,
 *  so a single rest day never resets it. */
export function streak(): number {
  let n = 0,
    d = today();
  if (!anyActivity(d) && !readDay(d).off) d = addD(d, -1);
  const rested = new Set<string>();
  let lastRested = false;
  for (let i = 0; i < 400; i++) {
    if (readDay(d).off) {
      d = addD(d, -1);
      continue;
    }
    if (!anyActivity(d)) {
      // One rest day a week, and never two in a row (a missed Sunday and Monday are in different weeks).
      const wk = wkStart(d);
      if (rested.has(wk) || lastRested) break;
      rested.add(wk);
      lastRested = true;
      d = addD(d, -1);
      continue;
    }
    lastRested = false;
    n++;
    d = addD(d, -1);
  }
  return n;
}

export function weeklyAvg(from: string, to: string): { d: string; v: number; n: number }[] {
  const m: Record<string, number[]> = {};
  for (const d of allDays()) {
    if (d < from || d > to) continue;
    const w = readDay(d).w;
    if (!w) continue;
    (m[wkStart(d)] ??= []).push(w);
  }
  return Object.keys(m)
    .sort()
    .map((k) => {
      const a = m[k] ?? [];
      return { d: k, v: a.reduce((x, y) => x + y, 0) / a.length, n: a.length };
    });
}

/** Study hours still owed this week that have no slot left to cover them. */
export function studyGap(date: string): { owed: number; free: string[] } | null {
  if (!tracking().study) return null;
  const st = weekStats(date),
    owed = Math.max(0, st.studyTarget * 60 - st.study);
  if (!(owed > 0) || st.ws !== wkStart(today())) return null;
  let left = 0;
  const free: string[] = [],
    from = date > today() ? date : today();
  for (let i = 0; i < 7; i++) {
    const x = addD(st.ws, i);
    if (x < from || readDay(x).off) continue;
    const b = blocksFor(x),
      rec = readDay(x);
    for (const k of b.base) {
      if (k.kind === 'study' && !b.skip[k.id] && !rec.t?.[k.id]) left += blockMinutes(k);
      if (k.kind === 'free') free.push(`${dayName(dow(x))} ${k.s}–${k.e}`);
    }
    for (const k of b.extra) if (!k.done && k.kind === 'study') left += k.mins || 0;
  }
  if (left >= owed) return null;
  return { owed: owed - left, free };
}

/** Reminders for Today: measurements, photos, lighter weeks and the plan's own cards. */
export function lastMeasure(): string | null {
  const m = body().meas;
  return m.length ? (m[m.length - 1]?.d ?? null) : null;
}
export function lastPhoto(): string | null {
  const p = body().photos;
  return p.length ? (p[p.length - 1] ?? null) : null;
}

/** The block happening now, or the next one today, for the Now card. Null when nothing is left. */
export interface NowItem {
  kind: 'base' | 'extra';
  id: string;
  label: string;
  s: string;
  e: string;
  blockKind: Kind;
  current: boolean;
}
/** "07:00" → "07:30" (never past "24:00"). */
export const later30 = (hhmm: string): string => {
  const m = Math.min(24 * 60, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + 30);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
export function nowItem(d: string, hhmm: string): NowItem | null {
  const rec = readDay(d),
    b = blocksFor(d);
  if (rec.off) return null;
  const items: NowItem[] = [];
  for (const x of b.base) {
    if (b.skip[x.id] || !x.s || isReminder(x.kind)) continue;
    const done = x.kind === 'gym' ? gymSettled(rec.gym) : !!rec.t?.[x.id];
    if (!done)
      items.push({ kind: 'base', id: x.id, label: x.label, s: x.s, e: x.e, blockKind: x.kind, current: false });
  }
  for (const x of b.extra)
    if (!x.done && x.s && !isReminder(x.kind))
      items.push({ kind: 'extra', id: x.id, label: x.label, s: x.s, e: x.e, blockKind: x.kind, current: false });
  items.sort((p, q) => p.s.localeCompare(q.s));
  // An item with no end time (waking up, going to bed) counts as happening for 30 minutes from its start.
  const cur = items.find((x) => x.s <= hhmm && hhmm < (x.e || later30(x.s)));
  if (cur) return { ...cur, current: true };
  return items.find((x) => x.s >= hhmm) ?? null;
}
