// Workout extras (leftovers batch 3, 23 Dec; physio ranked list item 1, exercise reference 1-L, audit item 12): a hold
// on each rep and "each side" for any exercise, reps or seconds; "Lighter today" (half the sets, same weights, today
// only, never a "go up"); and the optional effort tap after an exercise's last set, which can only hold a weight back.
// An older app keeps all of it (format 33). Made-up data only.
import { describe, expect, it } from 'vitest';
import {
  carryForward,
  FMT,
  FMT_ROW,
  unknownTo,
  FMT_WORKOUT,
  FMT_STUDY2,
  FMT_LEAVE,
  FMT_PLANBY,
} from '../../src/shared/model/carry.ts';
import { emptyStore, progression, type CoachInput } from '../../src/shared/model/coach.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanOwn, fromSplit, setForm } from '../../src/shared/model/ownsplit.ts';
import type { Cfg, Day, Exercise, SetLog } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay, cleanWorkouts } from '../../src/shared/model/validate.ts';
import * as gymCh from '../../src/app/lib/changes/gym.ts';
import * as planCh from '../../src/app/lib/changes/plan.ts';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { exFor, lastSets, liteCuts, target } from '../../src/app/lib/plan.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import { MON, useDocs } from '../fixtures.ts';

// biome-ignore lint/suspicious/noExplicitAny: a saved plan's JSON, read loosely
type Loose = Record<string, any>;
const D = (n: number): string => addD(MON, n);
const ex = (id: string, n: string, o: Partial<Exercise> = {}): Exercise => ({
  id,
  n,
  sets: 3,
  lo: 6,
  hi: 10,
  w: null,
  step: 2.5,
  ...o,
});

