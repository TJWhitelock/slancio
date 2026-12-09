// Changes to the plan itself: the weekly schedule, targets, look, workouts and meal options. All save "cfg".
import { addD, clone, num, uid } from '../../../shared/model/dates.ts';
import type { Exercise, Habit, HabitType, Kind, Look, NumSetting, Slot, Track } from '../../../shared/model/types.ts';
import { cleanDate, cleanText, MAX_HABIT_GOAL, SETTING_MAX } from '../../../shared/model/validate.ts';
import { cfg, readDay, save } from '../docs.ts';
import { setOff } from './day.ts';
import { buildProgramme, type Choice, type Length, type Place } from '../../../shared/model/programmes.ts';
import { done, refuse, type Outcome } from './outcome.ts';
import { cleanPrefs, type MealPrefs, type Rotation, rotations } from '../../../shared/model/rotations.ts';
import { LOOKS, SLOTS } from '../../../shared/model/defaults.ts';

/* ----- the weekly schedule (weekday 0 is Sunday) ----- */
export function saveBlock(
  weekday: number,
  id: string,
  o: { label: string; s: string; e: string; kind: Kind },
): Outcome {
  const label = o.label.trim();
  if (!label) return refuse('Give it a name');
  const b = (cfg().schedule[weekday] ?? []).find((x) => x.id === id);
  if (b) {
    b.label = label;
    b.s = o.s;
    b.e = o.e;
    b.kind = o.kind;
    delete b.txt;
    save('cfg');
  }
  return done;
}
export function deleteBlock(weekday: number, id: string): void {
  cfg().schedule[weekday] = (cfg().schedule[weekday] ?? []).filter((e) => e.id !== id);
  save('cfg');
}
/** Replaces one weekday's schedule with a copy of another's. */
export function copySchedule(from: number, to: number): void {
  cfg().schedule[to] = clone(cfg().schedule[from] ?? []).map((b) => ({ ...b, id: uid() }));
  save('cfg');
}

/* ----- settings ----- */
/** Ignores anything that is not a number of 0 or more. */
export function setNumSetting(k: NumSetting, raw: string): void {
  const v = num(raw);
  if (v == null || v < 0 || v > SETTING_MAX[k]) return;
  cfg().settings[k] = v;
  save('cfg');
}
/** The exam date can be cleared; the plan start date cannot. */
export function setDateSetting(k: 'start' | 'exam', raw: string): void {
  const s = cfg().settings,
    v = cleanDate(raw);
  if (k === 'exam') s.exam = v ?? '';
  else if (v) s.start = v;
  save('cfg');
}
export function setTextSetting(k: 'goal' | 'className' | 'examName', raw: string): void {
  cfg().settings[k] = cleanText(raw, k === 'goal' ? 200 : k === 'examName' ? 60 : 30);
  save('cfg');
}
/** The exam sheet's Save: the name and the date (which can be cleared) in one save, and none when nothing changed. */
export function saveExam(name: string, rawDate: string): void {
  const s = cfg().settings,
    n = cleanText(name, 60),
    d = cleanDate(rawDate) ?? '';
  if (n === s.examName && d === s.exam) return;
  s.examName = n;
  s.exam = d;
  save('cfg');
}
/** The plan sheet's Save: the start date and the length in one save, and none when nothing changed. */
export function savePlan(rawStart: string, weeks: number): void {
  const s = cfg().settings,
    st = cleanDate(rawStart) ?? s.start,
    w = Number.isFinite(weeks) ? Math.min(52, Math.max(4, Math.round(weeks))) : s.weeks;
  if (st === s.start && w === s.weeks) return;
  s.start = st;
  s.weeks = w;
  save('cfg');
}
/** How long the plan runs: whole weeks from 4 to 52. */
export function setPlanWeeks(n: number): void {
  if (!Number.isFinite(n)) return;
  cfg().settings.weeks = Math.min(52, Math.max(4, Math.round(n)));
  save('cfg');
}
/** The planned meal option for a slot on a weekday. */
export function setPick(weekday: number, s: Slot, v: string): void {
  (cfg().picks[weekday] ??= {})[s] = v;
  save('cfg');
}
/** Settings → Appearance: the palette and whether it follows the phone, saved together (see lookFor). */
export function setAppearance(a: { look: Look; matchPhone: boolean }): void {
  const s = cfg().settings;
  if (!Object.hasOwn(LOOKS, a.look)) return;
  s.look = a.look;
  s.matchPhone = a.matchPhone === true;
  save('cfg');
}
export function setTaper(on: boolean): void {
  cfg().settings.taper = on;
  save('cfg');
}
/** Switches areas on or off (training, study, habits) or changes how food is tracked. Anything that isn't a real
 *  choice is ignored. */
export function setTrack(p: Partial<Track>): void {
  const t = cfg().settings.track;
  for (const k of ['train', 'study', 'habits', 'weight', 'body', 'kcal'] as const)
    if (typeof p[k] === 'boolean') t[k] = p[k];
  if (p.food === 'meals' || p.food === 'mfp' || p.food === 'off') t.food = p.food;
  save('cfg');
}
/** Shows or hides one of the optional Today rows (steps, brisk minutes, weigh-in, period). */
export function toggleShow(k: string): void {
  const s = cfg().settings;
  s.show[k] = s.show[k] === false;
  save('cfg');
}

