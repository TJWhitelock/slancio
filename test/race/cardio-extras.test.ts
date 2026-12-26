// Leftovers batch 5, cardio extras (23 Dec, Recommended): a 2 km row goal from the same builder as 6b's ride and
// pool-swim goals (running list #29, race plan Q10 "row later"), rows by the metre, no hard row in the first four
// weeks; a row's own split per 500 m on a row logged with a time and a distance, no target (#30); saved routes, a name
// and a distance kept in settings and offered when logging (#30); and "To work" on a ride, an easy ride that is never
// planned (#30, §5.3.5). Format 32 (#155 has 31) carries the row goal, the routes and the tick for an older app. Made-up
// data only.
import { describe, expect, it } from 'vitest';
import { carryForward, FMT, unknownTo, FMT_PLANBY } from '../../src/shared/model/carry.ts';
import {
  type CardioPlan,
  cleanLog,
  defaultCardio,
  keepRoute,
  MAX_ROUTES,
  routeFull,
  tickLog,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { cardioCards } from '../../src/shared/model/cardiocards.ts';
import { emptyStore } from '../../src/shared/model/coach.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { exerciseOf, saveCardio } from '../../src/shared/model/exerciseplan.ts';
import {
  buildGoal,
  cleanGoal,
  finishedFrom,
  fitWords,
  GOAL_WORDS,
  type Goal,
  goalAct,
  longSteps,
  ROW_DISTS,
  TARGET,
} from '../../src/shared/model/goalplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { goalKeyDays } from '../../src/shared/model/gymdays.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { logDist, rowSplit, weekWords } from '../../src/app/lib/cardiowords.ts';
import { longestOf } from '../../src/app/lib/exercise.ts';
import { MON, useDocs } from '../fixtures.ts';

// biome-ignore lint/suspicious/noExplicitAny: a saved plan's JSON, read loosely
type Loose = Record<string, any>;
const ROW: Goal = { dist: 'row2000', days: [2, 4, 6], longDay: 6, from: 800, start: MON };
const longs = (g: Goal): (number | string)[] =>
  buildGoal(g).weeks.map((w) => (w.kind === 'easier' ? `(${w.long})` : (w.long ?? w.kind)));

describe('a 2 km row goal', () => {
  it('is a row, in its own group, to 2000 m', () => {
    expect(ROW_DISTS).toEqual(['row2000']);
    expect(GOAL_WORDS.row2000).toBe('2 km row');
    expect(goalAct('row2000')).toBe('row');
    expect(TARGET.row2000).toBe(2000);
  });
  it('long rows in metres: 10% or 100 m, 200 m past 1000 m, with an easier week after every four', () => {
    expect(longSteps(800, 2000, 'row').map((s) => (s.easier ? `(${s.long})` : s.long))).toEqual([
      900,
      1000,
      1200,
      1400,
      '(950)',
      1600,
      1800,
      2000,
    ]);
    expect(longs({ ...ROW, date: addD(MON, 7 * 8 + 6) })).toEqual([
      900,
      1000,
      1200,
      1400,
      '(950)',
      1600,
      1800,
      2000,
      'race',
    ]);
  });
  it('no hard row in the first four weeks; with three days, one a week after', () => {
    const w = buildGoal({ ...ROW, date: addD(MON, 7 * 8 + 6) }).weeks;
    expect(w.slice(0, 4).some((x) => x.hard)).toBe(false);
    expect(w[5]?.hard).toBe('intervals');
    expect(buildGoal({ ...ROW, days: [2, 6] }).weeks.some((x) => x.hard)).toBe(false);
  });
  it('the week: rows by the metre, the long one without stopping, the event on its day', () => {
    const g: Goal = { ...ROW, date: addD(MON, 7 * 8 + 6) },
      plan: CardioPlan = {
        ...defaultCardio(MON),
        own: true,
        goal: g,
        fixed: [{ id: 'c1', day: 0, act: 'run', type: 'easy', mins: 30 }],
      };
    const wk = weekPlan({ plan, date: MON });
    const long = wk.sessions.find((s) => s.type === 'long');
    expect(long).toMatchObject({ act: 'row', km: 0.9, desc: '900 m without stopping, easy' });
    expect(wk.sessions.find((s) => s.type === 'easy' && s.act === 'row')?.desc).toBe('550 m, easy');
    expect(wk.sessions.find((s) => s.id === 'c1')?.act).toBe('run');
    expect(weekPlan({ plan, date: g.date as string }).sessions.find((s) => s.id === 'race')).toMatchObject({
      act: 'row',
      desc: 'Event day: 2 km row',
    });
  });
  it('the date check and the weeks speak of rows, in metres', () => {
    const g: Goal = { ...ROW, date: addD(MON, 7 * 4 + 6) },
      b = buildGoal(g);
    expect(b.fit).toBe('short');
    expect(fitWords(g, b)).toBe(
      'There are 5 weeks to go. Stepping up from your 800 m row gets to about 1400 m by then.',
    );
    expect(weekWords({ monday: MON, kind: 'build', long: 900, easy: 550, no: 1 }, g)).toBe('Long row 900 m');
    expect(weekWords({ monday: MON, kind: 'after', easy: 550, no: 11 }, g)).toBe('Easy rows after the event');
    expect(goalKeyDays({ ...ROW, date: addD(MON, 7 * 8 + 6) }).map((k) => k.name)).toEqual(['hard row', 'long row']);
  });
  it('cleanGoal keeps it, from 500 m to 5000 m, without running’s own parts', () => {
    expect(cleanGoal(ROW)).toEqual(ROW);
    expect(cleanGoal({ ...ROW, newer: true, walk: true, pickups: true })).toEqual(ROW);
    expect(cleanGoal({ ...ROW, from: 100 })?.from).toBe(500);
    expect(cleanGoal({ ...ROW, from: 9000 })?.from).toBe(5000);
  });
  it('Plan finished: keep these rows, by the metre', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.goals = defaultGoals();
    const g: Goal = { ...ROW, from: 600, date: addD(MON, 7 * 8 + 6) },
      r = saveCardio(c, { ...defaultCardio(MON), own: true, goal: g }, MON);
    if (!r.ok) throw new Error(r.problem);
    const card = cardioCards({ cfg: r.cfg, store: emptyStore(), today: finishedFrom(g) ?? '', longest: null })[0];
    expect(card).toMatchObject({
      body: 'Rows on Tuesday, Thursday and Saturday, with a 600 m long row.',
      label: 'Keep these rows as my week',
    });
    const k = card?.accept({ cfg: r.cfg, store: emptyStore(), today: finishedFrom(g) ?? '', record: (_a, b) => b });
    if (!k?.ok) throw new Error('not accepted');
    const kept = (exerciseOf(k.cfg).plan?.cardio?.fixed ?? []) as Loose[];
    expect(kept.map((s) => [s.act, s.day, s.km, s.mins])).toEqual([
      ['row', 2, 0.4, undefined],
      ['row', 4, 0.4, undefined],
      ['row', 6, 0.6, undefined],
    ]);
  });
});

