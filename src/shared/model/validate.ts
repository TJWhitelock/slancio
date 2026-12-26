// Everything loaded from the server, this phone's storage or a backup passes through here.
// Each field is checked for type, length and range, and anything unexpected is dropped,
// so a damaged or malicious file cannot put code or odd values into the app.
import { cleanKit, EXERCISES, type Level } from './library.ts';
import { isMonthName } from '../limits.ts';
import { iso, pd, uid } from './dates.ts';
import { ALL_SLOTS, KINDS, LOOKS, MAX_EXTRA, OFFS, SLOTS, defaultCfg } from './defaults.ts';
import { ALLERGENS, cleanPrefs } from './prefs.ts';
import { cleanTint } from './tint.ts';
import { cleanHistory } from './history.ts';
import { cleanIdeas } from './ideas.ts';
import { cleanCoach } from './coach.ts';
import { cleanGoals } from './goals.ts';
import { SPLIT_KEYS } from './splits.ts';
import { cleanRewards } from './rewards.ts';
import { cleanAnswers } from './trainer.ts';
import { cleanLogs, cleanRoutes } from './cardio.ts';
import { cleanExercise, loadExercise } from './exercise.ts';
import {
  cleanExamPace,
  cleanPapers,
  cleanStoredPlans,
  cleanStudyMonth,
  cleanTopics,
  isStudyType,
} from './studyplans.ts';
import { cleanDiet, cleanHas, cleanMealTimes, legacyDiet } from './diet.ts';
import { cleanWork } from './work.ts';
import { cleanPhysio, cleanPhysioTicks } from './physio.ts';
import { cleanFoodPrefs } from './foodprefs.ts';
import { cleanLeaveOut } from './leaveout.ts';
import {
  type CalcAnswers,
  NUM_SETTINGS,
  type Look,
  type AnyStored,
  type Block,
  type Habit,
  type HabitWhen,
  type Body,
  type Card,
  type Cfg,
  type Day,
  type DocName,
  type Effort,
  EFFORTS,
  HOLDS,
  type Docs,
  type Exercise,
  type GymLog,
  type Kind,
  type MealLog,
  type MealOpt,
  type Month,
  type MonthName,
  type Off,
  type Pair,
  type SetLog,
  type Setup,
  type SetupArea,
  type Slot,
  type Stored,
  type Track,
  type Units,
  type Workout,
} from './types.ts';

type Obj = Record<string, unknown>;
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const own = (o: object, k: string): boolean => Object.hasOwn(o, k);
const OLD_COLOURS: Record<string, Look> = { plum: 'berry', rust: 'berry', teal: 'sage', indigo: 'ocean' };
/** The festive colour (door 24, before festive mode, 15 Dec) is Berry again, in the same theme. */
const OLD_LOOKS: Record<string, Look> = { festive: 'berry', festiveDark: 'night' };

/** A study subject: text only, trimmed, at most 40 characters ('' if none). */
const cleanSub = (v: unknown): string => (typeof v === 'string' ? cleanText(v, 40).trim() : '');
/** A study session's topics (study round two): names, each once, at most 10; one name on its own is read as a list. */
const cleanTopicList = (v: unknown): string[] =>
  (Array.isArray(v) ? v.slice(0, 20) : [v])
    .map(cleanSub)
    .filter((x, i, a) => x && a.indexOf(x) === i)
    .slice(0, 10);
export const cleanText = (v: unknown, n = 120): string =>
  (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: removing control characters is the point of this line
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, n);
export const cleanNum = (v: unknown, lo: number, hi: number): number | null => {
  if (typeof v === 'string' && v.trim() !== '') v = Number(v);
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null;
};
export const cleanId = (v: unknown): string | null =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) && !BAD.has(v) ? v : null;
export const cleanTime = (v: unknown): string =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '';
export const cleanDate = (v: unknown): string | null =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && iso(pd(v)) === v ? v : null;
export const asObject = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
/** The highest goal a counted or timed habit can have, and the most a day can log for one. */
export const MAX_HABIT_GOAL = 10_000;
export const MAX_HABIT_NUM = 100_000;
/** Keys the built-in daily items use on Today, so a habit can't take one. */
const RESERVED_HABIT = new Set(['brisk', 'weigh', 'period']);
export const asList = (v: unknown, n: number): unknown[] => (Array.isArray(v) ? v.slice(0, n) : []);
const cleanKind = (v: unknown): Kind => (typeof v === 'string' && own(KINDS, v) ? (v as Kind) : 'routine');

/** The most each number setting can be: anything larger is not kept. Settings' sheets say so before saving. */
export const SETTING_MAX: Record<(typeof NUM_SETTINGS)[number], number> = {
  kcal: 20000,
  protein: 1000,
  studyMin: 168,
  steps: 200000,
  lifts: 14,
  pilates: 14,
  carbs: 2000,
  fat: 1000,
  fibre: 500,
  brisk: 10080,
};

/* ----- parts of the plan, cleaned on their own (cleanCfg, and Phase I's history, which cleans many of them) ----- */
/** Weigh-in weekdays: up to 7, each 0 to 6. */
export const cleanWeighDays = (v: unknown): number[] =>
  asList(v, 7)
    .map((x) => cleanNum(x, 0, 6))
    .filter((x): x is number => x != null)
    .map(Math.round);
/** Which daily items show: up to 30 short keys, each on unless false. */
export function cleanShow(v: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {},
    sh = asObject(v);
  for (const k of Object.keys(sh).slice(0, 30)) if (cleanId(k)) out[k] = sh[k] !== false;
  return out;
}
/** The areas tracked. Missing or strange: everything on, food as meals, so plans from before this setting are
 *  unchanged. */
