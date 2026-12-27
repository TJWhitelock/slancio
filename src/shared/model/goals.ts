// Phase K, goals. Each area (training, study, eating) is ongoing, which is the default, or dated: a start, an end and,
// if wanted, phases. Ongoing means no "Week 3 of 12", no countdown and no phases. Pure functions: nothing here reads the
// store or changes what it is given, and every change hands back an undo.
//
// Goals are about end dates and phases. They are not plan versions: Phase I's dated history (cfg.history) keeps what
// the plan was on each day, and leaves the start, the length and the exam undated. Goals live beside it, in their own
// small field (cfg.goals), and never touch the history.
import { addD, diffD, dow, fmtS, wkStart } from './dates.ts';
import { shapeFor } from './defaults.ts';

export type Area = 'training' | 'study' | 'eating';
export const AREAS: readonly Area[] = ['training', 'study', 'eating'];

/** A dated goal's phases, by week number from the Monday of its start week. The shape is the app's own plan Shape
 *  without the length (that comes from the dates): settle-in weeks and lighter weeks, plus, for study, a revision
 *  run-up at the end. */
export interface Phases {
  settleIn: number;
  lighter: number[];
  revision?: number;
}
export interface Dated {
  kind: 'dated';
  start: string;
  end: string;
  phases?: Phases;
  /** The day the finished card was first shown on Today. After that day it shows only in Train or Study. */
  shown?: string;
  /** The day it was set. Days before it never read its phases: setting a start in the past doesn't rewrite them. */
  set: string;
  /** In `was`: the day it was put away. */
  stopped?: string;
}
/** An earlier dated goal, kept for the days it was in place: each span runs from the day it was set up to, not
 *  including, the day it was put away. A goal put away and brought back again has several spans in one entry. */
export interface Past {
  kind: 'dated';
  start: string;
  end: string;
  phases?: Phases;
  spans: [string, string][];
}
/** Ongoing. `was` keeps a dated goal switched off, so switching back loses nothing. */
export interface Ongoing {
  kind: 'ongoing';
  was?: Dated;
}
export type Goal = Ongoing | Dated;
export interface Goals {
  v: 1;
  training: Goal;
  study: Goal;
  /** Eating is ongoing only, for now: the owner hasn't decided whether eating can be dated. */
  eating: Ongoing;
  /** Each area's earlier dated goals, with the days each was in place, so past days keep their phases and labels. Never
   *  capped: the same goal brought back is one entry, and goals that covered no day before their end aren't kept. */
  before?: { training?: Past[]; study?: Past[] };
  /** Phase L4 (owner's decision, 9 Dec): whether eating and classes follow training's dates, as runs from a day on
   *  ([day, 1] follows, [day, 0] doesn't), so a day gone by keeps what it had. Absent: the default (FOLLOW_DEFAULT). */
  follow?: Partial<Record<Follower, [string, 0 | 1][]>>;
}
/** The areas that can follow training's dated goal instead of having dates of their own. */
export type Follower = 'eating' | 'classes';
export const FOLLOWERS: readonly Follower[] = ['eating', 'classes'];
/** Classes follow training's dates unless switched off ("Classes/pilates follow training's dates when training is
 *  dated"); eating follows only when chosen ("Eating goal can be dated only by following training's dated goal"). */
export const FOLLOW_DEFAULT: Readonly<Record<Follower, boolean>> = { eating: false, classes: true };
/** The same object as plan.ts Phase, so the app's readers can take either. */
export interface Phase {
  name: string;
  blk: number;
  light?: boolean;
  tip?: string;
}

export type Reason = 'bad-dates' | 'eating-ongoing' | 'not-finished' | 'pick-new' | 'finished';
export interface Refused {
  ok: false;
  reason: Reason;
  problem: string;
}
/** A change that went through. Store `goals`; to undo, store `undo` back (null means there were no stored goals, so
 *  remove the field and the plan reads as before). undoGoals() does that reading. */
