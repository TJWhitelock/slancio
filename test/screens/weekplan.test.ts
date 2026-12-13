// Phase I, "Plan your week": the weekday templates, adding a workout day, and moving a workout. The changes are pure;
// these tests run them on the repo's own fixture plan, then store the result and check the app's own functions (Today's
// timeline, the day's counts, the week's targets, Undo on a moved row) read it the way they should. Made-up data only.
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { unskip } from '../../src/app/lib/changes/day.ts';
import { blockMinutes, dayCounts, weekStats } from '../../src/app/lib/plan.ts';
import { timeline } from '../../src/app/lib/today.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import type { Block, Cfg, Day, GymLog } from '../../src/shared/model/types.ts';
import { applyPatch, combine, type Done, patchDays, stateKey } from '../../src/app/lib/planchange.ts';
import {
  addWorkoutDay,
  copyWeekday,
  gymDays,
  moveChoices,
  moveWorkout,
  nextInRotation,
  ROTATION_LABEL,
  setWeekday,
  setWeeklyTarget,
  skipNote,
  spanMins,
  targetCheck,
  unmove,
  WEEK_ORDER,
  weekRows,
  workoutOfBlock,
} from '../../src/app/lib/weekplan.ts';
import { MON, useDocs } from '../fixtures.ts';

// The fixture week: Monday 16 Nov 2026 has the test schedule (gym "g" 18:00–19:00); the starter plan puts gym on
// Wednesday, Friday, Saturday and Sunday too. "Today" is the Tuesday.
const TUE = addD(MON, 1),
  WED = addD(MON, 2),
  THU = addD(MON, 3),
  FRI = addD(MON, 4),
  SAT = addD(MON, 5),
  SUN = addD(MON, 6);
const TODAY = TUE;

/** The fixture plan with Sunday's gym taken off: 4 gym days for 3 workouts and 1 class, so none is spare. */
function noSpare(c: Cfg): void {
  c.schedule[0] = (c.schedule[0] ?? []).filter((b) => b.kind !== 'gym');
}
/** Freezes a value all the way down, so any change to it throws. */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
/** Ids made in order, so results are the same every run. */
function ids(): () => string {
  let n = 0;
  return () => `n${++n}`;
}
/** A frozen copy of the stored plan, so the change under test can't touch the store. */
const plan = (): Cfg => deepFreeze(structuredClone(cfg()));
/** Reads days from the store, frozen. */
const dayOf = (d: string): Day => deepFreeze(structuredClone(readDay(d)));
/** Stores a change's result, as the app would. */
function commit(r: { cfg: Cfg; days: Record<string, Day | null> }): void {
  const docs = allDocs();
  docs.cfg = { t: 1, data: r.cfg };
  for (const [d, v] of Object.entries(r.days)) {
    const m = (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} });
    if (v) m.data[d] = v;
    else delete m.data[d];
  }
}
/** Undoes a change in the store: the undo patch on the plan now stored, and its days. */
function undo(r: Done): void {
  commit({ cfg: applyPatch(cfg(), r.undo), days: patchDays(r.undo) });
}
/** What a change stores still passes the app's own checks unchanged (old and new readers agree on the shape). */
function survivesValidation(r: { cfg: Cfg; days: Record<string, Day | null> }): void {
  const c = cleanCfg(r.cfg);
  expect(c.schedule).toEqual(r.cfg.schedule);
  expect(c.picks).toEqual(r.cfg.picks);
  expect(c.meals).toEqual(r.cfg.meals);
  expect([c.settings.lifts, c.settings.pilates]).toEqual([r.cfg.settings.lifts, r.cfg.settings.pilates]);
  for (const v of Object.values(r.days)) if (v) expect(cleanDay(v)).toEqual(v);
}
const labels = (bs: readonly Block[]): string[] => bs.map((b) => b.label);
type Moved = ReturnType<typeof moveWorkout>;
/** An every-week move that went through (throws otherwise), so its this-week notes can be read. */
function weekly(r: Moved): Extract<Moved, { kind: 'every' }> {
  if (!r.ok) throw new Error(r.problem);
  if (r.kind !== 'every') throw new Error(`moved ${r.kind}`);
  return r;
}

