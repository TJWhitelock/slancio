// Phase L4, changes to the exercise plan and reading it on a date. Every change is pure: it takes the plan (cfg) and
// today, and hands back the new plan with its dated history recorded (history.ts withHistory), so the change applies
// from today and the days before keep the split, "Your own" and cardio plan they had (the owner's rule: the past never
// changes). The app stores the result (app/lib/exercise.ts).
import { addD, ageFrom, clone, diffD, dow, later, wkStart } from './dates.ts';
import { DEFAULT_CADENCE, type Cadence } from './cadence.ts';
import {
  cardioAtOn,
  type CardioPlan,
  type CardioWeek,
  cleanCardio,
  type Clash,
  type LegsDay,
  type Longest,
  freezeSession,
  type Planned,
  thawKept,
  thawSession,
  weekendStart,
  weekPlan,
} from './cardio.ts';
import { cleanPart, easierGymWeek, type ExercisePlan, loadExercise, type SplitChoice } from './exercise.ts';
import { type Judge, ledgerExercise, versionOn, viewOn, withHistory } from './history.ts';
import { firstWeekGym, openOnStart, sameSplit } from './firstweek.ts';
import { daysOffGymDates, daysOffLegs, ROTA_FIT_FROM, rotaDays, rotaOn, rotaWeek } from './rotaweek.ts';
import { check, cleanOwn, type OwnSplit, toWorkouts } from './ownsplit.ts';
import type { Equip, HomeKit, Length, Level, Place } from './library.ts';
import {
  type Aim,
  type AimSport,
  buildSplit,
  legsPositions,
  liftLevel,
  OLDER,
  type SplitKey,
  SPLITS,
  splitForDays,
  storedSport,
} from './splits.ts';
import type { Cfg, Exercise, Workout } from './types.ts';
import type { KeptSplit } from './goalplan.ts';

export type PlanChange = { ok: true; cfg: Cfg } | { ok: false; problem: string };

/** The exercise plan as it is now; null when none is stored yet. */
export const exerciseOf = (cfg: Cfg): { plan: ExercisePlan | null } => loadExercise(cfg.exercise);
/** The exercise plan in effect on a date: the one as it was then, through the dated history. */
export function exerciseOn(cfg: Cfg, d: string): ExercisePlan | null {
  const p = loadExercise(versionOn(cfg, d).exercise).plan,
    f = ledgerExercise(cfg, d);
  if (!f) return p;
  // A frozen day: the split it had, from the ledger (its cardio sessions and easier week are read there too).
  const out: ExercisePlan = { ...(p ?? { v: 1 }) },
    split = f.split == null ? undefined : (cleanPart('split', f.split) as SplitChoice | undefined);
  if (split) out.split = split;
  else delete out.split;
  return out;
}

/** The plan with the exercise plan changed (from today) and anything else the change makes, its history recorded. */
function store(cfg: Cfg, today: string, edit: (p: ExercisePlan, next: Cfg) => string | null): PlanChange {
  const { plan } = exerciseOf(cfg);
  const next = clone(cfg) as Cfg,
    p: ExercisePlan = plan ? clone(plan) : { v: 1 };
  const problem = edit(p, next);
  if (problem) return { ok: false, problem };
  next.exercise = p;
  return { ok: true, cfg: withHistory(cfg, next, today) };
}

/** Exercises leaving the plan keep their names (cfg.retired), so their history still reads properly, as Pick a
 *  programme does (changes/plan.ts retire). At most 120 are kept. */
function retire(next: Cfg, leaving: readonly Exercise[], keep: ReadonlySet<string>): void {
  const r = next.retired;
  for (const id of keep) delete r[id];
  for (const e of leaving)
    if (!keep.has(e.id) && (r[e.id] || Object.keys(r).length < 120))
      r[e.id] = e.u === 'sec' ? { n: e.n, u: 'sec' } : { n: e.n };
}
/** Puts workouts into the plan in the shape Pick a programme writes them: the workouts, their order and how many a
 *  week (a dated target). The programme's id is cleared: the split is in cfg.exercise. */
function putWorkouts(
  next: Cfg,
  w: { workouts: Record<string, Workout>; order: string[]; lifts: number },
  place: Place,
) {
  retire(
    next,
    Object.values(next.workouts).flatMap((x) => x.items),
    new Set(Object.values(w.workouts).flatMap((x) => x.items.map((e) => e.id))),
  );
  next.workouts = clone(w.workouts);
  next.order = [...w.order];
  next.settings.lifts = w.lifts;
  next.settings.progPlace = place;
}

