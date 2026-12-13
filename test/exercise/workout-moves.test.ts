// Round 3 review of the workout moves: each probe from the review (/tmp/rvI3) as a test, and the three deliberate breaks
// the review found no test for. Made-up data only.
import { describe, expect, it } from 'vitest';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { blockMinutes } from '../../src/app/lib/plan.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { applyPatch, type Done, patchDays, stateKey } from '../../src/app/lib/planchange.ts';
import { versionOn } from '../../src/app/lib/history.ts';
import {
  addWorkoutDay,
  moveChoices,
  moveWorkout,
  type MoveWorkout,
  setWeekday,
  settled,
} from '../../src/app/lib/weekplan.ts';
import { MON, useDocs } from '../fixtures.ts';

const TUE = addD(MON, 1),
  WED = addD(MON, 2),
  THU = addD(MON, 3),
  FRI = addD(MON, 4),
  SAT = addD(MON, 5);
const dayOf = (d: string): Day => structuredClone(readDay(d));
function commit(r: { cfg: Cfg; days: Record<string, Day | null> }): void {
  const docs = allDocs();
  docs.cfg = { t: 1, data: structuredClone(r.cfg) };
  for (const [d, v] of Object.entries(r.days)) {
    const m = (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} });
    if (v) m.data[d] = structuredClone(v);
    else delete m.data[d];
  }
}
let n = 0;
const nid = (): string => `p${++n}`;
/** Moves and stores; returns the change and its Undo key. */
function mv(o: MoveWorkout): { r: Done; key: string } {
  const r = moveWorkout(structuredClone(cfg()), dayOf, o, { newId: nid });
  if (!r.ok) throw new Error(`${r.reason}: ${r.problem}`);
  commit(r);
  return { r, key: stateKey(cfg(), readDay, r.undo) };
}
/** Undo, as the app would: only if nothing it would put back has changed since. */
function tryUndo(r: Done, key: string): boolean {
  if (stateKey(cfg(), readDay, r.undo) !== key) return false;
  commit({ cfg: applyPatch(cfg(), r.undo), days: patchDays(r.undo) });
  return true;
}
/** The workouts on a day as Today would list them: the plan's gym block unless skipped, and gym extras. */
function workouts(d: string): string[] {
  const rec = readDay(d),
    out: string[] = [];
  for (const b of versionOn(cfg(), d).schedule[dow(d)] ?? [])
    if (b.kind === 'gym' && !rec.skip?.[b.id]) out.push(`T:${b.id}`);
  for (const x of rec.extra ?? []) if (x.kind === 'gym') out.push(`X:${x.src ?? x.label}`);
  return out;
}
const week = (ws: string): string[][] => Array.from({ length: 7 }, (_, i) => workouts(addD(ws, i)));
const every = (o: Omit<MoveWorkout, 'mode'>) => {
  const r = moveWorkout(structuredClone(cfg()), dayOf, { ...o, mode: 'every' }, { newId: nid });
  if (!r.ok || r.kind !== 'every') throw new Error(r.ok ? r.kind : r.problem);
  commit(r);
  return r;
};

