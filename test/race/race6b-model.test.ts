// Race plans batch 6b (22 Dec), the model: a goal's walk breaks in long runs (`wr`), its recent time (`recent`), a new
// marathon plan's long run (`top`), the cardio plan's steps in hard sessions (`steps`), and ride and pool-swim goals.
// Format 29: an older app's cleanGoal drops the new parts and deletes a ride or swim goal (its distance unknown), so
// they are carried back where its save comes without them, on the plan and in each dated change's copy. Made-up data.
import { describe, expect, it } from 'vitest';
import { carryForward, FMT, unknownTo, FMT_PLANBY } from '../../src/shared/model/carry.ts';
import { type CardioPlan, cleanCardio, defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { saveCardio } from '../../src/shared/model/exerciseplan.ts';
import { cleanGoal, type Goal } from '../../src/shared/model/goalplan.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON } from '../fixtures.ts';

// biome-ignore lint/suspicious/noExplicitAny: a saved plan's JSON, read loosely
type Loose = Record<string, any>;
const HALF: Goal = { dist: 'half', date: addD(MON, 7 * 12 + 6), days: [2, 4, 6], longDay: 6, from: 60, start: MON };
const NEW: Pick<Goal, 'wr' | 'recent'> = {
  wr: [4, 1],
  recent: { d: '10k', mins: 63, on: addD(MON, -10) },
};
const RIDE: Goal = { dist: 'ride100', date: addD(MON, 7 * 12 + 6), days: [2, 4, 6], longDay: 6, from: 75, start: MON };

describe('the goal’s 6b parts', () => {
  it('cleanGoal keeps walk breaks, a recent time and a marathon’s long run', () => {
    expect(cleanGoal({ ...HALF, ...NEW })).toEqual({ ...HALF, ...NEW });
    const m = { ...HALF, dist: 'marathon' as const, from: 120, top: 210 };
    expect(cleanGoal(m)).toEqual(m);
  });
  it('junk goes: a ratio not offered, a recent time out of range, a top not on 5 minutes or past 210', () => {
    const g = cleanGoal({ ...HALF, wr: [7, 3], recent: { d: 'marathon', mins: 200, on: MON } });
    expect(g?.wr).toBeUndefined();
    expect(g?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, recent: { ...NEW.recent, mins: 5 } })?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, recent: { ...NEW.recent, on: '2026-02-30' } })?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, dist: 'marathon', top: 212 })?.top).toBeUndefined();
    expect(cleanGoal({ ...HALF, dist: 'marathon', top: 215 })?.top).toBeUndefined();
    expect(cleanGoal({ ...HALF, top: 210 })?.top).toBeUndefined();
  });
  it('a recent time only on 10k and half plans', () => {
    expect(cleanGoal({ ...HALF, dist: '10k', ...NEW })?.recent).toEqual(NEW.recent);
    expect(cleanGoal({ ...HALF, dist: '5k', ...NEW })?.recent).toBeUndefined();
    expect(cleanGoal({ ...HALF, dist: 'marathon', from: 120, ...NEW })?.recent).toBeUndefined();
  });
  it('ride and swim goals are kept, without running’s own parts', () => {
    expect(cleanGoal(RIDE)).toEqual(RIDE);
    expect(cleanGoal({ ...RIDE, newer: true, walk: true, pickups: true, ...NEW })).toEqual(RIDE);
    const swim: Goal = { ...RIDE, dist: 'swim1500', from: 600 };
    expect(cleanGoal(swim)).toEqual(swim);
    // A swim's longest swim is in metres: from 400 m without stopping.
    expect(cleanGoal({ ...swim, from: 100 })?.from).toBe(400);
    expect(cleanGoal({ ...RIDE, from: 300 })?.from).toBe(300);
  });
  it('the steps in hard sessions on the cardio plan', () => {
    const p = cleanCardio({ ...defaultCardio(MON), steps: { noStart: true, noAfter: 'yes' } });
    expect(p?.steps).toEqual({ noStart: true });
    expect(cleanCardio({ ...defaultCardio(MON), steps: {} })?.steps).toBeUndefined();
  });
});

/** The account's plan: `goal` (and the steps switched), changed once on a later day so the history holds a copy. */
function stored(goal: Goal): Loose {
  const c = defaultCfg();
  c.settings.start = MON;
  const plan: CardioPlan = { ...defaultCardio(MON), own: true, goal, steps: { noAfter: true } };
  const a = saveCardio(c, plan, MON);
  if (!a.ok) throw new Error(a.problem);
  const b = saveCardio(a.cfg, { ...plan, goal: { ...goal, lineUp: true } }, addD(MON, 7));
  if (!b.ok) throw new Error(b.problem);
  return cleanCfg(JSON.parse(JSON.stringify(b.cfg))) as unknown as Loose;
}
/** As a format 28 app saves it: its cleanGoal drops 6b's parts (and a ride or swim goal whole), live and in the
 *  history's copies, and its cleanCardio drops the steps. */