export interface Changed {
  ok: true;
  goals: Goals;
  undo: Goals | null;
}
export type GoalChange = Changed | Refused;
const refuse = (reason: Reason, problem: string): Refused => ({ ok: false, reason, problem });

/** Days after the end for which the "Block finished" card is offered. After that the goal is simply ongoing. */
export const FINISH_OFFER_DAYS = 14;
/** The quiet days after an exam (ranked list 11, 17 Dec, the study research): no prompts, no study proposed for its
 *  plan (dated.ts), and the exam's card waits until the day after them. */
export const EXAM_QUIET_DAYS = 3;
/** The longest dated goal, in weeks. */
export const MAX_WEEKS = 104;

/** A real "YYYY-MM-DD" date (not 30 February). */
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addD(s, 0) === s;
const copy = <T>(o: T): T => structuredClone(o);

/** Every area ongoing: what a new plan starts with. */
export const defaultGoals = (): Goals => ({
  v: 1,
  training: { kind: 'ongoing' },
  study: { kind: 'ongoing' },
  eating: { kind: 'ongoing' },
});

/* ---------- weeks ---------- */
/** The Monday that week 1 starts on. Weeks run Monday to Sunday, as the app's plan weeks do. */
/** A goal's dates. */
type Span = Pick<Dated, 'start' | 'end'>;
const firstMonday = (g: Span): string => wkStart(g.start);
/** How many weeks a dated goal covers (part weeks count). */
export const weeksOf = (g: Span): number => Math.ceil((diffD(g.end, firstMonday(g)) + 1) / 7);
/** The week a day is in: 1 for the first, 0 or less before it. */
export const weekOf = (g: Span, d: string): number => Math.floor(diffD(d, firstMonday(g)) / 7) + 1;
/** Whole weeks, Monday to Sunday: counted in weeks ("Week 3 of 12"). Otherwise in days ("41 days to go"). */
const wholeWeeks = (g: Span): boolean => dow(g.start) === 1 && dow(g.end) === 0;
/** The block a week is in: each block ends on its lighter week. Up to two lighter weeks this is the app's blockIn. */
const blockNo = (week: number, lighter: readonly number[]): number => 1 + lighter.filter((l) => l < week).length;
/** The app's exercises are tagged for blocks 1 and 3 or for block 2 (plan.ts exFor). Later blocks alternate the same
 *  way, so a long goal never runs out of exercises: 4 → 2, 5 → 3, 6 → 2, and so on. */
const blkOf = (n: number): number => (n <= 3 ? n : n % 2 === 0 ? 2 : 3);

/** Up to this many weeks, the standard phases are the app's own plan shape (its lighter weeks are at most 8 weeks
 *  apart). Longer goals get a lighter week every LIGHTER_EVERY weeks instead. */
export const SHAPE_WEEKS = 26;
/** A long goal's lighter week comes every 8th week: 7 weeks of training, then a lighter one (the evidence: every 6 to
 *  8 weeks). */
export const LIGHTER_EVERY = 8;
/** The standard training phases for a length: settle in, then blocks that each end with a lighter week. Up to 26
 *  weeks they are the app's own plan shape; beyond that a lighter week every 8th week. */
export function standardPhases(weeks: number): Phases {
  const s = shapeFor(weeks);
  if (weeks <= SHAPE_WEEKS) return { settleIn: s.settleIn, lighter: [...s.lighter] };
  const lighter: number[] = [];
  for (let w = LIGHTER_EVERY; w <= weeks; w += LIGHTER_EVERY) lighter.push(w);
  return { settleIn: 2, lighter };
}
/** Study phases: the main weeks, then a revision run-up of about a quarter of the time, between 1 and 4 weeks. */
export const studyPhases = (weeks: number): Phases => ({
  settleIn: 0,
  lighter: [],
  revision: Math.min(4, Math.max(1, Math.floor(weeks / 4))),
});

/* ---------- reading a goal ---------- */
/**
 * The phase a day is in, or null for an ongoing goal or one without phases. A study goal's main weeks are "Study
 * weeks", not blocks.
 */