export function cleanTrack(v: unknown): Track {
  const tr = asObject(v),
    habitsOn = tr.habits !== false;
  return {
    train: tr.train !== false,
    study: tr.study !== false,
    habits: habitsOn,
    food: tr.food === 'mfp' || tr.food === 'off' ? tr.food : 'meals',
    // Added later: a plan from before keeps what it had (weigh-ins came with the habits; measurements were always on).
    weight: typeof tr.weight === 'boolean' ? tr.weight : habitsOn,
    body: tr.body !== false,
    kcal: tr.kcal !== false,
  };
}
/** Phase L2: the set-up areas, in the order they are shown. */
export const SETUP_AREAS: readonly SetupArea[] = ['exercise', 'study', 'diet', 'planner'];
/** The longest display name (Phase L2). */
export const MAX_NAME = 40;
/** What a name can't hold (L2 r1 #6): control characters (C0 and C1, so line breaks and U+0085 too) and the line and
 *  paragraph separators U+2028 and U+2029, each read as a space; and the bidi embedding, override and isolate
 *  controls, which show as nothing, so they go. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: removing control characters is the point of this line
const BREAKS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const BIDI = /[\u202a-\u202e\u2066-\u2069]/g;
/** The text's characters as a person sees them (an emoji, a flag, a letter with its accent), or its code points where
 *  Intl.Segmenter is missing (an older phone), so a cut never splits a surrogate pair. */
function graphemes(s: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (typeof Seg === 'function')
    return Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment);
  return Array.from(s);
}
/** The calorie calculator's kept answers (17 Dec), or null when anything is missing or out of range. */
/** A month and year of birth, "YYYY-MM", from 1900 to the end of next year (a phone's clock may be behind, and a value
 *  set once is never dropped for that); anything else is null. The wheels offer 13 to 100 years ago. */
export function cleanBorn(v: unknown, now = new Date()): string | null {
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) return null;
  return v >= '1900-01' && v <= `${now.getUTCFullYear() + 1}-12` ? v : null;
}
export function cleanCalc(v: unknown): CalcAnswers | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>,
    year = new Date().getUTCFullYear();
  const n = (x: unknown, lo: number, hi: number): number | null =>
    typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null;
  const born = n(o.born, year - 100, year - 18),
    height = n(o.height, 120, 230),
    weight = n(o.weight, 35, 300);
  const day = o.day === 'sit' || o.day === 'feet' || o.day === 'manual' ? o.day : null,
    sessions = o.sessions === 0 || o.sessions === 1 || o.sessions === 2 || o.sessions === 3 ? o.sessions : null,
    aim = o.aim === 'lose' || o.aim === 'keep' || o.aim === 'gain' ? o.aim : null,
    pace =
      (aim === 'lose' && (o.pace === 'gentle' || o.pace === 'standard')) ||
      (aim === 'gain' && (o.pace === 'slow' || o.pace === 'faster'))
        ? (o.pace as CalcAnswers['pace'])
        : undefined;
  if (born == null || height == null || weight == null || !day || sessions == null || !aim) return null;
  if (aim !== 'keep' && !pace) return null;
  return {
    born: Math.round(born),
    height: Math.round(height * 10) / 10,
    weight: Math.round(weight * 10) / 10,
    day,
    sessions,
    aim,
    ...(pace ? { pace } : {}),
  };
}
/** At most `n` UTF-16 units of `s`, cut only between characters as a person sees them. */
function cutAt(s: string, n: number): string {
  if (s.length <= n) return s;
  let out = '';
  for (const g of graphemes(s)) {
    if (out.length + g.length > n) break;
    out += g;
  }
  return out;
}
/** A display name: text only, one line, trimmed, at most 40 UTF-16 units, never cut inside an emoji or a letter ('' when
 *  none). */
export const cleanName = (v: unknown): string =>
  typeof v === 'string' ? cutAt(v.replace(BREAKS, ' ').replace(BIDI, '').trim(), MAX_NAME).trim() : '';
/** The set-up state (Phase L2). Missing or strange: fully set up with Planner on, as every plan from before it was.
 *  Each area at most once, known areas only. */
export function cleanSetup(v: unknown): Setup {
  const o = asObject(v),
    todo = Array.isArray(o.todo) ? o.todo.slice(0, 20) : [];
  return {
    todo: SETUP_AREAS.filter((a) => todo.includes(a)),
    planner: o.planner !== false,
    nudge: o.nudge !== false,
    ...(o.food === 'meals' || o.food === 'mfp' ? { food: o.food } : {}),
    ...(o.flow === true ? { flow: true as const } : {}),
    ...(o.times === true ? { times: true as const } : {}),
    ...(o.planBy === 'days' || o.planBy === 'times' ? { planBy: o.planBy } : {}),
    // What was chosen; a plan saved with the earlier true ("chosen") reads it as the mode it had then.
    ...(o.planChosen === 'days' || o.planChosen === 'times'
      ? { planChosen: o.planChosen }
      : o.planChosen === true && (o.planBy === 'days' || o.planBy === 'times')
        ? { planChosen: o.planBy }
        : {}),
    ...(typeof o.studyAt === 'string' && cleanTime(o.studyAt) ? { studyAt: cleanTime(o.studyAt) } : {}),
    ...((SPLIT_KEYS as readonly unknown[]).includes(o.splitPick) ? { splitPick: o.splitPick as string } : {}),
  };
}
/** "Plan by" for a plan from before it was asked (26 Dec): Days and times when Your week is on, its week has a
 *  workout or study at a time, or a set cardio session (fixed, or a walk or an Other) has one (re-review 6), else Just
 *  the days, so the times shown and their reminders carry on as they were. */
