// Changes to the plan itself: the weekly schedule, targets, look, workouts and meal options. All save "cfg".
import { kcalCheck } from '../kcalfloor.ts';
import { kcalRuleNow } from '../noloss.ts';
import { proteinMaxNow } from '../foodprefs.ts';
import { type CalcAnswers, HOLDS, type Units } from '../../../shared/model/types.ts';
import { cleanBorn, cleanUnits } from '../../../shared/model/validate.ts';
import { METRIC } from '../units.ts';

import { addD, num, today, uid } from '../../../shared/model/dates.ts';
import { legacyEdit, plansStored } from '../../../shared/model/studyplans.ts';
import type {
  Cfg,
  Exercise,
  FoodTrack,
  Habit,
  HabitStart,
  HabitType,
  HabitWhen,
  Look,
  NumSetting,
  SetupArea,
  Track,
} from '../../../shared/model/types.ts';
import {
  cleanDate,
  cleanHabits,
  cleanName,
  cleanSetup,
  cleanText,
  cleanWhen,
  MAX_HABIT_GOAL,
  SETTING_MAX,
  SETUP_AREAS,
} from '../../../shared/model/validate.ts';
import { areaOn } from '../areas.ts';
import { allDays, cfg, readDay, save } from '../docs.ts';
import { EXERCISES } from '../../../shared/model/library.ts';
import { setOff } from './day.ts';
import { done, refuse, type Outcome } from './outcome.ts';
import { dated } from './dated.ts';
import { type FoodPick, trackOf } from '../foodlog.ts';
import { historyOf } from '../../../shared/model/history.ts';
import { MAX_HABITS } from '../../../shared/limits.ts';
import { cleanPrefs, type MealPrefs, type Rotation, rotations } from '../../../shared/model/rotations.ts';
import { LOOKS, meta, SLOTS } from '../../../shared/model/defaults.ts';
import { cleanTint, type Tint } from '../../../shared/model/tint.ts';
import { IDEAS_READ_ONLY, loadIdeaPrefs, pinFavourite, saveIdeaPrefs } from '../mealweek.ts';

/* The weekly schedule is changed through weekplan.ts (Phase I: setWeekday, copyWeekday, addWorkoutDay), from actions.ts,
   so every change keeps the next seven days right and has Undo. */

/* ----- settings ----- */
/**
 * Phase L5: once the study plans are stored, the old single-exam and study-minimum rows edit the plans (studyplans.ts
 * legacyEdit), from today, so the old fields never split from the plans (L5 r1 #3). Null when the plans aren't stored
 * (the row edits the old fields, as before); false when the edit can't go to the plans (the study minimum with several
 * plans: each plan has its own target).
 */
function viaPlans(edit: { exam?: string; examName?: string; studyMin?: number }): boolean | null {
  const s = cfg().settings;
  if (!plansStored(s)) return null;
  const next = legacyEdit(s, edit, today(), () => `e${uid().slice(1)}`);
  if (!next) return false;
  if (JSON.stringify(next) === JSON.stringify(s)) return true;
  dated(() => {
    cfg().settings = next;
  });
  save('cfg');
  return true;
}
/** Ignores anything that is not a number of 0 or more. Returns false when the study minimum is refused because each
 *  study plan has its own target. */