function older(s: Loose): Loose {
  const x = JSON.parse(JSON.stringify(s)) as Loose;
  const strip = (c: Loose | undefined) => {
    if (!c) return;
    delete c.steps;
    if (c.goal && !['5k', '10k', 'half', 'marathon'].includes(c.goal.dist)) delete c.goal;
    else if (c.goal) for (const k of ['wr', 'wrOff', 'recent', 'top']) delete c.goal[k];
  };
  strip(x.exercise.cardio);
  for (const ch of x.history?.changes ?? []) strip(ch.before?.exercise?.cardio);
  return x;
}
const copies = (s: Loose): Loose[] =>
  (s.history.changes as Loose[]).map((c) => c.before?.exercise?.cardio).filter(Boolean);

describe('format 29 carries them for an older app', () => {
  it('the format, and what a format 28 save can’t know', () => {
    expect(FMT).toBe(FMT_PLANBY);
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
  });
  it('a format 28 save of the same goal keeps walk breaks, the recent time and the steps, live and in the history', () => {
    const s = stored({ ...HALF, ...NEW }),
      o = older(s);
    expect(o.exercise.cardio.goal.wr).toBeUndefined();
    const out = carryForward('cfg', o, s, unknownTo('cfg', 28)) as Loose;
    expect(out.exercise.cardio.goal).toMatchObject(NEW);
    expect(out.exercise.cardio.steps).toEqual({ noAfter: true });
    for (const c of copies(out)) {
      expect(c.goal).toMatchObject(NEW);
      expect(c.steps).toEqual({ noAfter: true });
    }
    // And it survives the app's own cleaning.
    expect((cleanCfg(out) as unknown as Loose).exercise.cardio.goal).toMatchObject(NEW);
  });
  it('a walk-break finish plan’s walk breaks switched off stay off after a format 28 save', () => {
    const s = stored({ ...HALF, walk: true, wrOff: true }),
      out = carryForward('cfg', older(s), s, unknownTo('cfg', 28)) as Loose;
    expect(out.exercise.cardio.goal).toMatchObject({ walk: true, wrOff: true });
    for (const c of copies(out)) expect(c.goal.wrOff).toBe(true);
  });
  it('a ride goal the older app deleted comes back whole, live and in the history', () => {
    const s = stored(RIDE),
      o = older(s);
    expect(o.exercise.cardio.goal).toBeUndefined();
    const out = carryForward('cfg', o, s, unknownTo('cfg', 28)) as Loose;
    expect(out.exercise.cardio.goal).toEqual({ ...RIDE, lineUp: true });
    expect(copies(out).every((c) => c.goal?.dist === 'ride100')).toBe(true);
  });
  it('an older app changing the plan on a new date: that change’s copy keeps the ride goal and 6b’s parts', () => {
    // Review (6b): the new dated change has no stored twin, so the days before it read the plan as stored now.
    const later = (s: Loose): Loose => {
      const o = older(s);
      const r = saveCardio(o as never, { ...o.exercise.cardio, easyMins: 35 }, addD(MON, 14));
      if (!r.ok) throw new Error(r.problem);
      return JSON.parse(JSON.stringify(r.cfg)) as Loose;
    };
    const s = stored(RIDE),
      o = later(s);
    expect(o.history.changes.some((c: Loose) => c.on === addD(MON, 14))).toBe(true);
    const out = carryForward('cfg', o, s, unknownTo('cfg', 28)) as Loose;
    const cs = copies(out);
    expect(cs.length).toBeGreaterThanOrEqual(2);
    for (const c of cs) {
      expect(c.goal?.dist).toBe('ride100');
      expect(c.steps).toEqual({ noAfter: true });
    }
    const h = stored({ ...HALF, ...NEW }),
      ho = later(h);
    for (const c of copies(carryForward('cfg', ho, h, unknownTo('cfg', 28)) as Loose)) {
      expect(c.goal).toMatchObject(NEW);
      expect(c.steps).toEqual({ noAfter: true });
    }
  });
  it('a format 27 save gets both format 28’s parts and 6b’s back', () => {
    const s = stored({ ...RIDE, gym: { n: 2 } }),
      o = older(s);
    const out = carryForward('cfg', o, s, unknownTo('cfg', 27)) as Loose;
    expect(out.exercise.cardio.goal).toMatchObject({ dist: 'ride100', gym: { n: 2 } });
  });
  it('a goal the older app changed is its own: no parts carried onto another goal', () => {
    const s = stored({ ...HALF, ...NEW }),
      o = older(s);
    o.exercise.cardio.goal.date = addD(HALF.date as string, 7);
    const out = carryForward('cfg', o, s, unknownTo('cfg', 28)) as Loose;
    expect(out.exercise.cardio.goal.wr).toBeUndefined();
    // A run goal the older app started over a stored ride goal is its own too.
    const r = stored(RIDE),
      ro = older(r);
    ro.exercise.cardio.goal = { ...HALF };
    expect((carryForward('cfg', ro, r, unknownTo('cfg', 28)) as Loose).exercise.cardio.goal.dist).toBe('half');
  });
  it('a format 29 save is taken as it is: a removal stays removed', () => {
    const s = stored(RIDE),
      o = older(s);
    // (Format 30's Your own carry looks at a format 29 save too, and leaves it as it is here.)
    expect(carryForward('cfg', o, s, unknownTo('cfg', 29))).toEqual(o);
  });
});