describe('round 3: moving a copy back home (r3 #1, #4)', () => {
  it('back to its own day after a swap: refused while the other workout is there, swapped back when asked (P1)', () => {
    useDocs();
    mv({ from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: MON, swap: true });
    const copy = readDay(FRI).extra?.find((x) => x.src === 'wed-gym')?.id ?? '';
    expect(
      moveWorkout(cfg(), dayOf, { from: FRI, id: copy, to: WED, mode: 'week', today: MON }, { newId: nid }),
    ).toMatchObject({ ok: false, reason: 'has-workout', clash: { swappable: true } });
    mv({ from: FRI, id: copy, to: WED, mode: 'week', today: MON, swap: true });
    expect(week(MON)).toEqual([['T:g'], [], ['T:wed-gym'], [], ['T:fri-gym'], ['T:sat-gym'], ['T:sun-gym']]);
  });
  it('back to its own day when another workout has moved there: refused (P1b)', () => {
    useDocs();
    mv({ from: WED, id: 'wed-gym', to: THU, mode: 'week', today: MON });
    mv({ from: FRI, id: 'fri-gym', to: WED, mode: 'week', today: MON });
    const copy = readDay(THU).extra?.[0]?.id ?? '';
    expect(moveWorkout(cfg(), dayOf, { from: THU, id: copy, to: WED, mode: 'week', today: MON })).toMatchObject({
      ok: false,
      reason: 'has-workout',
    });
  });
  it('taking a weekday’s workout off clears this week’s copy of it, so nothing is left over (P1c)', () => {
    useDocs();
    mv({ from: WED, id: 'wed-gym', to: THU, mode: 'week', today: MON });
    const s = setWeekday(
      structuredClone(cfg()),
      3,
      (cfg().schedule[3] ?? []).filter((b) => b.kind !== 'gym'),
      { today: MON, dayOf, newId: nid },
    );
    if (!s.ok) throw new Error(s.problem);
    commit(s);
    expect([workouts(WED), workouts(THU)]).toEqual([[], []]);
  });
  it('a copy whose own day no longer plans it just moves, as a one-off (r3 #4)', () => {
    useDocs({
      [THU]: {
        extra: [
          { id: 'c1', label: 'Gym session', kind: 'gym', mins: 60, s: '18:00', e: '19:00', from: TUE, src: 'gone' },
        ],
      },
    });
    const r = moveWorkout(cfg(), dayOf, { from: THU, id: 'c1', to: TUE, mode: 'week', today: MON });
    if (!r.ok || r.kind === 'every') throw new Error('refused');
    expect(r.kind).toBe('moved');
    expect(r.days[TUE]?.extra?.[0]).not.toHaveProperty('src');
  });
  it('a swap never lands the other workout on a day that already has one (P9)', () => {
    useDocs();
    mv({ from: WED, id: 'wed-gym', to: THU, mode: 'week', today: MON });
    mv({ from: FRI, id: 'fri-gym', to: WED, mode: 'week', today: MON });
    // Wednesday's own workout is on Thursday now, so it moves from there; Saturday's swaps onto Thursday.
    mv({ from: WED, id: 'wed-gym', to: SAT, mode: 'week', today: MON, swap: true });
    for (const d of week(MON)) expect(d.length).toBeLessThanOrEqual(1);
    expect(workouts(THU)).toEqual(['X:sat-gym']);
  });
});

describe('round 3: a day that already holds two workouts (data the app could make before)', () => {
  it('a swap never sends the other workout to a day still holding another (P9)', () => {
    // Wednesday has its weekly block and a gym item added for the day ("Add something to today").
    useDocs({ [WED]: { extra: [{ id: 'swim', label: 'Swim', kind: 'gym', mins: 30, s: '07:00', e: '07:30' }] } });
    expect(
      moveWorkout(cfg(), dayOf, { from: WED, id: 'wed-gym', to: FRI, mode: 'week', today: MON, swap: true }),
    ).toMatchObject({ ok: false, reason: 'has-workout', clash: { swappable: false } });
  });
});

