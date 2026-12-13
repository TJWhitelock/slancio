// Train: what a session lifted, best sets and new bests, the history of one workout, how it felt, and the
// workout clock kept on this phone.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import {
  bestBefore,
  lastLine,
  newBests,
  nextTodo,
  restNext,
  sessionTotals,
  setText,
  workoutHistory,
} from '../../src/app/lib/train.ts';
import { clockOf, elapsed, resetClock, startClock, stopClock, unstopClock } from '../../src/app/lib/clock.ts';
import { BOOKKEEPING, CLOCK } from '../../src/app/lib/storage.ts';
import { setFeel, train } from '../../src/app/lib/changes/gym.ts';
import { readDay } from '../../src/app/lib/docs.ts';
import { cleanDay } from '../../src/shared/model/validate.ts';
import type { Day, GymLog } from '../../src/shared/model/types.ts';

function setup(days: Record<string, Day> = {}) {
  const c = defaultCfg();
  c.settings.start = '2026-11-02';
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, ...months });
}
const upper = (sets: GymLog['sets'], done = true): Day => ({ gym: { choice: 'upper', done, sets } });

describe('last time, as one line', () => {
  it('names the weight once when every set had the same, and each set when they differed', () => {
    expect(
      lastLine([
        { w: 40, r: 10 },
        { w: 40, r: 10 },
        { w: 40, r: 9 },
      ]),
    ).toBe('40 kg × 10, 10, 9');
    expect(
      lastLine([
        { w: 40, r: 10 },
        { w: 42.5, r: 8 },
      ]),
    ).toBe('40 kg × 10, 42.5 kg × 8');
    expect(lastLine([{ w: null, r: 12 }, { r: 10 }])).toBe('12, 10 reps');
    expect(lastLine([{ r: 30 }, { r: 25 }], 'sec')).toBe('30, 25 s');
    expect(lastLine([{ w: 5, r: 30 }], 'sec')).toBe('5 kg × 30 s');
  });
});

describe('what a session lifted', () => {
  it('adds up kg × reps for every set done, and counts the sets', () => {
    expect(
      sessionTotals({
        choice: 'upper',
        sets: { latpull: [{ w: 25, r: 10 }, { w: 25, r: 8 }, { w: 25 }], seatedrow: [{ w: 20, r: 12 }] },
      }),
    ).toEqual({ kg: 690, sets: 3 });
  });
  it('counts a set with no weight as done but adds no kg', () => {
    expect(sessionTotals({ choice: 'upper', sets: { plank: [{ w: null, r: 30 }] } })).toEqual({ kg: 0, sets: 1 });
  });
  it('leaves timed holds out of kg lifted, but counts them as sets', () => {
    setup();
    expect(
      sessionTotals({ choice: 'upper', sets: { plank: [{ w: 10, r: 40 }], latpull: [{ w: 25, r: 10 }] } }),
    ).toEqual({
      kg: 250,
      sets: 2,
    });
  });
  it('is zero for no workout', () => {
    expect(sessionTotals(undefined)).toEqual({ kg: 0, sets: 0 });
  });
});