export function phaseOn(g: Goal, d: string, area: Area = 'training'): Phase | null {
  if (g.kind !== 'dated' || !g.phases) return null;
  const p = g.phases,
    weeks = weeksOf(g),
    w = weekOf(g, d),
    at = (n: number): number => blkOf(blockNo(n, p.lighter));
  if (w < 1) return { name: `Starts ${fmtS(firstMonday(g))}`, blk: 1 };
  if (d > g.end) return { name: 'Plan complete', blk: at(weeks) };
  if (w <= p.settleIn) return { name: 'Settle in', blk: 1, tip: 'Use your current weights.' };
  if (p.lighter.includes(w)) return { name: 'Lighter week', blk: at(w), light: true };
  if (p.revision && w > weeks - p.revision) return { name: 'Revision', blk: at(w) };
  if (area === 'study') return { name: 'Study weeks', blk: at(w) };
  return { name: `Block ${blockNo(w, p.lighter)}`, blk: at(w) };
}
/** Whether the plan makes the week of `d` a lighter week. Ongoing goals have none of their own (the coach suggests
 *  them instead, in coach.ts). */
export const lighterDue = (g: Goal, d: string): boolean => !!phaseOn(g, d)?.light;

/** A dated goal past its end, with nothing chosen, is ongoing (keeping its dates). Anything else is itself. */
export function effective(g: Goal, today: string): Goal {
  return g.kind === 'dated' && today > g.end ? { kind: 'ongoing', was: g } : g;
}

/**
 * The header's words for an area: null when ongoing (or finished); "Week 3 of 12" for whole weeks from a Monday
 * ("Before week 1 of 12" before it starts), otherwise a countdown to the end: "41 days to go", "1 day to go", "Last
 * day". A study goal ends with the exam: "41 days to your exam", "1 day to your exam", "Exam day".
 */
export function headerLabel(g: Goal, d: string, area: Area = 'training'): string | null {
  const e = effective(g, d);
  if (e.kind !== 'dated') return null;
  if (wholeWeeks(e)) {
    const w = weekOf(e, d),
      n = weeksOf(e);
    // After the end the goal is no longer dated (effective()), so the week is never past the last.
    return w < 1 ? `Before week 1 of ${n}` : `Week ${w} of ${n}`;
  }
  const left = diffD(e.end, d),
    study = area === 'study';
  if (left === 0) return study ? 'Exam day' : 'Last day';
  return `${left} ${left === 1 ? 'day' : 'days'} ${study ? 'to your exam' : 'to go'}`;
}
/**
 * The dated goal that was in place for an area on a day: the current one from the day it was set, or an earlier one
 * on the days it ran (`before`). Null when the area was ongoing that day.
 */
export function goalOn(goals: Goals, area: 'training' | 'study', d: string): Dated | null {
  const cur = goals[area];
  if (cur.kind === 'dated' && d >= cur.set) return cur;
  for (const p of goals.before?.[area] ?? []) {
    const span = p.spans.find(([a, b]) => d >= a && d < b);
    if (span) {
      const g: Dated = { kind: 'dated', start: p.start, end: p.end, set: span[0] };
      if (p.phases) g.phases = p.phases;
      return g;
    }
  }
  return null;
}
/** The header's words for an area on a day, from the goal that was in place that day, so a past day reads as it did. */
export function areaLabel(goals: Goals, area: 'training' | 'study', d: string): string | null {
  const g = goalOn(goals, area, d);
  return g ? headerLabel(g, d, area) : null;
}
/** The header for Today on a day: training's label, else study's, else nothing. */
export const todayLabel = (g: Goals, d: string): string | null =>
  areaLabel(g, 'training', d) ?? areaLabel(g, 'study', d);
/** The phase for a day with none: an ongoing goal. It reads as block 1, so exercises tagged for blocks 1 and 3 show
 *  and those for block 2 don't (plan.ts exFor), and no week is lighter. */
