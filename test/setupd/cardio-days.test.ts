// Cardio days (onboarding feedback, 30 Dec, point 6): cardio goes on a free day before a weights day, and a runner's
// days are picked so the cardio plan keeps every run where any choice of days allows (R10: a new runner never has a
// run next to a run). Your first week counts the sessions really planned, and a run/walk set session keeps its day.
// Made-up people only; the clock is pinned.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { both, firstRun, freshEach } from './helpers.ts';
import { runExp } from '../runexp.ts';
import type { RunAnswer } from '../../src/shared/model/runwalk.ts';

freshEach();

const T = '2026-12-28';
/** Tom's preview: Monday and Thursday to Sunday, upper/lower 4 days at the gym (legs Thursday and Saturday), and Run
 *  twice a week, 30 minutes or more for under 3 months (a new runner), no longer one. */
const toms = (o: Partial<F.ExDraft> = {}): F.ExDraft =>
  both({
    lifts: 4,
    liftAvail: [1, 4, 5, 6, 0],
    cardioAvail: [1, 4, 5, 6, 0],
    gymTime: '18:00',
    cardioActs: ['run'],
    cardioExp: { run: runExp('30', 'lt3') },
    cardioPer: 2,
    cardioLong: 'none',
    ...o,
  });
const cardioOn = (d: F.ExDraft): number[] =>
  F.previewWeek(d, T)
    .days.filter((x) => x.items.some((i) => i.pill === 'Cardio'))
    .map((x) => x.day);