export function setNumSetting(k: NumSetting, raw: string, o: { lowOk?: boolean } = {}): boolean {
  let v = num(raw);
  if (v == null || v < 0 || v > SETTING_MAX[k]) return true;
  // Moderate protein (21 Dec): never above 1.3 g per kg of the weight known.
  const max = k === 'protein' ? proteinMaxNow() : null;
  if (max !== null && v > max) v = max;
  if (k === 'kcal') {
    // Calorie floors (17 Dec): never under the floor; under the lowest suggested only once confirmed. Each screen
    // says why before it gets here, so nothing more is said.
    // "No loss target" (under 18 or BMI under 18.5) holds the lowest suggested with no override.
    const c = kcalCheck(v, cfg().settings.sex, kcalRuleNow());
    if (c === 'stop' || (c === 'check' && !o.lowOk)) return true;
  }
  if (k === 'studyMin') {
    const routed = viaPlans({ studyMin: v });
    if (routed !== null) return routed;
  }
  // A target applies from today; the days and weeks before keep the one they had (Phase I).
  dated(() => {
    cfg().settings[k] = v;
  });
  save('cfg');
  return true;
}
/** The calorie calculator's answers (17 Dec): kept while "Keep these answers" is on, taken out when it is off. */
/** The month and year of birth (17 Dec), for a plan made before About you asked: set once, never changed after. */
export function setBorn(born: string): void {
  const s = cfg().settings;
  if (s.born || !cleanBorn(born)) return;
  s.born = born;
  save('cfg');
}
export function setCalc(c: CalcAnswers | null): void {
  const s = cfg().settings;
  if (JSON.stringify(s.calc ?? null) === JSON.stringify(c)) return;
  if (c) s.calc = c;
  else delete s.calc;
  save('cfg');
}
/** The exam date can be cleared; the plan start date cannot. The exam date is dated, as in saveExam (K-int r2 #6):
 *  from today, so days gone by keep the exam they had. */