export const NO_PHASE: Readonly<Phase> = { name: '', blk: 1 };
/** A goal's phase on a day it covers, or NO_PHASE after its end. */
const phaseIn = (g: Dated, d: string): Phase => (d > g.end ? { ...NO_PHASE } : (phaseOn(g, d) ?? { ...NO_PHASE }));
/**
 * The training phase for a day: what plan.ts exFor and Gym.tsx PhaseTip should read in place of phase(weekNo(d)).
 * Never null, and it reads only what goals store, never the live settings: the phases of the dated goal that was in
 * place that day (from the day it was set until the day it was put away), and otherwise NO_PHASE. So past days never
 * change.
 */
export function trainingPhase(goals: Goals, d: string): Phase {
  const g = goalOn(goals, 'training', d);
  return g ? phaseIn(g, d) : { ...NO_PHASE };
}

/* ---------- following training's dates (Phase L4) ---------- */
/** Whether an area followed training's dates on a day: the run in place that day, else the default. */
export function follows(goals: Goals, area: Follower, d: string): boolean {
  let on: boolean | null = null,
    at = '';
  for (const [day, v] of goals.follow?.[area] ?? []) if (day <= d && day >= at) [at, on] = [day, v === 1];
  return on ?? FOLLOW_DEFAULT[area];
}
/** The dated goal an area had on a day by following training's: training's goal in place that day, when the area
 *  followed it then; null when ongoing. Eating and classes never have dates of their own. */
export function followedGoal(goals: Goals, area: Follower, d: string): Dated | null {
  return follows(goals, area, d) ? goalOn(goals, 'training', d) : null;
}
/** The header's words for eating or classes on a day ("Week 3 of 12", "41 days to go"), from training's goal when the
 *  area follows it; null when ongoing. */
export function followLabel(goals: Goals, area: Follower, d: string): string | null {
  const g = followedGoal(goals, area, d);
  return g ? headerLabel(g, d) : null;
}
/** Makes eating or classes follow training's dates, or not, from today: days before keep what they had. */
export function setFollow(goals: Goals, area: Follower, on: boolean, today: string, stored = true): GoalChange {
  const next = copy(goals),
    runs = (goals.follow?.[area] ?? []).filter(([day]) => day < today);
  // A run is only added where it changes something: the day before reads the same without it.
  const was = follows({ ...goals, follow: { ...goals.follow, [area]: runs } }, area, today);
  if (was !== on) runs.push([today, on ? 1 : 0]);
  const follow = { ...next.follow, [area]: runs };
  if (!runs.length) delete follow[area];
  if (Object.keys(follow).length) next.follow = follow;
  else delete next.follow;
  return { ok: true, goals: next, undo: stored ? copy(goals) : null };
}
/** This phone's following choice kept over another device's copy: the other device's runs are the truth for days
 *  gone by, and this phone's choice today applies from today (as mergeGoals does for the goals themselves). */
function mergeFollow(mine: Goals, theirs: Goals, today: string): Goals['follow'] {
  let out: Goals = { ...theirs, ...(theirs.follow ? { follow: copy(theirs.follow) } : {}) };
  for (const area of FOLLOWERS) {
    const r = setFollow(out, area, follows(mine, area, today), today, false);
    if (r.ok) out = r.goals;
  }
  return out.follow;
}

/* ---------- the end ---------- */
export type Choice = 'again' | 'new' | 'ongoing';
export type EndState =
  | { state: 'ongoing' }
  | { state: 'upcoming'; starts: string }
  | { state: 'running'; daysLeft: number }
  | {
      state: 'finished';
      ended: string;
      title: string;
      choices: Choice[];
      default: 'ongoing';
      /** Show the card: for FINISH_OFFER_DAYS after the end. */
      offer: boolean;
    };
/** Where a goal is. Once a dated goal ends it is finished: "Block finished, nice work", with run again, pick new or
 *  carry on ongoing; for study (ranked list 11, 17 Dec) a neutral "How did it go?" with plan a resit or carry on,
 *  offered only after the quiet days. Nothing chosen means ongoing (see effective()); the card is offered for a
 *  fortnight. */