describe('Tom’s preview (point 6)', () => {
  it('two runs, on Sunday and Friday: none on Monday with Upper A, none left out', () => {
    const f = F.fillExercise(toms());
    expect([...(f.gymDays ?? [])].sort()).toEqual([1, 4, 5, 6]);
    expect([...(f.cardioDays ?? [])].sort()).toEqual([0, 5]);
    expect(cardioOn(toms()).sort()).toEqual([0, 5]);
    expect(F.previewWeek(toms(), T).notes.join(' ')).not.toMatch(/left out/);
  });
  it('the Cardio plan’s count adds a run the same way: Friday, not Monday next to Sunday', () => {
    firstRun();
    expect(F.saveArea('exercise', toms({ cardioPer: 1 }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    expect(p?.days).toEqual([0]);
    expect(p && F.cardioCount(p, 2).days).toEqual([0, 5]);
  });
});

/** Every way to take `k` of `xs`. */
function combos(xs: number[], k: number): number[][] {
  if (k === 0) return [[]];
  if (xs.length < k) return [];
  const [h, ...t] = xs as [number, ...number[]];
  return [...combos(t, k - 1).map((c) => [h, ...c]), ...combos(t, k)];
}
const next = (a: number, b: number): boolean => (a + 1) % 7 === b || (b + 1) % 7 === a;
const threeInARow = (s: number[]): boolean => s.some((x) => s.includes((x + 1) % 7) && s.includes((x + 2) % 7));

describe('every day set and answer (point 6, brute force)', () => {
  it('no run is left out that another choice of days keeps, and no cardio shares a weights day a free day could take', () => {
    const levels = [
      { ans: '30', rf: 'lt3', lvl: 'new' },
      { ans: '5', rf: null, lvl: 'new' },
      { ans: '30', rf: '3to12', lvl: 'some' },
    ] as const;
    const lost: string[] = [],
      shared: string[] = [];
    let n0 = 0;
    for (let mask = 1; mask < 128; mask++) {
      const avail = [0, 1, 2, 3, 4, 5, 6].filter((x) => mask & (1 << x));
      for (const lifts of [0, 2, 3, 4])
        for (const { ans, rf, lvl } of levels)
          for (const n of [1, 2, 3])
            for (const long of ['none', 6] as const)
              for (const setDay of [-1, ...(lifts === 0 ? avail : [])]) {
                if (lifts > avail.length) continue;
                const d: F.ExDraft = {
                  ...toms({
                    lifts,
                    liftAvail: avail,
                    cardioAvail: avail,
                    cardioExp: { run: runExp(ans as RunAnswer, rf as 'lt3' | null) },
                    cardioPer: n,
                    cardioLong: long,
                  }),
                  gym: lifts > 0,
                  ...(setDay >= 0
                    ? { cardioSet: 'yes', cardioList: [{ id: 'c1', day: setDay, act: 'run', type: 'easy', mins: 30 }] }
                    : {}),
                };
                if (n > F.cardioMax(d)) continue;
                const f = F.fillExercise(d),
                  gym = f.gymDays ?? [];
                if (lifts && gym.length !== lifts) continue;
                n0++;
                const runs = cardioOn(d),
                  free = avail.filter((x) => x !== setDay),
                  keeps = (s: number[]): boolean => {
                    const all = setDay >= 0 ? [...s, setDay] : s;
                    return lvl === 'new' ? !all.some((x) => all.some((y) => next(x, y))) : !threeInARow(all);
                  },
                  can = combos(free, n).some(keeps),
                  key = `${avail} lifts ${lifts} ${lvl} ${n} long ${long} set ${setDay}: ${runs}`;
                if (can && runs.length < n) lost.push(key);
                if (!can) continue;
                const rest = free.filter((x) => !gym.includes(x) && !runs.includes(x));
                for (const g of runs.filter((x) => gym.includes(x)))
                  if (rest.some((r) => keeps([...runs.filter((x) => x !== g), r]))) shared.push(key);
              }
    }
    expect(n0).toBeGreaterThan(5000);
    expect(lost).toEqual([]);
    expect(shared).toEqual([]);
  }, 120_000);
});

describe('Your first week counts the runs really planned (point 6a)', () => {
  it('a new runner on Saturday and Sunday only: one run a week, as the week has it', () => {
    firstRun();
    const d = toms({ gym: false, liftAvail: [6, 0], cardioAvail: [6, 0] });
    // Set-up audit W14 (1 Jan): the count stops at the one run the two days can space out, said on the page.
    expect(F.cardioMax(d)).toBe(1);
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(F.exerciseLine(T)).toBe('Cardio: 1 session a week');
  });
});

describe('a run/walk set session keeps its day (point 6b)', () => {
  it('in the preview, in the plan saved, and its day is still one cardio doesn’t take', () => {
    const d = toms({
      gym: false,
      liftAvail: [1, 3, 5, 6],
      cardioAvail: [1, 3, 5, 6],
      cardioExp: { run: runExp('5', null) },
      cardioSet: 'yes',
      cardioList: [{ id: 'c1', day: 3, act: 'run', type: 'easy', rw: true }],
    });
    const wed = F.previewWeek(d, T).days.find((x) => x.day === 3);
    expect(wed?.kind).toBe('set');
    expect(wed?.items.map((i) => i.cls)).toEqual(['s']);
    expect(F.fillExercise(d).cardioDays).not.toContain(3);
    firstRun();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio?.fixed.map((x) => [x.day, x.rw])).toEqual([[3, true]]);
  });
});

describe('a new runner’s 3 a week count the set runs (review of O1)', () => {
  const rw = { id: 'c1', day: 3, act: 'run' as const, type: 'easy' as const, rw: true as const };
  const d = (o: Partial<F.ExDraft> = {}) =>
    toms({
      gym: false,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioExp: { run: runExp('5', null) },
      cardioPer: 3,
      ...o,
    });
  it('one set run/walk session: up to 2 more, said why; the week keeps every run', () => {
    const one = d({ cardioSet: 'yes', cardioList: [rw] });
    expect(F.cardioMax(one)).toBe(2);
    expect(F.cardioCapLine(one)).toBe('Up to 2: new runners start with up to 3 runs a week, your set run included.');
    expect(F.fillExercise(one).cardioPer).toBe(2);
    expect(F.previewWeek(one, T).notes.join(' ')).not.toMatch(/left out/);
    // None set: 3, as before.
    expect(F.cardioMax(d())).toBe(3);
    expect(F.cardioCapLine(d())).toBe('New runners start with up to 3 a week.');
  });
  it('the Cardio plan’s count: the same most, the same line', () => {
    firstRun();
    expect(F.saveArea('exercise', d({ cardioPer: 1, cardioSet: 'yes', cardioList: [rw] }))).toBeNull();
    const p = exerciseOf(cfg()).plan?.cardio;
    if (!p) throw new Error('no plan');
    expect(F.cardioCountMost(p)).toBe(2);
    expect(F.cardioCountLine(p)).toBe('Up to 2: new runners start with up to 3 runs a week, your set run included.');
  });
});