export function setDateSetting(k: 'start' | 'exam', raw: string): void {
  const s = cfg().settings,
    v = cleanDate(raw);
  if (k === 'exam' && viaPlans({ exam: v ?? '' }) !== null) return;
  if (k === 'exam')
    dated(() => {
      s.exam = v ?? '';
    });
  else if (v) s.start = v;
  save('cfg');
}
export function setTextSetting(k: 'goal' | 'className' | 'examName', raw: string): void {
  const v = cleanText(raw, k === 'goal' ? 200 : k === 'examName' ? 60 : 30);
  if (k === 'examName' && viaPlans({ examName: v }) !== null) return;
  cfg().settings[k] = v;
  save('cfg');
}
/** The exam sheet's Save: the name and the date (which can be cleared) in one save, and none when nothing changed. */
export function saveExam(name: string | null, rawDate: string): void {
  const s = cfg().settings,
    n = name === null ? s.examName : cleanText(name, 60),
    d = cleanDate(rawDate) ?? '';
  if (n === s.examName && d === s.exam) return;
  if (viaPlans(name === null ? { exam: d } : { examName: n, exam: d }) !== null) return;
  // The date is dated (I-int r4 #1): from today, so days gone by keep the exam they had. The name is not.
  dated(() => {
    s.examName = n;
    s.exam = d;
  });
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
/** Settings → Appearance: the palette and whether it follows the phone, saved together (see lookFor). */
/** The theme and colour. `tint` (15 Dec) is a preset or your own hue; none for Berry and Sage, which `look`
 *  holds. With a tint, `look` is Berry's (or Night), so an older app shows Berry. */
export function setAppearance(a: { look: Look; matchPhone: boolean; tint?: Tint }): void {
  const s = cfg().settings;
  if (!Object.hasOwn(LOOKS, a.look)) return;
  const tint = cleanTint(a.tint);
  if (s.look === a.look && s.matchPhone === (a.matchPhone === true) && s.tint === tint) return;
  s.look = a.look;
  s.matchPhone = a.matchPhone === true;
  if (tint) s.tint = tint;
  else delete s.tint;
  save('cfg');
}
/** Settings → Units (16 Dec): how the app shows and asks weights, heights, distances and measurements. Not dated: data
 *  stays in kg, cm and km, so this only changes how it reads. */
export function setUnits(u: Units): void {
  const s = cfg().settings,
    v = cleanUnits(u);
  if (!v || JSON.stringify(s.units ?? METRIC) === JSON.stringify(v)) return;
  s.units = v;
  save('cfg');
}
export function setTaper(on: boolean): void {
  // From today: a fortnight gone by stays eased, or not, as it was (I-int r4 #1).
  dated(() => {
    cfg().settings.taper = on;
  });
  save('cfg');
}
/** Switches areas on or off (training, study, habits) or changes how food is tracked. Anything that isn't a real
 *  choice is ignored. */
export function setTrack(p: Partial<Track>): void {
  const was = SETUP_AREAS.filter((a) => areaOn(a));
  dated(() => {
    const t = cfg().settings.track;
    for (const k of ['train', 'study', 'habits', 'weight', 'body', 'kcal'] as const)
      if (typeof p[k] === 'boolean') t[k] = p[k];
    if (p.food === 'aims' || p.food === 'meals' || p.food === 'mfp' || p.food === 'off') t.food = p.food;
    // Phase L2: an area switched on again brings its set-up card back (the card starts from what the plan has); dated
    // with the switch, so the days it was set up keep their counts (follow-ups, 14 Dec).
    for (const a of SETUP_AREAS) if (areaOn(a) && !was.includes(a)) toSetUp(a);
    // Habits switched off before its set-up pages were done (habits set-up, 28 Dec): they don't come back.
    if (p.habits === false && cfg().settings.setup?.habits) {
      const { habits: _, ...rest } = cleanSetup(cfg().settings.setup);
      cfg().settings.setup = rest;
    }
  });
  // Nutrition on again: what Diet was switched off from has done its job.
  if ((p.food === 'aims' || p.food === 'meals' || p.food === 'mfp') && cfg().settings.setup?.food) {
    const { food: _, ...rest } = cleanSetup(cfg().settings.setup);
    cfg().settings.setup = rest;
  }
  save('cfg');
}
/** How food was tracked before Diet was last switched off (L2 r1 #4): the aims only, ticking meals or macros, from the
 *  plan's dated history (its changes, newest first, then the frozen ledger's areas); ticking meals when none is kept. */
export function lastFood(c: Cfg = cfg()): Exclude<FoodTrack, 'off'> {
  // Kept when Diet was switched off (dietOff): it holds even when food logging changed earlier the same day.
  const kept = cleanSetup(c.settings.setup).food;
  if (kept) return kept;
  const h = historyOf(c),
    ch = h?.changes ?? [];
  for (let i = ch.length - 1; i >= 0; i--) {
    const f = ch[i]?.before.settings?.track?.food;
    if (f === 'aims' || f === 'meals' || f === 'mfp') return f;
  }
  const runs = Object.entries(h?.ledger?.targets ?? {}).sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
  for (const [, row] of runs) {
    const areas = row[5] ?? 0;
    if (areas & 128) return 'mfp';
    if (areas & 64) return 'meals';
    if (areas & 256) return 'aims';
  }
  return 'meals';
}
/** Diet switched off in Settings: how food is logged now is kept (not dated: it changes no figure), so Diet on again
 *  logs it the same way (lastFood). */
export function dietOff(): void {
  const f = cfg().settings.track.food;
  if (f !== 'off') cfg().settings.setup = { ...cleanSetup(cfg().settings.setup), food: f };
  setTrack({ food: 'off' });
}
/** How food is tracked (batch E): one of the four answers, from today, as one dated change (for macros, by the day or
 *  meal by meal with it: settings.macroBy). Nothing changes when it is already the answer. */
export function setFood(p: FoodPick): void {
  const { food, byMeal } = trackOf(p),
    s = cfg().settings;
  if (s.track.food === food && (food !== 'mfp' || (s.macroBy === 'meal') === byMeal)) return;
  dated(() => {
    const st = cfg().settings;
    st.track.food = food;
    if (food === 'mfp' && byMeal) st.macroBy = 'meal';
    else if (food === 'mfp') delete st.macroBy;
  });
  // As setTrack: what Diet was switched off from has done its job.
  if (cfg().settings.setup?.food) {
    const { food: _, ...rest } = cleanSetup(cfg().settings.setup);
    cfg().settings.setup = rest;
  }
  save('cfg');
}
/** Phase L2: puts an area back on the list still to set up (and the nudge back on Today). The set-up is dated (a day
 *  doesn't count an area still to set up, dated.ts waitingOn), so the caller runs this inside dated() and saves. */
function toSetUp(a: SetupArea): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  s.setup = { ...st, todo: SETUP_AREAS.filter((x) => x === a || st.todo.includes(x)), nudge: true };
}
/** Phase L2: switches the Planner area on (bringing its set-up back) or off. Plan by follows it (26 Dec): on is Days and
 *  times, so the week's gym, study and session times (kept while off) and their reminders come back at once; off is
 *  Just the days. */