describe('the planner rows', () => {
  it('has seven weekdays from Monday, each with its blocks in time order and its workout', () => {
    useDocs();
    const w = weekRows(plan());
    expect(WEEK_ORDER).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(w.rows.map((r) => r.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(w.rows[0]).toMatchObject({ weekday: 1, name: 'Monday', short: 'Mon' });
    expect(labels(w.rows[0]?.blocks ?? [])).toEqual(['Wake up', 'Work', 'Gym session', 'Study', 'Spare', 'Stretch']);
    expect(w.rows[0]?.workout?.id).toBe('g');
    expect(w.rows[1]?.workout).toBeNull();
    expect(w.rows[0]?.studyMins).toBe(90);
  });
  it('counts the gym days against the workouts and classes a week', () => {
    useDocs();
    expect(gymDays(plan())).toBe(5);
    expect(targetCheck(plan())).toEqual({ gymDays: 5, lifts: 3, classes: 1, spare: 1, short: 0 });
    useDocs({}, (c) => {
      for (const w of [3, 5, 6, 0]) c.schedule[w] = (c.schedule[w] ?? []).filter((b) => b.kind !== 'gym');
    });
    expect(targetCheck(plan())).toEqual({ gymDays: 1, lifts: 3, classes: 1, spare: 0, short: 3 });
  });
  it('marks blocks from an area that is switched off, without dropping them', () => {
    useDocs({}, (c) => {
      c.settings.track.train = false;
    });
    const mon = weekRows(plan()).rows[0];
    expect(mon?.hidden).toEqual(['g']);
    expect(mon?.blocks.some((b) => b.id === 'g')).toBe(true);
  });
});

describe('copying a weekday to other days', () => {
  it('makes each chosen day match, and says what was kept, retimed, added and removed', () => {
    useDocs();
    const before = plan(),
      r = copyWeekday(before, 1, [2, 4, 1], { newId: ids(), today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    // Monday itself is never a target.
    expect(r.changes.map((x) => x.weekday)).toEqual([2, 4]);
    const tue = r.changes[0];
    // Tuesday's Work and Study blocks keep their ids (so ticks on past Tuesdays still match) and take Monday's times.
    expect(tue?.changed.map((x) => [x.block.id, x.block.e, x.was.e])).toEqual([
      ['tue-work', '17:00', '17:30'],
      ['tue-study', '21:00', '20:30'],
    ]);
    expect(labels(tue?.added ?? [])).toEqual(['Wake up', 'Gym session', 'Spare', 'Stretch']);
    expect(labels(tue?.removed ?? [])).toEqual(['Wake up', 'Go to bed']); // Tuesday's wake-up was a marker
    expect(tue?.unchanged).toBe(false);
    // The content now matches Monday, in Monday's order; ids are unique on the day.
    const strip = (bs: Block[]) => bs.map(({ id: _, ...b }) => b);
    expect(strip(r.cfg.schedule[2] ?? [])).toEqual(strip(before.schedule[1] ?? []));
    expect(strip(r.cfg.schedule[4] ?? [])).toEqual(strip(before.schedule[1] ?? []));
    const tueIds = (r.cfg.schedule[2] ?? []).map((b) => b.id);
    expect(new Set(tueIds).size).toBe(tueIds.length);
    expect(r.touches).toEqual({ cfg: true, days: [] });
    survivesValidation(r);
  });
  it('reports a day that already matched as unchanged, and Undo puts every day back', () => {
    useDocs();
    const first = copyWeekday(plan(), 1, [2], { today: TODAY, dayOf });
    if (!first.ok) throw new Error(first.problem);
    const original = plan();
    commit(first);
    const again = copyWeekday(plan(), 1, [2], { today: TODAY, dayOf });
    expect(again.ok && again.changes[0]?.unchanged).toBe(true);
    undo(first);
    expect(cfg()).toEqual(original);
  });
  it('refuses no target days and weekdays that do not exist', () => {
    useDocs();
    expect(copyWeekday(plan(), 1, [1], { today: TODAY, dayOf })).toMatchObject({ ok: false, reason: 'no-days' });
    expect(copyWeekday(plan(), 7, [2], { today: TODAY, dayOf })).toMatchObject({ ok: false, reason: 'bad-day' });
    expect(copyWeekday(plan(), 1, [2.5], { today: TODAY, dayOf })).toMatchObject({ ok: false, reason: 'bad-day' });
  });
});

describe('setting a weekday’s default plan', () => {
  it('replaces the day with the blocks given, keeping their ids and giving new ones ids', () => {
    useDocs();
    const r = setWeekday(
      plan(),
      2,
      [
        { id: 'tue-work', label: ' Work ', s: '09:00', e: '17:30', kind: 'note' },
        { label: 'Reading', s: '', e: '', kind: 'optional' },
        { label: 'Study', s: '', e: '', kind: 'study', m: 45 },
      ],
      { newId: ids(), today: TODAY, dayOf },
    );
    if (!r.ok) throw new Error(r.problem);
    expect(r.cfg.schedule[2]).toEqual([
      { id: 'tue-work', label: 'Work', s: '09:00', e: '17:30', kind: 'note' },
      { id: 'n1', label: 'Reading', s: '', e: '', kind: 'optional' },
      { id: 'n2', label: 'Study', s: '', e: '', kind: 'study', m: 45 },
    ]);
    expect(labels(r.change.removed)).toEqual(['Wake up', 'Study', 'Go to bed']);
    expect(labels(r.change.added)).toEqual(['Reading', 'Study']);
    survivesValidation(r);
  });
  it('refuses a block with no name, a bad time, study with no length, two workouts or too many blocks', () => {
    useDocs();
    const p = plan();
    expect(setWeekday(p, 2, [{ label: ' ', s: '', e: '', kind: 'routine' }], { today: TODAY, dayOf })).toMatchObject({
      ok: false,
      reason: 'no-name',
      at: 0,
    });
    expect(
      setWeekday(p, 2, [{ label: 'Walk', s: '25:00', e: '', kind: 'routine' }], { today: TODAY, dayOf }),
    ).toMatchObject({
      reason: 'bad-time',
    });
    expect(
      setWeekday(p, 2, [{ label: 'Walk', s: '10:00', e: '10:00', kind: 'routine' }], { today: TODAY, dayOf }),
    ).toMatchObject({
      reason: 'bad-time',
    });
    expect(setWeekday(p, 2, [{ label: 'Study', s: '', e: '', kind: 'study' }], { today: TODAY, dayOf })).toMatchObject({
      reason: 'study-needs-time',
    });
    const gym = { label: 'Gym session', s: '07:00', e: '08:00', kind: 'gym' as const };
    expect(setWeekday(p, 2, [gym, { ...gym, s: '18:00', e: '19:00' }], { today: TODAY, dayOf })).toMatchObject({
      reason: 'two-workouts',
    });
    const many = Array.from({ length: 61 }, () => ({ label: 'Note', s: '', e: '', kind: 'note' as const }));
    expect(setWeekday(p, 2, many, { today: TODAY, dayOf })).toMatchObject({ reason: 'too-many' });
  });
});

describe('adding a workout day', () => {
  it('puts the workout on the weekday at that time, named after the workout', () => {
    useDocs();
    const r = addWorkoutDay(
      plan(),
      { weekday: 2, s: '18:00', workout: 'upper' },
      { newId: ids(), today: TODAY, dayOf },
    );
    if (!r.ok) throw new Error(r.problem);
    expect(r.block).toEqual({ id: 'n1', label: 'Upper', s: '18:00', e: '19:00', kind: 'gym' });
    expect(r.cfg.schedule[2]).toContainEqual(r.block);
    expect(workoutOfBlock(r.cfg, r.block)).toBe('upper');
    expect(r.overlaps).toEqual([]);
    survivesValidation(r);
  });
  it('says which blocks it clashes with, without refusing', () => {
    useDocs();
    const r = addWorkoutDay(plan(), { weekday: 2, s: '17:00', e: '18:00', workout: 'lowerA' }, { today: TODAY, dayOf });
    expect(r.ok && r.overlaps.map((x) => x.label)).toEqual(['Work']);
  });
  it('offers to raise the workouts a week, as an option with "Keep" first, only when no gym day was spare', () => {
    useDocs({}, noSpare);
    const r = addWorkoutDay(plan(), { weekday: 2, s: '18:00' }, { today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    expect(r.target).toEqual({
      key: 'lifts',
      gymDaysBefore: 4,
      gymDaysAfter: 5,
      now: 3,
      suggested: 4,
      choices: [
        { n: 3, label: 'Keep 3' },
        { n: 4, label: 'Raise to 4' },
      ],
    });
    expect(r.cfg.settings.lifts).toBe(3);
    // Raising it is its own change, with its own Undo. The app's weekly target follows from next week: this week
    // counts the lowest target on any of its days (the app's readers are the dated ones since integration).
    commit(r);
    const raise = setWeeklyTarget(plan(), 'lifts', 4, { today: TODAY });
    if (!raise.ok) throw new Error(raise.problem);
    commit(raise);
    expect(weekStats(TUE).liftTarget).toBe(3);
    expect(weekStats(addD(TUE, 7)).liftTarget).toBe(4);
    undo(raise);
    expect(weekStats(addD(TUE, 7)).liftTarget).toBe(3);
  });
  it('suggests nothing when a gym day was already spare', () => {
    useDocs();
    const r = addWorkoutDay(plan(), { weekday: 2, s: '18:00' }, { today: TODAY, dayOf });
    expect(r.ok && r.target).toMatchObject({ gymDaysBefore: 5, suggested: null, choices: null });
  });
  it('suggests nothing when the new day only fills a gap below the target', () => {
    useDocs({}, (c) => {
      for (const w of [3, 5, 6, 0]) c.schedule[w] = (c.schedule[w] ?? []).filter((b) => b.kind !== 'gym');
    });
    const r = addWorkoutDay(plan(), { weekday: 4, s: '07:00', workout: 'lowerB' }, { today: TODAY, dayOf });
    expect(r.ok && r.target).toMatchObject({ gymDaysBefore: 1, gymDaysAfter: 2, now: 3, suggested: null });
  });
  it('adds a class day against the classes a week', () => {
    useDocs({}, (c) => {
      noSpare(c);
      c.settings.className = 'Barre';
    });
    const r = addWorkoutDay(
      plan(),
      { weekday: 4, s: '07:00', e: '07:45', workout: 'pilates' },
      { today: TODAY, dayOf },
    );
    if (!r.ok) throw new Error(r.problem);
    expect(r.block.label).toBe('Barre class');
    expect(r.target).toMatchObject({ key: 'pilates', now: 1, suggested: 2 });
  });
  it('ends at the workout’s length (else the usual session), running past midnight if it must', () => {
    useDocs({}, (c) => {
      const up = c.workouts.upper;
      if (up) up.mins = 0;
    });
    const r = addWorkoutDay(plan(), { weekday: 2, s: '23:30', workout: 'upper' }, { today: TODAY, dayOf });
    expect(r.ok && r.block.e).toBe('00:30');
    const late = addWorkoutDay(plan(), { weekday: 2, s: '23:59', workout: 'upper' }, { today: TODAY, dayOf });
    expect(late.ok && late.block.e).toBe('00:59');
    const s = addWorkoutDay(plan(), { weekday: 2, s: '06:15', workout: 'upper' }, { today: TODAY, dayOf });
    expect(s.ok && s.block.e).toBe('07:15');
  });
  it('refuses a day that already has a workout, a bad time or a workout that does not exist', () => {
    useDocs();
    expect(addWorkoutDay(plan(), { weekday: 1, s: '07:00', workout: 'upper' }, { today: TODAY, dayOf })).toMatchObject({
      ok: false,
      reason: 'has-workout',
      clash: { id: 'g', label: 'Gym session' },
    });
    expect(addWorkoutDay(plan(), { weekday: 2, s: '7am', workout: 'upper' }, { today: TODAY, dayOf })).toMatchObject({
      reason: 'bad-time',
    });
    expect(addWorkoutDay(plan(), { weekday: 2, s: '', workout: 'upper' }, { today: TODAY, dayOf })).toMatchObject({
      reason: 'bad-time',
    });
    expect(
      addWorkoutDay(plan(), { weekday: 2, s: '18:00', e: '18:00', workout: 'upper' }, { today: TODAY, dayOf }),
    ).toMatchObject({
      reason: 'bad-time',
    });
    // An end before the start runs past midnight, as the app allows.
    const night = addWorkoutDay(
      plan(),
      { weekday: 2, s: '23:00', e: '00:15', workout: 'upper' },
      { today: TODAY, dayOf },
    );
    expect(night.ok && night.block).toMatchObject({ s: '23:00', e: '00:15' });
    expect(addWorkoutDay(plan(), { weekday: 2, s: '18:00', workout: 'nope' }, { today: TODAY, dayOf })).toMatchObject({
      reason: 'no-workout',
    });
  });
  it('defaults to the next workout in the rotation', () => {
    useDocs();
    expect(nextInRotation(plan(), null)).toBe('lowerA');
    expect(nextInRotation(plan(), 'lowerA')).toBe('upper');
    expect(nextInRotation(plan(), 'lowerB')).toBe('lowerA');
    expect(nextInRotation(plan(), 'gone')).toBe('lowerA');
  });
  it('Undo takes the day back off', () => {
    useDocs();
    const original = plan(),
      r = addWorkoutDay(plan(), { weekday: 2, s: '18:00', workout: 'upper' }, { today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    expect(gymDays(cfg())).toBe(6);
    undo(r);
    expect(cfg()).toEqual(original);
  });
  it('refuses a target outside 0 to 14', () => {
    useDocs();
    expect(setWeeklyTarget(plan(), 'lifts', 15, { today: TODAY })).toMatchObject({ ok: false, reason: 'bad-number' });
    expect(setWeeklyTarget(plan(), 'lifts', Number.NaN, { today: TODAY })).toMatchObject({
      ok: false,
      reason: 'bad-number',
    });
    expect(setWeeklyTarget(plan(), 'pilates', 2.4, { today: TODAY })).toMatchObject({ ok: true });
    const r = setWeeklyTarget(plan(), 'pilates', 2.4, { today: TODAY });
    expect(r.ok && r.cfg.settings.pilates).toBe(2);
  });
});

describe('moving a workout just this week', () => {
  it('uses the per-day move: skipped on its day, added to the new one, and Today reads it that way', () => {
    useDocs();
    const r = moveWorkout(
      plan(),
      dayOf,
      { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY },
      {
        newId: ids(),
      },
    );
    if (!r.ok) throw new Error(r.problem);
    expect(r.kind).toBe('moved');
    expect(r.days[WED]).toEqual({ skip: { 'wed-gym': { to: THU } } });
    expect(r.days[THU]).toEqual({
      extra: [
        { id: 'n1', label: 'Gym session', kind: 'gym', mins: 60, s: '18:00', e: '19:00', from: WED, src: 'wed-gym' },
      ],
    });
    expect(r.touches).toEqual({ cfg: false, days: [WED, THU] });
    expect(r.cfg).toEqual(cfg());
    survivesValidation(r);
    commit(r);
    expect(dayCounts(WED).train.total).toBe(0);
    expect(timeline(WED).find((x) => x.k === 'block' && x.b.id === 'wed-gym')).toMatchObject({ skip: { to: THU } });
    expect(timeline(THU).some((x) => x.k === 'extra' && x.x.kind === 'gym')).toBe(true);
    // The moved row's own Undo on Today (unskip) takes the copy back off Thursday.
    unskip(WED, 'wed-gym');
    expect(readDay(THU).extra ?? []).toEqual([]);
  });
  it('Undo puts both days back exactly', () => {
    useDocs({ [WED]: { hab: { steps: true } } });
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect(r.undo.days).toEqual({ [WED]: { hab: { steps: true } }, [THU]: null });
    commit(r);
    undo(r);
    expect(readDay(WED)).toEqual({ hab: { steps: true } });
    expect(readDay(THU)).toEqual({});
  });
  it('moves it again, or back home, without leaving a copy behind', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    // Again from its own day: Thursday's copy goes, Tuesday gets it.
    const b = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: TUE, mode: 'week', today: TODAY });
    if (!b.ok) throw new Error(b.problem);
    expect(b.days[THU]).toBeNull();
    expect(b.days[WED]).toEqual({ skip: { 'wed-gym': { to: TUE } } });
    commit(b);
    // From the copy on Tuesday, back to Wednesday: the skip goes and so does the copy.
    const copy = readDay(TUE).extra?.[0]?.id ?? '';
    const c = moveWorkout(plan(), dayOf, { from: TUE, id: copy, to: WED, mode: 'week', today: TODAY });
    if (!c.ok) throw new Error(c.problem);
    expect(c.kind).toBe('back');
    expect(c.days).toEqual({ [TUE]: null, [WED]: null });
  });
  it('moves the copy on to another day, and the original day follows', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    const copy = readDay(THU).extra?.[0]?.id ?? '';
    const b = moveWorkout(plan(), dayOf, { from: THU, id: copy, to: TUE, mode: 'week', today: TODAY });
    if (!b.ok) throw new Error(b.problem);
    expect(b.days[THU]).toBeNull();
    expect(b.days[TUE]?.extra?.[0]).toMatchObject({ id: copy, from: WED, src: 'wed-gym' });
    expect(b.days[WED]).toEqual({ skip: { 'wed-gym': { to: TUE } } });
  });
  it('moves a workout that was added for one day only', () => {
    const x = { id: 'x1', label: 'Swim', kind: 'gym' as const, mins: 45, s: '07:00', e: '07:45' };
    useDocs({ [TUE]: { extra: [x] } });
    const r = moveWorkout(plan(), dayOf, { from: TUE, id: 'x1', to: THU, mode: 'week', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect(r.days).toEqual({ [TUE]: null, [THU]: { extra: [x] } });
  });
  it('explains why it can’t: a workout already there, a day off, a past day, another week, done or started', () => {
    useDocs({ [THU]: { off: 'Holiday' } });
    const go = (from: string, to: string, id = 'wed-gym') =>
      moveWorkout(plan(), dayOf, { from, id, to, mode: 'week', today: TODAY });
    expect(go(WED, FRI)).toMatchObject({
      ok: false,
      reason: 'has-workout',
      problem: 'Friday already has a workout.',
      clash: { label: 'Gym session', swappable: true },
    });
    expect(go(WED, THU)).toMatchObject({
      ok: false,
      reason: 'day-off',
      problem: 'Thursday is a day off. Turn that off on the day to train.',
    });
    expect(go(WED, MON)).toMatchObject({ ok: false, reason: 'past', problem: 'Pick today or a later day' });
    expect(go(WED, addD(TODAY, 7))).toMatchObject({ ok: false, reason: 'too-far' });
    expect(go(addD(MON, -7), TUE, 'g')).toMatchObject({ ok: false, reason: 'other-week' });
    expect(go(WED, WED)).toMatchObject({ ok: false, reason: 'same-day' });
    expect(go(WED, TUE, 'nope')).toMatchObject({ ok: false, reason: 'not-found' });
    expect(go(TUE, THU, 'tue-study')).toMatchObject({ ok: false, reason: 'not-a-workout' });
    useDocs({ [WED]: { gym: { choice: 'upper', done: true } } });
    expect(go(WED, TUE)).toMatchObject({
      ok: false,
      reason: 'done',
      problem: "You've already done this one, so it stays on Wednesday.",
    });
    useDocs({ [WED]: { gym: { choice: 'upper', sets: { latpull: [{ w: 20, r: 10 }] } } } });
    expect(go(WED, TUE)).toMatchObject({
      ok: false,
      reason: 'started',
      problem: "You've already started this one, so it stays on Wednesday.",
    });
    // A workout already finished on the target day counts as one there, even with no gym block.
    useDocs({ [TUE]: { gym: { choice: 'upper', done: true } } });
    expect(go(WED, TUE)).toMatchObject({ ok: false, reason: 'has-workout' });
  });
});

describe('moving a workout every week', () => {
  it('moves the block between weekdays, keeping its id and times', () => {
    useDocs();
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'every', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect(r.kind).toBe('every');
    expect((r.cfg.schedule[3] ?? []).some((b) => b.kind === 'gym')).toBe(false);
    expect((r.cfg.schedule[4] ?? []).find((b) => b.kind === 'gym')).toEqual({
      id: 'wed-gym',
      label: 'Gym session',
      s: '18:00',
      e: '19:00',
      kind: 'gym',
    });
    expect(weekly(r).thisWeek).toEqual({
      date: THU,
      weekDate: THU,
      past: false,
      off: false,
      lost: false,
      kept: false,
      doubled: false,
      otherLost: false,
    });
    expect(r.touches).toEqual({ cfg: true, days: [] });
    expect(gymDays(r.cfg)).toBe(5);
    survivesValidation(r);
    commit(r);
    expect(dayCounts(THU).train.total).toBe(1);
    undo(r);
    expect(dayCounts(THU).train.total).toBe(0);
    expect(dayCounts(WED).train.total).toBe(1);
  });
  it('takes new times when given, and says what they clash with', () => {
    useDocs();
    const r = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: TUE,
      mode: 'every',
      today: TODAY,
      at: { s: '17:00', e: '18:00' },
    });
    if (!r.ok) throw new Error(r.problem);
    expect((r.cfg.schedule[2] ?? []).find((b) => b.kind === 'gym')).toMatchObject({ s: '17:00', e: '18:00' });
    expect(weekly(r).overlaps.map((x) => x.label)).toEqual(['Work']);
    expect(
      moveWorkout(plan(), dayOf, {
        from: WED,
        id: 'wed-gym',
        to: TUE,
        mode: 'every',
        today: TODAY,
        at: { s: '18:00', e: '18:00' },
      }),
    ).toMatchObject({ ok: false, reason: 'bad-time' });
    // Past midnight is fine; the same time twice is not.
    const night = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: TUE,
      mode: 'every',
      today: TODAY,
      at: { s: '23:00', e: '00:30' },
    });
    expect(night.ok && (night.cfg.schedule[2] ?? []).find((b) => b.kind === 'gym')).toMatchObject({ e: '00:30' });
  });
  it('says when this week’s new day has already gone, so this week’s workout would be lost', () => {
    useDocs();
    // Moving Wednesday's (still to come) to Monday (gone this week) after first taking Monday's off.
    const freed = setWeekday(
      plan(),
      1,
      (cfg().schedule[1] ?? []).filter((b) => b.kind !== 'gym'),
      { today: TODAY, dayOf },
    );
    if (!freed.ok) throw new Error(freed.problem);
    commit(freed);
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: MON, mode: 'every', today: TODAY });
    expect(weekly(r).thisWeek).toEqual({
      date: addD(MON, 7),
      weekDate: MON,
      past: true,
      off: false,
      lost: true,
      kept: false,
      doubled: false,
      otherLost: false,
    });
    // The same when this week's own day is today.
    const t = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: MON, mode: 'every', today: WED });
    expect(weekly(t).thisWeek).toMatchObject({ past: true, lost: true });
  });
  it('refuses a weekday that has a workout, or swaps the two when asked', () => {
    useDocs();
    expect(
      moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: FRI, mode: 'every', today: TODAY }),
    ).toMatchObject({
      ok: false,
      reason: 'has-workout',
      problem: 'Friday already has a workout.',
      clash: { id: 'fri-gym', swappable: true },
    });
    const r = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: SAT,
      mode: 'every',
      today: TODAY,
      swap: true,
    });
    if (!r.ok) throw new Error(r.problem);
    expect(r).toMatchObject({ kind: 'every', swapped: true });
    expect((r.cfg.schedule[6] ?? []).find((b) => b.kind === 'gym')).toMatchObject({ id: 'wed-gym', s: '18:00' });
    expect((r.cfg.schedule[3] ?? []).find((b) => b.kind === 'gym')).toMatchObject({ id: 'sat-gym', s: '10:00' });
    expect(gymDays(r.cfg)).toBe(5);
  });
  it('from a workout moved just this week: moves the weekly block and clears the one-off move', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    const copy = readDay(THU).extra?.[0]?.id ?? '';
    const r = moveWorkout(plan(), dayOf, { from: THU, id: copy, to: THU, mode: 'every', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect((r.cfg.schedule[4] ?? []).some((b) => b.id === 'wed-gym')).toBe(true);
    expect(r.days).toEqual({ [WED]: null, [THU]: null });
    commit(r);
    expect(dayCounts(THU).train.total).toBe(1);
    expect(dayCounts(WED).train.total).toBe(0);
  });
  it('refuses the same weekday, a workout added for one day only, and anything that is not a workout', () => {
    const x = { id: 'x1', label: 'Swim', kind: 'gym' as const, mins: 45, s: '07:00', e: '07:45' };
    useDocs({ [TUE]: { extra: [x] } });
    const go = (from: string, id: string, to: string) =>
      moveWorkout(plan(), dayOf, { from, id, to, mode: 'every', today: TODAY });
    expect(go(WED, 'wed-gym', addD(WED, 7))).toMatchObject({ ok: false, reason: 'same-day' });
    expect(go(TUE, 'x1', THU)).toMatchObject({ ok: false, reason: 'not-in-template' });
    expect(go(TUE, 'tue-study', THU)).toMatchObject({ ok: false, reason: 'not-a-workout' });
  });
});

