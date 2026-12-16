// Phase L4, "Your own" split (owner's decision, 9 Dec): start from a prebuilt split, then add, remove and reorder
// exercises and days (drag and drop, or move up and down for the keyboard and screen readers), library exercises only.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  OWN_MAX_DAYS,
  OWN_MAX_ITEMS,
  type OwnChange,
  type OwnSplit,
  addDay,
  addExercise,
  check,
  cleanOwn,
  fromSplit,
  library,
  libraryExercise,
  moveDay,
  moveDayDown,
  moveDayUp,
  moveExercise,
  moveExerciseDown,
  moveExerciseTo,
  moveExerciseUp,
  notes,
  removeDay,
  removeExercise,
  setDay,
  setNumbers,
  toWorkouts,
} from '../../src/shared/model/ownsplit.ts';
import { EXERCISES, GYM_ONLY } from '../../src/shared/model/programmes.ts';
import { SPLIT_KEYS, buildSplit } from '../../src/shared/model/splits.ts';

const own = (): OwnSplit => fromSplit('ul4');
const ids = (o: OwnSplit, day: string): string[] => o.days.find((d) => d.key === day)?.items.map((e) => e.id) ?? [];
const okOwn = (r: OwnChange): OwnSplit => {
  if (!r.ok) throw new Error(r.problem);
  return r.own;
};

describe('starting from a prebuilt split', () => {
  it('copies its days and exercises, with keys own1, own2…', () => {
    for (const k of SPLIT_KEYS) {
      const o = fromSplit(k),
        b = buildSplit(k);
      expect(o.base).toBe(k);
      expect(o.days.map((d) => d.key)).toEqual(b?.order.map((_, i) => `own${i + 1}`));
      expect(o.days.map((d) => d.items)).toEqual(b?.order.map((x) => b.workouts[x]?.items));
    }
  });
  it('at home, from the home versions', () => {
    const o = fromSplit('fb3', { place: 'home' });
    expect(o.place).toBe('home');
    for (const d of o.days) for (const e of d.items) expect(GYM_ONLY).not.toContain(e.id);
  });
});