export function endState(g: Goal, today: string, area: Area = 'training'): EndState {
  if (g.kind !== 'dated') return { state: 'ongoing' };
  if (today < g.start) return { state: 'upcoming', starts: g.start };
  if (today <= g.end) return { state: 'running', daysLeft: diffD(g.end, today) };
  const days = diffD(today, g.end),
    study = area === 'study';
  return {
    state: 'finished',
    ended: g.end,
    title: study ? 'How did it go?' : 'Block finished, nice work',
    choices: study ? ['new', 'ongoing'] : ['again', 'new', 'ongoing'],
    default: 'ongoing',
    offer: study ? days > EXAM_QUIET_DAYS && days <= EXAM_QUIET_DAYS + FINISH_OFFER_DAYS : days <= FINISH_OFFER_DAYS,
  };
}

/** Where the finished card can show: Today, or the area's own tab. */
export type Where = 'today' | 'train' | 'study';
export interface FinishCard {
  area: Area;
  title: string;
  choices: Choice[];
  /** "Not now" is the same as carrying on ongoing: pass it to finishWith. */
  notNow: 'ongoing';
}
/**
 * The finished card, if it shows here today. It is offered for FINISH_OFFER_DAYS after the end. On Today it shows on
 * one day only (the day markShown() records, so redraws that day keep it); after that only in the area's own tab,
 * Train or Study, so it never nags.
 */
export function finishCard(goals: Goals, area: Area, today: string, where: Where): FinishCard | null {
  const g = goals[area],
    e = endState(g, today, area);
  if (g.kind !== 'dated' || e.state !== 'finished' || !e.offer) return null;
  const own = area === 'training' ? 'train' : area === 'study' ? 'study' : null;
  if (where === 'today' ? g.shown != null && g.shown !== today : where !== own) return null;
  return { area, title: e.title, choices: e.choices, notNow: 'ongoing' };
}

/* ---------- changes ---------- */
/** The same goal: the same dates and phases. A goal brought back is the same goal. */
const sameGoal = (a: Dated | Past, b: Dated | Past): boolean =>
  a.start === b.start && a.end === b.end && JSON.stringify(a.phases ?? null) === JSON.stringify(b.phases ?? null);
/** `before` with a dated goal put away today added: one more span on its entry if it was there before, else a new
 *  entry. A goal set today, or only after its end, covered no day that reads it, so nothing is kept. */
function putAway(before: Goals['before'], area: 'training' | 'study', old: Dated, today: string): Goals['before'] {
  const from = old.set;
  if (from >= today || from > old.end) return before;
  const list = [...(before?.[area] ?? [])],
    k = list.findIndex((p) => sameGoal(p, old));
  if (k >= 0) {
    const p = list[k] as Past;
    list[k] = { ...p, spans: [...p.spans, [from, today]] };
  } else {
    const entry: Past = { kind: 'dated', start: old.start, end: old.end, spans: [[from, today]] };
    if (old.phases) entry.phases = copy(old.phases);
    list.push(entry);
  }
  return { ...before, [area]: list };
}
/**
 * Stores an area's new goal. `today` is null for changes that aren't a choice of the goal (marking the card shown).
 * Otherwise a dated goal being replaced (in training or study) is kept in `before` for the days it was in place, so
 * they keep their phases and labels.
 */
function put(goals: Goals, area: Area, g: Goal, stored: boolean, today: string | null): Changed {
  const next = copy(goals),
    old = goals[area];
  if (area === 'eating') next.eating = { kind: 'ongoing' };
  else next[area] = copy(g);
  if (area !== 'eating' && today && old.kind === 'dated') {
    const before = putAway(copy(goals.before), area, old, today);
    if (before) next.before = before;
  }
  return { ok: true, goals: next, undo: stored ? copy(goals) : null };
}
/** Records that the finished card was shown on Today today. Refused unless the goal has finished, so marking it
 *  early can't hide the card. Nothing else changes. */
