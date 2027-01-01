// Race plans 6a, D2 (owner, 21 Dec, Recommended; mockup 5): the heavy-week ladder inside a goal plan, one step at a
// time in a fixed order: accessories out and main lifts at 2 sets; one gym session; the shortest easy run out (or easy
// runs a third shorter at two runs); half the hard run's repeats; the long run a third shorter. Never below 2 runs and
// 1 gym session; dated by week, so other weeks keep their plan. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lighterWords } from '../../src/app/lib/cardiowords.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { exFor, isMainLift, liftPlan } from '../../src/app/lib/plan.ts';
import { type CardioPlan, defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD, today, wkStart } from '../../src/shared/model/dates.ts';
import { chooseSplit, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { buildGoal, type Goal, goalRuns, ladderSteps, lighterRuns } from '../../src/shared/model/goalplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs as setDocs } from '../fixtures.ts';

const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
afterEach(() => {
  vi.useRealTimers();
});
// Get quicker (1 Jan): only it has the hard session these tests read.
const G: Goal = {
  dist: 'half',
  date: addD(MON, 7 * 15 + 6),
  days: [2, 4, 6],
  longDay: 6,
  from: 60,
  start: MON,
  aim: 'quicker',
};
const build = buildGoal(G).weeks.find((w) => w.kind === 'build' && w.hard)?.monday ?? MON;

describe('the steps', () => {
  it('all five in a build week with a split of three days; the run steps only without one; none in the taper', () => {
    expect(ladderSteps(G, build, { split: true, days: 3 })).toEqual([1, 2, 3, 4, 5]);
    expect(ladderSteps(G, build, { split: true, days: 1 })).toEqual([1, 3, 4, 5]);
    expect(ladderSteps(G, build, { split: false, days: 0 })).toEqual([3, 4, 5]);
    const taper = buildGoal(G).weeks.find((w) => w.kind === 'taper')?.monday ?? MON;
    expect(ladderSteps(G, taper, { split: true, days: 3 })).toEqual([]);
  });
  it('step 3: the shortest easy run out while 2 runs stay; at two runs, easy runs a third shorter', () => {
    const runs = goalRuns(G, build);
    expect(lighterRuns(runs, 3).length).toBe(runs.length - 1);
    const two: Goal = { ...G, dist: '10k', days: [3, 6], longDay: 6 },
      w = buildGoal(two).weeks.find((x) => x.kind === 'build')?.monday ?? MON,
      r2 = goalRuns(two, w),
      l2 = lighterRuns(r2, 3);
    expect(l2.length).toBe(2);
    expect(l2.find((r) => r.kind === 'easy')?.mins).toBeLessThan(r2.find((r) => r.kind === 'easy')?.mins ?? 0);
  });
});

describe('the week, dated by its Monday', () => {
  const plan = (lighter?: Record<string, number>): CardioPlan => ({
    ...defaultCardio(MON),
    own: true,
    goal: { ...G, ...(lighter ? { lighter } : {}) },
  });
  it('step 5: an easy run out, half the hard repeats, the long run a third shorter; other weeks as planned', () => {
    const a = weekPlan({ plan: plan(), date: build }),
      b = weekPlan({ plan: plan({ [build]: 5 }), date: build });
    expect(b.sessions.length).toBe(a.sessions.length - 1);
    const hardA = a.sessions.find((s) => s.hard),
      hardB = b.sessions.find((s) => s.hard);
    expect(hardB?.mins ?? 0).toBeLessThan(hardA?.mins ?? 0);
    const longA = a.sessions.find((s) => s.type === 'long')?.mins ?? 0,
      longB = b.sessions.find((s) => s.type === 'long')?.mins ?? 0;
    expect(longB).toBe(Math.max(5, Math.round((longA * 2) / 3 / 5) * 5));
    expect(b.sessions.filter((s) => s.act === 'run').length).toBeGreaterThanOrEqual(2);
    const next = addD(build, 7);
    expect(weekPlan({ plan: plan({ [build]: 5 }), date: next })).toEqual(weekPlan({ plan: plan(), date: next }));
  });
});

/** A person on Push, pull, legs with this goal, today in its build week. */
function person(step: number): string {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${addD(build, 2)}T10:00:00`));
  const t = today();
  let key = '';
  setDocs({}, (c) => {
    let x = ok(chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 5], level: 'some' }, MON));
    x = ok(
      saveCardio(
        x,
        { ...defaultCardio(MON), own: true, goal: { ...G, ...(step ? { lighter: { [wkStart(t)]: step } } : {}) } },
        MON,
      ),
    );
    Object.assign(c, x);
    key = x.order[0] ?? '';
  });
  return key;
}
describe('the gym in a lighter week', () => {
  it('step 1: accessories out, main lifts at 2 sets', () => {
    const k = person(1),
      got = exFor(k, today()),
      all = cfg().workouts[k]?.items ?? [];
    expect(got.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThan(all.length);
    for (const e of got) {
      expect(isMainLift(e.id)).toBe(true);
      expect(e.sets).toBeLessThanOrEqual(2);
    }
  });
  it('step 2: one gym session this week (the floor)', () => {
    person(2);
    expect(liftPlan(today(), 3).lifts).toBe(1);
    person(1);
    expect(liftPlan(today(), 3).lifts).toBe(3);
  });
});

describe('the card’s words (mockup 5)', () => {
  it('step by step', () => {
    expect(lighterWords(G, build, 1, 3)).toBe(
      'Gym accessories are out and main lifts are at 2 sets. Runs stay the same.',
    );
    expect(lighterWords(G, build, 2, 3)).toBe(
      'One gym session instead of three, with accessories out and main lifts at 2 sets. Runs stay the same.',
    );
    expect(lighterWords(G, build, 3, 3)).toMatch(
      /^One gym session instead of three, .* \w+day’s easy run comes out\.$/,
    );
    expect(lighterWords(G, build, 5, 0)).toMatch(
      /easy run comes out\. \w+day’s hard run has half the (repeats|hard minutes)\. The long run is a third shorter\.$/,
    );
  });
  it('says nothing of easy runs when the week has none (a long run only)', () => {
    const one: Goal = { ...G, days: [6] },
      w = buildGoal(one).weeks.find((x) => x.kind === 'build')?.monday ?? MON;
    expect(goalRuns(one, w).some((r) => r.kind === 'easy')).toBe(false);
    expect(ladderSteps(one, w, { split: true, days: 2 })).toEqual([1, 2, 5]);
    expect(lighterWords(one, w, 5, 2)).toBe(
      'One gym session instead of two, with accessories out and main lifts at 2 sets. The long run is a third shorter.',
    );
  });
});