describe('exercises', () => {
  it('adds a library exercise at the end or at a position, with its usual prescription', () => {
    const a = okOwn(addExercise(own(), 'own1', 'hammer'));
    expect(ids(a, 'own1').at(-1)).toBe('hammer');
    expect(a.days[0]?.items.at(-1)).toMatchObject({ n: EXERCISES.hammer?.n, sets: 2, lo: 10, hi: 15, rest: 90 });
    const b = okOwn(addExercise(own(), 'own1', 'hipthrust', 0));
    expect(ids(b, 'own1')[0]).toBe('hipthrust');
    expect(b.days[0]?.items[0]).toMatchObject({ sets: 3, lo: 8, hi: 12, rest: 120 });
    expect(libraryExercise('plank')).toMatchObject({ u: 'sec', lo: 30, hi: 45 });
  });
  it('refuses an exercise not in the library, one already in the day, a gym one at home, and a 13th', () => {
    expect(addExercise(own(), 'own1', 'mystery')).toMatchObject({ ok: false, reason: 'not-in-library' });
    expect(addExercise(own(), 'own1', 'bench')).toMatchObject({ ok: false, reason: 'already-there' });
    expect(addExercise(fromSplit('fb2', { place: 'home' }), 'own1', 'legpress')).toMatchObject({
      ok: false,
      reason: 'not-in-library',
    });
    let o = own();
    for (const id of Object.keys(EXERCISES)) {
      const r = addExercise(o, 'own1', id);
      if (r.ok) o = r.own;
    }
    expect(o.days[0]?.items).toHaveLength(OWN_MAX_ITEMS);
    expect(addExercise(o, 'own1', 'latraise')).toMatchObject({ ok: false });
    expect(addExercise(own(), 'own9', 'curl')).toMatchObject({ ok: false, reason: 'no-day' });
    expect(addExercise(own(), 'own1', 'facepull', 99)).toMatchObject({ ok: false, reason: 'bad-position' });
  });
  it('removes one, leaving an empty day possible while editing; check() says so before saving', () => {
    let o = own();
    while ((o.days[1]?.items.length ?? 0) > 0) o = okOwn(removeExercise(o, 'own2', 0));
    expect(o.days[1]?.items).toEqual([]);
    expect(check(o)).toBe('Lower A has no exercises yet.');
    expect(check(own())).toBeNull();
    expect(removeExercise(own(), 'own1', 40)).toMatchObject({ ok: false, reason: 'no-exercise' });
  });
  it('moves within a day: up, down, and to a position (drag and drop)', () => {
    const start = ids(own(), 'own1');
    expect(ids(okOwn(moveExerciseUp(own(), 'own1', 1)), 'own1')).toEqual([start[1], start[0], ...start.slice(2)]);
    expect(ids(okOwn(moveExerciseDown(own(), 'own1', 0)), 'own1')).toEqual([start[1], start[0], ...start.slice(2)]);
    expect(ids(okOwn(moveExercise(own(), 'own1', 0, 3)), 'own1')).toEqual([
      ...start.slice(1, 4),
      start[0],
      ...start.slice(4),
    ]);
    expect(moveExerciseUp(own(), 'own1', 0)).toMatchObject({ ok: false, reason: 'bad-position' });
    expect(moveExerciseDown(own(), 'own1', start.length - 1)).toMatchObject({ ok: false, reason: 'bad-position' });
  });
  it('moves an exercise out of one day and into another', () => {
    const o = okOwn(moveExerciseTo(own(), 'own1', 0, 'own2', 1));
    expect(ids(o, 'own1')).not.toContain('bench');
    expect(ids(o, 'own2')[1]).toBe('bench');
    // Into a day that has it already: refused.
    const twice = okOwn(addExercise(own(), 'own2', 'bench'));
    expect(moveExerciseTo(twice, 'own1', 0, 'own2', 0)).toMatchObject({ ok: false, reason: 'already-there' });
  });
  it('changes sets, reps and rest within limits', () => {
    expect(okOwn(setNumbers(own(), 'own1', 0, { sets: 4, lo: 4, hi: 6, rest: 180 })).days[0]?.items[0]).toMatchObject({
      sets: 4,
      lo: 4,
      hi: 6,
      rest: 180,
    });
    for (const bad of [{ sets: 0 }, { sets: 7 }, { lo: 12, hi: 8 }, { rest: 5 }, { lo: 1.5 }, { hi: 99 }])
      expect(setNumbers(own(), 'own1', 0, bad)).toMatchObject({ ok: false, reason: 'bad-numbers' });
  });
});

describe('days', () => {
  it('adds, renames, removes and reorders days; a new day never reuses a removed key', () => {
    let o = okOwn(addDay(own(), 'Arms'));
    expect(o.days.map((d) => d.key)).toEqual(['own1', 'own2', 'own3', 'own4', 'own5']);
    o = okOwn(removeDay(o, 'own5'));
    o = okOwn(removeDay(o, 'own4'));
    o = okOwn(addDay(o, 'Arms', 0));
    expect(o.days[0]).toMatchObject({ key: 'own4', name: 'Arms', items: [] });
    o = okOwn(setDay(o, 'own4', { name: '  Arms and core ', lower: true }));
    expect(o.days[0]).toMatchObject({ name: 'Arms and core', lower: true });
    expect(okOwn(moveDayDown(o, 'own4')).days.map((d) => d.key)).toEqual(['own1', 'own4', 'own2', 'own3']);
    expect(okOwn(moveDayUp(o, 'own2')).days.map((d) => d.key)).toEqual(['own4', 'own2', 'own1', 'own3']);
    expect(okOwn(moveDay(o, 'own4', 3)).days.map((d) => d.key)).toEqual(['own1', 'own2', 'own3', 'own4']);
  });
  it('refuses a seventh day, removing the last day, a blank name and a bad position', () => {
    let o = fromSplit('ppl6');
    expect(o.days).toHaveLength(OWN_MAX_DAYS);
    expect(addDay(o)).toMatchObject({ ok: false, reason: 'too-many-days' });
    o = fromSplit('fb2');
    o = okOwn(removeDay(o, 'own1'));
    expect(removeDay(o, 'own2')).toMatchObject({ ok: false, reason: 'last-day' });
    expect(addDay(own(), '   ')).toMatchObject({ ok: false, reason: 'bad-name' });
    expect(moveDayUp(own(), 'own1')).toMatchObject({ ok: false, reason: 'bad-position' });
  });
});