describe('best sets', () => {
  beforeEach(() =>
    setup({
      '2026-11-09': upper({ seatedrow: [{ w: 12.5, r: 12 }] }),
      '2026-11-23': upper({
        seatedrow: [
          { w: 17.5, r: 12 },
          { w: 17.5, r: 10 },
        ],
      }),
      '2026-11-30': upper({ seatedrow: [{ w: 17.5, r: 11 }] }),
      '2026-12-07': upper({ seatedrow: [{ w: 20, r: 12 }], latpull: [{ w: 25, r: 10 }], bbrow: [{ w: 20, r: 9 }] }),
    }),
  );
  it('finds the heaviest set before a day, with the earliest date it was done', () => {
    expect(bestBefore('seatedrow', '2026-12-07')).toEqual({ w: 17.5, r: 12, d: '2026-11-23' });
    expect(bestBefore('seatedrow', '2026-11-09')).toBeNull();
  });
  it('names the sets that beat the best before, and by how much', () => {
    setup({
      '2026-11-30': upper({ seatedrow: [{ w: 17.5, r: 12 }], bbrow: [{ w: 20, r: 8 }], latpull: [{ w: 30, r: 10 }] }),
      '2026-12-07': upper({ seatedrow: [{ w: 20, r: 12 }], bbrow: [{ w: 20, r: 9 }], latpull: [{ w: 25, r: 10 }] }),
    });
    // In the workout's own order (bent-over row comes before seated row in Upper).
    expect(newBests('2026-12-07')).toEqual([
      { id: 'bbrow', name: 'Bent-over row', set: '20 kg × 9', up: '+1 rep', was: '30 Nov' },
      { id: 'seatedrow', name: 'Seated row', set: '20 kg × 12', up: '+2.5 kg', was: '30 Nov' },
    ]);
  });
  it('picks the earlier day when two bests are exactly the same', () => {
    setup({
      '2026-11-23': upper({ seatedrow: [{ w: 17.5, r: 12 }] }),
      '2026-11-30': upper({ seatedrow: [{ w: 17.5, r: 12 }] }),
    });
    expect(bestBefore('seatedrow', '2026-12-07')).toEqual({ w: 17.5, r: 12, d: '2026-11-23' });
  });
  it('counts a heavier set with fewer reps as a new best', () => {
    setup({
      '2026-11-30': upper({ seatedrow: [{ w: 17.5, r: 12 }] }),
      '2026-12-07': upper({ seatedrow: [{ w: 20, r: 6 }] }),
    });
    expect(newBests('2026-12-07')).toMatchObject([{ id: 'seatedrow', set: '20 kg × 6', up: '+2.5 kg' }]);
  });
  it('says seconds for a longer timed hold', () => {
    setup({
      '2026-11-30': upper({ plank: [{ r: 30 }] }),
      '2026-12-07': upper({ plank: [{ r: 40 }] }),
    });
    expect(newBests('2026-12-07')).toMatchObject([{ id: 'plank', set: '40 s', up: '+10 s' }]);
  });
  it('does not call a first ever session a new best', () => {
    setup({ '2026-12-07': upper({ seatedrow: [{ w: 20, r: 12 }] }) });
    expect(newBests('2026-12-07')).toEqual([]);
  });
  it('writes a set the way people say it', () => {
    expect([setText(20, 12), setText(7.5, 9), setText(null, 30, 'sec')]).toEqual(['20 kg × 12', '7.5 kg × 9', '30 s']);
  });
});

describe('the history of one workout', () => {
  it('gives kg lifted for the last sessions of that workout, oldest first, today included', () => {
    setup({
      '2026-11-02': upper({ latpull: [{ w: 20, r: 10 }] }),
      '2026-11-04': { gym: { choice: 'lowerA', done: true, sets: { squat: [{ w: 40, r: 8 }] } } },
      '2026-11-09': upper({ latpull: [{ w: 22.5, r: 10 }] }),
      '2026-11-16': upper({}),
      '2026-12-07': upper({ latpull: [{ w: 25, r: 10 }] }),
      '2026-12-14': upper({ latpull: [{ w: 30, r: 10 }] }),
    });
    expect(workoutHistory('upper', '2026-12-07')).toEqual([
      { d: '2026-11-02', kg: 200 },
      { d: '2026-11-09', kg: 225 },
      { d: '2026-12-07', kg: 250 },
    ]);
    expect(workoutHistory('upper', '2026-12-07', 2).map((x) => x.d)).toEqual(['2026-11-09', '2026-12-07']);
  });
});

describe('how it felt', () => {
  it('keeps Easy, Just right and Hard', () => {
    for (const feel of ['easy', 'right', 'hard'] as const)
      expect(cleanDay({ gym: { choice: 'upper', done: true, feel } }).gym?.feel).toBe(feel);
  });
  it('drops anything else', () => {
    for (const feel of ['', 'EASY', 'great', '<img src=x onerror=alert(1)>', 1, true, null, { a: 1 }, ['easy']])
      expect(cleanDay({ gym: { choice: 'upper', feel } }).gym).toEqual({ choice: 'upper' });
  });
});

