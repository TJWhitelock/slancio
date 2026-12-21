// Race plans 6a, D1: with "Line up your gym easier weeks with the plan's?" answered Yes, the gym's easier weeks are
// the goal plan's easier weeks from its start to race week, then the split's own cycle again; without it, the split's
// own cycle throughout. Dated: a week reads the plan as its Monday had it. Made-up data only.
import { describe, expect, it } from 'vitest';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { easierGymWeek } from '../../src/shared/model/exercise.ts';
import { chooseSplit, easierOn, exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { buildGoal, easierWeekNos, type Goal } from '../../src/shared/model/goalplan.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON } from '../fixtures.ts';

const ok = (r: { ok: true; cfg: Cfg } | { ok: false; problem: string }): Cfg => {
  if (!r.ok) throw new Error(r.problem);
  return r.cfg;
};
const G: Goal = { dist: 'marathon', date: addD(MON, 7 * 17 + 6), days: [2, 4, 6], longDay: 6, from: 90, start: MON };
function person(lineUp: boolean): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  const s = ok(chooseSplit(c, { id: 'ppl3', weekdays: [1, 3, 5], level: 'some' }, MON));
  return ok(saveCardio(s, { ...defaultCardio(MON), own: true, goal: lineUp ? { ...G, lineUp: true } : G }, MON));
}

describe('D1: lining up the gym’s easier weeks', () => {
  it('the plan’s easier weeks by number', () => {
    const nos = easierWeekNos(G);
    expect(nos.length).toBeGreaterThan(1);
    expect(nos).toEqual(
      buildGoal(G)
        .weeks.filter((w) => w.kind === 'easier')
        .map((w) => w.no),
    );
  });
  it('Yes: every week of the plan is easier for the gym exactly when it is for the runs', () => {
    const c = person(true),
      p = exerciseOf(c).plan,
      weeks = buildGoal(G).weeks;
    for (const w of weeks) expect(easierGymWeek(p, w.monday), w.monday).toBe(w.kind === 'easier');
    // easierOn (dated) agrees.
    for (const w of weeks) expect(easierOn(c, w.monday)).toBe(w.kind === 'easier');
  });
  it('No: the split’s own cycle, which differs from the plan’s', () => {
    const c = person(false),
      p = exerciseOf(c).plan,
      weeks = buildGoal(G).weeks;
    expect(weeks.some((w) => easierGymWeek(p, w.monday) !== (w.kind === 'easier'))).toBe(true);
  });
  it('after the race, the split’s own cycle again', () => {
    const lined = exerciseOf(person(true)).plan,
      own = exerciseOf(person(false)).plan;
    for (let k = 1; k < 12; k++) {
      const d = addD(G.date ?? MON, 7 * k + 1);
      expect(easierGymWeek(lined, d)).toBe(easierGymWeek(own, d));
    }
  });
});