describe('a hold on each rep, and each side', () => {
  it('kept with the workout: a hold of 2, 3, 5 or 10 seconds on reps only, and each side', () => {
    const w = cleanWorkouts({
      a: {
        name: 'A',
        items: [
          ex('split', 'Split squat', { hold: 3, side: true }),
          ex('plank', 'Side plank', { u: 'sec', lo: 20, hi: 30, hold: 3, side: true }),
          ex('row', 'Row', { hold: 7 }),
          ex('curl', 'Curl', { hold: '3' as never, side: 'yes' as never }),
        ],
      },
    });
    const [a, b, c, d] = w.a?.items ?? [];
    expect([a?.hold, a?.side]).toEqual([3, true]);
    // Seconds are held already: no hold on top, each side kept.
    expect([b?.hold, b?.side]).toEqual([undefined, true]);
    expect(c).not.toHaveProperty('hold');
    expect(d).not.toHaveProperty('hold');
    expect(d).not.toHaveProperty('side');
  });
  it('Settings › Workouts: a typed exercise counted in reps or seconds, a hold and each side', () => {
    useDocs();
    const k = cfg().order[0] ?? '',
      i = planCh.addExercise(k);
    const base = { n: 'Wall sit', sets: 3, lo: 8, hi: 12, w: null, step: 2.5, blk: '', cue: '' };
    planCh.saveExercise(k, i, { ...base, u: 'reps', hold: 3, side: true });
    expect(cfg().workouts[k]?.items[i]).toMatchObject({ hold: 3, side: true });
    expect(cfg().workouts[k]?.items[i]).not.toHaveProperty('u');
    planCh.saveExercise(k, i, { ...base, u: 'sec', lo: 20, hi: 40, hold: 3, side: false });
    const e = cfg().workouts[k]?.items[i];
    expect([e?.u, e?.lo, e?.hi]).toEqual(['sec', 20, 40]);
    expect(e).not.toHaveProperty('hold');
    expect(e).not.toHaveProperty('side');
  });
  it('a library exercise keeps the library’s unit: Your own or a rebuilt split would bring it back', () => {
    useDocs();
    const base = { n: 'Hip thrust', sets: 3, lo: 8, hi: 12, w: null, step: 2.5, blk: '', cue: '' };
    expect(planCh.unitFixed('hipthrust')).toBe(true);
    planCh.saveExercise('lowerA', 0, { ...base, u: 'sec', hold: 3 });
    expect(cfg().workouts.lowerA?.items[0]).not.toHaveProperty('u');
    expect(cfg().workouts.lowerA?.items[0]?.hold).toBe(3);
  });
  it('a typed exercise’s unit stays once sets are logged, and its history keeps it when a split replaces it', () => {
    useDocs({ [D(0)]: { gym: { choice: 'lowerA', done: true, sets: { wallsit: [{ w: null, r: 40 }] } } } }, (c) => {
      c.workouts.lowerA?.items.push(ex('wallsit', 'Wall sit', { u: 'sec', lo: 30, hi: 45 }));
    });
    expect(planCh.unitFixed('wallsit')).toBe(true);
    const i = (cfg().workouts.lowerA?.items.length ?? 0) - 1,
      base = { n: 'Wall sit', sets: 3, lo: 30, hi: 45, w: null, step: 0, blk: '', cue: '' };
    planCh.saveExercise('lowerA', i, { ...base, u: 'reps' });
    expect(cfg().workouts.lowerA?.items[i]?.u).toBe('sec');
    expect(exCh.chooseSplit({ id: 'fb3', aim: 'general', level: 'some' }, D(1)).ok).toBe(true);
    expect(cfg().retired.wallsit).toEqual({ n: 'Wall sit', u: 'sec' });
  });
  it('Your own: the library’s unit, a hold on reps and each side, kept when stored', () => {
    const own = fromSplit('fb3'),
      day = own.days[0]?.key ?? '',
      i = own.days[0]?.items.findIndex((e) => e.u !== 'sec') ?? 0;
    const r = setForm(own, day, i, { hold: 5, side: true });
    if (!r.ok) throw new Error(r.problem);
    expect(r.own.days[0]?.items[i]).toMatchObject({ hold: 5, side: true });
    // The split it was given is unchanged.
    expect(own.days[0]?.items[i]).not.toHaveProperty('hold');
    expect(cleanOwn(JSON.parse(JSON.stringify(r.own)))?.days[0]?.items[i]).toMatchObject({ hold: 5, side: true });
    const off = setForm(r.own, day, i, { hold: null, side: false });
    if (!off.ok) throw new Error(off.problem);
    expect(off.own.days[0]?.items[i]).not.toHaveProperty('hold');
    expect(off.own.days[0]?.items[i]).not.toHaveProperty('side');
    expect(setForm(own, day, i, { hold: 4 }).ok).toBe(false);
  });
});