describe('round 1 review: adding a workout day', () => {
  it('defaults to "Next in rotation": a plain gym session the rotation fills on the day (r1a #5)', () => {
    useDocs();
    const r = addWorkoutDay(plan(), { weekday: 2, s: '18:00' }, { newId: ids(), today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    expect(r.block).toEqual({ id: 'n1', label: ROTATION_LABEL, s: '18:00', e: '19:00', kind: 'gym' });
    expect(workoutOfBlock(r.cfg, r.block)).toBeNull();
  });
  it('one Undo for adding a day and raising the target, combined (r1a #11)', () => {
    useDocs({}, noSpare);
    const original = plan(),
      add = addWorkoutDay(plan(), { weekday: 2, s: '18:00' }, { today: TODAY, dayOf });
    if (!add.ok) throw new Error(add.problem);
    const raise = setWeeklyTarget(add.cfg, 'lifts', 4, { today: TODAY });
    if (!raise.ok) throw new Error(raise.problem);
    const both = combine(add, raise);
    expect(both.touches).toEqual({ cfg: true, days: [] });
    commit(both);
    expect(cfg().settings.lifts).toBe(4);
    expect(gymDays(cfg())).toBe(5);
    undo(both);
    expect(cfg()).toEqual(original);
  });
  it('combined, two changes to the same part undo to what was there before the first', () => {
    useDocs();
    const original = plan(),
      one = copyWeekday(plan(), 1, [2], { today: TODAY, dayOf });
    if (!one.ok) throw new Error(one.problem);
    const two = copyWeekday(one.cfg, 3, [2], { today: TODAY, dayOf });
    if (!two.ok) throw new Error(two.problem);
    const t1 = setWeeklyTarget(two.cfg, 'lifts', 5, { today: TODAY });
    if (!t1.ok) throw new Error(t1.problem);
    const t2 = setWeeklyTarget(t1.cfg, 'lifts', 6, { today: TODAY });
    if (!t2.ok) throw new Error(t2.problem);
    const all = combine(combine(one, two), combine(t1, t2));
    expect(all.cfg.settings.lifts).toBe(6);
    expect(applyPatch(all.cfg, all.undo)).toEqual(original);
  });
  it('lists blocks with no end as half an hour when saying what it overlaps (r1b #8)', () => {
    useDocs();
    // Tuesday's "Wake up" is at 07:00 with no end, so it runs to 07:30.
    const a = addWorkoutDay(plan(), { weekday: 2, s: '07:15', e: '07:45' }, { today: TODAY, dayOf });
    expect(a.ok && a.overlaps.map((x) => x.label)).toEqual(['Wake up']);
    const b = addWorkoutDay(plan(), { weekday: 2, s: '07:30', e: '08:00' }, { today: TODAY, dayOf });
    expect(b.ok && b.overlaps).toEqual([]);
  });
  it('never reuses an id already on the day (r1b #8)', () => {
    useDocs({}, (c) => {
      c.schedule[2] = [{ id: 'n1', label: 'Note', s: '', e: '', kind: 'note' }];
    });
    const r = addWorkoutDay(plan(), { weekday: 2, s: '18:00' }, { newId: ids(), today: TODAY, dayOf });
    expect(r.ok && r.block.id).toBe('n2');
  });
});

describe('round 1 review: weekday templates', () => {
  it('copy and set say how the gym days stand against the targets, before and after (r1a #12)', () => {
    useDocs();
    const c = copyWeekday(plan(), 1, [2], { today: TODAY, dayOf });
    expect(c.ok && c.check).toEqual({
      before: { gymDays: 5, lifts: 3, classes: 1, spare: 1, short: 0 },
      after: { gymDays: 6, lifts: 3, classes: 1, spare: 2, short: 0 },
    });
    const s = setWeekday(plan(), 1, [], { today: TODAY, dayOf });
    expect(s.ok && s.check.after).toMatchObject({ gymDays: 4, spare: 0 });
  });
  it('saves an overnight block as it is (r1b #1)', () => {
    useDocs({}, (c) => {
      c.schedule[2]?.push({ id: 'ns', s: '22:00', e: '06:00', label: 'Night shift', kind: 'note' });
    });
    const before = plan().schedule[2] ?? [],
      r = setWeekday(plan(), 2, before, { today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    expect(r.cfg.schedule[2]).toEqual(before);
    expect(r.change.unchanged).toBe(true);
  });
  it('gives a new id to a repeated or invalid id (r1b #5)', () => {
    useDocs();
    const r = setWeekday(
      plan(),
      2,
      [
        { id: 'dup', label: 'A', s: '', e: '', kind: 'note' },
        { id: 'dup', label: 'B', s: '', e: '', kind: 'note' },
        { id: 'has space', label: 'C', s: '', e: '', kind: 'note' },
        { id: 'n1', label: 'D', s: '', e: '', kind: 'note' },
      ],
      { newId: ids(), today: TODAY, dayOf },
    );
    expect(r.ok && r.cfg.schedule[2]?.map((b) => b.id)).toEqual(['dup', 'n2', 'n3', 'n1']);
  });
  it('Undo removes a weekday or pick row that was not there before, rather than leaving it empty (r1a #11)', () => {
    useDocs({}, (c) => {
      delete (c.schedule as Record<number, unknown>)[4];
      delete (c.picks as Record<number, unknown>)[3];
    });
    const original = plan(),
      r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'every', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect(r.undo.schedule?.[4]).toBeNull();
    expect(applyPatch(r.cfg, r.undo)).toEqual(original);
    expect(4 in applyPatch(r.cfg, r.undo).schedule).toBe(false);
  });
});

describe('round 1 review: moving just this week', () => {
  it('moves a missed workout from a day gone to today (r1a #1)', () => {
    useDocs();
    const r = moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: TUE, mode: 'week', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[MON]).toEqual({ skip: { g: { to: TUE } } });
    expect(r).toMatchObject({ kind: 'moved', crossesWeek: false });
  });
  it('moves into next week up to six days on, and says it counts there (r1a #2)', () => {
    useDocs();
    // On Sunday every other day of the week has gone: the next six days are still open.
    const SUN_TODAY = SUN;
    const r = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: addD(SUN, 2),
      mode: 'week',
      today: SUN_TODAY,
    });
    if (!r.ok) throw new Error(r.problem);
    expect(r).toMatchObject({ kind: 'moved', crossesWeek: true });
    expect(
      moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: addD(SUN, 7), mode: 'week', today: SUN_TODAY }),
    ).toMatchObject({ ok: false, reason: 'too-far' });
  });
  it('takes new times, or goes in untimed when moved to today after its start (r1a #3)', () => {
    useDocs();
    const at = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: TUE,
      mode: 'week',
      today: TODAY,
      now: '19:00',
      at: { s: '20:00', e: '21:00' },
    });
    expect(at.ok && at.days[TUE]?.extra?.[0]).toMatchObject({ s: '20:00', e: '21:00' });
    expect(at.ok && 'late' in at && at.late).toBe(false);
    const late = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: TUE,
      mode: 'week',
      today: TODAY,
      now: '18:00',
    });
    expect(late.ok && late.days[TUE]?.extra?.[0]).toMatchObject({ s: '', e: '' });
    expect(late).toMatchObject({ late: true });
    const early = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: TUE,
      mode: 'week',
      today: TODAY,
      now: '17:59',
    });
    expect(early).toMatchObject({ late: false });
    expect(early.ok && early.days[TUE]?.extra?.[0]).toMatchObject({ s: '18:00' });
  });
  it('swaps with the workout already there, when asked (r1a #7)', () => {
    useDocs();
    const r = moveWorkout(
      plan(),
      dayOf,
      { from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: TODAY, swap: true },
      { newId: ids() },
    );
    if (!r.ok) throw new Error(r.problem);
    expect(r).toMatchObject({ kind: 'moved', swapped: true });
    expect(r.days[WED]).toEqual({
      skip: { 'wed-gym': { to: FRI } },
      extra: [
        { id: 'n2', label: 'Gym session', kind: 'gym', mins: 60, s: '18:00', e: '19:00', from: FRI, src: 'fri-gym' },
      ],
    });
    expect(r.days[FRI]?.skip).toEqual({ 'fri-gym': { to: WED } });
    expect(r.days[FRI]?.extra?.map((x) => x.src)).toEqual(['wed-gym']);
    commit(r);
    // Each day shows one workout: its own moved off, the other's copy on it (gym extras count as items until the
    // integration ties them to the day's workout; README data gap 2).
    const gyms = (d: string) =>
      timeline(d).filter(
        (x) => (x.k === 'block' && x.b.kind === 'gym' && !x.skip) || (x.k === 'extra' && x.x.kind === 'gym'),
      );
    expect(gyms(WED).map((x) => (x.k === 'extra' ? x.x.src : ''))).toEqual(['fri-gym']);
    expect(gyms(FRI).map((x) => (x.k === 'extra' ? x.x.src : ''))).toEqual(['wed-gym']);
  });
  it('won’t swap a workout already done, or onto a day gone (r1a #7)', () => {
    useDocs({ [FRI]: { gym: { choice: 'upper', done: true } } });
    expect(
      moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: TODAY, swap: true }),
    ).toMatchObject({ ok: false, reason: 'has-workout', clash: { swappable: false } });
    useDocs();
    expect(
      moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: WED, mode: 'week', today: TODAY, swap: true }),
    ).toMatchObject({ ok: false, reason: 'has-workout', clash: { swappable: false } });
  });
  it('a day where "Not training today" was chosen takes the workout (r1a #7)', () => {
    useDocs({ [FRI]: { gym: { choice: 'none' } } });
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect(r.days[FRI]?.gym).toBeUndefined();
    expect(r.days[FRI]?.skip).toEqual({ 'fri-gym': { to: '', plan: 'aside' } });
    commit(r);
    // One workout on Friday: its own is set aside, the moved one is there, and it counts as the day's workout (the
    // integration gate: a moved workout is settled by the day's gym log, not by a tick of its own).
    expect(dayCounts(FRI).train).toEqual({ done: 0, total: 1 });
    expect(timeline(FRI).filter((x) => x.k === 'extra' && x.x.kind === 'gym')).toHaveLength(1);
  });
  it('refuses to move it again when the earlier copy has been done (r1b #2)', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: TUE, mode: 'week', today: TODAY });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    commit({ cfg: cfg(), days: { [TUE]: { ...readDay(TUE), gym: { choice: 'upper', done: true } } } });
    expect(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY })).toMatchObject(
      { ok: false, reason: 'done', problem: "You've already done this one, so it stays on Tuesday." },
    );
  });
  it('refuses a full day, and never reuses an id on the new day (r1b #8)', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: `e${i}`,
      label: 'Note',
      kind: 'note' as const,
      mins: 0,
      s: '',
      e: '',
    }));
    useDocs({ [THU]: { extra: many } });
    expect(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY })).toMatchObject(
      { ok: false, reason: 'day-full' },
    );
    useDocs({ [THU]: { extra: [{ id: 'n1', label: 'Note', kind: 'note', mins: 0, s: '', e: '' }] } });
    const r = moveWorkout(
      plan(),
      dayOf,
      { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY },
      { newId: ids() },
    );
    expect(r.ok && r.days[THU]?.extra?.map((x) => x.id)).toEqual(['n1', 'n2']);
  });
});