/* ----- workouts ----- */
/** Adds an exercise to a workout. Returns its position, or -1 if there is no such workout. */
export function addExercise(workout: string): number {
  const it = cfg().workouts[workout]?.items;
  if (!it) return -1;
  it.push({ id: uid(), n: 'New exercise', sets: 3, lo: 8, hi: 12, w: null, step: 2.5 });
  save('cfg');
  return it.length - 1;
}
export interface ExerciseEdit {
  n: string;
  sets: number | null;
  lo: number | null;
  hi: number | null;
  w: number | null;
  step: number | null;
  /** Which blocks it is in, as "1,3"; empty for all. */
  blk: string;
  cue: string;
}
export function saveExercise(workout: string, i: number, o: ExerciseEdit): void {
  const e = cfg().workouts[workout]?.items[i];
  if (!e) return;
  if (o.n.trim()) e.n = cleanText(o.n.trim(), 80);
  if (o.sets != null && o.sets >= 1) e.sets = Math.min(20, Math.round(o.sets));
  if (o.lo != null && o.lo >= 1) e.lo = Math.round(o.lo);
  if (o.hi != null && o.hi >= 1) e.hi = Math.round(o.hi);
  if (o.step != null && o.step >= 0) e.step = o.step;
  if (e.hi < e.lo) e.hi = e.lo;
  e.w = o.w;
  if (o.blk) e.blk = o.blk.split(',').map(Number);
  else delete e.blk;
  e.cue = cleanText(o.cue, 240);
  save('cfg');
}
export function deleteExercise(workout: string, i: number): void {
  const cf = cfg(),
    gone = cf.workouts[workout]?.items.splice(i, 1) ?? [];
  retire(gone, new Set(Object.values(cf.workouts).flatMap((w) => w.items.map((e) => e.id))));
  save('cfg');
}
/** Exercises leaving the plan (any not in `keep`) keep their names and seconds in cfg.retired, so their history still
 *  reads properly; exercises in `keep` come off the list. At most 120 are kept. */
function retire(leaving: readonly Exercise[], keep: ReadonlySet<string>): void {
  const r = cfg().retired;
  for (const id of keep) delete r[id];
  for (const e of leaving)
    if (!keep.has(e.id) && (r[e.id] || Object.keys(r).length < 120))
      r[e.id] = e.u === 'sec' ? { n: e.n, u: 'sec' } : { n: e.n };
}

/* ----- meal options ----- */
/** Adds an option to a meal slot. Returns its position. */
export function addMealOption(s: Slot): number {
  const it = cfg().meals[s];
  it.push({ id: uid(), n: 'New option', kcal: 0, p: 0 });
  save('cfg');
  return it.length - 1;
}
export function saveMealOption(s: Slot, i: number, n: string, kcal: number | null, p: number | null): void {
  const m = cfg().meals[s][i];
  if (!m) return;
  if (n.trim()) m.n = cleanText(n.trim(), 120);
  m.kcal = kcal ?? 0;
  m.p = p ?? 0;
  save('cfg');
}
export function deleteMealOption(s: Slot, i: number): void {
  cfg().meals[s].splice(i, 1);
  save('cfg');
}

/* ----- study subjects ----- */
export const MAX_SUBJECTS = 12;
/** Adds a study subject: up to 12, each named once (whatever the case), at most 40 characters. */
export function addSubject(raw: string): Outcome {
  const n = cleanText(raw, 40).trim(),
    s = cfg().settings;
  if (!n) return refuse('Give the subject a name');
  if (s.subjects.some((x) => x.toLowerCase() === n.toLowerCase())) return refuse('You already have that subject');
  if (s.subjects.length >= MAX_SUBJECTS) return refuse(`You can have up to ${MAX_SUBJECTS} subjects`);
  s.subjects.push(n);
  save('cfg');
  return done;
}
/** Removes a subject from the list. Study already logged under it keeps its name, so past hours are unchanged. */
export function removeSubject(n: string): void {
  const s = cfg().settings;
  s.subjects = s.subjects.filter((x) => x !== n);
  save('cfg');
}