describe('using and storing it', () => {
  it('becomes the plan’s workouts, a workout per day, in order', () => {
    const w = toWorkouts(own());
    expect(w.order).toEqual(['own1', 'own2', 'own3', 'own4']);
    expect(w.lifts).toBe(4);
    expect(w.workouts.own2).toMatchObject({ name: 'Lower A', lower: true });
  });
  it('notes big muscles under 4 sets and any over 20, kindly (exercise reference 1-A)', () => {
    expect(notes(fromSplit('ul4'), 4)).toEqual([]);
    expect(notes(fromSplit('fb2'), 2)).toEqual([]);
    expect(notes(fromSplit('fb2'), 1)).toContain('Chest: under 4 sets a week; about 4 or more starts to build it.');
    const upper = okOwn(removeDay(okOwn(removeDay(fromSplit('ul4'), 'own2')), 'own4'));
    expect(notes(upper, 2)).toContain('Quads: not worked yet.');
    expect(notes(fromSplit('ppl6', { level: 'experienced' }), 12).join(' ')).toMatch(
      /Shoulders: about \d+ sets a week; more than 20 adds little/,
    );
  });
  it('the library lists the exercises with what they work; at home only those that need no gym', () => {
    expect(library('gym').map((x) => x.id)).toContain('legpress');
    expect(library('home').map((x) => x.id)).not.toContain('legpress');
    expect(library('home').find((x) => x.id === 'gobletsquat')?.works).toEqual(['quads', 'glutes']);
  });
  it('cleans what is stored: library ids only, each once a day, keys and limits kept, names from the library', () => {
    const raw = {
      base: 'nope',
      place: 'home',
      days: [
        {
          key: 'own1',
          name: 'A\u0000',
          lower: 'yes',
          items: [
            { id: 'squat', n: '<script>', sets: 99, lo: 0, hi: 5, rest: 1 },
            { id: 'squat' },
            { id: 'mystery', sets: 3 },
            { id: '__proto__' },
            ...Array.from({ length: 20 }, () => ({ id: 'curl' })),
          ],
        },
        { key: 'own1', name: 'dup', items: [] },
        { key: 'x', name: 'bad key', items: [] },
        'junk',
      ],
    };
    const c = cleanOwn(raw);
    expect(c?.base).toBe('fb3');
    expect(c?.place).toBe('home');
    expect(c?.days).toHaveLength(1);
    expect(c?.days[0]?.name).toBe('A');
    expect(c?.days[0]?.lower).toBe(false);
    expect(c?.days[0]?.items.map((e) => e.id)).toEqual(['squat', 'curl']);
    expect(c?.days[0]?.items[0]).toMatchObject({ n: 'Back squat', sets: 6, lo: 1, hi: 5, rest: 15 });
    expect(cleanOwn(null)).toBeUndefined();
    expect(cleanOwn({ days: [] })).toBeUndefined();
    expect(cleanOwn(fromSplit('ppl6'))).toEqual(fromSplit('ppl6'));
  });
});