describe('round 1 review: moving every week', () => {
  it('says when this week’s was already done and the new day is to come, so it would show twice (r1a #4)', () => {
    useDocs({ [MON]: { gym: { choice: 'upper', done: true } } });
    const r = moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: THU, mode: 'every', today: TODAY });
    expect(weekly(r).thisWeek).toEqual({
      date: THU,
      weekDate: THU,
      past: false,
      off: false,
      lost: false,
      kept: false,
      doubled: true,
      otherLost: false,
    });
  });
  it('clears this week’s one-off move of the same block, so the week has it once (r1b #3)', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: TUE, mode: 'every', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    expect(r.days).toEqual({ [WED]: null, [THU]: null });
    commit(r);
    expect([TUE, WED, THU].map((d) => dayCounts(d).train.total)).toEqual([1, 0, 0]);
  });
  it('keeps a one-off copy that was already done, and says the week would have it twice (r1b #3)', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: TUE, mode: 'week', today: TODAY });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    commit({ cfg: cfg(), days: { [TUE]: { ...readDay(TUE), gym: { choice: 'upper', done: true } } } });
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'every', today: TODAY });
    expect(r.ok && r.touches.days).toEqual([]);
    expect(weekly(r).thisWeek.doubled).toBe(true);
  });
  it('clears a time written as text only when new times are given (r1b #8)', () => {
    useDocs({}, (c) => {
      const g = c.schedule[3]?.find((b) => b.kind === 'gym');
      if (g) g.txt = 'After work';
    });
    const keep = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'every', today: TODAY });
    expect(keep.ok && keep.cfg.schedule[4]?.find((b) => b.kind === 'gym')?.txt).toBe('After work');
    const drop = moveWorkout(plan(), dayOf, {
      from: WED,
      id: 'wed-gym',
      to: THU,
      mode: 'every',
      today: TODAY,
      at: { s: '07:00', e: '08:00' },
    });
    expect(drop.ok && drop.cfg.schedule[4]?.find((b) => b.kind === 'gym')).not.toHaveProperty('txt');
  });
});

