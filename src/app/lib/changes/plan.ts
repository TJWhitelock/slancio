// Changes to the plan itself: the weekly schedule, targets, look, workouts and meal options. All save "cfg".
import { clone, num, uid } from '../../../shared/model/dates.ts';
import type { Kind, Look, NumSetting, Slot, Track } from '../../../shared/model/types.ts';
import { cleanDate, cleanText } from '../../../shared/model/validate.ts';
import { cfg, save } from '../docs.ts';
import { done, refuse, type Outcome } from './outcome.ts';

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
  if (v == null || v < 0) return;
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
export function setLook(l: Look): void {
  cfg().settings.look = l;
  save('cfg');
}
export function setMatchPhone(on: boolean): void {
  cfg().settings.matchPhone = on;
  save('cfg');
}
/** Switches areas on or off (training, study, habits) or changes how food is tracked. Anything that isn't a real
 *  choice is ignored. */
export function setTrack(p: Partial<Track>): void {
  const t = cfg().settings.track;
  for (const k of ['train', 'study', 'habits'] as const) if (typeof p[k] === 'boolean') t[k] = p[k];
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
  cfg().workouts[workout]?.items.splice(i, 1);
  save('cfg');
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