export interface SplitSpec {
  id: SplitKey | 'own';
  aim?: Aim;
  /** With the sport aim: which sport ('run' for Running). Left out: the one chosen before. */
  sport?: AimSport;
  level?: Level;
  place?: Place;
  /** The kit wanted at the gym; a mix when left out. */
  equip?: Equip;
  /** What there is at home (home-kit plan); the split's own when left out, and none for a plan from before. */
  kit?: readonly HomeKit[];
  /** The weekdays, in session order; the split's usual ones when left out. */
  weekdays?: number[];
  /** "Each workout lasts about" (Your week, D7); the one chosen before when left out. */
  length?: Length;
  cadence?: Cadence;
  /** For "own": the split as edited. Without it, "own" starts from the split chosen before (or Full body 3). */
  own?: OwnSplit;
}
/**
 * Uses a split from today: a prebuilt one's workouts as built for the person, or "Your own" split's, written into the
 * plan as Pick a programme writes them (exercises leaving keep their names), with the choice stored. The weekly
 * workouts target is dated, as everything the counts read is. The build-and-easier cycle starts this week when the
 * split changes, and carries on when only its details do.
 */
export function chooseSplit(cfg: Cfg, spec: SplitSpec, today: string): PlanChange {
  return store(cfg, today, (p, next) => {
    const aim = spec.aim ?? p.split?.aim ?? 'general',
      // "Help with a sport": as asked, else the one chosen before; only with the sport aim, Running as none.
      sport = storedSport(aim, spec.sport ?? p.split?.sport),
      level = spec.level ?? p.split?.level ?? 'some',
      place = spec.place ?? p.split?.place ?? 'gym',
      equip = spec.equip ?? p.split?.equip,
      kit = place === 'home' ? (spec.kit ?? (p.split?.place === 'home' ? p.split.kit : undefined)) : undefined,
      length = spec.length ?? p.split?.length;
    let built: { workouts: Record<string, Workout>; order: string[]; lifts: number; weekdays: number[] };
    if (spec.id === 'own') {
      const own = spec.own ? cleanOwn(spec.own) : (p.own ?? undefined);
      if (!own) return 'Start your own split from one of the ready-made ones.';
      const bad = check(own);
      if (bad) return bad;
      p.own = own;
      const w = toWorkouts(own);
      // As many weekdays as days: the usual ones of the prebuilt split for that many days (r1 #3).
      built = { ...w, weekdays: [...(SPLITS[splitForDays(w.lifts)]?.weekdays ?? [])].slice(0, w.lifts) };
    } else {
      // At 65 and over (from the birth date), "Some" and "Lots" are built gentler; the answer is kept as given.
      const age = cfg.settings.born ? ageFrom(cfg.settings.born, today) : null,
        b = buildSplit(spec.id, {
          aim,
          ...(sport ? { sport } : {}),
          level: liftLevel(level, age),
          place,
          ...(equip && equip !== 'mix' ? { equip } : {}),
          ...(kit ? { kit } : {}),
          ...(length ? { length } : {}),
          ...(age != null && age >= OLDER ? { older: true } : {}),
        });
      if (!b) return 'That split is not available.';
      built = b;
    }
    const same = p.split?.id === spec.id;
    // The weekdays: as asked, else the ones chosen before (when there are still as many days), else the usual ones.
    // Always one a session (r1 #3), so the cardio rules see every gym day.
    const asked = spec.weekdays;
    if (
      asked &&
      (asked.length !== built.lifts ||
        new Set(asked).size !== asked.length ||
        asked.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
    )
      return `Pick ${built.lifts} different days.`;
    const weekdays =
      asked ??
      (same && p.split?.weekdays.length === built.lifts ? p.split.weekdays : built.weekdays.slice(0, built.lifts));
    p.split = {
      id: spec.id,
      aim,
      ...(sport ? { sport } : {}),
      level,
      place,
      ...(equip && equip !== 'mix' ? { equip } : {}),
      ...(kit ? { kit: [...kit] } : {}),
      ...(length ? { length } : {}),
      weekdays: [...weekdays],
      from: same && p.split ? p.split.from : wkStart(today),
      cadence: spec.cadence ?? p.split?.cadence ?? DEFAULT_CADENCE,
    } satisfies SplitChoice;
    putWorkouts(next, built, place);
    return null;
  });
}
/**
 * Race plans 6a (review): the split a goal plan switched from, put back exactly as it was kept (goalplan.ts KeptSplit):
 * its choice with the Monday its easier-week cycle counts from, and its workouts with the person's swaps and edits.
 */
export function restoreSplit(cfg: Cfg, kept: KeptSplit, today: string): PlanChange {
  return store(cfg, today, (p, next) => {
    p.split = clone(kept.split);
    putWorkouts(next, kept, kept.split.place);
    return null;
  });
}
/** Changes the easier-week cadence (3 + 1, 4 + 1 or 5 + 1) of the gym split, from today. */
export function setGymCadence(cfg: Cfg, cadence: Cadence, today: string): PlanChange {
  return store(cfg, today, (p) => {
    if (!p.split) return 'Choose a split first.';
    p.split.cadence = cadence;
    return null;
  });
}
/** "My days off" on or off for the split (set-up audit C19), from today. */
export function setDaysOff(cfg: Cfg, on: boolean, today: string): PlanChange {
  return store(cfg, today, (p) => {
    if (!p.split) return 'Choose a split first.';
    if (on) p.split.daysOff = true;
    else delete p.split.daysOff;
    return null;
  });
}
/** Saves the cardio plan from today, or stops it (null): days before keep the sessions they had. */
export function saveCardio(cfg: Cfg, cardio: CardioPlan | null, today: string): PlanChange {
  return store(cfg, today, (p) => {
    if (cardio === null) {
      delete p.cardio;
      return null;
    }
    const c = cleanCardio(cardio);
    if (!c) return 'Check the cardio plan.';
    // The weekend start time goes once no session that takes it can land at a weekend (31 Dec), so an old one never
    // comes back by itself when a weekend day is added later.
    if (c.atWeekend !== undefined && !weekendStart(c, cfg.settings.cardioAvail)) delete c.atWeekend;
    p.cardio = c;
    return null;
  });
}

/* ---------- reading ---------- */
/** The heavy legs days of a split: the weekdays whose session can be one with a squat, hinge, leg press or lunge. With
 *  two sessions taking turns over three days (Full body 3), a weekday counts when either session can fall on it. */
export function legsDays(plan: ExercisePlan | null, from = 0): LegsDay[] {
  const s = plan?.split,
    legs = legsOver(plan, s?.weekdays.length ?? 0, from);
  return s ? s.weekdays.filter((_, i) => legs[i]).map((day) => ({ day })) : [];
}
/** The heavy legs days of the week holding `d` (`plan`: the plan on that day). In the weeks after a first week from a
 *  mid-week start, the rotation has moved on by that week's workouts (firstweek.ts), so the legs fall where it takes
 *  them (re-check of M2), while the plan keeps the split it started with; else legsDays. */
export function legsInWeek(cfg: Cfg, d: string, plan: ExercisePlan | null = exerciseOn(cfg, d)): LegsDay[] {
  return legsDays(plan, weekFrom(cfg, d, plan));
}
/** The workout the split's first day takes in the week holding `d` (legsPositions' `from`): the first week's count in
 *  the weeks after a first week from a mid-week start, while `plan` keeps the split it started with; else 0. */
export function weekFrom(cfg: Cfg, d: string, plan: ExercisePlan | null): number {
  const start = cfg.settings.start || '';
  if (!start || wkStart(d) <= wkStart(start) || !plan?.split) return 0;
  const v = changeCount();
  if (wfMemo?.cfg !== cfg || wfMemo.v !== v) wfMemo = { cfg, v, got: new Map() };
  // The answer turns on the plan's split alone (which one, its days and its start), so that is the key.
  const key = `${plan.split.id}|${plan.split.weekdays.join()}|${plan.split.from}`,
    kept = wfMemo.got.get(key);
  if (kept !== undefined) return kept;
  const first = exerciseOn(cfg, start),
    got =
      !sameSplit(plan.split, first?.split) || plan.split.from !== first?.split?.from
        ? 0
        : (firstWeekGym(viewOn(cfg, start), first, start)?.days.length ?? 0);
  wfMemo.got.set(key, got);
  return got;
}
/** The app's change count (events.ts getVersion), so weekFrom's answer is kept, for each split, until something
 *  changes, as dated.ts keeps firstWeekOn's (re-check nit). None set: nothing is kept (NaN never equals itself). */
let changeCount: () => number = () => Number.NaN,
  wfMemo: { cfg: Cfg; v: number; got: Map<string, number> } | null = null;
export function keepWeekFromBy(count: () => number): void {
  changeCount = count;
  wfMemo = null;
}
/** Which of the split's days, in session order, are heavy legs days (C6, C7: the same rule legsDays reads). */
export function legsOfPlan(plan: ExercisePlan | null, from = 0): boolean[] {
  return legsOver(plan, plan?.split?.weekdays.length ?? 0, from);
}
/** Which of the split's workouts, in its order, are heavy legs ones, as built (the first week's placement, firstweek.ts;
 *  review S1: from the plan's own split, as the legs readers have it, not the workouts as they are now). */
export const sessionLegs = (plan: ExercisePlan | null): boolean[] => legsOver(plan, 0);
/** legsOfPlan over `n` days; 0: one per workout. `from`: the workout the first day takes (legsPositions). */
function legsOver(plan: ExercisePlan | null, n: number, from = 0): boolean[] {
  const s = plan?.split;
  if (!s?.weekdays.length) return [];
  let sessions: (readonly { id: string }[])[] = [];
  if (s.id === 'own') sessions = (plan?.own?.days ?? []).map((d) => d.items);
  else {
    // As built for the person (19 Dec): their aim and experience too.
    const b = buildSplit(s.id, {
      aim: s.aim,
      level: s.level,
      ...(s.sport ? { sport: s.sport } : {}),
      place: s.place,
      ...(s.equip ? { equip: s.equip } : {}),
      ...(s.kit ? { kit: s.kit } : {}),
      ...(s.length ? { length: s.length } : {}),
    });
    sessions = b ? b.order.map((k) => b.workouts[k]?.items ?? []) : [];
  }
  // Over enough weeks each position takes every session that the rotation brings to it (splits.ts legsPositions).
  if (!n) return sessions.map((x) => legsPositions([x], 1)[0] ?? false);
  return sessions.length ? legsPositions(sessions, n, from) : s.weekdays.map(() => false);
}
/** The cardio plan on its calendar: with a gym split, the split's start and easier-week cadence, so the gym and
 *  cardio share one set of easier weeks (r1 #9). */
export function cardioCalendar(p: ExercisePlan): CardioPlan | null {
  if (!p.cardio) return null;
  return p.split ? { ...p.cardio, from: p.split.from, cadence: p.split.cadence } : p.cardio;
}
/** A clash across a mid-week change, with the session it is about and its date: ids can repeat within a week across
 *  a change (plan A's c1 and plan B's c1), so the session itself is carried, and lists and cards key it by date:id. */
export type CrossClash = Clash & { date: string; session: Planned };
/** A cardio week as the days of it had it: `changed` is the day the latest plan in it took effect, when that was
 *  mid-week, and `across` what each later plan's fixed sessions break next to the days before it (this week only). */
export interface DatedWeek extends CardioWeek {
  changed?: string;
  across: CrossClash[];
}
/** The fixed sessions of a plan that started mid-week, next to a key session of the days before (consecutive dates). */
function crossClashes(mine: readonly Planned[], before: readonly Planned[]): CrossClash[] {
  const out: CrossClash[] = [];
  for (const s of mine) {
    if (!s.fixed || !s.key) continue;
    const o = before.find((x) => x.key && Math.abs(diffD(x.date, s.date)) === 1);
    if (o)
      out.push({
        kind: 'back-to-back',
        id: s.id,
        day: s.day,
        other: o.day,
        otherId: o.id,
        moveTo: null,
        canEase: s.act !== 'class',
        date: s.date,
        session: s,
      });
  }
  return out;
}
/** The easier-week calendar a plan sets: the gym split's, else the cardio plan's; null with neither. */
function calendarOf(p: ExercisePlan | null): { from: string; cadence: Cadence } | null {
  if (p?.split) return { from: p.split.from, cadence: p.split.cadence };
  return p?.cardio ? { from: p.cardio.from, cadence: p.cardio.cadence } : null;
}
/**
 * The cardio week a date is in, Monday to Sunday, each day from the plan in effect that day. When the plan changed
 * during the week, the days before the change keep the sessions they had, and the new plan works out the rest of the
 * week around them as if they were fixed, so every rule and the hard budget hold across the change and the past never
 * changes (r1 #1). A week frozen into the history's ledger reads what it had when frozen (r1 #4). Null when no cardio
 * plan was in place on any of its days.
 */
export function cardioWeek(cfg: Cfg, d: string, longest: Longest | null): DatedWeek | null {
  const monday = wkStart(d),
    dates = Array.from({ length: 7 }, (_, i) => addD(monday, i));
  if (ledgerExercise(cfg, monday)) {
    const sessions = dates.flatMap((x) => (ledgerExercise(cfg, x)?.cardio ?? []).map((f) => thawSession(f, x)));
    return sessions.length
      ? summed(
          monday,
          0,
          0,
          sessions.some((s) => s.easier),
          sessions,
          [],
        )
      : null;
  }
  const plans = dates.map((x) => exerciseOn(cfg, x)),
    keys = plans.map((p) => JSON.stringify(p ?? null)),
    // The week's parts, each planned by the plan in force then (a change mid-week starts a new part, the days before
    // it kept). With a rota from ROTA_FIT_FROM, a change to the work hours starts one too, as the days a week fitted
    // round the rota come from them (re-check of R3: a later change must not move a day gone by).
    parts = dates.map(
      (x, i) =>
        `${keys[i]}|${x >= ROTA_FIT_FROM && rotaOn(cfg, x) ? JSON.stringify(viewOn(cfg, x).settings.work ?? null) : ''}`,
    ),
    // The week is easier or not as its Monday planned it (r2 #1), for every part of it, as easierOn reads the gym.
    monCal = calendarOf(plans[0] ?? null),
    // First-week fix (31 Dec): no session before the plan's start; in the week it starts in mid-week, the gym days are
    // the first week's (firstweek.ts), and the start day takes nothing at a time already gone when the plan started.
    planStart = cfg.settings.start || '',
    // Only in the start's week (nit), and only for the split the plan started with (review S1).
    fwOf = (x: string, p: ExercisePlan | null) =>
      x >= planStart &&
      wkStart(x) === wkStart(planStart) &&
      sameSplit(exerciseOf(cfg).plan?.split, exerciseOn(cfg, planStart)?.split)
        ? firstWeekGym(viewOn(cfg, x), p, x)
        : null,
    // Each day's heavy legs, from that day's own plan (r2 #2), or its first week's.
    legsOf = dates.map((x, i) => {
      const fw = fwOf(x, plans[i] ?? null);
      if (x < planStart) return false;
      return fw
        ? fw.days.some((g) => g.date === x && g.legs)
        : legsInWeek(cfg, x, plans[i] ?? null).some((l) => l.day === dow(x));
    });
  let sessions: Planned[] = [],
    across: CrossClash[] = [],
    last: CardioWeek | null = null,
    changed: string | undefined,
    // What the week says about itself (cardioNotes; 31 Dec loose ends): each plan's legs notes on its own days, and
    // the sessions left out by the plan in force at the week's end only (a part-week's plan leaves none out).
    legsEasy: NonNullable<CardioWeek['legsEasy']> = [],
    unplaced: NonNullable<CardioWeek['unplaced']> = [];
  /** O5 (review, 30 Dec): a plan saved on a day that already had a session ticked off keeps that day as it was then
   *  (cardio.ts CardioPlan.keep, decided when the change was saved): its sessions that day, and the plan starts the
   *  day after. Only on the day the plan starts on; a tick added later never changes what the day had. */
  const planOf = (x: string): ExercisePlan | null => loadExercise(versionOn(cfg, x).exercise).plan;
  const keptOn = (i: number): Planned[] | null => {
    const date = dates[i] as string,
      k = plans[i]?.cardio?.keep,
      starts =
        i > 0 ? keys[i] !== keys[i - 1] : JSON.stringify(planOf(addD(date, -1))) !== JSON.stringify(planOf(date));
    return k && k.d === date && starts ? k.s.map((x) => thawKept(x, date)) : null;
  };
  for (let a = 0; a < 7; ) {
    let b = a;
    while (b + 1 < 7 && parts[b + 1] === parts[a]) b++;
    const p = plans[a] ?? null,
      kept = keptOn(a);
    // The day kept as it was: this plan starts the day after.
    if (kept) {
      sessions = [...sessions, ...kept];
      if (a === b) {
        a = b + 1;
        continue;
      }
      a++;
    }
    const own = p ? cardioCalendar(p) : null,
      start = dates[a] as string,
      end = dates[b] as string,
      fw = fwOf(later(start, planStart), p),
      // The days nothing new goes on: before the change, before the plan's start, and the start day once its cardio
      // time had gone when the plan started (item 2).
      closedDates = dates.filter(
        (x, i) =>
          i < a ||
          x < planStart ||
          // The start day, or the day set-up was run again after it (review S3), once its cardio time had gone.
          (x >= planStart && !!own && !openOnStart(viewOn(cfg, x), x, cardioAtOn(own, dow(x)), own.easyMins || 30)),
      ),
      gymDays = fw ? fw.days.map((g) => dow(g.date)) : cfg.settings.lifts > 0 ? (p?.split?.weekdays ?? []) : [];
    /** A suggested week's days in its first week (first-week fix): the cardio days left, days without weights first,
     *  then weights days without legs, then legs days, as set-up takes them (flow.ts cardioDaysFrom). */
    const firstDays = (c: CardioPlan): CardioPlan => {
      // Only in the week the plan starts in mid-week, or on a Monday whose cardio time had gone (review M1).
      const inWeek = planStart > monday || (planStart === monday && closedDates.includes(monday));
      if (!inWeek || planStart > (dates[6] as string) || c.own || c.goal || !c.days) return c;
      const open = (cfg.settings.cardioAvail ?? c.days).filter((x) => !closedDates.some((y) => dow(y) === x)),
        legsAt = (fw?.days ?? []).filter((g) => g.legs).map((g) => dow(g.date)),
        tiers = [
          open.filter((x) => !gymDays.includes(x)),
          open.filter((x) => gymDays.includes(x) && !legsAt.includes(x)),
          open.filter((x) => legsAt.includes(x)),
        ],
        free = tiers[0] ?? [];
      return { ...c, days: free.length >= c.perWeek ? free : tiers.flat().slice(0, Math.max(c.perWeek, free.length)) };
    };
    // Review R3: with a rota, "My days off"'s workouts are on this week's days off, not the split's weekdays.
    // From ROTA_FIT_FROM only: a segment starting before it keeps what it had.
    const fits = start >= ROTA_FIT_FROM && rotaOn(cfg, start),
      // As this part's plan saw them (re-check of R3): a later change in the week never moves them.
      offGym = fits && p?.split?.daysOff ? daysOffGymDates(cfg, monday, start) : null,
      offLegs =
        offGym && p
          ? daysOffLegs(
              cfg,
              monday,
              legsInWeek(cfg, start, p).map((l) => l.day),
              start,
            )
          : null;
    /** Review R3: a suggested week's days fitted round a rota (rotaweek.ts), from ROTA_FIT_FROM, on the days still
     *  open (not closed, not before the start). */
    const rotaFit = (c: CardioPlan | null): CardioPlan | null => {
      if (!c || !fits) return c;
      // The workouts as this part's plan has them (lifts is dated: the week's own count, re-check of R3).
      const liftWd = fw
          ? fw.days.map((g) => dow(g.date))
          : viewOn(cfg, start).settings.lifts > 0
            ? (p?.split?.weekdays ?? [])
            : [],
        gymAt = offGym ?? dates.filter((x) => x >= planStart && liftWd.includes(dow(x))),
        // The shifts as this part's work hours have them, for every day of the week.
        week = rotaWeek(cfg, monday, gymAt, start).filter((x) => x.date >= start && !closedDates.includes(x.date));
      // The days you could do cardio as this week's plan had them (re-check of R3: settings' cardioAvail isn't dated,
      // so a later answer would rewrite weeks gone by); a plan saved before they were kept, its own days.
      return rotaDays(c, week, c.avail ?? c.days ?? [0, 1, 2, 3, 4, 5, 6]);
    };
    const cardio = rotaFit(own && monCal ? firstDays({ ...own, ...monCal }) : own ? firstDays(own) : null);
    // Not in the week the plan was made (readiness R6): the days before it had no plan to change.
    if (a > 0 && plans[a - 1]) changed = start;
    unplaced = [];
    if (p && cardio && end >= planStart) {
      // Set-up audit W13 (1 Jan): the first week keeps the usual week's kinds of session. With no hard session in the
      // week after (as Your week shows it), none goes in this one either.
      const usual =
          fw && !cardio.own && !cardio.goal && own
            ? weekPlan({ plan: own, date: addD(monday, 7), legs: legsInWeek(cfg, addD(monday, 7), p), longest })
            : null,
        noHard = !!usual && !usual.sessions.some((s) => s.hard && !s.fixed);
      const w = weekPlan({
          plan: cardio,
          date: start,
          // The days before the change: the legs they had; the rest: this plan's (its first week's gym days in the
          // week it starts in).
          legs: [
            ...dates.slice(0, a).flatMap((x, i) => (legsOf[i] ? [{ day: dow(x) }] : [])),
            ...(offLegs
              ? offLegs.filter((l) => !dates.slice(0, a).some((x) => dow(x) === l)).map((day) => ({ day }))
              : fw
                ? fw.days.filter((g) => g.legs).map((g) => ({ day: dow(g.date) }))
                : legsInWeek(cfg, start, p).filter((l) => !dates.slice(0, a).some((x) => dow(x) === l.day))),
          ],
          longest,
          locked: sessions,
          closed: closedDates.map((x) => dow(x)),
          // A goal plan's fourth session only on a day you could do cardio without weights (batch G, open point 3; G5).
          free: (cfg.settings.cardioAvail ?? [0, 1, 2, 3, 4, 5, 6]).filter((x) => !gymDays.includes(x)),
          ...(noHard ? { noHard } : {}),
        }),
        mine = w.sessions.filter((s) => s.date >= start && s.date <= end),
        span = new Set(dates.slice(a, b + 1).map((x) => dow(x)));
      legsEasy = [...legsEasy, ...(w.legsEasy ?? []).filter((x) => span.has(x.day))];
      unplaced = w.unplaced ?? [];
      across = [...across, ...crossClashes(mine, sessions)];
      sessions = [...sessions, ...mine];
      last = w;
    }
    a = b + 1;
  }
  if (!last) return null;
  const out = summed(monday, last.block, last.week, last.easier, sessions, across);
  if (changed) out.changed = changed;
  if (legsEasy.length) out.legsEasy = legsEasy;
  if (unplaced.length) out.unplaced = unplaced;
  return out;
}
function summed(
  monday: string,
  block: number,
  week: number,
  easier: boolean,
  sessions: Planned[],
  across: CrossClash[],
): DatedWeek {
  const totals = sessions.reduce(
    (t, s) => ({ mins: t.mins + (s.mins ?? 0), km: Math.round((t.km + (s.km ?? 0)) * 10) / 10 }),
    { mins: 0, km: 0 },
  );
  return { monday, block, week, easier, sessions, hard: sessions.filter((s) => s.hard).length, totals, across };
}
/** Whether the gym split in place on a day made its week an easier one (fewer sets, the same weights). */
export function easierOn(cfg: Cfg, d: string): boolean {
  const f = ledgerExercise(cfg, d);
  if (f) return f.easier;
  // One rule everywhere (r2 #1): a week is easier or not as its Monday planned it, so a change mid-week applies from
  // the next week, and the screens, the coach and the frozen ledger (by Monday) always agree.
  const m = wkStart(d);
  return easierGymWeek(exerciseOn(cfg, m), m);
}
/** What compacting the history freezes for each day (history.ts Judge.exercise): its cardio sessions, whether its
 *  week was an easier gym week, and the split chosen. Reads the plan given, history and all; each week is worked out
 *  once. */
export function exerciseJudge(cfg: Cfg, longestOf: (d: string) => Longest | null): NonNullable<Judge['exercise']> {
  const weeks = new Map<string, DatedWeek | null>();
  return (d) => {
    const m = wkStart(d);
    if (!weeks.has(m)) weeks.set(m, cardioWeek(cfg, m, longestOf(m)));
    const f = ledgerExercise(cfg, d),
      cardio = f ? f.cardio : (weeks.get(m)?.sessions ?? []).filter((s) => s.date === d).map(freezeSession);
    return { cardio, easier: easierOn(cfg, d), split: exerciseOn(cfg, d)?.split ?? null };
  };
}
/** The plan without its gym split from today (Pick a programme, or the coach's days card, r1 #5): no easier weeks or
 *  legs days from a split it no longer follows. Unchanged when there is none. */
export function clearSplit(cfg: Cfg, today: string): PlanChange {
  if (!exerciseOf(cfg).plan?.split) return { ok: true, cfg };
  return store(cfg, today, (p) => {
    delete p.split;
    return null;
  });
}