describe('the Undo guard', () => {
  it('stays the same until something the Undo would put back changes (r1a #11)', () => {
    useDocs();
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    const key = stateKey(cfg(), readDay, r.undo);
    // Something the Undo doesn't touch: same key.
    commit({ cfg: cfg(), days: { [SAT]: { hab: { steps: true } } } });
    commit({ cfg: { ...cfg(), settings: { ...cfg().settings, protein: 120 } }, days: {} });
    expect(stateKey(cfg(), readDay, r.undo)).toBe(key);
    // A later change to Thursday: different key, so Undo must say it has changed since.
    commit({ cfg: cfg(), days: { [THU]: { ...readDay(THU), hab: { steps: true } } } });
    expect(stateKey(cfg(), readDay, r.undo)).not.toBe(key);
  });
});

describe('round 2 review', () => {
  const NMON = addD(MON, 7),
    NTUE = addD(MON, 8),
    NTHU = addD(MON, 10);
  /** Everything stored for three weeks, as text, to check an Undo puts back exactly what was there. */
  const snap = (): string =>
    JSON.stringify({ c: cfg(), d: Array.from({ length: 21 }, (_, i) => readDay(addD(MON, i))) });
  const gymsOn = (d: string) =>
    timeline(d).filter(
      (x) => (x.k === 'block' && x.b.kind === 'gym' && !x.skip) || (x.k === 'extra' && x.x.kind === 'gym'),
    );

  it('a rest day that already has a workout moved onto it still has one: swap it (r2a #1)', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: THU, mode: 'week', today: MON });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    commit({ cfg: cfg(), days: { [THU]: { ...readDay(THU), gym: { choice: 'none' } } } });
    const go = (swap: boolean) =>
      moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: MON, swap });
    expect(go(false)).toMatchObject({
      ok: false,
      reason: 'has-workout',
      clash: { label: 'Gym session', swappable: true },
    });
    const r = go(true);
    if (!r.ok) throw new Error(r.problem);
    expect(r).toMatchObject({ kind: 'moved', swapped: true, restCleared: true });
    expect(r.days[THU]?.gym).toBeUndefined();
    expect(r.days[THU]?.extra?.map((x) => x.src)).toEqual(['wed-gym']);
    expect(r.days[MON]).toEqual({ skip: { g: { to: WED } } });
    commit(r);
    expect([WED, THU].map((d) => gymsOn(d).length)).toEqual([1, 1]);
  });
  it('a rest day with only its own weekly workout: set aside, and says so (r2a #1)', () => {
    useDocs({ [WED]: { gym: { choice: 'none' } } });
    const before = snap(),
      r = moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: WED, mode: 'week', today: MON });
    if (!r.ok) throw new Error(r.problem);
    expect(r).toMatchObject({ restCleared: true });
    expect(r.days[WED]?.skip).toEqual({ 'wed-gym': { to: '', plan: 'aside' } });
    commit(r);
    expect(gymsOn(WED)).toHaveLength(1);
    undo(r);
    expect(snap()).toBe(before);
    const plain = moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: TUE, mode: 'week', today: MON });
    expect(plain).toMatchObject({ restCleared: false });
  });
  it('every week, into next week: this week is the workout’s own week, and it can be kept (r2a #2)', () => {
    useDocs();
    const go = (keepThisWeek: boolean) =>
      moveWorkout(plan(), dayOf, { from: SUN, id: 'sun-gym', to: NTUE, mode: 'every', today: SUN, keepThisWeek });
    const r = go(false);
    expect(weekly(r)).toMatchObject({ crossesWeek: true });
    expect(weekly(r).thisWeek).toEqual({
      date: NTUE,
      weekDate: TUE,
      past: true,
      off: false,
      lost: true,
      kept: false,
      doubled: false,
      otherLost: false,
    });
    const k = go(true);
    expect(weekly(k).thisWeek).toMatchObject({ lost: false, kept: true });
    expect(weekly(k).days[SUN]?.extra).toEqual([
      { id: expect.any(String), label: 'Gym session', kind: 'gym', mins: 60, s: '10:00', e: '11:00' },
    ]);
    commit(weekly(k));
    expect(gymsOn(SUN)).toHaveLength(1);
    expect(gymsOn(NTUE)).toHaveLength(1);
  });
  it('every week from a copy moved into next week: worked out from its own week (r2b #1, probe X3)', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: SAT, id: 'sat-gym', to: NTUE, mode: 'week', today: SAT });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    const copy = readDay(NTUE).extra?.[0]?.id ?? '';
    const go = (keepThisWeek: boolean) =>
      moveWorkout(plan(), dayOf, { from: NTUE, id: copy, to: NTHU, mode: 'every', today: SAT, keepThisWeek });
    const r = weekly(go(false));
    expect(r.thisWeek).toMatchObject({ date: NTHU, weekDate: THU, past: true, lost: true, kept: false });
    expect(r.crossesWeek).toBe(true);
    expect(r.days).toEqual({ [SAT]: null, [NTUE]: null });
    const k = weekly(go(true));
    expect(k.thisWeek).toMatchObject({ lost: false, kept: true });
    expect(k.days[NTUE]?.extra?.[0]).toMatchObject({ kind: 'gym', s: '10:00', e: '11:00' });
    expect(k.days[NTUE]?.extra?.[0]).not.toHaveProperty('src');
    // The same from the block on its own day.
    const b = weekly(moveWorkout(plan(), dayOf, { from: SAT, id: 'sat-gym', to: NTHU, mode: 'every', today: SAT }));
    expect(b.thisWeek).toMatchObject({ date: NTHU, weekDate: THU, past: true });
  });
  it('moves last week’s missed workout across the week boundary (r2a #3)', () => {
    useDocs();
    const r = moveWorkout(plan(), dayOf, { from: SUN, id: 'sun-gym', to: NTUE, mode: 'week', today: NMON });
    expect(r).toMatchObject({ ok: true, kind: 'moved', crossesWeek: true });
    expect(moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: NTUE, mode: 'week', today: NMON })).toMatchObject({
      ok: false,
      reason: 'other-week',
    });
    expect(
      moveWorkout(plan(), dayOf, { from: SUN, id: 'sun-gym', to: addD(NMON, 7), mode: 'week', today: NMON }),
    ).toMatchObject({ ok: false, reason: 'too-far', problem: 'Pick a day in the next 7 days' });
  });
  it('a workout started this week counts as doubled too (r2a #4)', () => {
    useDocs({ [MON]: { gym: { choice: 'upper', sets: { latpull: [{ w: 20, r: 10 }] } } } });
    const r = moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: THU, mode: 'every', today: TUE });
    expect(weekly(r).thisWeek).toMatchObject({ doubled: true });
  });
  it('works out minutes past midnight (r2b #2)', () => {
    expect([
      spanMins('23:30', '00:30'),
      spanMins('22:00', '06:00'),
      spanMins('09:00', '10:15'),
      spanMins('10:00', '10:00'),
      spanMins('', '10:00'),
    ]).toEqual([60, 480, 75, 0, 0]);
  });
  it('a workout past midnight keeps its length where the app reads it, and in a copy (r2b #2, probe P3)', () => {
    useDocs();
    const r = addWorkoutDay(plan(), { weekday: 2, s: '23:30' }, { today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    expect(r.block).toMatchObject({ s: '23:30', e: '00:30', m: 60 });
    expect(blockMinutes(r.block)).toBe(60);
    commit(r);
    const mv = moveWorkout(plan(), dayOf, { from: TUE, id: r.block.id, to: THU, mode: 'week', today: TUE });
    expect(mv.ok && mv.days[THU]?.extra?.[0]).toMatchObject({ mins: 60, s: '23:30', e: '00:30' });
  });
  it('study past midnight counts its hours, and the usual session allows for it (r2b #2, probe P1b)', () => {
    useDocs({}, (c) => {
      for (const w of [0, 1, 3, 5, 6])
        c.schedule[w] = (c.schedule[w] ?? []).map((b) => (b.kind === 'gym' ? { ...b, s: '23:00', e: '01:00' } : b));
    });
    const st = setWeekday(plan(), 2, [{ label: 'Study', s: '23:00', e: '01:00', kind: 'study' }], {
      today: TODAY,
      dayOf,
    });
    expect(st.ok && st.cfg.schedule[2]?.[0]).toMatchObject({ s: '23:00', e: '01:00', m: 120 });
    expect(st.ok && st.cfg.schedule[2]?.[0] && blockMinutes(st.cfg.schedule[2][0])).toBe(120);
    const a = addWorkoutDay(plan(), { weekday: 2, s: '07:00' }, { today: TODAY, dayOf });
    expect(a.ok && a.block.e).toBe('09:00');
  });
  it('a copy never takes an id used on its new day, by a weekly block or an extra (r2b #4, probe S1)', () => {
    useDocs({ [THU]: { extra: [{ id: 'wed-gym', label: 'Swim', kind: 'gym', mins: 30, s: '07:00', e: '07:30' }] } });
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TUE, swap: true });
    if (!r.ok) throw new Error(r.problem);
    const wedIds = [...(cfg().schedule[3] ?? []).map((b) => b.id), ...(r.days[WED]?.extra ?? []).map((x) => x.id)];
    expect(new Set(wedIds).size).toBe(wedIds.length);
    const thuIds = [...(cfg().schedule[4] ?? []).map((b) => b.id), ...(r.days[THU]?.extra ?? []).map((x) => x.id)];
    expect(new Set(thuIds).size).toBe(thuIds.length);
  });
  it('swaps with a copy, and Today’s Undo on the original still finds it (probe S2)', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TUE });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    const b = moveWorkout(plan(), dayOf, { from: FRI, id: 'fri-gym', to: THU, mode: 'week', today: TUE, swap: true });
    if (!b.ok) throw new Error(b.problem);
    expect(b.days[WED]).toEqual({ skip: { 'wed-gym': { to: FRI } } });
    expect(b.days[FRI]?.extra?.map((x) => x.src)).toEqual(['wed-gym']);
    expect(b.days[THU]?.extra?.map((x) => x.src)).toEqual(['fri-gym']);
    commit(b);
    unskip(WED, 'wed-gym');
    expect(readDay(FRI).extra ?? []).toEqual([]);
  });
  it('swapping a block already moved this week moves it from where it is now (probe S3, r3 #1)', () => {
    useDocs();
    const a = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TUE });
    if (!a.ok) throw new Error(a.problem);
    commit(a);
    const c = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: TUE, swap: true });
    if (!c.ok) throw new Error(c.problem);
    // Its copy on Thursday goes to Friday; Friday's comes to Thursday, where it was.
    expect(c.from).toBe(THU);
    expect(c.days[WED]).toEqual({ skip: { 'wed-gym': { to: FRI } } });
    expect(c.days[THU]?.extra?.map((x) => x.src)).toEqual(['fri-gym']);
    expect(c.days[FRI]?.extra?.map((x) => x.src)).toEqual(['wed-gym']);
    expect(c.days[FRI]?.skip).toEqual({ 'fri-gym': { to: THU } });
  });

  it('into next week: Undo, Today’s Undo and moving the copy back all work (probe X1)', () => {
    useDocs();
    const before = snap(),
      r = moveWorkout(plan(), dayOf, { from: SAT, id: 'sat-gym', to: NTUE, mode: 'week', today: SAT });
    if (!r.ok) throw new Error(r.problem);
    expect(r).toMatchObject({ crossesWeek: true });
    commit(r);
    undo(r);
    expect(snap()).toBe(before);
    commit(r);
    const copy = readDay(NTUE).extra?.[0]?.id ?? '';
    const back = moveWorkout(plan(), dayOf, { from: NTUE, id: copy, to: SAT, mode: 'week', today: SAT });
    expect(back).toMatchObject({ ok: true, kind: 'back' });
    expect(back.ok && back.days).toEqual({ [SAT]: null, [NTUE]: null });
    unskip(SAT, 'sat-gym');
    expect(readDay(NTUE).extra ?? []).toEqual([]);
  });
  it('pulls next week’s workout into today, swapping with today’s (probe X2)', () => {
    useDocs();
    const before = snap(),
      r = moveWorkout(plan(), dayOf, { from: NMON, id: 'g', to: SUN, mode: 'week', today: SUN, swap: true });
    if (!r.ok) throw new Error(r.problem);
    expect(r).toMatchObject({ kind: 'moved', swapped: true, crossesWeek: true });
    commit(r);
    expect(gymsOn(SUN).map((x) => (x.k === 'extra' ? x.x.src : ''))).toEqual(['g']);
    undo(r);
    expect(snap()).toBe(before);
  });
  it('the Undo guard ignores the order keys are stored in (probe K)', () => {
    useDocs();
    const r = moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TUE });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    const key = stateKey(cfg(), readDay, r.undo),
      x = readDay(THU).extra?.[0];
    if (!x) throw new Error('no copy');
    // The same copy with its keys written in another order, as cleanDay or a merge may store it.
    const reordered = {
      src: x.src,
      from: x.from,
      e: x.e,
      s: x.s,
      mins: x.mins,
      kind: x.kind,
      label: x.label,
      id: x.id,
    };
    commit({ cfg: cfg(), days: { [THU]: { extra: [reordered] } } });
    expect(stateKey(cfg(), readDay, r.undo)).toBe(key);
  });
  it('Undo removes a pick row or weekday that was missing (probe P6)', () => {
    useDocs({}, (c) => {
      delete (c.schedule as Record<number, unknown>)[2];
    });
    const orig = plan(),
      r = addWorkoutDay(plan(), { weekday: 2, s: '07:00' }, { today: TODAY, dayOf });
    if (!r.ok) throw new Error(r.problem);
    expect(applyPatch(r.cfg, r.undo)).toEqual(orig);
  });
  it.each([
    ['2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31'],
    ['2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27'],
  ])('the picker and next-week moves are right across the clock change on %s (probe DST)', (sat, sun, mon, tue) => {
    useDocs();
    const c = moveChoices(cfg(), readDay, sat, 'sat-gym', sat);
    expect(c.map((x) => x.date).slice(0, 4)).toEqual([sat, sun, mon, tue]);
    expect(c).toHaveLength(7);
    const r = moveWorkout(cfg(), readDay, { from: sat, id: 'sat-gym', to: tue, mode: 'week', today: sat });
    expect(r).toMatchObject({ ok: true, crossesWeek: true });
  });
});