describe('the workout clock (kept on this phone only)', () => {
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
  beforeEach(() => {
    store.clear();
    (globalThis as { localStorage?: unknown }).localStorage = ls;
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
  it('starts once, stops at the finish, and can be un-stopped', () => {
    startClock('2026-12-07', 1000);
    startClock('2026-12-07', 5000); // a second start keeps the first
    expect(clockOf('2026-12-07')).toEqual({ s: 1000 });
    stopClock('2026-12-07', 61_000);
    expect(clockOf('2026-12-07')).toEqual({ s: 1000, e: 61_000 });
    unstopClock('2026-12-07');
    expect(clockOf('2026-12-07')).toEqual({ s: 1000 });
  });
  it('can be reset, for when the workout is changed or cancelled', () => {
    startClock('2026-12-07', 1000);
    stopClock('2026-12-07', 2000);
    resetClock('2026-12-07');
    expect(clockOf('2026-12-07')).toEqual({});
    startClock('2026-12-07', 5000);
    expect(clockOf('2026-12-07')).toEqual({ s: 5000 });
  });
  it('is never treated as a saved document', () => {
    expect(CLOCK).toBe('plantracker:clock');
    expect(BOOKKEEPING.has(CLOCK)).toBe(true);
  });
  it('does not stop a clock that never started', () => {
    stopClock('2026-12-07', 61_000);
    expect(store.get('plantracker:clock')).toBeUndefined();
  });
  it('gives the time so far, or the time it took', () => {
    startClock('2026-12-07', 0);
    expect(elapsed('2026-12-07', 125_000)).toBe(125);
    stopClock('2026-12-07', 3_840_000);
    expect(elapsed('2026-12-07', 9_999_999)).toBe(3840);
    expect(elapsed('2026-12-08', 1)).toBeNull();
  });
  it('keeps only the last few weeks, and ignores damaged values', () => {
    for (let i = 1; i <= 30; i++) startClock(`2026-11-${String(i).padStart(2, '0')}`, i);
    startClock('2026-12-07', 1);
    const kept = Object.keys(JSON.parse(store.get('plantracker:clock') ?? '{}'));
    expect(kept.length).toBe(14);
    expect(kept).toContain('2026-12-07');
    expect(kept).not.toContain('2026-11-01');
    store.set('plantracker:clock', '{"2026-12-07":{"s":"soon","e":-5},"x":1}');
    expect(clockOf('2026-12-07')).toEqual({});
  });
});

describe('how it felt, when the workout changes', () => {
  it('sets and clears the answer', () => {
    setup({ '2026-12-07': upper({}) });
    setFeel('2026-12-07', 'hard');
    expect(readDay('2026-12-07').gym?.feel).toBe('hard');
    setFeel('2026-12-07', 'hard');
    expect(readDay('2026-12-07').gym?.feel).toBeUndefined();
  });
  it('keeps the answer when the same workout is chosen again, and drops it for a different one', () => {
    setup({ '2026-12-07': { gym: { choice: 'upper', done: true, feel: 'easy', sets: {} } } });
    train('2026-12-07', 'upper');
    expect(readDay('2026-12-07').gym?.feel).toBe('easy');
    train('2026-12-07', 'lowerA');
    expect(readDay('2026-12-07').gym?.feel).toBeUndefined();
  });
});

describe('what comes after a rest, and where the dock goes next (review E r1a #8)', () => {
  const exs = defaultCfg().workouts.upper?.items ?? [];
  const done = (n: number) => Array.from({ length: n }, () => ({ w: 20, r: 10 }));
  it('the next set of this exercise first', () => {
    const g: GymLog = { choice: 'upper', sets: { latpull: done(1) } };
    expect(restNext(exs, g, 0)).toBe('set 2 of 3');
  });
  it('then the next exercise not done yet, wherever it is, and the dock goes there too', () => {
    // Exercise 1 (latpull) done, exercise 2 (bbrow) done: after a rest on exercise 1, the next to do is seated row.
    const g: GymLog = { choice: 'upper', sets: { latpull: done(3), bbrow: done(3) } };
    expect(restNext(exs, g, 0)).toBe('Seated row');
    expect(nextTodo(exs, g, 0)).toBe(2);
    // On the last exercise with an earlier one open: the earlier one, not "finish".
    const last = exs.length - 1,
      all: GymLog = { choice: 'upper', sets: Object.fromEntries(exs.map((e) => [e.id, done(e.sets)])) };
    delete all.sets?.bbrow;
    expect(nextTodo(exs, all, last)).toBe(1);
    expect(restNext(exs, all, last)).toBe('Bent-over row');
  });
  it('finish once everything else is done', () => {
    const g: GymLog = { choice: 'upper', sets: Object.fromEntries(exs.map((e) => [e.id, done(e.sets)])) };
    expect(nextTodo(exs, g, 0)).toBeUndefined();
    expect(restNext(exs, g, 0)).toBe('finish');
  });
});