/* ----- habits ----- */
export const MAX_HABITS = 12;
export interface HabitForm {
  label: string;
  sub: string;
  t: HabitType;
  goal: number | null;
}
/** Checks a habit's details: a name, and for a count or minutes a goal of 1 to 10,000. */
function habitFrom(f: HabitForm): Habit | string {
  const label = cleanText(f.label, 60).trim(),
    sub = cleanText(f.sub, 160).trim();
  if (!label) return 'Give the habit a name';
  if (f.t === 'tick') return { k: '', label, sub };
  const goal = f.goal != null ? Math.round(f.goal) : NaN;
  if (!(goal >= 1 && goal <= MAX_HABIT_GOAL))
    return `Set a goal between 1 and ${MAX_HABIT_GOAL.toLocaleString('en-GB')}`;
  return { k: '', label, sub, t: f.t, goal };
}
/** Adds a habit (up to 12), switched on for Today. */
export function addHabit(f: HabitForm): Outcome {
  const c = cfg();
  if (c.habits.length >= MAX_HABITS) return refuse(`You can have up to ${MAX_HABITS} habits`);
  const h = habitFrom(f);
  if (typeof h === 'string') return refuse(h);
  const taken = new Set(c.habits.map((x) => x.k));
  let k = `h-${uid()}`.slice(0, 40);
  while (taken.has(k)) k = `h-${uid()}`.slice(0, 40);
  c.habits.push({ ...h, k });
  save('cfg');
  return done;
}
/** Changes a habit's name, note, type or goal. Days already logged keep what was logged. */
export function editHabit(k: string, f: HabitForm): Outcome {
  const c = cfg(),
    i = c.habits.findIndex((x) => x.k === k);
  if (i < 0) return refuse('That habit has been removed');
  const h = habitFrom(f);
  if (typeof h === 'string') return refuse(h);
  c.habits[i] = { ...h, k };
  save('cfg');
  return done;
}
/** Removes a habit from the plan. Days already logged keep their entries, so undoing brings everything back. */
export function removeHabit(k: string): void {
  const c = cfg();
  c.habits = c.habits.filter((x) => x.k !== k);
  delete c.settings.show[k];
  save('cfg');
}

/* ----- weeks of meals ----- */
/** Saves the answers used to suggest weeks of meals. */
export function saveMealPrefs(p: MealPrefs): void {
  cfg().settings.mealPrefs = cleanPrefs(p);
  save('cfg');
}
/** Uses one of the suggested weeks: its meals become the options, and each weekday gets its meal. Worked out again
 *  from the saved answers, so it is always the week that was on screen. Meals of the day that nothing fits are left
 *  as they were. */
export function applyWeek(id: Rotation['id']): Outcome {
  const c = cfg(),
    r = rotations(c.settings.mealPrefs, c.settings.protein).list.find((x) => x.id === id);
  if (!r) return refuse('That week is no longer available. Check your answers and pick again.');
  for (const sl of SLOTS) {
    if (!r.meals[sl].length) continue;
    c.meals[sl] = r.meals[sl].map((x) => ({ id: x.id, n: x.n, kcal: x.kcal, p: x.p }));
    for (const wd of [0, 1, 2, 3, 4, 5, 6]) {
      const v = r.picks[wd]?.[sl];
      // A weekday set to eating out stays that way.
      if (v && c.picks[wd]?.[sl] !== 'out') (c.picks[wd] ??= {})[sl] = v;
    }
  }
  save('cfg');
  return done;
}

/* ----- programmes ----- */
/** Replaces the workouts with a programme's, sets how many a week, and notes which programme it was. The class and
 *  everything already logged stay as they are. Refuses a programme that doesn't exist. */
export function applyProgramme(c: Choice, length: Length, place: Place): Outcome {
  const built = buildProgramme(c, length, place);
  if (!built) return refuse('That programme is not available');
  const cf = cfg();
  retire(
    Object.values(cf.workouts).flatMap((w) => w.items),
    new Set(Object.values(built.workouts).flatMap((w) => w.items.map((e) => e.id))),
  );
  cf.workouts = built.workouts;
  cf.order = built.order;
  cf.settings.lifts = built.lifts;
  cf.settings.prog = c.id;
  cf.settings.progLen = length;
  cf.settings.progPlace = place;
  save('cfg');
  return done;
}

/* ----- week presets ----- */
export type WeekPlan = 'normal' | 'busy' | 'away';
/** Plans a week (from its Monday `ws`, today `t`): normal; busy (a workout fewer, half the study target); or away
 *  (every day from today on is a holiday). Going back to normal clears the holidays this set, from today on. */
export function planWeek(ws: string, t: string, how: WeekPlan): void {
  const cf = cfg(),
    was = cf.busy.includes(ws);
  if (was !== (how === 'busy')) {
    cf.busy = cf.busy.filter((x) => x !== ws);
    if (how === 'busy') cf.busy = [...cf.busy, ws].sort().slice(-60);
    save('cfg');
  }
  for (let i = 0; i < 7; i++) {
    const d = addD(ws, i);
    if (d < t) continue;
    const off = readDay(d).off;
    if (how === 'away' && !off) setOff(d, 'Holiday');
    else if (how !== 'away' && off === 'Holiday') setOff(d, '');
  }
}
/** How a week is planned, from its Monday: away when every day from today on is a day off and at least one is a
 *  holiday (a week of sick days alone isn't "away"). */
export function weekPlan(ws: string, t: string): WeekPlan {
  const days = Array.from({ length: 7 }, (_, i) => addD(ws, i)).filter((d) => d >= t);
  if (days.length && days.every((d) => !!readDay(d).off) && days.some((d) => readDay(d).off === 'Holiday'))
    return 'away';
  return cfg().busy.includes(ws) ? 'busy' : 'normal';
}