export function setPlanner(on: boolean): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup),
    by = on ? 'times' : 'days';
  if (st.planner === on && st.planBy === by) return;
  dated(() => {
    s.setup = { ...st, planner: on, planBy: by };
    if (on && !st.planner) toSetUp('planner');
  });
  save('cfg');
}
/** Plan by as the person chose it (re-review 5, 6): kept with the plan, set only by the first run's question and Plan by,
 *  so only a chosen Just the days limits reminders. */
export function setPlanChosen(v: 'days' | 'times'): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if (st.planChosen === v) return;
  s.setup = { ...st, planChosen: v };
  save('cfg');
}
/** The study time chosen with Days and times (26 Dec), kept so the Times row and later saves use it ('' clears it). */
export function setStudyAt(t: string): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if ((st.studyAt ?? '') === t) return;
  const { studyAt: _, ...rest } = st;
  s.setup = t ? { ...rest, studyAt: t } : rest;
  save('cfg');
}
/** The split picked with Change on the slim Your week, kept with the plan ('' when it was the suggestion). */
/** "Days you could train" from Exercise's set-up (Your week, 27 Dec): kept as the person gave them (an input only). */
export function setTrainDays(days: readonly number[]): void {
  const s = cfg().settings,
    v = [...new Set(days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b);
  if (JSON.stringify(s.trainDays ?? []) === JSON.stringify(v)) return;
  if (v.length) s.trainDays = v;
  else delete s.trainDays;
  save('cfg');
}
export function setSplitPick(k: string): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if ((st.splitPick ?? '') === k) return;
  const { splitPick: _, ...rest } = st;
  s.setup = k ? { ...rest, splitPick: k } : rest;
  save('cfg');
}
/** Phase L2: an area's set-up is done: its card goes, and so does its line on Today. Dated (follow-ups, 14 Dec): from
 *  today the day counts the area's rows; the days before keep the figure they had. */
export function setUpDone(a: SetupArea): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if (!st.todo.includes(a)) return;
  dated(() => {
    s.setup = { ...st, todo: st.todo.filter((x) => x !== a) };
  });
  save('cfg');
}
/** First run (15 Dec): the set-up flow is over. */
export function endFlow(): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if (!st.flow) return;
  const { flow: _, ...rest } = st;
  // Through dated(), as every set-up change is (while the flag is still on, dated() records no history: a first run's
  // answers count from the plan's start).
  dated(() => {
    s.setup = rest;
  });
  save('cfg');
}
/** Habits set-up (28 Dec): its pages are done. A first run whose areas are all set up stops being one too (as
 *  endFlow), so Habits alone ends it. */