export function markShown(goals: Goals, area: Area, today: string, stored = true): GoalChange {
  const g = goals[area];
  if (g.kind !== 'dated' || today <= g.end) return refuse('not-finished', "This goal hasn't finished yet.");
  return put(goals, area, g.shown ? g : { ...g, shown: today }, stored, null);
}
/** Makes an area ongoing from today. A dated goal is kept in `was`, with the day it stopped, so setDated() with no
 *  dates brings it back and its lighter weeks after today never count as taken. `stored` is false when nothing was
 *  stored: then undo is null, meaning remove the field. */
export function setOngoing(goals: Goals, area: Area, today: string, stored = true): GoalChange {
  const g = goals[area];
  return put(goals, area, g.kind === 'dated' ? { kind: 'ongoing', was: { ...g, stopped: today } } : g, stored, today);
}

export interface DatedSpec {
  start: string;
  end: string;
  /** 'standard' (the default): the app's training phases, or a revision run-up for study. 'none': no phases. */
  phases?: Phases | 'standard' | 'none';
}
/** Makes an area dated, set today: from the dates given, or, with none, back to the dated goal it had before. Eating
 *  can't be dated yet. Dates must be real, the end on or after the start, and at most MAX_WEEKS apart. A start in the
 *  past is fine, but days before today keep what they had (`set`). */
export function setDated(
  goals: Goals,
  area: Area,
  spec: DatedSpec | undefined,
  today: string,
  stored = true,
): GoalChange {
  if (area === 'eating') return refuse('eating-ongoing', 'Eating goals are ongoing for now.');
  const cur = goals[area];
  if (!spec) {
    if (cur.kind === 'dated') return put(goals, area, cur, stored, null);
    if (!cur.was) return refuse('bad-dates', 'Choose a start and an end.');
    // A goal that had already finished when it was put away has nothing left to run (and would bring the finished
    // card back): choose new dates instead.
    const { stopped, ...was } = cur.was;
    if (stopped && stopped > was.end) return refuse('finished', 'That goal has finished. Choose new dates.');
    // Back from today: the days it was away stay without phases.
    return put(goals, area, { ...was, set: today }, stored, today);
  }
  if (!isDate(spec.start) || !isDate(spec.end) || spec.end < spec.start)
    return refuse('bad-dates', 'The end needs to be on or after the start.');
  const g: Dated = { kind: 'dated', start: spec.start, end: spec.end, set: today },
    weeks = weeksOf(g);
  if (weeks > MAX_WEEKS) return refuse('bad-dates', 'A dated goal can run for up to two years.');
  const p = spec.phases ?? 'standard';
  if (p === 'standard') g.phases = area === 'study' ? studyPhases(weeks) : standardPhases(weeks);
  else if (p !== 'none') g.phases = cleanPhases(p, weeks) ?? { settleIn: 0, lighter: [] };
  return put(goals, area, g, stored, today);
}

/** The choice at the end of a dated goal. 'again' runs the same length and phases from this week (whole weeks) or
 *  from today (a goal counted in days); 'ongoing' carries on with no end, keeping the dates. 'new' is the chooser's
 *  job: it is refused here so the UI opens the trainer, which then calls setDated or setOngoing. */
export function finishWith(goals: Goals, area: Area, choice: Choice, today: string, stored = true): GoalChange {
  const g = goals[area];
  if (g.kind !== 'dated' || today <= g.end) return refuse('not-finished', "This goal hasn't finished yet.");
  if (choice === 'new') return refuse('pick-new', 'Pick a new goal.');
  if (choice === 'ongoing') {
    // The dates are kept, so the days it ran keep their phases (trainingPhase).
    const was = copy(g);
    delete was.shown;
    was.stopped = today;
    return put(goals, area, { kind: 'ongoing', was }, stored, today);
  }
  const start = wholeWeeks(g) ? wkStart(today) : today,
    again: Dated = { kind: 'dated', start, end: addD(start, diffD(g.end, g.start)), set: today };
  if (g.phases) again.phases = copy(g.phases);
  return put(goals, area, again, stored, today);
}