describe('round 3: every week (r3 #2, #3, #8)', () => {
  it('refuses a weekday that already has a workout this week (P3)', () => {
    useDocs();
    mv({ from: SAT, id: 'sat-gym', to: THU, mode: 'week', today: MON });
    expect(moveWorkout(cfg(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'every', today: MON })).toMatchObject({
      ok: false,
      reason: 'has-workout',
      problem: 'Thursday already has a workout this week.',
    });
  });
  it('a swap reports the other workout’s week, and the week shows each once (P2, P2b)', () => {
    useDocs({ [WED]: { gym: { choice: 'upper', done: true } } });
    const r = every({ from: WED, id: 'wed-gym', to: FRI, today: THU, swap: true });
    expect(r.thisWeek).toMatchObject({ date: FRI, lost: false, doubled: true, otherLost: true });
    // Wednesday (gone) keeps its plan and its done workout; Friday has Wednesday's from today.
    expect([workouts(WED), workouts(FRI)]).toEqual([['T:wed-gym'], ['T:wed-gym']]);
    useDocs();
    const b = every({ from: WED, id: 'wed-gym', to: FRI, today: THU, swap: true });
    expect(b.thisWeek).toMatchObject({ lost: false, doubled: false, otherLost: true });
  });
  it('a swap clears the other workout’s one-off copy, so it isn’t doubled (P2c)', () => {
    useDocs();
    mv({ from: FRI, id: 'fri-gym', to: THU, mode: 'week', today: MON });
    every({ from: WED, id: 'wed-gym', to: FRI, today: MON, swap: true });
    expect(week(MON)).toEqual([['T:g'], [], ['T:fri-gym'], [], ['T:wed-gym'], ['T:sat-gym'], ['T:sun-gym']]);
  });
  it('isn’t "doubled" when this week’s was set aside for a rest day (P5, r3 #8)', () => {
    useDocs({ [WED]: { gym: { choice: 'none' } } });
    mv({ from: FRI, id: 'fri-gym', to: WED, mode: 'week', today: MON });
    commit({ cfg: cfg(), days: { [WED]: { ...readDay(WED), gym: { choice: 'upper', done: true } } } });
    const r = every({ from: WED, id: 'wed-gym', to: THU, today: THU });
    expect(r.thisWeek.doubled).toBe(false);
  });
  it('keeps a workout started today as a one-off, not marked done', () => {
    useDocs({ [WED]: { gym: { choice: 'upper', sets: { latpull: [{ w: 20, r: 8 }] } } } });
    const r = every({ from: WED, id: 'wed-gym', to: THU, today: WED });
    expect(r.window.kept).toEqual([WED]);
    expect(readDay(WED).extra?.[0]).not.toHaveProperty('done');
  });
  it('keeps a workout done today when its weekday changes, as a one-off', () => {
    useDocs({ [WED]: { gym: { choice: 'upper', done: true } } });
    const r = every({ from: WED, id: 'wed-gym', to: THU, today: WED });
    expect(r.window.kept).toEqual([WED]);
    expect(workouts(WED)).toEqual(['X:Gym session']);
    expect(readDay(WED).extra?.[0]).toMatchObject({ done: true });
  });
});

describe('round 3: times, settled days and Undo (r3 #5, #6, #7)', () => {
  it('a day with a workout started and nothing planned takes no other (P4, r3 #7)', () => {
    useDocs({ [TUE]: { gym: { choice: 'upper', sets: { latpull: [{ w: 20, r: 8 }] } } } });
    expect(moveWorkout(cfg(), dayOf, { from: WED, id: 'wed-gym', to: TUE, mode: 'week', today: TUE })).toMatchObject({
      ok: false,
      reason: 'has-workout',
    });
  });
  it('every week past midnight keeps its length; a copy with new times takes their length (P6, r3 #6)', () => {
    useDocs();
    every({ from: WED, id: 'wed-gym', to: THU, today: MON, at: { s: '23:30', e: '00:30' } });
    const b = cfg().schedule[4]?.find((x) => x.kind === 'gym');
    expect(b && blockMinutes(b)).toBe(60);
    useDocs();
    mv({ from: WED, id: 'wed-gym', to: THU, mode: 'week', today: MON, at: { s: '23:30', e: '01:00' } });
    expect(readDay(THU).extra?.[0]).toMatchObject({ mins: 90 });
  });
  it('Undo of an every-week move is refused once the new day has changed (P8, r3 #5)', () => {
    useDocs();
    const a = every({ from: WED, id: 'wed-gym', to: THU, today: MON });
    const key = stateKey(cfg(), readDay, a.undo);
    mv({ from: THU, id: 'wed-gym', to: SAT, mode: 'week', today: MON, swap: true });
    expect(tryUndo(a, key)).toBe(false);
    for (const d of week(MON)) expect(d.length).toBeLessThanOrEqual(1);
  });
  it('Undo of an added day is refused once its workout has been moved (P8b, r3 #5)', () => {
    useDocs();
    const r = addWorkoutDay(structuredClone(cfg()), { weekday: 2, s: '18:00' }, { today: MON, dayOf, newId: nid });
    if (!r.ok) throw new Error(r.problem);
    commit(r);
    const key = stateKey(cfg(), readDay, r.undo);
    mv({ from: TUE, id: r.block.id, to: THU, mode: 'week', today: MON });
    expect(tryUndo(r, key)).toBe(false);
  });
});