describe('Lighter today', () => {
  it('today only: half the sets at the same weights, and back to all sets', () => {
    const d = D(0);
    useDocs({ [d]: { gym: { choice: 'lowerA' } } });
    const all = exFor('lowerA', d).map((e) => e.sets);
    expect(gymCh.liteToday(d, true)).toBe(true);
    expect(readDay(d).gym?.lite).toBe(true);
    const lite = exFor('lowerA', d);
    expect(lite.map((e) => e.sets)).toEqual(all.map((n) => Math.max(1, Math.ceil(n / 2))));
    expect(lite.map((e) => e.w)).toEqual(cfg().workouts.lowerA?.items.map((e) => e.w));
    // Another workout that day isn't made lighter.
    expect(exFor('upper', d).map((e) => e.sets)).toEqual(cfg().workouts.upper?.items.map((e) => e.sets));
    expect(gymCh.liteToday(d, false)).toBe(true);
    expect(readDay(d).gym).not.toHaveProperty('lite');
    expect(exFor('lowerA', d).map((e) => e.sets)).toEqual(all);
  });
  it('no workout chosen: nothing to make lighter', () => {
    useDocs({});
    expect(gymCh.liteToday(D(0), true)).toBe(false);
  });
  it('the next normal session reads as if a lighter day (with fewer sets) didn’t happen', () => {
    useDocs({
      [D(0)]: { gym: { choice: 'lowerA', done: true, sets: { hipthrust: sets(40, 12, 12, 12) } } },
      [D(3)]: { gym: { choice: 'lowerA', done: true, lite: true, sets: { hipthrust: sets(40, 12, 12) } } },
    });
    const e = cfg().workouts.lowerA?.items[0] as Exercise;
    expect(lastSets('hipthrust', D(7))?.d).toBe(D(0));
    expect(target(e, D(7)).txt).toBe('Stay at 40 kg');
  });
  it('a lighter day with every set done anyway counts as it is', () => {
    useDocs({
      [D(3)]: { gym: { choice: 'lowerA', done: true, lite: true, sets: { hipthrust: sets(40, 12, 12, 12) } } },
    });
    expect(lastSets('hipthrust', D(7))?.d).toBe(D(3));
  });
  it('offered only when it would take sets off', () => {
    const d = D(0);
    useDocs({ [d]: { gym: { choice: 'lowerA' } } }, (c) => {
      c.workouts.one = { name: 'One', lower: false, mins: 20, items: [ex('plank', 'Plank', { sets: 1 })] };
    });
    expect(liteCuts('lowerA', d)).toBe(true);
    expect(liteCuts('one', d)).toBe(false);
    expect(gymCh.liteToday(d, true)).toBe(true);
    expect(liteCuts('lowerA', d)).toBe(true);
  });
  it('kept with the day, cleaned', () => {
    expect(cleanDay({ gym: { choice: 'a', lite: true } } as never).gym?.lite).toBe(true);
    expect(cleanDay({ gym: { choice: 'a', lite: 'yes' } } as never).gym).not.toHaveProperty('lite');
  });
});

describe('the effort tap', () => {
  it('off until switched on in Settings › Exercise', () => {
    useDocs();
    expect(cfg().settings.effortTap).toBeUndefined();
    planCh.setEffortTap(true);
    expect(cfg().settings.effortTap).toBe(true);
    expect(cleanCfg(JSON.parse(JSON.stringify(cfg()))).settings.effortTap).toBe(true);
    planCh.setEffortTap(false);
    expect(cfg().settings).not.toHaveProperty('effortTap');
  });
  it('one answer an exercise a day; the same again clears it', () => {
    const d = D(0);
    useDocs({ [d]: { gym: { choice: 'lowerA' } } });
    gymCh.setEffort(d, 'hipthrust', 'all');
    expect(readDay(d).gym?.eff).toEqual({ hipthrust: 'all' });
    gymCh.setEffort(d, 'hipthrust', 'right');
    expect(readDay(d).gym?.eff).toEqual({ hipthrust: 'right' });
    gymCh.setEffort(d, 'hipthrust', 'right');
    expect(readDay(d).gym).not.toHaveProperty('eff');
  });
  it('kept with the day, known answers only', () => {
    const g = cleanDay({
      gym: { choice: 'a', eff: { squat: 'fail', bench: 'easy', row: 'hard', 'not an id': 'all' } },
    } as never).gym;
    expect(g?.eff).toEqual({ squat: 'fail', bench: 'easy' });
    expect(cleanDay({ gym: { choice: 'a', eff: { row: 'x' } } } as never).gym).not.toHaveProperty('eff');
  });
});