export function endHabitsSetup(): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if (!st.habits && !st.flow) return;
  const { habits: _, flow, ...rest } = st,
    still = !!flow && SETUP_AREAS.some((a) => areaOn(a) && st.todo.includes(a)),
    next = { ...rest, ...(still ? { flow: true as const } : {}) };
  dated(() => {
    s.setup = next;
  });
  save('cfg');
}
/** Phase L2: hides Today's "Finish setting up" lines (the set-up cards stay on their tabs). */
export function hideSetupNudge(): void {
  const s = cfg().settings;
  s.setup = { ...cleanSetup(s.setup), nudge: false };
  save('cfg');
}
/** Phase L2: the name shown on You ('' for none), first and last (15 Dec). */
export function setName(first: string, last = ''): void {
  const s = cfg().settings,
    f = cleanName(first),
    l = cleanName(last);
  // Set once (owner, 16 Dec): a name already given is never changed.
  if (s.name) return;
  if ((s.name ?? '') === f && (s.lastName ?? '') === l) return;
  s.name = f;
  // Only when it changed: an older copy waiting for the account's last name keeps waiting for it (review nit 9).
  if ((s.lastName ?? '') !== l) s.lastName = l;
  save('cfg');
}
/** Festive mode's switch (15 Dec): not dated, as it changes no figure. */
export function setFestive(on: boolean): void {
  const s = cfg().settings;
  if (s.festive === on) return;
  s.festive = on;
  save('cfg');
}
/** "Hide numbers" (ranked list 10, 17 Dec): not dated, as it changes no figure, only what is shown. */
export function setHideNumbers(on: boolean): void {
  const s = cfg().settings;
  if (!!s.hideNumbers === on) return;
  if (on) s.hideNumbers = true;
  else delete s.hideNumbers;
  save('cfg');
}
/** The effort tap's switch (23 Dec, Settings › Exercise): not dated, as it changes no figure. */
export function setEffortTap(on: boolean): void {
  const s = cfg().settings;
  if (!!s.effortTap === on) return;
  if (on) s.effortTap = true;
  else delete s.effortTap;
  save('cfg');
}
/** Sex (15 Dec), set or changed in Settings: one of the three answers. */
export function setSex(v: 'female' | 'male' | 'unsaid'): void {
  const s = cfg().settings;
  // Set once (owner, 16 Dec), as Born: a sex already given is never changed.
  if (s.sex || (v !== 'female' && v !== 'male' && v !== 'unsaid')) return;
  s.sex = v;
  save('cfg');
}
/** Phase L2: the weigh-in days, from today (Today's weigh-in row shows only with some). */
export function setWeighDays(days: number[]): void {
  const s = cfg().settings,
    v = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (JSON.stringify(v) === JSON.stringify([...s.weighDays].sort())) return;
  dated(() => {
    s.weighDays = v;
    s.show = { ...s.show, weigh: v.length > 0 };
  });
  save('cfg');
}
/** Shows or hides one of the optional Today rows (steps, brisk minutes, weigh-in, period). */
export function toggleShow(k: string): void {
  dated(() => {
    const s = cfg().settings;
    s.show[k] = s.show[k] === false;
  });
  save('cfg');
}
/** Yoga batch B, "Not for me right now": the habit leaves Today from today (dated, so the days before keep it), and
 *  its reminder with it, since a reminder only goes for a habit Today shows. Kept, to bring back from Settings ›
 *  Habits › Show on Today. Already paused: nothing changes. */
export function pauseHabit(k: string): void {
  if (cfg().settings.show[k] === false) return;
  toggleShow(k);
}

/** Yoga batch B (review): "Not for me right now" has been offered after a Stop; it isn't offered there again. */
export function markPauseOffered(): void {
  const s = cfg().settings;
  if (s.pauseOffered) return;
  s.pauseOffered = true;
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
  /** Workout extras (23 Dec): counted in reps or seconds (left as it is once sets are logged: unitFixed), a hold on
   *  each rep (reps only; null for none) and each side. Left out: unchanged. */
  u?: 'reps' | 'sec';
  hold?: number | null;
  side?: boolean;
}
/** The exercise's unit stays as it is, so the days gone by read as they did: a library exercise keeps the library's
 *  (Your own and a rebuilt split bring it back), and any exercise with sets logged keeps its own. */
export const unitFixed = (id: string): boolean =>
  Object.hasOwn(EXERCISES, id) ||
  allDays().some((d) => (readDay(d).gym?.sets?.[id] ?? []).some((x) => (x?.r ?? 0) > 0));