describe('a row’s split', () => {
  it('per 500 m on a row logged with a time and a distance', () => {
    expect(rowSplit({ act: 'row', mins: 25, km: 6 })).toBe('2:05 /500 m');
    expect(rowSplit({ act: 'row', mins: 8, km: 2 })).toBe('2:00 /500 m');
  });
  it('nothing without both, or on anything but a row', () => {
    expect(rowSplit({ act: 'row', mins: 25 })).toBeNull();
    expect(rowSplit({ act: 'row', km: 6 })).toBeNull();
    expect(rowSplit({ act: 'run', mins: 25, km: 5 })).toBeNull();
  });
});

describe('review: rows by the metre when logged too', () => {
  it('a row’s logged distance reads in metres; a run’s in km', () => {
    expect(logDist({ act: 'row', km: 6 })).toBe('6000 m');
    expect(logDist({ act: 'row', km: 2.25 })).toBe('2250 m');
    expect(logDist({ act: 'run', km: 5 })).toBe('5 km');
  });
  it('a logged row over 5000 m fills the row goal’s longest row at 5000, so Save works', () => {
    useDocs({ '2026-12-14': { cardio: [{ id: 'x1', act: 'row', mins: 25, km: 6 }] } });
    expect(longestOf('2026-12-16', 'row')).toBe(5000);
    useDocs({ '2026-12-14': { cardio: [{ id: 'x1', act: 'row', mins: 10, km: 2.1 }] } });
    expect(longestOf('2026-12-16', 'row')).toBe(2100);
  });
});

