// Changes to the plan itself: the weekly schedule, targets, look, workouts and meal options. All save "cfg".
import { kcalCheck } from '../kcalfloor.ts';
import { kcalRuleNow } from '../noloss.ts';
import { proteinMaxNow } from '../foodprefs.ts';
import { type CalcAnswers, HOLDS, type Units } from '../../../shared/model/types.ts';
import { cleanBorn, cleanUnits } from '../../../shared/model/validate.ts';
import { cleanWeekend, type WeekTimes } from '../../../shared/model/weektimes.ts';
import { METRIC } from '../units.ts';

import { addD, diffD, earlier, num, pad, today, uid, wkStart } from '../../../shared/model/dates.ts';
import { loadGoals, saveGoals, studyPhases, weeksOf } from '../../../shared/model/goals.ts';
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
import { setOff, tickHabit } from './day.ts';
import { habitDone } from '../habits.ts';
import { done, refuse, type Outcome } from './outcome.ts';
import { dated } from './dated.ts';
import { beforeStart, firstLogged } from '../dated.ts';
import { type FoodPick, trackOf } from '../foodlog.ts';
import { historyOf } from '../../../shared/model/history.ts';
import { MAX_HABITS } from '../../../shared/limits.ts';
import { LOOKS, meta } from '../../../shared/model/defaults.ts';
import { cleanTint, type Tint } from '../../../shared/model/tint.ts';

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
/** The weight aim (and pace) the targets were worked out for (set-up audit C6), or none. Unchanged: nothing. */
export function setWorked(w: Pick<CalcAnswers, 'aim' | 'pace'> | null): void {
  const s = cfg().settings;
  if (JSON.stringify(s.worked ?? null) === JSON.stringify(w ?? null)) return;
  if (w) s.worked = w;
  else delete s.worked;
  save('cfg');
}
export function setTextSetting(k: 'goal' | 'className' | 'examName', raw: string): void {
  const v = cleanText(raw, k === 'goal' ? 200 : k === 'examName' ? 60 : 30);
  if (k === 'examName' && viaPlans({ examName: v }) !== null) return;
  cfg().settings[k] = v;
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
/** Phase L2: switches the Planner area (Your day) on (bringing its set-up back) or off. A plain switch (31 Dec): the
 *  week's gym, study and session times stay as they are either way. */
export function setPlanner(on: boolean): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if (st.planner === on) return;
  dated(() => {
    s.setup = { ...st, planner: on };
    if (on) toSetUp('planner');
  });
  save('cfg');
}
/** The study time chosen in set-up (26 Dec), and the weekends' when it differs (31 Dec), kept so the Times row and
 *  later saves use them ('' clears one; no weekend time: the weekends take the study time). */
export function setStudyAt(t: WeekTimes): void {
  if (applyStudyAt(t)) save('cfg');
}
/** The study times changed in place, not saved (review of 0f6f5f80: set-up and Settings change them inside the dated
 *  save that places the blocks, so days gone by keep theirs). Whether anything changed. */
export function studyAtDiffers(t: WeekTimes): boolean {
  const st = cleanSetup(cfg().settings.setup),
    wk = t.wk || undefined;
  return st.studyAt !== wk || st.studyAtWeekend !== cleanWeekend(t.we, wk);
}
export function applyStudyAt(t: WeekTimes): boolean {
  const s = cfg().settings,
    st = cleanSetup(s.setup),
    wk = t.wk || undefined,
    we = cleanWeekend(t.we, wk);
  if (st.studyAt === wk && st.studyAtWeekend === we) return false;
  const { studyAt: _, studyAtWeekend: _w, ...rest } = st;
  s.setup = { ...rest, ...(wk ? { studyAt: wk } : {}), ...(we === undefined ? {} : { studyAtWeekend: we }) };
  return true;
}
/** The gym's weekday and weekend start times (31 Dec), kept in set-up while the weekends differ, so a week with no
 *  workout on one side still has its time ('' any time those days; undefined drops it). */
export function setGymKept(wk: string | undefined, we: string | undefined): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if (st.gymAt === wk && st.gymAtWeekend === we) return;
  const { gymAt: _, gymAtWeekend: _w, ...rest } = st;
  s.setup = { ...rest, ...(wk === undefined ? {} : { gymAt: wk }), ...(we === undefined ? {} : { gymAtWeekend: we }) };
  save('cfg');
}
/** The split picked with Change on the slim Your week, kept with the plan ('' when it was the suggestion). */
/** "Days you could lift" and "Days you could do cardio" from Exercise's set-up (G5, 31 Dec): kept as the person gave
 *  them (inputs only); unchanged, nothing is written. */