/* ---------- sync ---------- */
/**
 * This phone's goals kept over another device's newer copy (sync's mergePlan, r1b #2). The other device's goals are the
 * truth about the days gone by: its earlier goals (`before`) and the days each ran. This phone's choice for each area
 * is then made again from today through the same changes the app makes (setDated, setOngoing), so the other device's
 * goal is put away with the days it ran.
 */
export function mergeGoals(mine: Goals, theirs: Goals, today: string): Goals {
  let out = copy(theirs);
  const earliest = (a?: string, b?: string): string | undefined => (a && b ? (a < b ? a : b) : (a ?? b));
  for (const area of ['training', 'study'] as const) {
    const m = mine[area],
      t = out[area];
    let r: GoalChange | null = null;
    if (m.kind === 'dated') {
      if (t.kind === 'dated' && sameGoal(m, t)) {
        // The same goal: the other device's, with the finished card shown on the first day either showed it.
        const shown = earliest(m.shown, t.shown);
        if (shown) out[area] = { ...t, shown };
      } else r = setDated(out, area, { start: m.start, end: m.end, phases: m.phases ? copy(m.phases) : 'none' }, today);
    } else if (t.kind === 'dated') r = setOngoing(out, area, today);
    if (r?.ok) out = r.goals;
    // Ongoing here: what "Back to your end date" brings back is this phone's.
    if (m.kind === 'ongoing' && m.was) out[area] = { kind: 'ongoing', was: copy(m.was) };
  }
  // Phase L4: eating and classes following training's dates, this phone's choice from today.
  const follow = mergeFollow(mine, out, today);
  if (follow) out.follow = follow;
  else delete out.follow;
  return out;
}

/** What the goals are after an undo: the stored value put back, or, for null, a new plan's (nothing stored). */
export const undoGoals = (undo: Goals | null): Goals => undo ?? defaultGoals();

function cleanPhases(raw: unknown, weeks: number): Phases | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>,
    whole = (v: unknown, hi: number): number =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0;
  const lighter = Array.isArray(r.lighter)
    ? [...new Set(r.lighter.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= weeks))].sort(
        (a, b) => a - b,
      )
    : [];
  const out: Phases = { settleIn: whole(r.settleIn, 4), lighter };
  const rev = whole(r.revision, 8);
  if (rev) out.revision = rev;
  return out;
}
/** A goal's dates and phases, made safe: real dates, the end on or after the start, at most MAX_WEEKS. */
function cleanSpan(raw: unknown): Pick<Dated, 'start' | 'end' | 'phases'> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (!isDate(r.start) || !isDate(r.end) || r.end < r.start) return undefined;
  const g: Pick<Dated, 'start' | 'end' | 'phases'> = { start: r.start, end: r.end },
    weeks = weeksOf(g);
  if (weeks > MAX_WEEKS) return undefined;
  const p = cleanPhases(r.phases, weeks);
  if (p) g.phases = p;
  return g;
}
/** A dated goal: its dates and phases, and the day it was set (without one it is junk). */
function cleanDated(raw: unknown): Dated | undefined {
  const s = cleanSpan(raw),
    r = raw as Record<string, unknown>;
  if (!s || r.kind !== 'dated' || !isDate(r.set)) return undefined;
  const g: Dated = { kind: 'dated', start: s.start, end: s.end, set: r.set };
  if (s.phases) g.phases = s.phases;
  if (isDate(r.shown)) g.shown = r.shown;
  if (isDate(r.stopped)) g.stopped = r.stopped;
  return g;
}
function cleanGoal(raw: unknown): Goal {
  const d = cleanDated(raw);
  if (d) return d;
  const was = raw && typeof raw === 'object' ? cleanDated((raw as { was?: unknown }).was) : undefined;
  return was ? { kind: 'ongoing', was } : { kind: 'ongoing' };
}
/** Stored goals of a version this code can't read: kept exactly as they are. */
export type Unknown = { v: unknown } & Record<string, unknown>;
/** An object with a version other than 1 (a newer one, or anything unexpected such as "2"). */
const unknownVersion = (raw: unknown): raw is Unknown =>
  !!raw && typeof raw === 'object' && !Array.isArray(raw) && 'v' in raw && (raw as { v?: unknown }).v !== 1;