export function saveExercise(workout: string, i: number, o: ExerciseEdit): void {
  const items = cfg().workouts[workout]?.items,
    e = items?.[i];
  if (!items || !e) return;
  const was = asGiven(e),
    before = structuredClone(e);
  if (o.n.trim()) e.n = cleanText(o.n.trim(), 80);
  // Sets changed by hand (re-review N2): the person's number now, so what was taken off for the physio's entries
  // goes; a save that leaves the sets as they are keeps it (and the sets come back when the entries stop counting).
  if (o.sets != null && o.sets >= 1 && Math.min(20, Math.round(o.sets)) !== e.sets) {
    e.sets = Math.min(20, Math.round(o.sets));
    delete e.px;
  }
  if (o.lo != null && o.lo >= 1) e.lo = Math.round(o.lo);
  if (o.hi != null && o.hi >= 1) e.hi = Math.round(o.hi);
  if (o.step != null && o.step >= 0) e.step = o.step;
  if (e.hi < e.lo) e.hi = e.lo;
  if (o.w != null || e.w != null) e.w = o.w;
  if (o.blk) e.blk = o.blk.split(',').map(Number);
  else delete e.blk;
  // The sheet shows the library's cue when the lift has none of its own (third review, M1): that one sent back is not
  // the person's words.
  const cue = cleanText(o.cue, 240);
  if (e.cue !== undefined || cue !== libCue(e)) e.cue = cue;
  if (o.u && !unitFixed(e.id)) {
    if (o.u === 'sec') e.u = 'sec';
    else delete e.u;
  }
  if (o.hold !== undefined) {
    if (o.hold != null && e.u !== 'sec' && HOLDS.includes(o.hold)) e.hold = o.hold;
    else delete e.hold;
  }
  if (e.u === 'sec') delete e.hold;
  if (o.side !== undefined) {
    if (o.side) e.side = true;
    else delete e.side;
  }
  // Anything changed by hand (re-review S1): the person's lift, never one the physio's entries take sets from.
  // A Save with nothing changed is no change (third review, M1): the lift stays exactly as it was.
  if (asGiven(e) === was) {
    items[i] = before;
    return;
  }
  e.hand = true;
  save('cfg');
}
const libCue = (e: Exercise): string => cleanText(meta({ ...e, cue: undefined }).cue, 240);
/** A lift as Edit exercise shows it (gym.tsx ExerciseSheet: the library's cue when it has none of its own, no weight,
 *  reps, no hold, both sides, every block), to tell a change by hand from a save with nothing changed. */
const asGiven = (e: Exercise): string =>
  JSON.stringify([
    e.id,
    e.n,
    e.sets,
    e.lo,
    e.hi,
    e.w ?? null,
    e.step,
    e.blk?.join(',') ?? '',
    e.cue === undefined ? libCue(e) : cleanText(e.cue, 240),
    e.u ?? 'reps',
    e.hold ?? 0,
    !!e.side,
    e.rest ?? null,
  ]);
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
/** At the habits' ceiling (re-review, 28 Dec): refused with this, never kept and then dropped by the plan's cleaner. */
export const HABITS_FULL = `${MAX_HABITS} habits is the most there’s room for.`;
export interface HabitForm {
  label: string;
  t: HabitType;
  goal: number | null;
  /** Every day when left out (15 Dec). */
  when?: HabitWhen;
  /** Yoga batch A: made from the Yoga or Stretch start (kept while it stays a tick); batch B: the Meditate start. */
  routine?: 'yoga' | 'stretch' | 'meditate';
  /** Habits set-up (28 Dec): the start it came from and a tick's size (types.ts Habit). */
  start?: HabitStart;
  size?: number | null;
}
/** Checks a habit's details: a name, and for a count or minutes a goal of 1 to 10,000. */
function habitFrom(f: HabitForm): Habit | string {
  const label = cleanText(f.label, 60).trim();
  if (!label) return 'Give the habit a name';
  if (f.when && 'days' in f.when && !f.when.days.length) return 'Choose at least one day';
  const when = cleanWhen(f.when),
    // The start's own details, kept as the plan's cleaner keeps them (validate.ts cleanHabits).
    [x] = cleanHabits([
      {
        k: 'x',
        label,
        ...(f.t === 'tick' ? { size: f.size } : {}),
        start: f.start,
      },
    ]),
    w = { ...(when ? { when } : {}), ...details(x) };
  if (f.t === 'tick') return { k: '', label, ...w, ...(f.routine ? { routine: f.routine } : {}) };
  const goal = f.goal != null ? Math.round(f.goal) : NaN;
  if (!(goal >= 1 && goal <= MAX_HABIT_GOAL))
    return `Set a goal between 1 and ${MAX_HABIT_GOAL.toLocaleString('en-GB')}`;
  return { k: '', label, t: f.t, goal, ...w };
}
/** A cleaned habit's start details only (start, size). */
function details(h: Habit | undefined): Partial<Habit> {
  if (!h) return {};
  const { start, size } = h;
  return { ...(start ? { start } : {}), ...(size ? { size } : {}) };
}
/** Adds a habit, switched on for Today (up to the ceiling). */
export function addHabit(f: HabitForm): Outcome {
  const c = cfg();
  if (c.habits.length >= MAX_HABITS) return refuse(HABITS_FULL);
  const h = habitFrom(f);
  if (typeof h === 'string') return refuse(h);
  const taken = new Set(c.habits.map((x) => x.k));
  let k = `h-${uid()}`.slice(0, 40);
  while (taken.has(k)) k = `h-${uid()}`.slice(0, 40);
  dated(() => c.habits.push({ ...h, k }));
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
  dated(() => {
    c.habits[i] = { ...h, k };
  });
  save('cfg');
  return done;
}
/** Removes a habit from the plan. Days already logged keep their entries, so undoing brings everything back. */
export function removeHabit(k: string): void {
  const c = cfg();
  dated(() => {
    c.habits = c.habits.filter((x) => x.k !== k);
    delete c.settings.show[k];
  });
  save('cfg');
}