describe('the Move… day picker', () => {
  it('gives today and the six days after it, with what each kind of move would say', () => {
    useDocs({ [THU]: { off: 'Sick day' } });
    const c = moveChoices(plan(), dayOf, WED, 'wed-gym', TODAY);
    expect(c.map((x) => x.date)).toEqual(Array.from({ length: 7 }, (_, i) => addD(TODAY, i)));
    expect(c.map((x) => x.week)).toEqual([
      true,
      'same-day',
      'day-off',
      'has-workout',
      'has-workout',
      'has-workout',
      'has-workout',
    ]);
    expect(c.map((x) => x.every)).toEqual([
      true,
      'same-day',
      true,
      'has-workout',
      'has-workout',
      'has-workout',
      'has-workout',
    ]);
  });
});

describe('purity', () => {
  it('never changes the plan or days it is given (they are frozen in every test)', () => {
    useDocs();
    const p = plan();
    expect(Object.isFrozen(p.schedule[1])).toBe(true);
    const r = copyWeekday(p, 1, [2], { today: TODAY, dayOf });
    expect(r.ok).toBe(true);
    expect(r.ok && r.cfg).not.toBe(p);
  });
});

describe('putting a move back, and skips the plan made (r4a #10, r4b #2)', () => {
  const snap = (): string =>
    JSON.stringify({ c: cfg(), d: Array.from({ length: 14 }, (_, i) => readDay(addD(MON, i))) });
  const gymsOn = (d: string) =>
    timeline(d).filter(
      (x) => (x.k === 'block' && x.b.kind === 'gym' && !x.skip) || (x.k === 'extra' && x.x.kind === 'gym'),
    );
  const run = (r: ReturnType<typeof moveWorkout> | ReturnType<typeof unmove>) => {
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    return r;
  };
  it('a one-off move: back on its own day, the copy gone, and Undo of that puts the move back', () => {
    useDocs();
    const before = snap();
    run(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY }));
    expect(skipNote(readDay(WED), 'wed-gym')).toEqual({ text: 'Moved to Thursday', undo: true, show: true });
    const moved = snap();
    const r = run(unmove(plan(), dayOf, { day: WED, id: 'wed-gym', today: TODAY }));
    expect(r).toMatchObject({ swapped: false, label: 'Gym session' });
    expect(snap()).toBe(before);
    expect([gymsOn(WED).length, gymsOn(THU).length]).toEqual([1, 0]);
    undo(r);
    expect(snap()).toBe(moved);
  });
  it('a swap: both workouts go back to their own days (the app’s unskip undid only half)', () => {
    useDocs();
    const before = snap();
    const m = run(
      moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: TODAY, swap: true }),
    );
    expect(m).toMatchObject({ swapped: true });
    expect([gymsOn(WED).length, gymsOn(FRI).length]).toEqual([1, 1]);
    // From either end.
    for (const [day, id] of [
      [WED, 'wed-gym'],
      [FRI, 'fri-gym'],
    ] as const) {
      const r = unmove(plan(), dayOf, { day, id, today: TODAY });
      if (!r.ok) throw new Error(r.problem);
      expect(r.swapped).toBe(true);
      const docs = structuredClone(allDocs());
      commit(r);
      expect(snap()).toBe(before);
      expect([gymsOn(WED).length, gymsOn(FRI).length]).toEqual([1, 1]);
      Object.assign(allDocs(), docs);
    }
  });
  const cases: [GymLog, 'done' | 'started'][] = [
    [{ choice: 'upper', done: true }, 'done'],
    [{ choice: 'upper', sets: { latpull: [{ w: 20, r: 8 }] } }, 'started'],
  ];
  for (const [gym, why] of cases)
    it(`refuses when the copy has been ${why}: it stays where it was`, () => {
      useDocs();
      run(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY }));
      commit({ cfg: cfg(), days: { [THU]: { ...readDay(THU), gym } } });
      expect(unmove(plan(), dayOf, { day: WED, id: 'wed-gym', today: TODAY })).toMatchObject({
        ok: false,
        reason: why,
      });
    });
  it('refuses a swap whose other half was done on the first workout’s own day', () => {
    useDocs();
    run(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: TODAY, swap: true }));
    commit({ cfg: cfg(), days: { [WED]: { ...readDay(WED), gym: { choice: 'upper', done: true } } } });
    expect(unmove(plan(), dayOf, { day: WED, id: 'wed-gym', today: TODAY })).toMatchObject({
      ok: false,
      reason: 'done',
    });
    expect(unmove(plan(), dayOf, { day: FRI, id: 'fri-gym', today: TODAY })).toMatchObject({
      ok: false,
      reason: 'done',
    });
  });
  it('refuses a workout that was never moved, and a day now holding another workout', () => {
    useDocs();
    expect(unmove(plan(), dayOf, { day: WED, id: 'wed-gym', today: TODAY })).toMatchObject({
      ok: false,
      reason: 'not-moved',
    });
    expect(unmove(plan(), dayOf, { day: 'x', id: 'wed-gym', today: TODAY })).toMatchObject({
      ok: false,
      reason: 'bad-date',
    });
    run(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY }));
    run(moveWorkout(plan(), dayOf, { from: FRI, id: 'fri-gym', to: WED, mode: 'week', today: TODAY }));
    expect(unmove(plan(), dayOf, { day: WED, id: 'wed-gym', today: TODAY })).toMatchObject({
      ok: false,
      reason: 'has-workout',
    });
  });
  it('a workout moved onto a rest day: putting it back makes that a rest day again, with its own workout', () => {
    useDocs({ [WED]: { gym: { choice: 'none' } } });
    const before = snap();
    run(moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: WED, mode: 'week', today: MON }));
    expect(skipNote(readDay(WED), 'wed-gym')).toEqual({ text: '', undo: false, show: false });
    expect(unmove(plan(), dayOf, { day: WED, id: 'wed-gym', today: MON })).toMatchObject({ ok: false, reason: 'plan' });
    run(unmove(plan(), dayOf, { day: MON, id: 'g', today: MON }));
    expect(snap()).toBe(before);
  });
  it('a new workout deferred to next week is marked as the plan’s, says "Starts next week", and has no Undo', () => {
    useDocs();
    run(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TODAY }));
    const gym: Block = { id: 'thu-new', s: '18:00', e: '19:00', label: 'Upper', kind: 'gym' };
    const r = setWeekday(plan(), 4, [...(cfg().schedule[4] ?? []), gym], { today: TODAY, dayOf, newId: ids() });
    if (!r.ok) throw new Error(r.problem);
    expect(r.window.deferred).toEqual([THU]);
    expect(r.days[THU]?.skip).toEqual({ 'thu-new': { to: '', plan: 'next' } });
    commit(r);
    expect(skipNote(readDay(THU), 'thu-new')).toEqual({ text: 'Starts next week', undo: false, show: true });
    expect(unmove(plan(), dayOf, { day: THU, id: 'thu-new', today: TODAY })).toMatchObject({
      ok: false,
      reason: 'plan',
    });
    expect(gymsOn(THU)).toHaveLength(1);
    // A skip the person made still offers Undo.
    expect(skipNote({ skip: { x: { to: '' } } }, 'x')).toEqual({ text: 'Skipped', undo: true, show: true });
    expect(skipNote({}, 'x')).toBeNull();
  });
});