function setAvail(k: 'liftAvail' | 'cardioAvail', days: readonly number[]): void {
  const s = cfg().settings,
    v = [...new Set(days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b);
  if (JSON.stringify(s[k] ?? []) === JSON.stringify(v)) return;
  if (v.length) s[k] = v;
  else delete s[k];
  save('cfg');
}
export const setLiftAvail = (days: readonly number[]): void => setAvail('liftAvail', days);
export const setCardioAvail = (days: readonly number[]): void => setAvail('cardioAvail', days);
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
/** The diet is the person's choice (set-up or Settings, 29 Dec): Nutrition's set-up card brings it back. */
export function setDietChosen(): void {
  const s = cfg().settings,
    st = cleanSetup(s.setup);
  if (st.dietChosen) return;
  dated(() => {
    s.setup = { ...st, dietChosen: true };
  });
  save('cfg');
}
/** A first run's set-up is finished (G3a, 31 Dec): the plan starts today, the day it was finished, unless something
 *  that counts is logged already (a leftover flag on a plan in use keeps its start). Inside the flow's dated(). A
 *  training length or exam date given in an earlier week of set-up (Sunday into Monday) runs from the plan's start
 *  week instead, so neither is a week behind (G3a review). */
function startsToday(c: Cfg): void {
  const s = c.settings,
    t = today();
  if (!(s.start < t) || firstLogged()) return;
  s.start = t;
  const ws = wkStart(t),
    { goals, stored } = loadGoals(c.goals),
    tr = goals.training,
    st = goals.study;
  if (!stored) return;
  let next = goals;
  // Training: the same length and phases, from the plan's start week.
  if (tr.kind === 'dated' && tr.start < ws) {
    const k = diffD(ws, tr.start);
    next = { ...next, training: { ...tr, start: addD(tr.start, k), end: addD(tr.end, k), set: t } };
  }
  // Study: still to the exam, from the plan's start; standard phases worked out again for its weeks.
  if (st.kind === 'dated' && st.start < ws && st.end >= t) {
    const g = { ...st, start: earlier(t, st.end), set: t };
    if (st.phases && JSON.stringify(st.phases) === JSON.stringify(studyPhases(weeksOf(st))))
      g.phases = studyPhases(weeksOf(g));
    next = { ...next, study: g };
  }
  if (next !== goals) c.goals = saveGoals(next);
}
/** When the plan started (first-week fix, 31 Dec), or set-up was run again (review S3): now, so nothing at a time
 *  already gone that day is planned (firstweek.ts). Not dated: only that day reads it. */
function stamp(c: Cfg): void {
  const now = new Date();
  // Today also when set-up is run again after the start (Reset plan with something logged keeps the start; review S3):
  // that day takes the same rule as a start day.
  c.settings.startedAt = `${today()}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}
/** Your first week's Start (first-week fix, 31 Dec): the plan starts now, when it starts today. Tapped on a later day
 *  (re-check nit), the time set-up ended stays (endFlow stamped it, as it stamps set-up run again: review S3), so the
 *  start day keeps what had gone by then. */
export function markStarted(): void {
  const c = cfg();
  if (c.settings.start !== today()) return;
  stamp(c);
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
    startsToday(cfg());
    stamp(cfg());
    s.setup = rest;
  });
  save('cfg');
}
/** Habits ticked again on set-up's areas page (set-up audit C1, 1 Jan): its pages come after the areas'. */
export function habitsToSetUp(): void {
  const s = cfg().settings;
  s.setup = { ...cleanSetup(s.setup), habits: true };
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
    if (flow && !still) {
      startsToday(cfg());
      stamp(cfg());
    }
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
    counts = [e.sets, e.lo, e.hi].join(),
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
  // A Save with nothing changed is no change (third review, M1): the lift stays exactly as it was.
  if (asGiven(e) === was) {
    items[i] = before;
    return;
  }
  // Sets or reps changed by hand (re-review S1; Tom, 29 Dec): the person's lift, never one the physio's entries take
  // sets from. The weight, cue, unit and the rest leave it the app's own.
  if ([e.sets, e.lo, e.hi].join() !== counts) e.hand = true;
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
  /** Water counted (30 Dec): the size of what the person drinks from, in ml. */
  ml?: number;
}
/** Checks a habit's details: a name, and for a count or minutes a goal of 1 to 10,000 (a counted Water: the goal and
 *  size the plan's cleaner keeps). */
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
        ...(f.t === 'tick' ? { size: f.size } : { t: f.t, goal: f.goal, ml: f.ml }),
        start: f.start,
      },
    ]),
    w = { ...(when ? { when } : {}), ...details(x) };
  if (f.t === 'tick') return { k: '', label, ...w, ...(f.routine ? { routine: f.routine } : {}) };
  if (f.start === 'water' && !x?.ml) return 'Choose what you drink from and how many a day.';
  const goal = f.goal != null ? Math.round(f.goal) : NaN;
  if (!(goal >= 1 && goal <= MAX_HABIT_GOAL))
    return `Set a goal between 1 and ${MAX_HABIT_GOAL.toLocaleString('en-GB')}`;
  return { k: '', label, t: f.t, goal, ...w };
}
/** A cleaned habit's start details only (start, size, a counted Water's ml). */
function details(h: Habit | undefined): Partial<Habit> {
  if (!h) return {};
  const { start, size, ml } = h;
  return { ...(start ? { start } : {}), ...(size ? { size } : {}), ...(ml ? { ml } : {}) };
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
/** Changes a habit's name, note, type or goal. Days already logged keep what was logged. A counted Water switched
 *  back to a tick on a day its goal was met is ticked that day too, so a finished day stays finished (its count
 *  kept). */
export function editHabit(k: string, f: HabitForm): Outcome {
  const c = cfg(),
    i = c.habits.findIndex((x) => x.k === k);
  if (i < 0) return refuse('That habit has been removed');
  const h = habitFrom(f);
  if (typeof h === 'string') return refuse(h);
  const was = c.habits[i],
    t = today(),
    met = !!was?.ml && !h.t && habitDone(was, readDay(t));
  dated(() => {
    c.habits[i] = { ...h, k };
  });
  save('cfg');
  if (met) tickHabit(t, k);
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
    // Not a day before the plan's start (Tom, 30 Dec): it can't change.
    if (d < t || beforeStart(d)) continue;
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
