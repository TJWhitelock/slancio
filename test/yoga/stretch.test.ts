// Yoga batch C (owner, 19 Dec: recommended answers Q9 to Q12): the four after-session stretch routines as fixed data
// (After a run · After a ride or row · After legs · After upper body), five stretches each, 30-second holds, 5 minutes
// (one hold a side) or 10 (two); a session matched to its routine (a yoga or pilates class has none, a mixed session is
// the person's pick); "Anything to leave out?" applies; holds capped at 30 s before a session; the week's minutes per
// area worked out from the planned sessions, with no target. Plain names, no claims. Made-up data only.
import { describe, expect, it } from 'vitest';
import { positionFor } from '../../src/shared/content/poses.ts';
import {
  AFTER,
  afterFor,
  afterForCardio,
  afterForWorkout,
  areaWeek,
  minsWords,
  stretchSteps,
} from '../../src/shared/content/stretch.ts';

const total = (xs: readonly { secs: number }[]): number => xs.reduce((n, x) => n + x.secs, 0);

describe('the four after-session routines', () => {
  it('are fixed, in this order, with plain names and five stretches each', () => {
    expect(AFTER.map((a) => [a.id, a.name])).toEqual([
      ['run', 'After a run'],
      ['ride', 'After a ride or row'],
      ['legs', 'After legs'],
      ['upper', 'After upper body'],
    ]);
    for (const a of AFTER) {
      expect(a.steps).toHaveLength(5);
      for (const s of a.steps) expect(positionFor(s.pose), `${a.id} ${s.pose}`).not.toBeNull();
      expect(afterFor(a.id)).toBe(a);
    }
    expect(afterFor('nope')).toBeNull();
  });
  it('5 minutes is one 30-second hold a side (60 s for a stretch done on both sides at once): 300 s of holds', () => {
    for (const a of AFTER) {
      const { steps, notes } = stretchSteps(a, 5);
      expect(notes).toEqual([]);
      expect(total(steps), a.id).toBe(300);
      for (const s of steps) expect(s.side ? s.secs : 60, `${a.id} ${s.pose}`).toBe(s.side ? 30 : s.secs);
    }
  });
  it('10 minutes is two holds a side, right then left twice: 600 s of holds', () => {
    for (const a of AFTER) expect(total(stretchSteps(a, 10).steps), a.id).toBe(600);
    const run = afterFor('run');
    if (!run) throw new Error('no run');
    const calf = stretchSteps(run, 10).steps.filter((s) => s.pose === 'calfwall');
    expect(calf.map((s) => [s.side, s.secs])).toEqual([
      ['right', 30],
      ['left', 30],
      ['right', 30],
      ['left', 30],
    ]);
  });
  it('“Anything to leave out?” applies: swapped for an easier position, or left out, and said', () => {
    const run = afterFor('run'),
      upper = afterFor('upper');
    if (!run || !upper) throw new Error('no routine');
    const r = stretchSteps(run, 5, ['back']);
    for (const s of r.steps) expect(positionFor(s.pose)?.kinds).not.toContain('back');
    expect(r.notes.length).toBeGreaterThan(0);
    const u = stretchSteps(upper, 5, ['kneeling']);
    expect(u.steps.some((s) => s.pose === 'child')).toBe(false);
    expect(u.notes).toContain('Child’s pose is swapped for Seated forward bend.');
  });
  it('before a session every hold is 30 s at most, and nothing is added in its place', () => {
    for (const a of AFTER)
      for (const size of [5, 10] as const) {
        const capped = stretchSteps(a, size, [], true).steps,
          plain = stretchSteps(a, size).steps;
        expect(capped.map((s) => s.pose)).toEqual(plain.map((s) => s.pose));
        for (const s of capped) expect(s.secs).toBeLessThanOrEqual(30);
      }
  });
});