export function planByOfWeek(
  schedule: Record<number, readonly Block[]>,
  planner = false,
  cardio?: { fixed?: readonly { at?: string; any?: true }[]; extra?: readonly { at?: string }[] } | null,
): 'days' | 'times' {
  return planner ||
    Object.values(schedule).some((day) => day.some((b) => (b.kind === 'gym' || b.kind === 'study') && !!b.s)) ||
    (cardio?.fixed ?? []).some((x) => !!x.at && !x.any) ||
    (cardio?.extra ?? []).some((x) => !!x.at)
    ? 'times'
    : 'days';
}
/** One weekday's blocks, up to 60, for a plan saved with version `v`. Version 4: waking up and going to bed are time
 *  markers, not ticks. Older plans are changed once; after that a person's own choice for those blocks is kept. */
export function cleanBlocks(v: unknown, planV: unknown): Block[] {
  const old = !(Number(planV) >= 4);
  return asList(v, 60).map((x) => {
    const b = asObject(x);
    const r: Block = {
      id: cleanId(b.id) ?? uid(),
      s: cleanTime(b.s),
      e: cleanTime(b.e),
      label: cleanText(b.label, 80) || 'Untitled',
      kind: cleanKind(b.kind),
    };
    const tx = cleanText(b.txt, 20);
    if (tx) r.txt = tx;
    const m = cleanNum(b.m, 0, 1440);
    if (m) r.m = m;
    // Phase L5: the study plan a study block is for.
    const p = cleanId(b.p);
    if (p && r.kind === 'study') r.p = p;
    if (b.by === 'setup' && r.kind === 'study') r.by = 'setup';
    if (old && (r.label === 'Wake up' || r.label === 'Go to bed') && !r.e && r.kind === 'routine') r.kind = 'note';
    return r;
  });
}
/** When a habit is due (15 Dec): chosen days (each 0 to 6 once, sorted) or 1 to 7 times a week; anything else is
 *  every day (none). */