describe('rides to work', () => {
  it('a ride logged as to work is kept as an easy ride', () => {
    expect(cleanLog({ id: 'x1', act: 'cycle', type: 'easy', mins: 25, work: true })).toEqual({
      id: 'x1',
      act: 'cycle',
      type: 'easy',
      mins: 25,
      work: true,
    });
    expect(tickLog([], { id: 'x1', act: 'cycle' }, { mins: 25, work: true })?.[0]).toMatchObject({
      type: 'easy',
      work: true,
    });
  });
  it('only on a ride, and only true', () => {
    expect(cleanLog({ id: 'x1', act: 'run', mins: 25, work: true })?.work).toBeUndefined();
    expect(cleanLog({ id: 'x1', act: 'cycle', mins: 25, work: 'yes' })?.work).toBeUndefined();
  });
  it('ticking the ride again without it takes it off', () => {
    const was = tickLog([], { id: 'x1', act: 'cycle' }, { mins: 25, work: true }) ?? [];
    expect(tickLog(was, { id: 'x1', act: 'cycle' }, { mins: 25 })?.[0]?.work).toBeUndefined();
  });
});

describe('saved routes', () => {
  it('settings keep up to 12, each a name and a distance', () => {
    const c = defaultCfg();
    c.settings.routes = [{ n: 'Park loop', km: 5.2 }];
    expect((cleanCfg(JSON.parse(JSON.stringify(c))) as Loose).settings.routes).toEqual([{ n: 'Park loop', km: 5.2 }]);
    (c.settings as Loose).routes = [
      { n: '', km: 5 },
      { n: 'Canal', km: -1 },
      { n: 'x'.repeat(80), km: 3 },
      { n: 'Hill', km: 3.456 },
      'junk',
    ];
    expect((cleanCfg(JSON.parse(JSON.stringify(c))) as Loose).settings.routes).toEqual([{ n: 'Hill', km: 3.46 }]);
    (c.settings as Loose).routes = [];
    expect((cleanCfg(JSON.parse(JSON.stringify(c))) as Loose).settings.routes).toBeUndefined();
    expect(MAX_ROUTES).toBe(12);
  });
  it('keeping a route: a new name is added first; the same name (any case) takes the new distance', () => {
    const a = keepRoute(undefined, 'Park loop', 5.2);
    expect(a).toEqual([{ n: 'Park loop', km: 5.2 }]);
    const b = keepRoute(a, 'Canal', 8);
    expect(b).toEqual([
      { n: 'Canal', km: 8 },
      { n: 'Park loop', km: 5.2 },
    ]);
    expect(keepRoute(b, ' park LOOP ', 5.4)).toEqual([
      { n: 'park LOOP', km: 5.4 },
      { n: 'Canal', km: 8 },
    ]);
  });
  it('review: a full list takes no new route (none drops off); the same name still takes its new distance', () => {
    const full = Array.from({ length: 12 }, (_, i) => ({ n: `R${i}`, km: 1 }));
    expect(keepRoute(full, 'New', 2)).toEqual(full);
    expect(keepRoute(full, 'R5', 2)[0]).toEqual({ n: 'R5', km: 2 });
    expect(keepRoute(full, 'R5', 2)).toHaveLength(12);
    expect(routeFull(full, 'New')).toBe(true);
    expect(routeFull(full, 'r5')).toBe(false);
  });
  it('review: a distance the route can’t keep never deletes the route of that name; routes go as far as logs', () => {
    const a = keepRoute(undefined, 'Park loop', 5.2);
    expect(keepRoute(a, 'Park loop', 1500)).toEqual(a);
    expect(keepRoute(a, 'Park loop', 0)).toEqual(a);
    expect(keepRoute(a, 'Park loop', 800)).toEqual([{ n: 'Park loop', km: 800 }]);
  });
});