/** Yoga batch A: the kinds of position left out of routines. */
export function setLeaveOut(kinds: NonNullable<Cfg['settings']['leaveOut']>): void {
  const s = cfg().settings;
  if (kinds.length) s.leaveOut = [...new Set(kinds)];
  else delete s.leaveOut;
  save('cfg');
}

/** Yoga batch C: "Stretch at the end of sessions?" No (0), 5 or 10 minutes; null clears the answer. */
export function setStretchEnd(v: 0 | 5 | 10 | null): void {
  const s = cfg().settings;
  if (v === (s.stretchEnd ?? null)) return;
  if (v == null) delete s.stretchEnd;
  else s.stretchEnd = v;
  save('cfg');
}
/** Yoga batch C: the remembered answer to "Tick Stretch for today too?"; null asks again. */
export function setStretchTick(v: 'always' | 'never' | null): void {
  const s = cfg().settings;
  if (v === (s.stretchTick ?? null)) return;
  if (v == null) delete s.stretchTick;
  else s.stretchTick = v;
  save('cfg');
}

/* ----- weeks of meals ----- */
/** Saves the answers used to suggest weeks of meals. */
export function saveMealPrefs(p: MealPrefs): void {
  // Phase I's preferences for ideas (pins and the rest) are kept beside these answers.
  const ideas = cfg().settings.mealPrefs.ideas,
    next = { ...cleanPrefs(p), ...(ideas ? { ideas } : {}) };
  // Phase L6: the diet answer is the plan's diet type, which applies from today (dated).
  if (next.diet !== cfg().settings.diet)
    dated(() => {
      cfg().settings.diet = next.diet;
    });
  cfg().settings.mealPrefs = next;
  save('cfg');
}
/** Uses one of the suggested weeks: its meals become the options, and each weekday's meal is pinned as that day's
 *  favourite (Phase I: pins replace the planned meal for each day). Worked out again from the saved answers, so it is
 *  always the week that was on screen. Meals of the day that nothing fits are left as they were, and so is a weekday
 *  pinned to eating out. */
export function applyWeek(id: Rotation['id']): Outcome {
  const c = cfg(),
    r = rotations(c.settings.mealPrefs, c.settings.protein).list.find((x) => x.id === id);
  if (!r) return refuse('That week is no longer available. Check your answers and pick again.');
  const loaded = loadIdeaPrefs(c);
  // Preferences saved by a newer version of the app are never written over (I-int r1b #7).
  if (loaded.readOnly) return refuse(IDEAS_READ_ONLY);
  let prefs = loaded.prefs;
  for (const sl of SLOTS) {
    if (!r.meals[sl].length) continue;
    c.meals[sl] = r.meals[sl].map((x) => ({ id: x.id, n: x.n, kcal: x.kcal, p: x.p }));
    for (const wd of [0, 1, 2, 3, 4, 5, 6]) {
      const v = r.picks[wd]?.[sl],
        out = prefs.pins.some((p) => p.slot === sl && p.id === 'out' && p.days.includes(wd));
      if (v && !out) prefs = pinFavourite(prefs, { slot: sl, id: v, days: [wd] }, c);
    }
  }
  c.settings.mealPrefs = saveIdeaPrefs(c, prefs).cfg.settings.mealPrefs;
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