describe('round 5: putting a move back once days have passed (r5a #4, #5, #6)', () => {
  const run = (r: ReturnType<typeof moveWorkout>) => {
    if (!r.ok) throw new Error(r.problem);
    commit(r);
  };
  it('refuses once the workout’s own day has passed, and its row offers no Undo', () => {
    useDocs();
    run(moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: THU, mode: 'week', today: MON }));
    // On the Monday itself it can still go back.
    expect(unmove(plan(), dayOf, { day: MON, id: 'g', today: MON })).toMatchObject({ ok: true });
    expect(skipNote(readDay(MON), 'g', { d: MON, today: MON })).toMatchObject({ undo: true });
    // Viewed on Wednesday: Monday has gone, so it stays on Thursday.
    expect(unmove(plan(), dayOf, { day: MON, id: 'g', today: WED })).toMatchObject({
      ok: false,
      reason: 'past',
      problem: 'Monday has passed, so it stays on Thursday.',
    });
    expect(skipNote(readDay(MON), 'g', { d: MON, today: WED })).toEqual({
      text: 'Moved to Thursday',
      undo: false,
      show: true,
    });
    // Skipped on a day gone: no Undo either; "Skipped", not "Skipped today".
    expect(skipNote({ skip: { x: { to: '' } } }, 'x', { d: MON, today: WED })).toEqual({
      text: 'Skipped',
      undo: false,
      show: true,
    });
  });
  it('a swap whose other workout’s own day has passed is refused too, naming that workout', () => {
    useDocs();
    run(moveWorkout(plan(), dayOf, { from: WED, id: 'wed-gym', to: MON, mode: 'week', today: MON, swap: true }));
    // Monday's own workout went to Wednesday; on Tuesday, putting Wednesday's back would put Monday's on a day gone.
    expect(unmove(plan(), dayOf, { day: WED, id: 'wed-gym', today: TUE })).toMatchObject({
      ok: false,
      reason: 'past',
      problem: 'Monday has passed, so Gym session stays on Wednesday.',
    });
  });
  it('a swap whose other half was started where it went: the refusal names that workout', () => {
    useDocs({}, (c) => {
      const wed = (c.schedule[3] ?? []).find((b) => b.kind === 'gym');
      if (wed) wed.label = 'Lower A';
    });
    run(moveWorkout(plan(), dayOf, { from: MON, id: 'g', to: WED, mode: 'week', today: MON, swap: true }));
    commit({
      cfg: cfg(),
      days: { [MON]: { ...readDay(MON), gym: { choice: 'upper', sets: { x: [{ r: 5, w: 20 }] } } } },
    });
    expect(unmove(plan(), dayOf, { day: MON, id: 'g', today: MON })).toMatchObject({
      ok: false,
      reason: 'started',
      problem: "You've already started Lower A, so it stays on Monday.",
    });
  });
});