/* ----- the coach: a lighter day, and All out or Couldn't finish, never lead to "go up" ----- */
function plan(): Cfg {
  const c = defaultCfg();
  c.settings.start = MON;
  c.workouts = { a: { name: 'Day A', lower: true, mins: 45, items: [ex('squat', 'Back squat')] } };
  c.order = ['a'];
  c.settings.track = { ...c.settings.track, train: true };
  c.settings.taper = false;
  return c;
}
const sets = (w: number, ...reps: number[]): SetLog[] => reps.map((r) => ({ w, r }));
const at = (more: Partial<NonNullable<Day['gym']>> = {}): Day => ({
  gym: { choice: 'a', done: true, sets: { squat: sets(60, 10, 10, 10) }, ...more },
});
const input = (days: Record<string, Day>): CoachInput => ({
  cfg: plan(),
  days: Object.keys(days),
  dayOf: (d) => days[d],
  today: D(4),
  store: emptyStore(),
});
describe('the coach', () => {
  it('two sessions at the top: go up (the baseline)', () => {
    expect(progression(input({ [D(0)]: at(), [D(3)]: at() })).map((c) => c.id)).toEqual(['progression:squat']);
  });
  it('a session done lighter today is left out: it never leads to a go-up card', () => {
    const short = { lite: true as const, sets: { squat: sets(60, 10, 10) } };
    expect(progression(input({ [D(0)]: at(), [D(3)]: at(short) }))).toEqual([]);
    expect(progression(input({ [D(-3)]: at(), [D(0)]: at(short), [D(3)]: at() })).map((c) => c.id)).toEqual([
      'progression:squat',
    ]);
  });
  it('Lighter today tapped with every set done anyway: the session still counts', () => {
    expect(progression(input({ [D(0)]: at(), [D(3)]: at({ lite: true }) })).length).toBe(1);
    const short = at({ lite: true, sets: { squat: sets(60, 10, 10) } });
    expect(progression(input({ [D(0)]: at(), [D(3)]: short }))).toEqual([]);
  });
  it('All out or Couldn’t finish on either session holds the weight back; Easy and About right don’t', () => {
    for (const v of ['all', 'fail'] as const) {
      expect(progression(input({ [D(0)]: at(), [D(3)]: at({ eff: { squat: v } }) }))).toEqual([]);
      expect(progression(input({ [D(0)]: at({ eff: { squat: v } }), [D(3)]: at() }))).toEqual([]);
    }
    for (const v of ['easy', 'right'] as const)
      expect(progression(input({ [D(0)]: at(), [D(3)]: at({ eff: { squat: v } }) })).length).toBe(1);
  });
});

