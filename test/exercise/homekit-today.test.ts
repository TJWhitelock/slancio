// "Home workout today" from the kit (home-kit plan, 20 Dec, section 10; owner's answer 10; mockup 6, Q10): the day keeps
// the kit it was done with; each gym lift becomes what the kit allows, with the home version's own reps and rest; two
// lifts on one home exercise are done once; a day from before the kit keeps its dumbbell versions; the gym lifts'
// go-up counts are untouched. Made-up data only.
import { describe, expect, it } from 'vitest';
import { asDone, plannedId } from '../../src/shared/model/swaps.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import type { Exercise } from '../../src/shared/model/types.ts';
import { EXERCISES } from '../../src/shared/model/library.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { exFor } from '../../src/app/lib/plan.ts';
import { useDocs } from '../fixtures.ts';
import * as gymCh from '../../src/app/lib/changes/gym.ts';
import * as A from '../../src/app/lib/actions.ts';
import { setUi } from '../../src/app/lib/ui.ts';

const ex = (id: string, n: string, p: Partial<Exercise> = {}): Exercise => ({
  id,
  n,
  sets: 3,
  lo: 6,
  hi: 10,
  w: 60,
  step: 2.5,
  ...p,
});
const GYM = [
  ex('squat', 'Back squat'),
  ex('bench', 'Bench press'),
  ex('seatedrow', 'Seated cable row'),
  ex('latpull', 'Lat pulldown'),
];

describe('Home workout today', () => {
  it('from the kit: what it allows, with the home version’s own reps and rest', () => {
    const out = asDone(GYM, { home: true, homeKit: [] }, { level: 'some', aim: 'general' });
    expect(out.map((e) => e.id)).toEqual(['bwlunge', 'pushup', 'towelrow']);
    const p = out.find((e) => e.id === 'pushup');
    expect([p?.sets, p?.lo, p?.hi, p?.rest, p?.w]).toEqual([3, 8, 20, 120, null]);
    // The row and the pull-down land on one home exercise: done once.
    expect(out.filter((e) => e.id === 'towelrow')).toHaveLength(1);
  });
  it('a day from before the kit keeps its dumbbell versions', () => {
    expect(asDone(GYM, { home: true }).map((e) => e.id)).toEqual(['gobletsquat', 'dbbench', 'dbrow', 'csrow']);
  });
  it('the planned lift behind each one shown', () => {
    const g = { home: true as const, homeKit: [] };
    expect(plannedId(g, 'pushup', GYM, { level: 'some' })).toBe('bench');
    expect(plannedId(g, 'towelrow', GYM, { level: 'some' })).toBe('seatedrow');
  });
  it('the day keeps the kit, cleaned', () => {
    const d = cleanDay({ gym: { choice: 'fba', home: true, homeKit: ['bar', 'x', 'bar'] } } as never);
    expect(d.gym?.homeKit).toEqual(['bar']);
    expect(cleanDay({ gym: { choice: 'fba', homeKit: ['bar'] } } as never).gym?.homeKit).toBeUndefined();
  });
});