describe('round 6', () => {
  const run = (r: ReturnType<typeof moveWorkout> | ReturnType<typeof setWeekday>) => {
    if (!r.ok) throw new Error(r.problem);
    commit(r);
  };
  it('a weekday change never takes a copy off a day already gone (r6 #1)', () => {
    useDocs();
    // On Thursday, Saturday's workout is moved to Thursday (done there or not, Thursday is then past).
    run(moveWorkout(plan(), dayOf, { from: SAT, id: 'sat-gym', to: THU, mode: 'week', today: THU }));
    const thu = JSON.stringify([readDay(THU), dayCounts(THU)]);
    // On Friday, Saturdays lose their workout.
    run(
      setWeekday(
        plan(),
        6,
        (cfg().schedule[6] ?? []).filter((b) => b.kind !== 'gym'),
        { today: FRI, dayOf, newId: ids() },
      ),
    );
    expect(JSON.stringify([readDay(THU), dayCounts(THU)])).toBe(thu);
  });
  it('a copy that now sits more than six days back can’t be moved again (r6 #4)', () => {
    useDocs();
    // On Tuesday, Sunday's workout comes forward to Tuesday.
    run(moveWorkout(plan(), dayOf, { from: SUN, id: 'sun-gym', to: TUE, mode: 'week', today: TUE }));
    // The next Wednesday its own day (Sunday) is in reach, but the copy is on a Tuesday eight days back.
    const nWed = addD(MON, 9);
    expect(moveWorkout(plan(), dayOf, { from: SUN, id: 'sun-gym', to: nWed, mode: 'week', today: nWed })).toMatchObject(
      {
        ok: false,
        reason: 'other-week',
      },
    );
  });
  it('a row offers Undo exactly when unmove would put it back (r6 #5)', () => {
    useDocs({}, (c) => {
      c.schedule[2] = [{ id: 'g2', s: '18:00', e: '19:00', label: 'Lower A', kind: 'gym' }];
    });
    // Monday: Tuesday's workout swapped onto Monday, Monday's going to Tuesday.
    run(
      moveWorkout(
        plan(),
        dayOf,
        { from: TUE, id: 'g2', to: MON, mode: 'week', today: MON, swap: true },
        { newId: ids() },
      ),
    );
    for (const today of [MON, TUE])
      for (const [d, id] of [
        [TUE, 'g2'],
        [MON, 'g'],
      ] as const) {
        const note = skipNote(readDay(d), id, { d, today, cfg: plan(), dayOf }),
          u = unmove(plan(), dayOf, { day: d, id, today });
        expect(!!note?.undo, `${d} ${id} on ${today}`).toBe(u.ok);
      }
    // On Tuesday, Monday has passed: putting Tuesday's back would put Monday's on a day gone.
    expect(skipNote(readDay(TUE), 'g2', { d: TUE, today: TUE, cfg: plan(), dayOf })?.undo).toBe(false);
  });
});
