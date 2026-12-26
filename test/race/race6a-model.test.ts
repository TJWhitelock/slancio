// Race plans batch 6a (21 Dec), the model: a goal plan keeps its gym days (and the split it switched from), its gym
// easier weeks lined up, leg exercises added "after the race" and its lighter weeks. Format 28: an older app's
// cleanGoal drops them, so they are carried where the same goal comes back without them, on the plan and in each dated
// change's copy. Made-up data only.
import { describe, expect, it } from 'vitest';
import { carryForward, FMT, unknownTo, FMT_PLANBY } from '../../src/shared/model/carry.ts';
import { type CardioPlan, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { cleanGoal, type Goal } from '../../src/shared/model/goalplan.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON } from '../fixtures.ts';

// biome-ignore lint/suspicious/noExplicitAny: a saved plan's JSON, read loosely
type Loose = Record<string, any>;
const G: Goal = { dist: 'half', date: addD(MON, 7 * 12 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON };
const MORE: Pick<Goal, 'gym' | 'lineUp' | 'later' | 'lighter'> = {
  gym: { n: 2, was: { id: 'ppl3', weekdays: [1, 3, 5] } },
  lineUp: true,
  later: ['lowerA:split_squat'],
  lighter: { [addD(MON, 14)]: 2 },
};

describe('the goal’s new parts', () => {
  it('are kept by cleanGoal', () => {
    expect(cleanGoal({ ...G, ...MORE })).toEqual({ ...G, ...MORE });
  });
  it('junk goes: a gym number out of range, a bad split, a day that isn’t a Monday, a step past 5', () => {
    const g = cleanGoal({
      ...G,
      gym: { n: 4 },
      lineUp: 'yes',
      later: ['no colon', 3, 'a:b'],
      lighter: { [addD(MON, 1)]: 2, [addD(MON, 7)]: 6, [addD(MON, 14)]: 1 },
    });
    expect(g?.gym).toBeUndefined();
    expect(g?.lineUp).toBeUndefined();
    expect(g?.later).toEqual(['a:b']);
    expect(g?.lighter).toEqual({ [addD(MON, 14)]: 1 });
    expect(cleanGoal({ ...G, gym: { n: 0, was: { id: 'PPL 3', weekdays: [1] } } })?.gym).toEqual({ n: 0 });
  });
});

/** The account's plan: a goal plan with the new parts, changed once on a later day (so the history holds a copy). */
function stored(): Loose {
  const c = defaultCfg();
  c.settings.start = MON;
  const plan: CardioPlan = { ...defaultCardio(MON), own: true, goal: { ...G, ...MORE } };
  const a = saveCardio(c, plan, MON);
  if (!a.ok) throw new Error(a.problem);
  const b = saveCardio(a.cfg, { ...plan, goal: { ...G, ...MORE, pickups: true } }, addD(MON, 7));
  if (!b.ok) throw new Error(b.problem);
  return cleanCfg(JSON.parse(JSON.stringify(b.cfg))) as unknown as Loose;
}
/** As a format 27 app saves it: its cleanGoal drops the new parts, live and in the history's copies. */
function older(s: Loose): Loose {
  const x = JSON.parse(JSON.stringify(s)) as Loose;
  const strip = (g: Loose | undefined) => {
    if (g) for (const k of ['gym', 'lineUp', 'later', 'lighter']) delete g[k];
  };
  strip(x.exercise.cardio.goal);
  for (const ch of x.history?.changes ?? []) strip(ch.before?.exercise?.cardio?.goal);
  return x;
}

describe('format 28 carries them for an older app', () => {
  it('the format, and what a format 27 save can’t know', () => {
    expect(FMT).toBe(FMT_PLANBY);
    expect(unknownTo('cfg', 27)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 28)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 29)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
  });
  it('the fixture has them live and in the history', () => {
    const s = stored();
    expect(s.exercise.cardio.goal).toMatchObject(MORE);
    const ch = (s.history.changes as Loose[]).find((x) => x.before?.exercise?.cardio?.goal);
    expect(ch?.before.exercise.cardio.goal).toMatchObject(MORE);
  });
  it('a format 27 save of the same goal keeps them, live and in the history', () => {
    const s = stored(),
      out = cleanCfg(carryForward('cfg', older(s), s, unknownTo('cfg', 27))) as unknown as Loose;
    expect(out.exercise.cardio.goal).toMatchObject(MORE);
    const ch = (out.history.changes as Loose[]).find((x) => x.before?.exercise?.cardio?.goal);
    expect(ch?.before.exercise.cardio.goal).toMatchObject(MORE);
  });
  it('a goal that app changed is its own: nothing carried', () => {
    const s = stored(),
      o = older(s);
    o.exercise.cardio.goal.longDay = 4;
    const out = cleanCfg(carryForward('cfg', o, s, unknownTo('cfg', 27))) as unknown as Loose;
    expect(out.exercise.cardio.goal.gym).toBeUndefined();
    expect(out.exercise.cardio.goal.longDay).toBe(4);
  });
  it('a format 25 save keeps Meal preferences, the stretch answers and the goal parts together', () => {
    const s = stored();
    s.settings.foodPrefs = { moderateProtein: true };
    s.settings.stretchEnd = 10;
    s.settings.stretchTick = 'always';
    const o = older(s);
    delete o.settings.foodPrefs;
    delete o.settings.stretchEnd;
    delete o.settings.stretchTick;
    const out = cleanCfg(carryForward('cfg', o, s, unknownTo('cfg', 25))) as unknown as Loose;
    expect(out.settings.foodPrefs).toEqual({ moderateProtein: true });
    expect(out.settings.stretchEnd).toBe(10);
    expect(out.settings.stretchTick).toBe('always');
    expect(out.exercise.cardio.goal).toMatchObject(MORE);
  });
  it('a format 28 save is taken as it is (a removal included)', () => {
    const s = stored(),
      out = cleanCfg(carryForward('cfg', older(s), s, unknownTo('cfg', 28))) as unknown as Loose;
    expect(out.exercise.cardio.goal.gym).toBeUndefined();
  });
});