describe('Home workout today under question 3 or 4 Yes', () => {
  // The review's case: strength, Some, nothing at home.
  const MORE = [...GYM, ex('legcurl', 'Lying leg curl'), ex('facepull', 'Face pull'), ex('lunge', 'Walking lunge')];
  const low = (xs: Exercise[]) => xs.filter((e) => e.lo < 8 || e.u === 'sec' || EXERCISES[e.id]?.sec).map((e) => e.id);
  it('sets of 8 reps or more, and no timed hold', () => {
    const g = { home: true as const, homeKit: [] };
    expect(low(asDone(MORE, g, { level: 'some', aim: 'strength' })).length).toBeGreaterThan(0);
    const out = asDone(MORE, g, { level: 'some', aim: 'strength', lift8: true });
    expect(low(out)).toEqual([]);
    expect(out.map((e) => e.id)).not.toContain('towelrow');
    expect(asDone(GYM, { home: true, homeKit: ['bar'] }, { level: 'new', lift8: true }).map((e) => e.id)).toContain(
      'negpull',
    );
  });
  it('the app tells it so, from the answers', () => {
    const d = '2026-12-21';
    useDocs({}, (c) => {
      c.settings.health = { v: 1, cond: true };
      c.trainer = { days: 3, level: 'some', aim: 'strength', place: 'gym' };
    });
    expect(exCh.chooseSplit({ id: 'fb3', aim: 'strength', level: 'some' }, d).ok).toBe(true);
    const key = Object.keys(cfg().workouts)[0] ?? '';
    useDocs({ [d]: { gym: { choice: key } } as never }, (c) => {
      Object.assign(c, structuredClone(cfg()));
    });
    setUi({ date: d });
    expect(A.homeToday(true, [])).toBe(true);
    expect(exFor(key, d).length).toBeGreaterThan(0);
    expect(low(exFor(key, d))).toEqual([]);
  });
});

describe('a day done at home keeps what it was picked for', () => {
  it('changing the level, the aim or the health answers later leaves the day as it was', () => {
    const d = '2026-12-21';
    useDocs({}, (c) => {
      c.trainer = { days: 3, level: 'some', aim: 'strength', place: 'gym' };
    });
    expect(exCh.chooseSplit({ id: 'fb3', aim: 'strength', level: 'some' }, d).ok).toBe(true);
    const key = Object.keys(cfg().workouts)[0] ?? '';
    useDocs({ [d]: { gym: { choice: key } } as never }, (c) => {
      Object.assign(c, structuredClone(cfg()));
    });
    expect(gymCh.homeToday(d, true, [])).toBe(true);
    const before = exFor(key, d).map((e) => `${e.id} ${e.sets}x${e.lo}-${e.hi}`);
    expect(before.some((x) => / \dx6-/.test(x))).toBe(true);
    cfg().trainer = { days: 3, level: 'new', aim: 'general', place: 'gym' };
    cfg().settings.health = { v: 1, cond: true };
    expect(exFor(key, d).map((e) => `${e.id} ${e.sets}x${e.lo}-${e.hi}`)).toEqual(before);
  });
  it('a day picked before any trainer answers stays as it was when they are given later', () => {
    const d = '2026-12-21';
    useDocs({}, () => {});
    expect(exCh.chooseSplit({ id: 'fb3', aim: 'strength', level: 'some' }, d).ok).toBe(true);
    const key = Object.keys(cfg().workouts)[0] ?? '';
    useDocs({ [d]: { gym: { choice: key } } as never }, (c) => {
      Object.assign(c, structuredClone(cfg()));
      delete (c as { trainer?: unknown }).trainer;
    });
    expect(gymCh.homeToday(d, true, [])).toBe(true);
    const before = exFor(key, d).map((e) => `${e.id} ${e.sets}x${e.lo}-${e.hi}`);
    cfg().trainer = { days: 3, level: 'experienced', aim: 'strength', place: 'gym' };
    expect(exFor(key, d).map((e) => `${e.id} ${e.sets}x${e.lo}-${e.hi}`)).toEqual(before);
  });
  it('kept with the day, cleaned', () => {
    const g = (homeAs: unknown) =>
      cleanDay({ gym: { choice: 'fba', home: true, homeKit: [], homeAs } } as never).gym?.homeAs;
    expect(g({ level: 'some', aim: 'strength', lift8: true })).toEqual({ level: 'some', aim: 'strength', lift8: true });
    expect(g({ level: 'x', aim: 'strength', lift8: 'yes', more: 1 })).toEqual({ aim: 'strength' });
    expect(g('some')).toBeUndefined();
    // Picked with no level, aim or answer (no trainer answers yet): kept as such, so later answers don't reach it.
    expect(g({})).toEqual({});
    expect(cleanDay({ gym: { choice: 'fba', homeAs: { level: 'some' } } } as never).gym?.homeAs).toBeUndefined();
  });
});