/** The account's plan with a row goal, changed once on a later day so the history holds a copy. */
function stored(): Loose {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.routes = [{ n: 'Park loop', km: 5.2 }];
  const plan: CardioPlan = { ...defaultCardio(MON), own: true, goal: ROW };
  const a = saveCardio(c, plan, MON);
  if (!a.ok) throw new Error(a.problem);
  const b = saveCardio(a.cfg, { ...plan, goal: { ...ROW, lineUp: true } }, addD(MON, 7));
  if (!b.ok) throw new Error(b.problem);
  return cleanCfg(JSON.parse(JSON.stringify(b.cfg))) as unknown as Loose;
}
/** As a format 31 app saves it: its cleanGoal deletes a row goal (its distance unknown), live and in the history's
 *  copies, and its settings have no routes. */
function older(s: Loose): Loose {
  const x = JSON.parse(JSON.stringify(s)) as Loose;
  const strip = (c: Loose | undefined) => {
    if (c?.goal?.dist === 'row2000') delete c.goal;
  };
  strip(x.exercise.cardio);
  for (const ch of x.history?.changes ?? []) strip(ch.before?.exercise?.cardio);
  delete x.settings.routes;
  return x;
}

describe('format 32 carries them for an older app', () => {
  it('the format, and what a format 31 save can’t know', () => {
    // Workout extras (33) come after: a format 31 save can't know theirs either.
    expect(FMT).toBe(FMT_PLANBY);
    expect(unknownTo('cfg', 31)).toEqual([
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('m-2026-12', 31)).toEqual(['cardio.work', 'gym.lite', 'gym.eff', 'study.more']);
  });
  it('a row goal the older app deleted comes back whole, live and in the history; the routes stay', () => {
    const s = stored(),
      o = older(s);
    const out = carryForward('cfg', o, s, unknownTo('cfg', 31)) as Loose;
    expect(out.exercise.cardio.goal).toEqual({ ...ROW, lineUp: true });
    const copies = (out.history.changes as Loose[]).map((c) => c.before?.exercise?.cardio).filter(Boolean);
    expect(copies.length).toBeGreaterThanOrEqual(1);
    expect(copies.every((c) => c.goal?.dist === 'row2000')).toBe(true);
    expect(out.settings.routes).toEqual([{ n: 'Park loop', km: 5.2 }]);
  });
  it('a format 28 save gets a row goal back too', () => {
    const s = stored();
    expect((carryForward('cfg', older(s), s, unknownTo('cfg', 28)) as Loose).exercise.cardio.goal.dist).toBe('row2000');
  });
  it('a goal the older app started over the row goal is its own', () => {
    const s = stored(),
      o = older(s);
    o.exercise.cardio.goal = { dist: '5k', days: [2, 4], longDay: 4, from: 30, start: MON };
    expect((carryForward('cfg', o, s, unknownTo('cfg', 31)) as Loose).exercise.cardio.goal.dist).toBe('5k');
  });
  it('a format 32 save is taken as it is: a removal stays removed', () => {
    const s = stored(),
      o = older(s);
    expect(carryForward('cfg', o, s, unknownTo('cfg', 32))).toEqual(o);
  });
  it('a ride’s “to work” comes back on the same ride saved without it', () => {
    const D = '2026-12-15',
      st = { [D]: cleanDay({ cardio: [{ id: 'x1', act: 'cycle', type: 'easy', mins: 25, work: true }] }) },
      save = { [D]: { cardio: [{ id: 'x1', act: 'cycle', type: 'easy', mins: 25 }] } },
      out = carryForward('m-2026-12', save, st, unknownTo('m-2026-12', 31)) as Loose;
    expect(out[D].cardio[0].work).toBe(true);
    // Another session in its place is its own.
    const other = { [D]: { cardio: [{ id: 'x1', act: 'run', mins: 25 }] } };
    expect(
      (carryForward('m-2026-12', other, st, unknownTo('m-2026-12', 31)) as Loose)[D].cardio[0].work,
    ).toBeUndefined();
  });
});