export function cleanWhen(v: unknown): HabitWhen | undefined {
  const w = asObject(v);
  if (Array.isArray(w.days)) {
    const days = [...new Set(w.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    return days.length && days.length < 7 ? { days } : undefined;
  }
  const t = w.times;
  return typeof t === 'number' && Number.isInteger(t) && t >= 1 && t <= 7 ? { times: t } : undefined;
}
/** The habits: up to 12, never one of the built-in daily items' keys, each key once (the first valid one wins). */
export function cleanHabits(v: unknown): Habit[] {
  return asList(v, 12)
    .map((x) => {
      const h = asObject(x);
      const out: Habit = { k: cleanId(h.k) ?? '', label: cleanText(h.label, 60), sub: cleanText(h.sub, 160) };
      // A count or minutes habit keeps a whole-number goal of 1 to 10,000; anything else is a tick.
      if (h.t === 'count' || h.t === 'mins') {
        out.t = h.t;
        out.goal = Math.round(cleanNum(h.goal, 1, MAX_HABIT_GOAL) ?? 1);
      }
      const when = cleanWhen(h.when);
      if (when) out.when = when;
      // Yoga batch A: a routine habit is a tick (batch B: Meditate's techniques too).
      if (!out.t && (h.routine === 'yoga' || h.routine === 'stretch' || h.routine === 'meditate'))
        out.routine = h.routine;
      return out;
    })
    .filter((h) => h.k && h.label && !RESERVED_HABIT.has(h.k))
    .filter((h, i, a) => a.findIndex((x) => x.k === h.k) === i);
}

/** Settings → Units from anywhere: each part a known value or its metric default; undefined for no object. */
export function cleanUnits(v: unknown): Units | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  return {
    w: r.w === 'st' || r.w === 'lb' ? r.w : 'kg',
    h: r.h === 'ft' ? 'ft' : 'cm',
    d: r.d === 'mi' ? 'mi' : 'km',
    m: r.m === 'in' ? 'in' : 'cm',
  };
}
/** The workouts as stored (cfg.workouts, and the split a goal plan switched from: goalplan.ts), at most 12 of 40
 *  exercises each. */
export function cleanWorkouts(raw: unknown): Record<string, Workout> {
  const workouts: Record<string, Workout> = {};
  const w = asObject(raw);
  for (const k of Object.keys(w).slice(0, 12)) {
    if (!cleanId(k) || k === 'none' || k === 'pilates') continue;
    const x = asObject(w[k]);
    workouts[k] = {
      name: cleanText(x.name, 60) || 'Workout',
      lower: x.lower === true,
      mins: cleanNum(x.mins, 0, 600) ?? 0,
      items: asList(x.items, 40).map((y) => {
        const e = asObject(y);
        const lo = Math.round(cleanNum(e.lo, 1, 3600) ?? 8);
        const r: Exercise = {
          id: cleanId(e.id) ?? uid(),
          n: cleanText(e.n, 80) || 'Exercise',
          sets: Math.round(cleanNum(e.sets, 1, 20) ?? 3),
          lo,
          hi: Math.max(lo, Math.round(cleanNum(e.hi, 1, 3600) ?? lo)),
          w: cleanNum(e.w, 0, 2000),
          step: cleanNum(e.step, 0, 200) ?? 0,
        };
        const bl = asList(e.blk, 3)
          .map((q) => cleanNum(q, 1, 3))
          .filter((q): q is number => q != null)
          .map(Math.round);
        if (bl.length) r.blk = bl;
        if (e.u === 'sec') r.u = 'sec';
        // Workout extras (23 Dec): a hold on each rep (reps only) and each side.
        else if (typeof e.hold === 'number' && HOLDS.includes(e.hold)) r.hold = e.hold;
        if (e.side === true) r.side = true;
        if (typeof e.cue === 'string') r.cue = cleanText(e.cue, 240);
        // Its own rest between sets (Phase L4's splits): whole seconds, 15 s to 10 minutes.
        const rest = cleanNum(e.rest, 15, 600);
        if (rest != null) r.rest = Math.round(rest);
        return r;
      }),
    };
  }
  return workouts;
}
export function cleanCfg(raw: unknown): Cfg {
  const c = asObject(raw),
    d = defaultCfg(),
    s = asObject(c.settings);
  const st = { ...d.settings };
  for (const k of NUM_SETTINGS) {
    const v = cleanNum(s[k], 0, SETTING_MAX[k]);
    st[k] = v ?? d.settings[k];
  }
  st.start = cleanDate(s.start) ?? d.settings.start;
  st.exam = cleanDate(s.exam) ?? '';
  st.examName = cleanText(s.examName, 60);
  // Plans from before plan length was a choice are 26 weeks.
  const wk = cleanNum(s.weeks, 0, 1000);
  st.weeks = wk == null ? 26 : Math.min(52, Math.max(4, Math.round(wk)));
  st.weighDays = cleanWeighDays(s.weighDays);
  // The old four colours (before palettes) still load, so older plans and backups keep their look.
  st.look =
    typeof s.look === 'string' && own(LOOKS, s.look)
      ? (s.look as Look)
      : typeof s.look === 'string' && own(OLD_LOOKS, s.look)
        ? (OLD_LOOKS[s.look] as Look)
        : typeof s.accent === 'string' && own(OLD_COLOURS, s.accent)
          ? (OLD_COLOURS[s.accent] as Look)
          : 'berry';
  st.matchPhone = s.matchPhone !== false;
  // Units (16 Dec): kept only when set, each part to a known value, so plans from before stay metric.
  const un = cleanUnits(s.units);
  if (un) st.units = un;
  else delete st.units;
  st.taper = s.taper !== false;
  // The ready-made programmes' id and length went with them (18 Dec): an older copy's are dropped.
  delete (st as { prog?: unknown }).prog;
  delete (st as { progLen?: unknown }).progLen;
  st.progPlace = s.progPlace === 'home' ? 'home' : 'gym';
  st.goal = cleanText(s.goal, 200);
  st.className = cleanText(s.className, 30) || 'Class';
  // Each subject once, whatever its case (the first spelling wins).
  st.subjects = asList(s.subjects, 30)
    .map(cleanSub)
    .filter((x, i, a) => x && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i)
    .slice(0, 12);
  st.mealPrefs = cleanPrefs(s.mealPrefs);
  // Phase L6: the diet type. A plan from before it is Vegetarian (Vegan where that was the answer), as its ideas were;
  // the answers' diet always follows it, so the ready-made weeks read the same diet.
  st.diet = cleanDiet(s.diet) ?? legacyDiet(asObject(s.mealPrefs).diet);
  st.mealPrefs.diet = st.diet;
  // Phase I's preferences for meal ideas (pins and the rest), kept beside the answers; a newer version as it is.
  const ideas = cleanIdeas(asObject(s.mealPrefs).ideas);
  if (ideas) st.mealPrefs.ideas = ideas;
  // Phase L6: meal reminders and rough meal times (a newer version as it is). Always there once this version has
  // saved the plan, so a save without it is from an older app (the Worker keeps the stored one, carry.ts).
  st.mealTimes = cleanMealTimes(s.mealTimes) ?? { v: 1, remind: {}, rough: {} };
  st.show = cleanShow(s.show);
  st.track = cleanTrack(s.track);
  // Phase L2: the display name and the set-up state, always written (a plan without them was saved by an older app,
  // carry.ts).
  st.name = cleanName(s.name);
  if (s.lastName !== undefined) st.lastName = cleanName(s.lastName);
  // Your own colour (15 Dec): a preset name or a hue in 15° steps; anything else is dropped (never CSS).
  // Only over Berry or Night, as this version stores it: an older app that picks Sage keeps Sage (review S1).
  const tint = cleanTint(s.tint);
  if (tint && (st.look === 'berry' || st.look === 'night')) st.tint = tint;
  // Sex (15 Dec): one of the three answers, or nothing.
  if (s.sex === 'female' || s.sex === 'male' || s.sex === 'unsaid') st.sex = s.sex;
  // Month and year of birth (17 Dec): "YYYY-MM", from 1900 to this month, or nothing.
  const born = cleanBorn(s.born);
  if (born) st.born = born;
  else delete st.born;
  // Positions left out of routines (yoga batch A): the six kinds, each once.
  const kinds = ['headdown', 'back', 'front', 'wrists', 'kneeling', 'balance'] as const,
    leave = Array.isArray(s.leaveOut) ? kinds.filter((k) => (s.leaveOut as unknown[]).includes(k)) : [];
  if (leave.length) st.leaveOut = leave;
  else delete st.leaveOut;
  // "Not for me right now" offered after a Stop (yoga batch B review): true or not there.
  if (s.pauseOffered === true) st.pauseOffered = true;
  else delete st.pauseOffered;
  // Stretch at the end of sessions (yoga batch C): No (0), 5 or 10, or not answered; the tick answer, or not given.
  if (s.stretchEnd === 0 || s.stretchEnd === 5 || s.stretchEnd === 10) st.stretchEnd = s.stretchEnd;
  else delete st.stretchEnd;
  if (s.stretchTick === 'always' || s.stretchTick === 'never') st.stretchTick = s.stretchTick;
  else delete st.stretchTick;
  // Cardio extras: saved routes, a name and a distance each, or none.
  const routes = cleanRoutes(s.routes);
  if (routes.length) st.routes = routes;
  else delete st.routes;
  // The calculator's answers (17 Dec): kept whole and in range, or not at all.
  const calc = cleanCalc(s.calc);
  if (calc) st.calc = calc;
  else delete st.calc;
  // The home kit (home-kit plan, 20 Dec): known keys once each ([] is Nothing), or not asked; the heaviest dumbbell,
  // when given, a whole or half kg from 1 to 100.
  const kit = cleanKit(s.homeKit);
  if (kit) st.homeKit = kit;
  else delete st.homeKit;
  if (typeof s.homeDbMax === 'number' && s.homeDbMax >= 1 && s.homeDbMax <= 100 && Number.isInteger(s.homeDbMax * 2))
    st.homeDbMax = s.homeDbMax;
  else delete st.homeDbMax;
  // The "Your health" answers (20 Dec) were erased on 22 Dec: dropped wherever a plan is cleaned (this phone, a sync,
  // every save the Worker takes, an older app's included).
  delete (st as Record<string, unknown>).health;
  // Meal preferences for recipes (21 Dec): each switch on, eating 3 times a day, or not there at all.
  const foodPrefs = cleanFoodPrefs(s.foodPrefs);
  if (foodPrefs) st.foodPrefs = foodPrefs;
  else delete st.foodPrefs;
  // "Also leave out" (23 Dec): the known ticks, each once, or not there at all.
  const foodLeaveOut = cleanLeaveOut(s.foodLeaveOut);
  if (foodLeaveOut) st.foodLeaveOut = foodLeaveOut;
  else delete st.foodLeaveOut;
  // Festive mode (15 Dec): on or off, or nothing (the default).
  if (typeof s.festive === 'boolean') st.festive = s.festive;
  // Hide numbers (17 Dec): on, or nothing.
  if (s.hideNumbers === true) st.hideNumbers = true;
  else delete st.hideNumbers;
  // The effort tap (23 Dec): on, or nothing.
  if (s.effortTap === true) st.effortTap = true;
  else delete st.effortTap;
  st.setup = cleanSetup(s.setup);
  // Phase L5: the study plans, when stored (absent: worked out from studyMin, exam and examName), and the 25/5 timer.
  const plans = cleanStoredPlans(s.studyPlans);
  if (plans) st.studyPlans = plans;
  // Paused study plans (17 Dec): ids of stored plans only, each once.
  const paused =
    Array.isArray(s.pausedPlans) && plans
      ? [...new Set(s.pausedPlans)].filter((x) => typeof x === 'string' && plans.some((p) => p.id === x))
      : [];
  if (paused.length) st.pausedPlans = paused;
  else delete st.pausedPlans;
  // Monthly study targets (18 Dec): for stored plans only.
  const month = plans
    ? cleanStudyMonth(
        s.studyMonth,
        plans.map((p) => p.id),
      )
    : {};
  if (Object.keys(month).length) st.studyMonth = month;
  else delete st.studyMonth;
  if (s.macroBy === 'meal') st.macroBy = 'meal';
  else delete st.macroBy;
  // Eating times (22 Dec): 3, 5 or 6 stored; 4 (and anything else) is the default, so nothing is stored.
  if (s.eats === 3 || s.eats === 5 || s.eats === 6) st.eats = s.eats;
  else delete st.eats;
  if (s.pom === true) st.pom = true;
  // Study round two (23 Dec): the timer's preset and "Hide the clock".
  if (s.pomLen === 15 || s.pomLen === 45) st.pomLen = s.pomLen;
  else delete st.pomLen;
  if (s.hideClock === true) st.hideClock = true;
  else delete st.hideClock;
  const pace = cleanExamPace(s.examPace);
  if (Object.keys(pace).length) st.examPace = pace;
  else delete st.examPace;
  const topics = cleanTopics(s.topics);
  if (Object.keys(topics).length) st.topics = topics;
  else delete st.topics;
  // Phase L3: the work hours, when stored (absent: the weekly plan's own "Work" blocks are the work).
  const work = cleanWork(s.work);
  if (work) st.work = work;

  const schedule: Record<number, Block[]> = {};
  const sc = asObject(c.schedule);
  for (let i = 0; i < 7; i++) schedule[i] = cleanBlocks(sc[i], c.v);

  let workouts = cleanWorkouts(c.workouts);
  if (!Object.keys(workouts).length) workouts = d.workouts;
  const order = asList(c.order, 12).filter((k): k is string => !!cleanId(k) && own(workouts, k as string));
  for (const k of Object.keys(workouts)) if (!order.includes(k)) order.push(k);

  const ml = asObject(c.meals);
  const meals = {} as Cfg['meals'];
  for (const sl of SLOTS) {
    meals[sl] = asList(ml[sl], 40).map((x) => {
      const m = asObject(x),
        o: MealOpt = {
          id: cleanId(m.id) ?? uid(),
          n: cleanText(m.n, 120) || 'Meal',
          kcal: cleanNum(m.kcal, 0, 20000) ?? 0,
          p: cleanNum(m.p, 0, 2000) ?? 0,
        };
      // The allergens ticked for the person's own meal (known names only), or a confirmed "none of these" (true only).
      const al = Array.isArray(m.allergens) ? ALLERGENS.filter((a) => (m.allergens as unknown[]).includes(a)) : [];
      if (al.length) o.allergens = al;
      if (m.none === true) o.none = true;
      // Phase L6: what the person ticked it has, for the diet type (known tags only; an empty list is an answer).
      const has = cleanHas(m.has);
      if (has) o.has = has;
      return o;
    });
  }
  const picks: Cfg['picks'] = {};
  const pk = asObject(c.picks);
  for (let i = 0; i < 7; i++) {
    const q = asObject(pk[i]),
      row: Partial<Record<Slot, string>> = {};
    for (const sl of SLOTS) {
      const v = q[sl] === 'out' ? 'out' : cleanId(q[sl]);
      if (v) row[sl] = v;
    }
    picks[i] = row;
  }
  const habits = cleanHabits(c.habits);
  const cp = asObject(c.copy);
  const pair = (a: unknown): Pair[] =>
    asList(a, 12)
      .map((x) => {
        const o = asObject(x);
        return { t: cleanText(o.t, 40), b: cleanText(o.b, 400) };
      })
      .filter((x) => x.b);
  const cards: Card[] = asList(c.cards, 20)
    .map((y) => {
      const x = asObject(y);
      return {
        k: cleanId(x.k) ?? '',
        from: Math.round(cleanNum(x.from, 1, 99) ?? 1),
        to: Math.round(cleanNum(x.to, 1, 99) ?? 99),
        title: cleanText(x.title, 80),
        text: cleanText(x.text, 500),
        list: asList(x.list, 8)
          .map((q) => cleanText(q, 300))
          .filter(Boolean),
        go: x.go === 'progress' || x.go === 'body' ? x.go : '',
      } satisfies Card;
    })
    .filter((x) => x.k && x.title);

  // Names of exercises no longer in a workout, for their history: up to 120, short names only.
  const retired: Cfg['retired'] = {},
    rt = asObject(c.retired);
  for (const k of Object.keys(rt).slice(0, 120)) {
    const id = cleanId(k),
      x = asObject(rt[k]),
      n = cleanText(x.n, 80).trim();
    if (id && n) retired[id] = x.u === 'sec' ? { n, u: 'sec' } : { n };
  }
  // The dated plan history (Phase I), cleaned for the version the plan was saved with, so a change the version made
  // once (waking up as a marker) isn't made again to the plan as it was in the past.
  const history = cleanHistory(c.history, typeof c.v === 'number' ? c.v : 0);
  const out: Cfg & { history?: unknown } = {
    v: 4,
    settings: st,
    schedule,
    order,
    workouts,
    meals,
    picks,
    habits,
    flags: { bloods: asObject(c.flags).bloods === true },
    copy: {
      rules: pair(cp.rules),
      guide: pair(cp.guide),
      foodTips: asList(cp.foodTips, 12)
        .map((x) => cleanText(x, 300))
        .filter(Boolean),
      tipsTitle: cleanText(cp.tipsTitle, 40),
      kcalNote: cleanText(cp.kcalNote, 200),
      classNote: cleanText(cp.classNote, 200),
    },
    cards,
    retired,
    // Busy weeks: Mondays only, each once, the latest 60.
    busy: [
      ...new Set(
        asList(c.busy, 200)
          .map(cleanDate)
          .filter((x): x is string => !!x && new Date(`${x}T12:00:00`).getDay() === 1),
      ),
    ]
      .sort()
      .slice(-60),
  };
  if (history) out.history = history;
  // Phase K: the goals, the coach's store and the trainer's answers, each cleaned by its own rules. Another version of
  // the goals or the coach's store comes back untouched (never downgraded): the app reads it as read-only.
  const goals = cleanGoals(c.goals);
  if (goals) out.goals = goals;
  if (c.coach !== undefined) out.coach = cleanCoach(c.coach);
  if (c.trainer && typeof c.trainer === 'object' && !Array.isArray(c.trainer)) out.trainer = cleanAnswers(c.trainer);
  // Phase J: banked good weeks, opened Advent doors and what is kept for good (a newer version's part is kept untouched).
  const rewards = cleanRewards(c.rewards);
  if (rewards) out.rewards = rewards;
  // Phase L4: the exercise plan (split, "Your own", cardio), cleaned by its own rules; another version as it is.
  const exercise = cleanExercise(c.exercise);
  if (exercise) out.exercise = exercise;
  // "My physio's exercises" (21 Dec): the list as given; another version as it is.
  const physio = cleanPhysio(c.physio);
  if (physio) out.physio = physio;
  // Plan by, worked out once for a plan from before it was asked (then kept with the plan), from its week and its set
  // cardio sessions.
  const su = out.settings.setup;
  if (su && !su.planBy)
    out.settings.setup = {
      ...su,
      planBy: planByOfWeek(out.schedule, su.planner, loadExercise(out.exercise).plan?.cardio),
    };
  return out;
}

export function cleanBody(raw: unknown): Body {
  const b = asObject(raw),
    n = (v: unknown, hi = 100000) => cleanNum(v, 0, hi);
  const checks: Record<string, string> = {};
  const ck = asObject(b.checks);
  for (const k of Object.keys(ck).slice(0, 100)) {
    const d = cleanDate(ck[k]);
    if (cleanId(k) && d) checks[k] = d;
  }
  return {
    meas: asList(b.meas, 600)
      .map((y) => {
        const x = asObject(y);
        return { d: cleanDate(x.d) ?? '', waist: n(x.waist, 500), hips: n(x.hips, 500) };
      })
      .filter((x) => x.d),
    photos: asList(b.photos, 600)
      .map(cleanDate)
      .filter((x): x is string => !!x),
    bloods: asList(b.bloods, 300)
      .map((y) => {
        const x = asObject(y);
        return { d: cleanDate(x.d) ?? '', f: n(x.f), h: n(x.h), b: n(x.b), v: n(x.v), n: cleanText(x.n, 300) };
      })
      .filter((x) => x.d),
    checks,
  };
}

export function cleanDay(raw: unknown): Day {
  const r = asObject(raw),
    o: Day = {};
  const t = asObject(r.t),
    tk = Object.keys(t).slice(0, 80);
  if (tk.length) {
    o.t = {};
    for (const k of tk) {
      const x = asObject(t[k]);
      if (!cleanId(k)) continue;
      o.t[k] = { m: cleanNum(x.m, 0, 1440) ?? 0, k: cleanKind(x.k), l: cleanText(x.l, 80) };
      const sub = cleanSub(x.sub);
      if (sub) o.t[k].sub = sub;
      // Phase L5: study's plan, and when it really started and finished (both or neither).
      const p = cleanId(x.p),
        ts = cleanTime(x.s),
        te = cleanTime(x.e);
      if (p) o.t[k].p = p;
      if (ts && te) Object.assign(o.t[k], { s: ts, e: te });
      // Study round two: what kind of study it was.
      if (o.t[k].k === 'study' && isStudyType(x.ty)) o.t[k].ty = x.ty;
      const tp = cleanTopicList(x.tp);
      if (o.t[k].k === 'study' && tp.length) o.t[k].tp = tp;
    }
  }
  const ml = asObject(r.meals);
  // Every slot a day may hold (eating times, 22 Dec): a snack logged at 5 or 6 a day is kept whatever the day's count.
  for (const sl of ALL_SLOTS) {
    if (!own(ml, sl)) continue;
    const m = asObject(ml[sl]);
    const q: MealLog = {
      id: cleanId(m.id) ?? 'own',
      n: cleanText(m.n, 120) || 'Meal',
      kcal: cleanNum(m.kcal, 0, 20000) ?? 0,
      p: cleanNum(m.p, 0, 2000) ?? 0,
      done: m.done === true,
    };
    for (const k of ['c', 'f', 'fi'] as const) {
      const v = cleanNum(m[k], 0, 5000);
      if (v != null) q[k] = v;
    }
    for (const k of ['out', 'own', 'nomac', 'nokcal'] as const) if (m[k] === true) q[k] = true;
    // Phase L6: when it was ticked.
    const at = cleanTime(m.at);
    if (at) q.at = at;
    (o.meals ??= {})[sl] = q;
  }
  const pk = asObject(r.pick);
  for (const sl of ALL_SLOTS) {
    const v = pk[sl] === 'out' ? 'out' : cleanId(pk[sl]);
    if (v) (o.pick ??= {})[sl] = v;
  }
  const ex = asList(r.extra, MAX_EXTRA);
  if (ex.length) {
    o.extra = ex.map((y) => {
      const x = asObject(y);
      const q: NonNullable<Day['extra']>[number] = {
        id: cleanId(x.id) ?? uid(),
        label: cleanText(x.label, 80) || 'Untitled',
        kind: cleanKind(x.kind),
        mins: cleanNum(x.mins, 0, 1440) ?? 0,
        s: cleanTime(x.s),
        e: cleanTime(x.e),
      };
      if (x.done === true) q.done = true;
      const f = cleanDate(x.from);
      if (f) q.from = f;
      const sr = cleanId(x.src);
      if (sr) q.src = sr;
      const sub = cleanSub(x.sub);
      if (sub) q.sub = sub;
      const p = cleanId(x.p);
      if (p && q.kind === 'study') q.p = p;
      if (q.kind === 'study' && isStudyType(x.ty)) q.ty = x.ty;
      const tp = cleanTopicList(x.tp);
      if (q.kind === 'study' && tp.length) q.tp = tp;
      return q;
    });
  }
  const sk = asObject(r.skip),
    skk = Object.keys(sk).slice(0, 80);
  if (skk.length) {
    o.skip = {};
    for (const k of skk) {
      if (!cleanId(k)) continue;
      const x = asObject(sk[k]),
        q: NonNullable<Day['skip']>[string] = { to: cleanDate(x.to) ?? '' };
      // A skip the plan made (Phase I): one of two words, anything else dropped.
      if (x.plan === 'next' || x.plan === 'aside') q.plan = x.plan;
      o.skip[k] = q;
    }
  }
  if (typeof r.off === 'string' && (OFFS as readonly string[]).includes(r.off)) o.off = r.off as Off;
  if (r.period === true) o.period = true;
  if (r.rv === true) o.rv = true;
  // A running study timer: a start time between 2020 and 2100.
  const run = asObject(r.run),
    at = run.at;
  if (typeof at === 'number' && at >= 1577836800000 && at <= 4102444800000) {
    o.run = { at: Math.round(at) };
    const id = cleanId(run.id),
      sub = cleanSub(run.sub);
    if (id) o.run.id = id;
    if (sub) o.run.sub = sub;
    const p = cleanId(run.p);
    if (p) o.run.p = p;
    if (run.pom === 1) o.run.pom = 1;
    if (run.pl === 15 || run.pl === 45) o.run.pl = run.pl;
    if (isStudyType(run.ty)) o.run.ty = run.ty;
    const tp = cleanSub(run.tp);
    if (tp) o.run.tp = tp;
    const plus = asList(run.plus, 24).filter(
      (x): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 1000,
    );
    if (plus.length) o.run.plus = plus;
    if (run.had === 1) o.run.had = 1;
  }
  const w = cleanNum(r.w, 20, 300);
  if (w) o.w = w;
  const br = cleanNum(r.brisk, 0, 1440);
  if (br) o.brisk = Math.round(br);
  const hb = asObject(r.hab),
    hk = Object.keys(hb).slice(0, 30);
  if (hk.length) {
    o.hab = {};
    for (const k of hk) if (cleanId(k) && hb[k] === true) o.hab[k] = true;
  }
  const hn = asObject(r.habn),
    nk = Object.keys(hn).slice(0, 30);
  for (const k of nk) {
    const v = Math.round(cleanNum(hn[k], 0, MAX_HABIT_NUM) ?? 0);
    if (cleanId(k) && v > 0) (o.habn ??= {})[k] = v;
  }
  if (r.gym && typeof r.gym === 'object') {
    const g = asObject(r.gym),
      c = cleanId(g.choice);
    if (c) {
      o.gym = { choice: c };
      if (g.done === true) o.gym.done = true;
      if (g.feel === 'easy' || g.feel === 'right' || g.feel === 'hard') o.gym.feel = g.feel;
      // Phase L3: when it really started and finished (a finish only with a start).
      const gs = cleanTime(g.s),
        ge = cleanTime(g.e);
      if (gs) {
        o.gym.s = gs;
        if (ge) o.gym.e = ge;
      }
      // A day's own swaps and "Home workout today" (18 Dec): library ids only, at most 20.
      const sw = asObject(g.swap),
        swap: Record<string, string> = {};
      for (const k of Object.keys(sw).slice(0, 20)) {
        const to = sw[k];
        if (cleanId(k) && typeof to === 'string' && to !== k && Object.hasOwn(EXERCISES, to)) swap[k] = to;
      }
      if (Object.keys(swap).length) o.gym.swap = swap;
      if (g.home === true) o.gym.home = true;
      const hk = g.home === true ? cleanKit(g.homeKit) : undefined;
      if (hk) o.gym.homeKit = hk;
      // What that day's home version was picked for (home-kit plan): known values only.
      const isObj = hk && typeof g.homeAs === 'object' && g.homeAs !== null && !Array.isArray(g.homeAs),
        ha = isObj ? asObject(g.homeAs) : {},
        as: NonNullable<GymLog['homeAs']> = {};
      if (typeof ha.level === 'string' && ['new', 'back', 'some', 'experienced'].includes(ha.level))
        as.level = ha.level as Level;
      if (typeof ha.aim === 'string' && ['strength', 'muscle', 'general', 'run'].includes(ha.aim))
        as.aim = ha.aim as NonNullable<typeof as.aim>;
      if (isObj) o.gym.homeAs = as;
      // Workout extras (23 Dec): Lighter today, and the effort taps (known answers, by exercise id).
      if (g.lite === true) o.gym.lite = true;
      const ef = asObject(g.eff),
        eff: Record<string, Effort> = {};
      for (const k of Object.keys(ef).slice(0, 60)) {
        const v = ef[k];
        if (cleanId(k) && typeof v === 'string' && (EFFORTS as readonly string[]).includes(v)) eff[k] = v as Effort;
      }
      if (Object.keys(eff).length) o.gym.eff = eff;
      const st = asObject(g.sets),
        ks = Object.keys(st).slice(0, 60);
      if (ks.length) {
        const sets: Record<string, SetLog[]> = {};
        for (const k of ks) {
          if (!cleanId(k)) continue;
          sets[k] = asList(st[k], 20).map((y) => {
            const x = asObject(y),
              q: SetLog = {};
            const ww = cleanNum(x.w, 0, 2000);
            if (ww != null) q.w = ww;
            const rr = cleanNum(x.r, 0, 3600);
            if (rr) q.r = Math.round(rr);
            const pr = cleanNum(x.pr, 0, 3600);
            if (pr != null) q.pr = pr;
            if (x.t === 1) q.t = 1;
            return q;
          });
        }
        o.gym.sets = sets;
      }
    }
  }
  const fd = asList(r.food, 30);
  if (fd.length)
    o.food = fd.map((y) => {
      const x = asObject(y);
      return {
        n: cleanText(x.n, 120) || 'Other food',
        kcal: cleanNum(x.kcal, 0, 20000) ?? 0,
        p: cleanNum(x.p, 0, 2000) ?? 0,
      };
    });
  // Phase L4: cardio sessions ticked off, with the time or distance if given.
  const cardio = cleanLogs(r.cardio);
  if (cardio.length) o.cardio = cardio;
  // Phase L3: things planned at another time on this day only, by id (a start and an end that differ).
  const re = asObject(r.at),
    rk = Object.keys(re).slice(0, 40);
  for (const k of rk) {
    const x = asObject(re[k]),
      a = cleanTime(x.s),
      b = cleanTime(x.e);
    if (cleanId(k) && a && b && a !== b) (o.at ??= {})[k] = { s: a, e: b };
  }
  // "My physio's exercises" (21 Dec): goes ticked, by entry.
  const px = cleanPhysioTicks(r.px);
  if (px) o.px = px;
  // Study round two: practice papers.
  const pp = cleanPapers(r.pp);
  if (pp.length) o.pp = pp;
  if (r.mfp && typeof r.mfp === 'object') {
    const m = asObject(r.mfp);
    o.mfp = {
      kcal: cleanNum(m.kcal, 0, 20000),
      p: cleanNum(m.p, 0, 20000),
      c: cleanNum(m.c, 0, 20000),
      f: cleanNum(m.f, 0, 20000),
      fi: cleanNum(m.fi, 0, 20000),
    };
  }
  return o;
}

/** A month of days. Only real dates inside that month are kept, at most 40 of them. */
export function cleanMonth(name: MonthName, input: unknown): Month {
  const src = asObject(input),
    data: Month = {};
  for (const d of Object.keys(src).slice(0, 40))
    if (cleanDate(d) && d.slice(0, 7) === name.slice(2)) data[d] = cleanDay(src[d]);
  return data;
}

const stampOf = (x: unknown): number => cleanNum(asObject(x).t, 0, 1e16) ?? 0;
/** One saved document ({ t, data }), cleaned by the rules for its name. */
export function cleanDoc(name: 'cfg', input: unknown): Stored<Cfg>;
export function cleanDoc(name: 'body', input: unknown): Stored<Body>;
export function cleanDoc(name: MonthName, input: unknown): Stored<Month>;
export function cleanDoc(name: DocName, input: unknown): AnyStored;
export function cleanDoc(name: DocName, input: unknown): AnyStored {
  const t = stampOf(input),
    data = asObject(input).data;
  if (name === 'cfg') return { t, data: cleanCfg(data) };
  if (name === 'body') return { t, data: cleanBody(data) };
  return { t, data: cleanMonth(name, data) };
}

/** A set of documents, from the server, this phone, or a backup file. Unknown names are dropped. */
export function cleanDocs(input: unknown): Docs {
  const raw = asObject(input),
    o: Docs = {};
  if (asObject(raw.cfg).data) o.cfg = cleanDoc('cfg', raw.cfg);
  if (asObject(raw.body).data) o.body = cleanDoc('body', raw.body);
  for (const n of Object.keys(raw).slice(0, 240)) if (isMonthName(n)) o[n] = cleanDoc(n, raw[n]);
  return o;
}
