// The plan logic: phases, what to train next, weight targets and weekly totals.
import { describe, it, expect, beforeEach } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { exFor, phase, suggestion, target, weekNo, weekStats, dayCounts } from '../../src/app/lib/plan.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { standardPhases } from '../../src/app/lib/goals.ts';
import { chooseSplit } from '../../src/shared/model/exerciseplan.ts';

const START = '2026-11-16'; // a Monday
function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = START;
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, ...months });
}

describe('plan logic', () => {
  beforeEach(() => setup());
  it('numbers the weeks from the start date', () => {
    expect(weekNo('2026-11-16')).toBe(1);
    expect(weekNo('2026-11-22')).toBe(1);
    expect(weekNo('2026-11-23')).toBe(2);
    expect(weekNo('2026-11-15')).toBe(0);
  });
  it('has lighter weeks 9 and 18 and three blocks', () => {
    expect(phase(9).light).toBe(true);
    expect(phase(18).light).toBe(true);
    expect([phase(5).blk, phase(12).blk, phase(20).blk]).toEqual([1, 2, 3]);
    expect(phase(27).name).toBe('Plan complete');
  });
  it('takes one set off everything in a lighter week', () => {
    // Phase K: phases come from a dated training goal (an ongoing one has none); this one is the old 26-week plan.
    setup({}, (c) => {
      c.goals = {
        v: 1,
        training: { kind: 'dated', start: START, end: '2027-05-16', set: START, phases: standardPhases(26) },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
      };
    });
    const wk9 = '2027-01-11';
    expect(weekNo(wk9)).toBe(9);
    const normal = exFor('lowerA', START),
      light = exFor('lowerA', wk9);
    for (const [i, e] of light.entries()) expect(e.sets).toBe(Math.max(1, (normal[i]?.sets ?? 0) - 1));
  });
  it('keeps last time’s weight once every set hits the top of the range: the coach suggests going up (Phase K)', () => {
    setup({
      '2026-11-16': {
        gym: {
          choice: 'lowerA',
          done: true,
          sets: {
            hipthrust: [
              { w: 40, r: 12 },
              { w: 40, r: 12 },
              { w: 40, r: 12 },
            ],
          },
        },
      },
    });
    const e = exFor('lowerA', '2026-11-20').find((x) => x.id === 'hipthrust');
    if (!e) throw new Error('missing');
    const t = target(e, '2026-11-20');
    expect(t.up).toBe(false);
    expect(t.w).toBe(40);
  });
  it('stays at the same weight when reps were missed', () => {
    setup({
      '2026-11-16': {
        gym: {
          choice: 'lowerA',
          done: true,
          sets: {
            hipthrust: [
              { w: 40, r: 12 },
              { w: 40, r: 10 },
              { w: 40, r: 9 },
            ],
          },
        },
      },
    });
    const e = exFor('lowerA', '2026-11-20').find((x) => x.id === 'hipthrust');
    if (!e) throw new Error('missing');
    expect(target(e, '2026-11-20')).toMatchObject({ w: 40, up: false });
  });
  it('rotates workouts and avoids legs two days running', () => {
    setup({ '2026-11-16': { gym: { choice: 'lowerA', done: true } } });
    expect(suggestion('2026-11-18').choice).toBe('upper');
    setup({ '2026-11-17': { gym: { choice: 'lowerB', done: true } } }); // next in order is Lower A, but legs were yesterday
    const s = suggestion('2026-11-18');
    expect(s.choice).toBe('upper');
    expect(s.warn).toMatch(/legs yesterday/);
  });
  it('starts a new split’s first week on the session for today or the next day to come, then floats (C5)', () => {
    // Push, pull, legs with legs Monday: Push Wed, Pull Fri, Legs Mon. Nothing has been done since it started.
    const withSplit = (c: Cfg): void => {
      for (const d of [0, 1, 2, 3, 4, 5, 6]) c.schedule[d] = (c.schedule[d] ?? []).filter((b) => b.kind !== 'gym');
      const r = chooseSplit(c, { id: 'ppl3', weekdays: [3, 5, 1] }, START);
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
    };
    setup({}, withSplit);
    expect(suggestion('2026-11-16').choice).toBe('legs');
    expect(suggestion('2026-11-17').choice).toBe('push');
    expect(suggestion('2026-11-20').choice).toBe('pull');
    // Once a workout is done since, the order floats on from it (the agreed rule).
    setup({ '2026-11-16': { gym: { choice: 'push', done: true } } }, withSplit);
    expect(suggestion('2026-11-18').choice).toBe('pull');
  });
  it('shrinks weekly targets on days off', () => {
    setup({ '2026-11-16': { off: 'Holiday' }, '2026-11-17': { off: 'Holiday' } }, (c) => {
      c.settings.studyMin = 14;
    });
    expect(weekStats('2026-11-18').studyTarget).toBe(10);
  });
  it('counts study from ticks and extra blocks', () => {
    setup({
      '2026-11-16': {
        t: { s1: { m: 60, k: 'study', l: 'Study' } },
        extra: [{ id: 'e1', label: 'Extra', kind: 'study', mins: 30, s: '', e: '', done: true }],
      },
    });
    expect(weekStats('2026-11-16').study).toBe(90);
  });
  it('counts a day off as nothing required', () => {
    setup({ '2026-11-16': { off: 'Sick day' } });
    expect(dayCounts('2026-11-16')).toMatchObject({ done: 0, total: 0 });
  });
});