/** Stored goals cleaned, area by area: a bad area becomes ongoing, and eating is always ongoing. Undefined for junk.
 *  Another version comes back untouched, never downgraded, as Phase I's cleanHistory does: validate.ts keeps it. */
export function cleanGoals(raw: unknown): Goals | Unknown | undefined {
  if (unknownVersion(raw)) return raw;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (raw as { v?: unknown }).v !== 1) return undefined;
  const r = raw as Record<string, unknown>,
    out: Goals = { v: 1, training: cleanGoal(r.training), study: cleanGoal(r.study), eating: { kind: 'ongoing' } };
  const before = cleanBefore(r.before);
  if (before) out.before = before;
  const follow = cleanFollow(r.follow);
  if (follow) out.follow = follow;
  return out;
}
/** Following runs: real dates in order, each once, 1 or 0, at most 400 an area. */
function cleanFollow(raw: unknown): Goals['follow'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: NonNullable<Goals['follow']> = {};
  for (const area of FOLLOWERS) {
    const list = (raw as Record<string, unknown>)[area];
    if (!Array.isArray(list)) continue;
    const runs: [string, 0 | 1][] = [];
    for (const x of list.slice(0, 400))
      if (
        Array.isArray(x) &&
        x.length === 2 &&
        isDate(x[0]) &&
        (x[1] === 0 || x[1] === 1) &&
        (!runs.length || x[0] > (runs[runs.length - 1]?.[0] ?? ''))
      )
        runs.push([x[0], x[1]]);
    if (runs.length) out[area] = runs;
  }
  return out.eating || out.classes ? out : undefined;
}
/** A kept goal: real dates, and spans from a date to a later date. Without a good span it covers no day. */
function cleanPast(raw: unknown): Past | undefined {
  const g = cleanSpan(raw);
  const spans = raw && typeof raw === 'object' ? (raw as { spans?: unknown }).spans : undefined;
  if (!g || !Array.isArray(spans)) return undefined;
  const ok = spans.filter(
    (x): x is [string, string] => Array.isArray(x) && x.length === 2 && isDate(x[0]) && isDate(x[1]) && x[0] < x[1],
  );
  if (!ok.length) return undefined;
  const out: Past = { kind: 'dated', start: g.start, end: g.end, spans: ok.map(([a, b]) => [a, b]) };
  if (g.phases) out.phases = g.phases;
  return out;
}
function cleanBefore(raw: unknown): Goals['before'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: NonNullable<Goals['before']> = {};
  for (const area of ['training', 'study'] as const) {
    const list = (raw as Record<string, unknown>)[area];
    if (!Array.isArray(list)) continue;
    const kept = list.map(cleanPast).filter((x): x is Past => !!x);
    if (kept.length) out[area] = kept;
  }
  return out.training || out.study ? out : undefined;
}
const isGoals = (g: Goals | Unknown | undefined): g is Goals => !!g && g.v === 1;
/** What to store in cfg.goals. */
export function saveGoals(g: Goals): Goals {
  const c = cleanGoals(copy(g));
  return isGoals(c) ? c : defaultGoals();
}
/**
 * The goals to use, from whatever cfg.goals holds. Nothing or junk: a new plan's, every area ongoing (stored: false).
 * Another version: the same, but readOnly, so never save over it.
 */
export function loadGoals(raw: unknown): { goals: Goals; stored: boolean; readOnly: boolean } {
  const g = cleanGoals(raw);
  if (isGoals(g)) return { goals: g, stored: true, readOnly: false };
  return { goals: defaultGoals(), stored: false, readOnly: !!g };
}