/* ----- older apps: format 33 ----- */
describe('an older app keeps it all (format 33)', () => {
  it('the format, and what a format 32 or 31 save can’t know', () => {
    // Eating times is 31 and cardio extras 32: this is 33, on top of them.
    expect(FMT).toBe(FMT_PLANBY);
    expect(FMT_ROW).toBe(FMT_WORKOUT - 1);
    expect(unknownTo('cfg', FMT_ROW)).toEqual([
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('m-2026-11', FMT_ROW)).toEqual(['gym.lite', 'gym.eff', 'study.more']);
    // A format 31 save knows neither: cardio's parts are carried with these.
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
    expect(unknownTo('m-2026-11', 31)).toEqual(['cardio.work', 'gym.lite', 'gym.eff', 'study.more']);
    // Study round two (format 34) and food extras (format 35) come after this one.
    expect(unknownTo('cfg', FMT_WORKOUT)).toEqual([
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', FMT_STUDY2)).toEqual(['foodLeaveOut', 'setup.plan']);
    expect(unknownTo('cfg', FMT_LEAVE)).toEqual(['setup.plan']);
  });
  const stored = (): Loose => {
    const c = defaultCfg() as unknown as Loose;
    c.settings.effortTap = true;
    c.workouts.lowerA.items[0].hold = 3;
    c.workouts.lowerA.items[1].side = true;
    c.exercise = { v: 1, own: fromSplit('fb3') };
    const own = c.exercise.own;
    own.days[0].items[0].side = true;
    return JSON.parse(JSON.stringify(c)) as Loose;
  };
  const older = (s: Loose): Loose => {
    const x = JSON.parse(JSON.stringify(s)) as Loose;
    delete x.settings.effortTap;
    delete x.workouts.lowerA.items[0].hold;
    delete x.workouts.lowerA.items[1].side;
    delete x.exercise.own.days[0].items[0].side;
    return x;
  };
  it('the switch, and an exercise’s hold and each side, in the workouts and in Your own', () => {
    const s = stored(),
      out = carryForward('cfg', older(s), s, unknownTo('cfg', FMT_ROW)) as Loose;
    expect(out.settings.effortTap).toBe(true);
    expect(out.workouts.lowerA.items[0].hold).toBe(3);
    expect(out.workouts.lowerA.items[1].side).toBe(true);
    expect(out.exercise.own.days[0].items[0].side).toBe(true);
  });
  it('an exercise that app changed to seconds, or a different one, is its own', () => {
    const s = stored(),
      o = older(s);
    o.workouts.lowerA.items[0].u = 'sec';
    o.workouts.lowerA.items[1].id = 'other';
    const out = carryForward('cfg', o, s, unknownTo('cfg', FMT_ROW)) as Loose;
    expect(out.workouts.lowerA.items[0]).not.toHaveProperty('hold');
    expect(out.workouts.lowerA.items[1]).not.toHaveProperty('side');
  });
  it('a format 31 save gets cardio extras’ parts back with these; a format 32 save keeps its own routes', () => {
    const s = stored();
    s.settings.routes = [{ n: 'Park loop', km: 5.2 }];
    const o31 = older(s);
    delete o31.settings.routes;
    const out = carryForward('cfg', o31, s, unknownTo('cfg', 31)) as Loose;
    expect(out.settings.routes).toEqual([{ n: 'Park loop', km: 5.2 }]);
    expect(out.settings.effortTap).toBe(true);
    expect(out.workouts.lowerA.items[0].hold).toBe(3);
    // Format 32 knows routes: taken off there, they stay off; the workout extras still come back.
    const out32 = carryForward('cfg', o31, s, unknownTo('cfg', FMT_ROW)) as Loose;
    expect(out32.settings).not.toHaveProperty('routes');
    expect(out32.workouts.lowerA.items[1].side).toBe(true);
    // A day: a ride to work and Lighter today, both from a format 31 save.
    const was = {
        [D(0)]: { ...at({ lite: true }), cardio: [{ id: 'c1', act: 'cycle', type: 'easy', mins: 30, work: true }] },
      },
      o = { [D(0)]: { ...at(), cardio: [{ id: 'c1', act: 'cycle', type: 'easy', mins: 30 }] } },
      day = (carryForward('m-2026-11', o, was, unknownTo('m-2026-11', 31)) as Loose)[D(0)];
    expect(day.gym.lite).toBe(true);
    expect(day.cardio[0].work).toBe(true);
  });
  it('a format 33 save is taken as it is (a hold taken off stays off)', () => {
    const s = stored();
    expect(carryForward('cfg', older(s), s, unknownTo('cfg', FMT_WORKOUT))).toEqual(older(s));
  });
  it('a day: Lighter today and the effort taps, for the same workout', () => {
    const was = { [D(0)]: at({ lite: true, eff: { squat: 'all' } }) },
      o = { [D(0)]: at() },
      out = carryForward('m-2026-11', o, was, unknownTo('m-2026-11', FMT_ROW)) as Loose;
    expect(out[D(0)].gym).toMatchObject({ lite: true, eff: { squat: 'all' } });
    // Another workout chosen that day: that app's own.
    const other = { [D(0)]: { gym: { choice: 'b' } } };
    expect((carryForward('m-2026-11', other, was, unknownTo('m-2026-11', FMT_ROW)) as Loose)[D(0)].gym).toEqual({
      choice: 'b',
    });
    expect(carryForward('m-2026-11', o, was, unknownTo('m-2026-11', FMT_WORKOUT))).toEqual(o);
  });
});