describe('any run of edits (property)', () => {
  type Op =
    | { k: 'add'; day: number; ex: number; at: number }
    | { k: 'remove'; day: number; i: number }
    | { k: 'move'; day: number; from: number; to: number }
    | { k: 'up' | 'down'; day: number; i: number }
    | { k: 'across'; a: number; b: number; from: number; to: number }
    | { k: 'addDay'; at: number }
    | { k: 'removeDay'; day: number }
    | { k: 'moveDay'; day: number; to: number };
  const LIB = Object.keys(EXERCISES),
    n = fc.integer({ min: -1, max: 14 });
  const op: fc.Arbitrary<Op> = fc.oneof(
    fc.record({ k: fc.constant('add' as const), day: n, ex: fc.integer({ min: 0, max: LIB.length }), at: n }),
    fc.record({ k: fc.constant('remove' as const), day: n, i: n }),
    fc.record({ k: fc.constant('move' as const), day: n, from: n, to: n }),
    fc.record({ k: fc.constantFrom('up' as const, 'down' as const), day: n, i: n }),
    fc.record({ k: fc.constant('across' as const), a: n, b: n, from: n, to: n }),
    fc.record({ k: fc.constant('addDay' as const), at: n }),
    fc.record({ k: fc.constant('removeDay' as const), day: n }),
    fc.record({ k: fc.constant('moveDay' as const), day: n, to: n }),
  );
  const keyOf = (o: OwnSplit, i: number): string => o.days[i]?.key ?? `own${i + 1}`;
  function apply(o: OwnSplit, x: Op): OwnChange {
    switch (x.k) {
      case 'add':
        return addExercise(o, keyOf(o, x.day), LIB[x.ex] ?? 'nope', x.at < 0 ? undefined : x.at);
      case 'remove':
        return removeExercise(o, keyOf(o, x.day), x.i);
      case 'move':
        return moveExercise(o, keyOf(o, x.day), x.from, x.to);
      case 'up':
        return moveExerciseUp(o, keyOf(o, x.day), x.i);
      case 'down':
        return moveExerciseDown(o, keyOf(o, x.day), x.i);
      case 'across':
        return moveExerciseTo(o, keyOf(o, x.a), x.from, keyOf(o, x.b), x.to);
      case 'addDay':
        return addDay(o, 'Day', x.at < 0 ? undefined : x.at);
      case 'removeDay':
        return removeDay(o, keyOf(o, x.day));
      case 'moveDay':
        return moveDay(o, keyOf(o, x.day), x.to);
    }
  }
  it('keeps every split valid, never changes what it was given, and keeps every exercise somewhere', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SPLIT_KEYS),
        fc.constantFrom('gym' as const, 'home' as const),
        fc.array(op, { maxLength: 40 }),
        (k, place, ops) => {
          let o = fromSplit(k, { place });
          for (const x of ops) {
            const frozen = structuredClone(o),
              r = apply(o, x);
            expect(o).toEqual(frozen);
            if (!r.ok) continue;
            // A move keeps the same exercises; only adds and removes change how many there are.
            const count = (s: OwnSplit) => s.days.reduce((t, d) => t + d.items.length, 0);
            if (x.k === 'move' || x.k === 'up' || x.k === 'down' || x.k === 'across' || x.k === 'moveDay')
              expect(count(r.own)).toBe(count(o));
            o = r.own;
            expect(o.days.length).toBeGreaterThanOrEqual(1);
            expect(o.days.length).toBeLessThanOrEqual(OWN_MAX_DAYS);
            expect(new Set(o.days.map((d) => d.key)).size).toBe(o.days.length);
            for (const d of o.days) {
              expect(d.items.length).toBeLessThanOrEqual(OWN_MAX_ITEMS);
              expect(new Set(d.items.map((e) => e.id)).size).toBe(d.items.length);
              for (const e of d.items) {
                expect(Object.hasOwn(EXERCISES, e.id)).toBe(true);
                if (place === 'home') expect(GYM_ONLY).not.toContain(e.id);
              }
            }
            // What is stored reads back the same.
            expect(cleanOwn(JSON.parse(JSON.stringify(o)))).toEqual(o);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