describe('a session’s routine', () => {
  it('a gym workout by what its lifts train: mostly legs, mostly upper body, or the person’s pick', () => {
    const legs = [{ id: 'hipthrust' }, { id: 'rdl' }, { id: 'legpress' }, { id: 'abduction' }, { id: 'facepull' }],
      upper = [{ id: 'latpull' }, { id: 'bbrow' }, { id: 'shoulderpress' }, { id: 'curl' }, { id: 'plank' }],
      mixed = [{ id: 'squat' }, { id: 'bench' }, { id: 'rdl' }, { id: 'seatedrow' }];
    expect(afterForWorkout(legs)).toBe('legs');
    expect(afterForWorkout(upper)).toBe('upper');
    expect(afterForWorkout(mixed)).toBeNull();
    expect(afterForWorkout([{ id: 'made-up' }])).toBeNull();
    expect(afterForWorkout([])).toBeNull();
  });
  it('cardio: a run, a ride, row or spin class; a yoga or pilates class has no stretch step; the rest are a pick', () => {
    expect(afterForCardio({ act: 'run' })).toBe('run');
    expect(afterForCardio({ act: 'cycle' })).toBe('ride');
    expect(afterForCardio({ act: 'row' })).toBe('ride');
    expect(afterForCardio({ act: 'class', cls: 'spin' })).toBe('ride');
    expect(afterForCardio({ act: 'class', cls: 'yoga' })).toBe('none');
    expect(afterForCardio({ act: 'class', cls: 'pilates' })).toBe('none');
    expect(afterForCardio({ act: 'swim' })).toBeNull();
    expect(afterForCardio({ act: 'class', cls: 'hiit' })).toBeNull();
    expect(afterForCardio({ act: 'walk' })).toBeNull();
  });
});

describe('minutes a week per area', () => {
  it('worked out from the week’s sessions at the chosen size, in a fixed order of areas, only those with time', () => {
    const w = areaWeek(['legs', 'upper', 'legs'], 5);
    expect(w.map((x) => x.area)).toEqual([
      'Calves',
      'Hamstrings',
      'Inner thighs',
      'Buttocks',
      'Fronts of hips',
      'Hips',
      'Chest',
      'Shoulders',
      'Backs of arms',
      'Sides',
    ]);
    // Two leg sessions: 30 s a side each time. One upper session: 30 s a side, 60 s for both sides at once.
    expect(w.find((x) => x.area === 'Hamstrings')?.secs).toBe(60);
    expect(w.find((x) => x.area === 'Chest')?.secs).toBe(60);
    expect(w.find((x) => x.area === 'Shoulders')?.secs).toBe(30);
    expect(areaWeek(['legs', 'legs'], 10).find((x) => x.area === 'Calves')?.secs).toBe(120);
    expect(areaWeek([], 5)).toEqual([]);
  });
  it('with a position left out, its area has no time (or the swap’s area has it)', () => {
    const w = areaWeek(['upper'], 5, ['kneeling']);
    expect(w.find((x) => x.area === 'Hips')).toBeUndefined();
    expect(w.find((x) => x.area === 'Hamstrings')?.secs).toBe(60);
  });
  it('said plainly: seconds under a minute, then minutes to the half', () => {
    expect(minsWords(30)).toBe('About 30\u00a0s');
    expect(minsWords(60)).toBe('About 1\u00a0min');
    expect(minsWords(90)).toBe('About 1½\u00a0min');
    expect(minsWords(300)).toBe('About 5\u00a0min');
    expect(minsWords(320)).toBe('About 5½\u00a0min');
  });
});

describe('wording', () => {
  it('no claims, nothing called required, never “missed”', () => {
    const words =
      /stress|sleep|posture|recover|sore|prevent|detox|cure|heal|anxiety|lower back|pain|required|essential|must|missed|safe/i;
    for (const a of AFTER) {
      expect(a.name).not.toMatch(words);
      for (const s of a.steps) {
        const p = positionFor(s.pose);
        for (const t of [p?.name, p?.cue, p?.feel, ...(p?.points ?? [])]) expect(t).not.toMatch(words);
      }
    }
  });
});