describe('round 3: the three breaks no test caught (r3 #9)', () => {
  it('the Undo guard sees the plan’s weekdays, pick rows, meal lists and targets', () => {
    useDocs();
    const c = cfg(),
      undo = { schedule: { 3: [] }, picks: { 3: {} }, meals: { lunch: [] }, lifts: 3 };
    const key = stateKey(c, readDay, undo);
    const changed: Cfg[] = [
      { ...c, schedule: { ...c.schedule, 3: [] } },
      { ...c, picks: { ...c.picks, 3: { lunch: 'l3' } } },
      { ...c, meals: { ...c.meals, lunch: [] } },
      { ...c, settings: { ...c.settings, lifts: 5 } },
    ];
    for (const x of changed) expect(stateKey(x, readDay, undo)).not.toBe(key);
  });
  it('a set with no reps logged doesn’t make a workout started', () => {
    expect(settled({ gym: { choice: 'upper', sets: { latpull: [{ w: 20, r: 0 }] } } })).toBeNull();
    useDocs({ [WED]: { gym: { choice: 'upper', sets: { latpull: [{ w: 20, r: 0 }] } } } });
    expect(moveWorkout(cfg(), dayOf, { from: WED, id: 'wed-gym', to: THU, mode: 'week', today: TUE }).ok).toBe(true);
  });
  it('a day whose own workout has moved away can take another', () => {
    useDocs();
    mv({ from: WED, id: 'wed-gym', to: THU, mode: 'week', today: MON });
    expect(moveWorkout(cfg(), dayOf, { from: FRI, id: 'fri-gym', to: WED, mode: 'week', today: MON }).ok).toBe(true);
  });
});

describe('round 3: across the clock changes (zz3-dst)', () => {
  for (const [name, sun] of [
    ['spring', '2027-03-28'],
    ['autumn', '2026-10-25'],
  ] as const)
    it(`a missed Sunday done on Tuesday, then kept as Thursday's every week (${name})`, () => {
      useDocs();
      const nmon = addD(sun, 1),
        ntue = addD(sun, 2);
      expect(moveChoices(cfg(), dayOf, sun, 'sun-gym', nmon).map((c) => c.date)).toEqual(
        Array.from({ length: 7 }, (_, i) => addD(nmon, i)),
      );
      const a = mv({ from: sun, id: 'sun-gym', to: ntue, mode: 'week', today: nmon });
      expect(a.r).toMatchObject({ crossesWeek: true });
      const copy = readDay(ntue).extra?.[0]?.id ?? '';
      const e = moveWorkout(cfg(), dayOf, { from: ntue, id: copy, to: addD(sun, 4), mode: 'every', today: nmon });
      expect(e.ok).toBe(true);
      useDocs();
      const s = mv({ from: addD(sun, -1), id: 'sat-gym', to: nmon, mode: 'week', today: addD(sun, -1), swap: true });
      expect(tryUndo(s.r, s.key)).toBe(true);
    });
});
